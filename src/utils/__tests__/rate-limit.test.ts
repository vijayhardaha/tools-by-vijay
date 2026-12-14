// @vitest-environment node
/**
 * ========================================================================
 * Tests: src/utils/rate-limit.ts sliding-window limiter
 * ========================================================================
 * Purpose: Prove the limiter is lazily initialized, falls back across env
 *          variable names (including empty strings), fails open when
 *          Redis is unconfigured or errors, and logs but allows Upstash
 *          timeouts. Upstash modules are mocked so no real credentials or
 *          network access are needed.
 * ========================================================================
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Hoisted Upstash mocks shared with the vi.mock factories below. */
const mocks = vi.hoisted(() => ({
  redisOptions: [] as unknown[],
  limiterOptions: [] as Record<string, unknown>[],
  slidingWindowCalls: [] as unknown[][],
  limit: vi.fn(),
}));

vi.mock('@upstash/redis', () => ({
  Redis: class {
    /**
     * Record constructor options so tests can assert credential resolution.
     *
     * @param {unknown} options - Options passed by the limiter module.
     */
    constructor(options: unknown) {
      mocks.redisOptions.push(options);
    }
  },
}));

vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    options: Record<string, unknown>;

    /**
     * Record limiter options so tests can assert bucket configuration.
     *
     * @param {Record<string, unknown>} options - Options passed by the limiter module.
     */
    constructor(options: Record<string, unknown>) {
      this.options = options;
      mocks.limiterOptions.push(options);
    }

    /**
     * Mock sliding-window factory recording its arguments.
     *
     * @param {...unknown} args - Window arguments.
     *
     * @returns {{ args: unknown[] }} Marker returned as the limiter algorithm.
     */
    static slidingWindow(...args: unknown[]): { args: unknown[] } {
      mocks.slidingWindowCalls.push(args);
      return { args };
    }

    /**
     * Delegate limit checks to the shared mock with this limiter's options.
     *
     * @param {string} identifier - Client identifier.
     *
     * @returns {Promise<unknown>} The mocked limiter result.
     */
    limit(identifier: string): Promise<unknown> {
      return mocks.limit(this.options, identifier);
    }
  },
}));

const ENV_KEYS = [
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'KV_REST_API_URL',
  'KV_REST_API_TOKEN',
] as const;

/** Remove every Redis-related env var so each test starts from a clean slate. */
function clearEnv(): void {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
}

const OK_RESULT = { success: true, limit: 60, remaining: 59, reset: 1_700_000_000_000 };

describe('checkRateLimit', () => {
  beforeEach(() => {
    vi.resetModules();
    clearEnv();
    mocks.redisOptions.length = 0;
    mocks.limiterOptions.length = 0;
    mocks.slidingWindowCalls.length = 0;
    mocks.limit.mockReset();
    vi.mocked(console.warn).mockClear();
    vi.mocked(console.error).mockClear();
  });

  afterEach(() => {
    clearEnv();
    vi.restoreAllMocks();
  });

  it('returns null when credentials are missing and creates no client', async () => {
    const { checkRateLimit } = await import('../rate-limit');

    await expect(checkRateLimit('page', '1.2.3.4')).resolves.toBeNull();
    expect(mocks.redisOptions).toHaveLength(0);
    expect(mocks.limit).not.toHaveBeenCalled();
  });

  it('lazy-initializes once with both sliding-window buckets and calls the limiter with the identifier', async () => {
    process.env['UPSTASH_REDIS_REST_URL'] = 'https://example.upstash.io';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = 'test-token';
    mocks.limit.mockResolvedValue(OK_RESULT);

    const { checkRateLimit } = await import('../rate-limit');

    // Importing the module must not create any clients.
    expect(mocks.redisOptions).toHaveLength(0);

    await expect(checkRateLimit('page', '1.2.3.4')).resolves.toEqual(OK_RESULT);
    await expect(checkRateLimit('api', '5.6.7.8')).resolves.toEqual(OK_RESULT);

    // Client and limiters are initialized exactly once and cached afterwards.
    expect(mocks.redisOptions).toEqual([{ url: 'https://example.upstash.io', token: 'test-token' }]);
    expect(mocks.slidingWindowCalls).toEqual([
      [60, '1 m'],
      [30, '1 m'],
    ]);
    expect(mocks.limiterOptions).toEqual([
      expect.objectContaining({ prefix: 'tools-by-vijay:pages', analytics: false, timeout: 1000 }),
      expect.objectContaining({ prefix: 'tools-by-vijay:api', analytics: false, timeout: 1000 }),
    ]);

    expect(mocks.limit).toHaveBeenCalledTimes(2);
    expect(mocks.limit).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ prefix: 'tools-by-vijay:pages' }),
      '1.2.3.4'
    );
    expect(mocks.limit).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ prefix: 'tools-by-vijay:api' }),
      '5.6.7.8'
    );
  });

  it('returns null and logs the error message when the limiter throws', async () => {
    process.env['UPSTASH_REDIS_REST_URL'] = 'https://example.upstash.io';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = 'test-token';
    mocks.limit.mockRejectedValue(new Error('Upstash connection failed'));

    const { checkRateLimit } = await import('../rate-limit');

    await expect(checkRateLimit('api', '1.2.3.4')).resolves.toBeNull();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Upstash connection failed'));
  });

  it('returns null and logs non-Error throwables without crashing', async () => {
    process.env['UPSTASH_REDIS_REST_URL'] = 'https://example.upstash.io';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = 'test-token';
    mocks.limit.mockRejectedValue('string failure');

    const { checkRateLimit } = await import('../rate-limit');

    await expect(checkRateLimit('page', '1.2.3.4')).resolves.toBeNull();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('string failure'));
  });

  it('warns and still returns the result when the SDK reports a timeout reason', async () => {
    process.env['UPSTASH_REDIS_REST_URL'] = 'https://example.upstash.io';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = 'test-token';
    const timeoutResult = { ...OK_RESULT, reason: 'timeout' };
    mocks.limit.mockResolvedValue(timeoutResult);

    const { checkRateLimit } = await import('../rate-limit');

    await expect(checkRateLimit('page', '1.2.3.4')).resolves.toEqual(timeoutResult);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('timed out'));
  });

  it('falls back to KV_REST_API_* credentials when UPSTASH_* variables are absent', async () => {
    process.env['KV_REST_API_URL'] = 'https://kv.example.upstash.io';
    process.env['KV_REST_API_TOKEN'] = 'kv-token';
    mocks.limit.mockResolvedValue(OK_RESULT);

    const { checkRateLimit } = await import('../rate-limit');

    await checkRateLimit('page', '1.2.3.4');

    expect(mocks.redisOptions).toEqual([{ url: 'https://kv.example.upstash.io', token: 'kv-token' }]);
  });

  it('treats empty UPSTASH_* strings as absent and falls back to KV_REST_API_*', async () => {
    process.env['UPSTASH_REDIS_REST_URL'] = '';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = '';
    process.env['KV_REST_API_URL'] = 'https://kv.example.upstash.io';
    process.env['KV_REST_API_TOKEN'] = 'kv-token';
    mocks.limit.mockResolvedValue(OK_RESULT);

    const { checkRateLimit } = await import('../rate-limit');

    await checkRateLimit('page', '1.2.3.4');

    expect(mocks.redisOptions).toEqual([{ url: 'https://kv.example.upstash.io', token: 'kv-token' }]);
  });

  it('prefers UPSTASH_* credentials when both pairs are present', async () => {
    process.env['UPSTASH_REDIS_REST_URL'] = 'https://upstash.example.io';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = 'upstash-token';
    process.env['KV_REST_API_URL'] = 'https://kv.example.upstash.io';
    process.env['KV_REST_API_TOKEN'] = 'kv-token';
    mocks.limit.mockResolvedValue(OK_RESULT);

    const { checkRateLimit } = await import('../rate-limit');

    await checkRateLimit('api', '1.2.3.4');

    expect(mocks.redisOptions).toEqual([{ url: 'https://upstash.example.io', token: 'upstash-token' }]);
  });

  it('falls back on the token independently when only one UPSTASH_* variable is set', async () => {
    process.env['UPSTASH_REDIS_REST_URL'] = 'https://upstash.example.io';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = '';
    process.env['KV_REST_API_URL'] = 'https://kv.example.upstash.io';
    process.env['KV_REST_API_TOKEN'] = 'kv-token';
    mocks.limit.mockResolvedValue(OK_RESULT);

    const { checkRateLimit } = await import('../rate-limit');

    await checkRateLimit('page', '1.2.3.4');

    expect(mocks.redisOptions).toEqual([{ url: 'https://upstash.example.io', token: 'kv-token' }]);
  });

  it('caches the disabled state (null) and stays disabled if env vars appear later', async () => {
    const { checkRateLimit } = await import('../rate-limit');

    await expect(checkRateLimit('page', '1.2.3.4')).resolves.toBeNull();

    process.env['UPSTASH_REDIS_REST_URL'] = 'https://example.upstash.io';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = 'test-token';

    await expect(checkRateLimit('page', '1.2.3.4')).resolves.toBeNull();
    expect(mocks.redisOptions).toHaveLength(0);
  });
});
