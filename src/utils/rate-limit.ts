import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

/**
 * Rate-limit bucket kind.
 *
 * - `page`: public site pages (60 requests / minute per IP)
 * - `api`: `/api/*` routes (30 requests / minute per IP)
 *
 * @typedef {'page' | 'api'} RateLimitKind
 */
export type RateLimitKind = 'page' | 'api';

/**
 * Rate-limit decision returned by {@link checkRateLimit}.
 *
 * Mirrors the subset of the Upstash limiter response callers need; `reason`
 * is set (e.g. `'timeout'`) when the SDK short-circuited the check.
 *
 * @type {RateLimitResult}
 * @property {boolean} success - Whether the request is allowed to proceed.
 * @property {number} limit - Maximum requests allowed in the current window.
 * @property {number} remaining - Requests remaining in the current window.
 * @property {number} reset - Unix timestamp in milliseconds when the window resets.
 * @property {string} [reason] - SDK reason for a short-circuited check (e.g. `'timeout'`).
 */
export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
  reason?: string;
}

/**
 * Namespaces the Redis keys so this app's counters never collide with other
 * apps sharing the same Upstash/Vercel KV database.
 */
const APP_PREFIX = 'tools-by-vijay';

/**
 * Lazily-created limiter pair.
 *
 * - `undefined`: not initialized yet (credentials not read, client not created).
 * - `null`: credentials absent — rate limiting is disabled and fails open.
 * - `Limiters`: configured sliding-window limiters for pages and API routes.
 */
let limiters: Limiters | null | undefined;

/**
 * Sliding-window limiters for each traffic bucket.
 */
interface Limiters {
  page: Ratelimit;
  api: Ratelimit;
}

/**
 * Return (creating on first use) the configured limiters, or `null` when
 * Upstash credentials are missing.
 *
 * Initialization is lazy so importing this module during build or module
 * evaluation never creates a Redis client or throws when env vars are absent.
 * Credentials are read directly from `process.env` using `||` so empty strings
 * fall back to the Vercel KV variable names.
 *
 * @returns {Limiters | null} The configured limiters, or null when disabled.
 */
function getLimiters(): Limiters | null {
  if (limiters !== undefined) {
    return limiters;
  }

  const url = process.env['UPSTASH_REDIS_REST_URL'] || process.env['KV_REST_API_URL'];
  const token = process.env['UPSTASH_REDIS_REST_TOKEN'] || process.env['KV_REST_API_TOKEN'];

  if (!url || !token) {
    limiters = null;
    return limiters;
  }

  const redis = new Redis({ url, token });

  limiters = {
    page: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(60, '1 m'),
      prefix: `${APP_PREFIX}:pages`,
      analytics: false,
      timeout: 1000,
    }),
    api: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(30, '1 m'),
      prefix: `${APP_PREFIX}:api`,
      analytics: false,
      timeout: 1000,
    }),
  };

  return limiters;
}

/**
 * Check the sliding-window rate limit for a client identifier.
 *
 * Fails open by returning `null` whenever Redis is unconfigured or the check
 * throws, so a datastore outage can never take the site down. A timed-out
 * Upstash check resolves with `success: true` and `reason: 'timeout'`; that
 * result is logged as a warning but still returned so the request proceeds.
 *
 * @param {RateLimitKind} kind - Traffic bucket (`'page'` or `'api'`).
 * @param {string} identifier - Client identifier (resolved client IP).
 *
 * @returns {Promise<RateLimitResult | null>} The limiter result, or null when skipping (fail open).
 */
export async function checkRateLimit(kind: RateLimitKind, identifier: string): Promise<RateLimitResult | null> {
  const configured = getLimiters();

  if (!configured) {
    return null;
  }

  try {
    const result = await configured[kind].limit(identifier);

    if (result.reason === 'timeout') {
      // The SDK resolves timeouts with success: true, so the request proceeds.
      console.warn(`[RateLimit] Upstash ${kind} check timed out for "${identifier}" — allowing request (fail open).`);
    }

    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    // Redis misconfigured or unreachable — degrade gracefully instead of
    // failing requests. Details stay in server logs only.
    console.error(`[RateLimit] Upstash ${kind} check failed, allowing request (fail open): ${message}`);

    return null;
  }
}
