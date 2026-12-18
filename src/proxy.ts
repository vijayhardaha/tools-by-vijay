import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { checkRateLimit } from '@/utils/rate-limit';
import type { RateLimitKind, RateLimitResult } from '@/utils/rate-limit';
import { siteUrl } from '@/utils/seo';

/**
 * Allowed origins for API requests.
 * Requests without a matching Origin or Referer header are rejected.
 */
const ALLOWED_ORIGINS = [siteUrl().replace(/\/+$/, '')];

// Allow localhost only in development
if (process.env.NODE_ENV === 'development') {
  ALLOWED_ORIGINS.push('http://localhost:3000');
}

/**
 * Max request body size in bytes (2MB).
 */
const MAX_BODY_SIZE = 2_000_000;

/**
 * Determine whether the given URI's origin is in the allowlist.
 *
 * Parses the URI as a `URL` and compares its canonical `origin` (scheme,
 * host, port) against the allowed list. This prevents subdomain or
 * scheme-bypass attacks that a naive `startsWith` prefix check would allow
 * (e.g. `https://toolsbyvijay.vercel.app.attacker.com`).
 *
 * @param {string} uriString - The raw Origin or Referer header value.
 * @param {string[]} allowed - List of allowed origins.
 *
 * @returns {boolean} True when the parsed origin is allowed, false otherwise.
 */
function isAllowedOrigin(uriString: string, allowed: string[]): boolean {
  try {
    const url = new URL(uriString);
    return allowed.includes(url.origin);
  } catch {
    return false;
  }
}

/**
 * Resolve the client IP used as the rate-limit identifier.
 *
 * Prefers the first non-empty entry of the `x-forwarded-for` chain, then the
 * trimmed `x-real-ip` header. Returns `null` when neither yields a value so
 * the caller can fail open.
 *
 * @param {NextRequest} request - The incoming request object.
 *
 * @returns {string | null} The client identifier, or null when unavailable.
 */
function getClientIdentifier(request: NextRequest): string | null {
  const forwardedFor = request.headers.get('x-forwarded-for');

  if (forwardedFor) {
    const first = forwardedFor
      .split(',')
      .map((entry) => entry.trim())
      .find((entry) => entry.length > 0);

    if (first) {
      return first;
    }
  }

  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp || null;
}

/**
 * Build the standard `X-RateLimit-*` response headers for a limiter result.
 *
 * @param {RateLimitResult} result - The limiter result to expose.
 *
 * @returns {Record<string, string>} Headers describing limit, remaining quota, and reset time.
 */
function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.reset / 1000)),
  };
}

/**
 * Identify framework-marked speculative page requests.
 *
 * @param {NextRequest} request - The incoming request object.
 *
 * @returns {boolean} True when the request carries an explicit prefetch marker.
 */
function isPagePrefetch(request: NextRequest): boolean {
  return (
    request.headers.has('next-router-prefetch')
    || request.headers.has('next-router-segment-prefetch')
    || request.headers.get('purpose')?.toLowerCase() === 'prefetch'
  );
}

/**
 * Proxy function that rate-limits pages and guards API routes.
 *
 * - Rate limiting: every matched non-OPTIONS request is checked against a
 *   sliding window — 60 req/min for pages, 30 req/min for `/api/*` — keyed by
 *   client IP. Explicitly marked speculative page prefetches bypass the page
 *   limiter; API requests remain limited regardless of their headers.
 *   Allowed responses carry `X-RateLimit-*` headers; blocked requests receive
 *   a 429 with `Retry-After` and `Cache-Control: no-store`. Missing IPs and
 *   Redis failures fail open. OPTIONS requests bypass the limiter entirely.
 * - API routes only: for mutating methods (POST, PUT, DELETE, PATCH) validates
 *   origin/referer against allowed origins (via URL parsing) to prevent CSRF;
 *   safe methods (GET, HEAD) skip that check. Enforces a 2MB body limit —
 *   declared `content-length` is checked cheaply, chunked requests are measured
 *   while streaming and aborted the moment the limit is exceeded.
 *
 * Returns a 403 response for unknown origins, a 413 for oversized bodies, and
 * a 429 when rate limited.
 *
 * @param {NextRequest} request - The incoming request object.
 *
 * @returns {Promise<NextResponse | undefined>} A response blocking the request, or NextResponse.next() to continue.
 */
export async function proxy(request: NextRequest): Promise<NextResponse | undefined> {
  // CORS preflight requests never touch the app; skip rate limiting.
  if (request.method === 'OPTIONS') {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith('/api/');

  // Next.js marks speculative page requests explicitly. Keep ordinary RSC
  // navigations limited, and never let a prefetch header bypass API limits.
  if (!isApi && isPagePrefetch(request)) {
    return NextResponse.next();
  }

  const kind: RateLimitKind = isApi ? 'api' : 'page';
  const identifier = getClientIdentifier(request);
  let limitHeaders: Record<string, string> = {};

  // No resolvable identifier or missing Redis credentials → skip and allow.
  const result = identifier ? await checkRateLimit(kind, identifier) : null;

  if (result) {
    limitHeaders = rateLimitHeaders(result);

    if (!result.success) {
      const retryAfter = String(Math.max(1, Math.ceil((result.reset - Date.now()) / 1000)));
      const headers = { ...limitHeaders, 'Retry-After': retryAfter, 'Cache-Control': 'no-store' };

      if (isApi) {
        return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers });
      }

      return new NextResponse('Too many requests', {
        status: 429,
        headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  }

  // Public pages are not subject to origin or body-size checks.
  if (!isApi) {
    const response = NextResponse.next();
    for (const [key, value] of Object.entries(limitHeaders)) {
      response.headers.set(key, value);
    }
    return response;
  }

  const method = request.method;
  const origin = request.headers.get('origin') || '';
  const referer = request.headers.get('referer') || '';

  // Validate origin/referer for mutating requests only
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
    const url = origin || referer;

    // Block mutating requests with no origin/referer
    if (!url) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: limitHeaders });
    }

    // Reject unknown origins (exact origin match via URL parsing)
    if (!isAllowedOrigin(url, ALLOWED_ORIGINS)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: limitHeaders });
    }
  }

  // Fast path: a declared content-length is checked without touching the body
  const contentLength = request.headers.get('content-length');
  if (contentLength && parseInt(contentLength, 10) > MAX_BODY_SIZE) {
    return NextResponse.json({ error: 'Request too large' }, { status: 413, headers: limitHeaders });
  }

  // Chunked requests carry no content-length and would otherwise bypass the
  // cap entirely (routes buffer the full JSON before their own checks).
  if (!contentLength && request.body) {
    const reader = request.body.getReader();
    let received = 0;

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      received += value.byteLength;
      if (received > MAX_BODY_SIZE) {
        await reader.cancel();
        return NextResponse.json({ error: 'Request too large' }, { status: 413, headers: limitHeaders });
      }
    }
  }

  // Allow the request to proceed
  const response = NextResponse.next();
  for (const [key, value] of Object.entries(limitHeaders)) {
    response.headers.set(key, value);
  }
  return response;
}

export const config = {
  matcher: [
    {
      source:
        '/((?!api/|_next/|favicon\\.ico$|robots\\.txt$|sitemap[^/]*\\.xml$|llms\\.txt$|paths\\.txt$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff|woff2|ttf|map)$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'next-router-segment-prefetch' },
        { type: 'header', key: 'purpose', value: '[Pp][Rr][Ee][Ff][Ee][Tt][Cc][Hh]' },
      ],
    },
    // API requests must still reach the proxy even when they carry prefetch headers.
    '/api/:path*',
  ],
};
