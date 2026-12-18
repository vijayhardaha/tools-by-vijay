// @vitest-environment node
/**
 * ========================================================================
 * Tests: src/proxy.ts rate limiting
 * ========================================================================
 * Purpose: Prove the proxy applies the correct bucket per pathname,
 *          resolves the client IP in the documented order, bypasses OPTIONS,
 *          emits X-RateLimit-* headers on allowed responses, and returns
 *          the correct 429 shape for pages and API routes.
 * ========================================================================
 */

import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Shared mocked limiter check, hoisted for the vi.mock factory. */
const checkRateLimitMock = vi.hoisted(() => vi.fn());

vi.mock('@/utils/rate-limit', () => ({ checkRateLimit: checkRateLimitMock }));

const ORIGIN = 'https://toolsbyvijay.vercel.app';

/**
 * Build a NextRequest for a path with optional method and headers.
 *
 * @param {string} path - URL path starting with `/`.
 * @param {object} [init] - Request options.
 * @param {string} [init.method] - HTTP method (defaults to GET).
 * @param {Record<string, string>} [init.headers] - Extra headers.
 *
 * @returns {NextRequest} The constructed request.
 */
const makeRequest = (
  path: string,
  { method = 'GET', headers = {} }: { method?: string; headers?: Record<string, string> } = {}
): NextRequest => new NextRequest(`${ORIGIN}${path}`, { method, headers });

/** A limiter result that allows the request. */
const ALLOWED = { success: true, limit: 60, remaining: 59, reset: 1_700_000_000_123 };

describe('proxy rate limiting', () => {
  beforeEach(() => {
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'toolsbyvijay.vercel.app';
    vi.resetModules();
    checkRateLimitMock.mockReset();
    checkRateLimitMock.mockResolvedValue(ALLOWED);
  });

  afterEach(() => {
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    delete process.env.VERCEL_BRANCH_URL;
    delete process.env.VERCEL_URL;
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.PORT;
    vi.restoreAllMocks();
  });

  it('bypasses the limiter for OPTIONS requests', async () => {
    const { proxy } = await import('../proxy');

    const response = await proxy(
      makeRequest('/api/minify-css', { method: 'OPTIONS', headers: { 'x-forwarded-for': '203.0.113.1' } })
    );

    expect(checkRateLimitMock).not.toHaveBeenCalled();
    expect(response?.status).toBe(200);
    expect(response?.headers.get('x-middleware-next')).toBe('1');
  });

  it('uses the page bucket for non-API paths', async () => {
    const { proxy } = await import('../proxy');

    const response = await proxy(makeRequest('/about', { headers: { 'x-forwarded-for': '203.0.113.5' } }));

    expect(checkRateLimitMock).toHaveBeenCalledWith('page', '203.0.113.5');
    expect(response?.status).toBe(200);
  });

  it.each([
    ['next-router-prefetch', '1'],
    ['next-router-segment-prefetch', '/_tree'],
    ['purpose', 'PrEfEtCh'],
  ])('bypasses page rate limiting for %s prefetch markers', async (header, value) => {
    const { proxy } = await import('../proxy');

    const response = await proxy(makeRequest('/about', { headers: { [header]: value } }));

    expect(checkRateLimitMock).not.toHaveBeenCalled();
    expect(response?.status).toBe(200);
    expect(response?.headers.get('x-middleware-next')).toBe('1');
  });

  it.each([
    ['next-router-prefetch', '1'],
    ['next-router-segment-prefetch', '/_tree'],
    ['purpose', 'PrEfEtCh'],
  ])('keeps page %s prefetches out of the proxy matcher', async (header, value) => {
    const { config } = await import('../proxy');

    expect(unstable_doesMiddlewareMatch({ config, url: '/about', headers: { [header]: value } })).toBe(false);
  });

  it('still limits ordinary RSC page requests, including _rsc URLs', async () => {
    const { proxy } = await import('../proxy');

    const response = await proxy(
      makeRequest('/about?_rsc=abc', { headers: { rsc: '1', 'x-forwarded-for': '203.0.113.5' } })
    );

    expect(checkRateLimitMock).toHaveBeenCalledWith('page', '203.0.113.5');
    expect(response?.status).toBe(200);
  });

  it('keeps API requests rate limited when they carry prefetch markers', async () => {
    const { proxy } = await import('../proxy');

    const response = await proxy(
      makeRequest('/api/og', {
        headers: { 'next-router-prefetch': '1', purpose: 'prefetch', 'x-forwarded-for': '203.0.113.5' },
      })
    );

    expect(checkRateLimitMock).toHaveBeenCalledWith('api', '203.0.113.5');
    expect(response?.status).toBe(200);
  });

  it('keeps API requests in the proxy matcher when they carry prefetch markers', async () => {
    const { config } = await import('../proxy');

    expect(
      unstable_doesMiddlewareMatch({
        config,
        url: '/api/og',
        headers: { 'next-router-prefetch': '1', purpose: 'prefetch' },
      })
    ).toBe(true);
  });

  it('uses the API bucket for /api/* paths', async () => {
    const { proxy } = await import('../proxy');

    const response = await proxy(makeRequest('/api/og', { headers: { 'x-forwarded-for': '203.0.113.5' } }));

    expect(checkRateLimitMock).toHaveBeenCalledWith('api', '203.0.113.5');
    expect(response?.status).toBe(200);
  });

  it('resolves the client IP from the first x-forwarded-for entry first', async () => {
    const { proxy } = await import('../proxy');

    await proxy(
      makeRequest('/tools', { headers: { 'x-forwarded-for': ' 198.51.100.7 , 10.0.0.1', 'x-real-ip': '203.0.113.9' } })
    );

    expect(checkRateLimitMock).toHaveBeenCalledWith('page', '198.51.100.7');
  });

  it('skips empty x-forwarded-for entries and falls back to x-real-ip', async () => {
    const { proxy } = await import('../proxy');

    await proxy(makeRequest('/tools', { headers: { 'x-forwarded-for': ' , ', 'x-real-ip': ' 203.0.113.9 ' } }));

    expect(checkRateLimitMock).toHaveBeenCalledWith('page', '203.0.113.9');
  });

  it('falls back to trimmed x-real-ip when x-forwarded-for is missing', async () => {
    const { proxy } = await import('../proxy');

    await proxy(makeRequest('/tools', { headers: { 'x-real-ip': '  203.0.113.10  ' } }));

    expect(checkRateLimitMock).toHaveBeenCalledWith('page', '203.0.113.10');
  });

  it('fails open without calling the limiter when no client IP is available', async () => {
    const { proxy } = await import('../proxy');

    const response = await proxy(makeRequest('/tools'));

    expect(checkRateLimitMock).not.toHaveBeenCalled();
    expect(response?.status).toBe(200);
    expect(response?.headers.get('x-middleware-next')).toBe('1');
  });

  it('allows the request with X-RateLimit-* headers when the limiter result is null', async () => {
    checkRateLimitMock.mockResolvedValue(null);
    const { proxy } = await import('../proxy');

    const response = await proxy(makeRequest('/tools', { headers: { 'x-forwarded-for': '203.0.113.5' } }));

    expect(response?.status).toBe(200);
    expect(response?.headers.get('x-middleware-next')).toBe('1');
    expect(response?.headers.get('X-RateLimit-Limit')).toBeNull();
  });

  it('attaches X-RateLimit-* headers on allowed page responses', async () => {
    const { proxy } = await import('../proxy');

    const response = await proxy(makeRequest('/about', { headers: { 'x-forwarded-for': '203.0.113.5' } }));

    expect(response?.status).toBe(200);
    expect(response?.headers.get('x-middleware-next')).toBe('1');
    expect(response?.headers.get('X-RateLimit-Limit')).toBe('60');
    expect(response?.headers.get('X-RateLimit-Remaining')).toBe('59');
    // Epoch ms rounded up to seconds.
    expect(response?.headers.get('X-RateLimit-Reset')).toBe('1700000001');
  });

  it('attaches X-RateLimit-* headers on allowed API responses', async () => {
    checkRateLimitMock.mockResolvedValue({ success: true, limit: 30, remaining: 29, reset: 1_700_000_000_001 });
    const { proxy } = await import('../proxy');

    const response = await proxy(
      makeRequest('/api/minify-css', {
        method: 'POST',
        headers: { origin: ORIGIN, 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.5' },
      })
    );

    expect(response?.status).toBe(200);
    expect(response?.headers.get('X-RateLimit-Limit')).toBe('30');
    expect(response?.headers.get('X-RateLimit-Remaining')).toBe('29');
    expect(response?.headers.get('X-RateLimit-Reset')).toBe('1700000001');
  });

  it('returns a 429 plain-text response with retry headers when a page is blocked', async () => {
    const reset = Date.now() + 5000;
    checkRateLimitMock.mockResolvedValue({ success: false, limit: 60, remaining: 0, reset });
    const { proxy } = await import('../proxy');

    const response = await proxy(makeRequest('/about', { headers: { 'x-forwarded-for': '203.0.113.5' } }));

    expect(response?.status).toBe(429);
    await expect(response?.text()).resolves.toBe('Too many requests');
    expect(response?.headers.get('Content-Type')).toContain('text/plain');
    expect(response?.headers.get('Cache-Control')).toBe('no-store');
    expect(Number(response?.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    expect(response?.headers.get('X-RateLimit-Limit')).toBe('60');
    expect(response?.headers.get('X-RateLimit-Remaining')).toBe('0');
    expect(response?.headers.get('X-RateLimit-Reset')).toBe(String(Math.ceil(reset / 1000)));
  });

  it('returns a 429 JSON response with retry headers when an API route is blocked', async () => {
    const reset = Date.now() + 5000;
    checkRateLimitMock.mockResolvedValue({ success: false, limit: 30, remaining: 0, reset });
    const { proxy } = await import('../proxy');

    const response = await proxy(makeRequest('/api/og', { headers: { 'x-forwarded-for': '203.0.113.5' } }));

    expect(response?.status).toBe(429);
    await expect(response?.json()).resolves.toEqual({ error: 'Too many requests' });
    expect(response?.headers.get('Content-Type')).toContain('application/json');
    expect(response?.headers.get('Cache-Control')).toBe('no-store');
    expect(Number(response?.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    expect(response?.headers.get('X-RateLimit-Limit')).toBe('30');
    expect(response?.headers.get('X-RateLimit-Remaining')).toBe('0');
    expect(response?.headers.get('X-RateLimit-Reset')).toBe(String(Math.ceil(reset / 1000)));
  });

  it('clamps Retry-After to a minimum of 1 second when reset is in the past', async () => {
    checkRateLimitMock.mockResolvedValue({ success: false, limit: 60, remaining: 0, reset: Date.now() - 5000 });
    const { proxy } = await import('../proxy');

    const response = await proxy(makeRequest('/about', { headers: { 'x-forwarded-for': '203.0.113.5' } }));

    expect(response?.status).toBe(429);
    expect(response?.headers.get('Retry-After')).toBe('1');
  });

  it('still enforces API origin checks and preserves rate-limit headers on 403', async () => {
    const { proxy } = await import('../proxy');

    const response = await proxy(
      makeRequest('/api/minify-css', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.5' },
      })
    );

    expect(response?.status).toBe(403);
    await expect(response?.json()).resolves.toEqual({ error: 'Forbidden' });
    expect(response?.headers.get('X-RateLimit-Limit')).toBe('60');
  });
});
