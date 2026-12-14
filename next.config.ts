/**
 * ======================================================================
 * Next Configuration
 * ======================================================================
 * Purpose: Centralized runtime and build-time configuration for Next.js.
 * Docs:    https://nextjs.org/docs/app/api-reference/config/next-config-js
 * ======================================================================
 */

import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // ---- Core runtime settings ----
  reactStrictMode: true,

  // ---- Security & headers ----
  poweredByHeader: false,

  // ---- Agent files ----
  // Disable generated AGENTS.md agent rules and upgrade reminders
  agentRules: false,
  experimental: { agentUpgrade: false },

  // --- Output ---
  output: 'standalone',

  // ---- Build optimizations ----
  // Power-user features (adjust as needed)
  compiler: {
    // Removes console logs in production (except errors)
    removeConsole: process.env.NODE_ENV === 'production',
  },

  // ---- Security headers ----
  // Applied to every route to harden browsers against common attacks:
  // clickjacking (CSP frame-ancestors / X-Frame-Options), MIME sniffing,
  // referrer leakage, forced HTTPS upgrades (HSTS), and unneeded
  // browser features (Permissions-Policy).
  // Docs: https://nextjs.org/docs/app/api-reference/config/next-config-js/headers
  headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
        ],
      },
    ];
  },

  // --- Redirects ---
  async redirects() {
    return [
      // Tool pages moved from /tools/:slug to /:slug
      { source: '/tools/slugify', destination: '/slugify', permanent: true },
      { source: '/tools/bulk-slugify', destination: '/bulk-slugify', permanent: true },
      { source: '/tools/password-generator', destination: '/password-generator', permanent: true },
      { source: '/tools/password-strength-checker', destination: '/password-strength-checker', permanent: true },
      { source: '/tools/html-minifier', destination: '/html-minifier', permanent: true },
      { source: '/tools/css-minifier', destination: '/css-minifier', permanent: true },
      { source: '/tools/js-minifier', destination: '/js-minifier', permanent: true },
      { source: '/tools/url-shortener', destination: '/url-shortener', permanent: true },
      { source: '/tools/dropdown-to-array', destination: '/dropdown-to-array', permanent: true },
      { source: '/tools/text-to-array', destination: '/text-to-array', permanent: true },
      { source: '/tools/json-sorter', destination: '/json-sorter', permanent: true },
      { source: '/tools/duplicate-line-removal', destination: '/duplicate-line-removal', permanent: true },
      { source: '/tools/alphabetical-line-sorter', destination: '/alphabetical-line-sorter', permanent: true },
      { source: '/tools/css-inliner', destination: '/css-inliner', permanent: true },
      { source: '/tools/replace-quotes', destination: '/replace-quotes', permanent: true },
      { source: '/tools/shuffle-text-lines', destination: '/shuffle-text-lines', permanent: true },
      { source: '/tools/character-count', destination: '/character-count', permanent: true },
      { source: '/tools/url-decoder-encoder', destination: '/url-decoder-encoder', permanent: true },
      { source: '/tools/base64-encode-decode', destination: '/base64-encode-decode', permanent: true },
      { source: '/tools/country-name-generator', destination: '/country-name-generator', permanent: true },
      { source: '/tools/random-username-generator', destination: '/random-username-generator', permanent: true },
      { source: '/tools/text-case-changer', destination: '/text-case-changer', permanent: true },
      { source: '/tools/text-to-php-variables', destination: '/text-to-php-variables', permanent: true },
      { source: '/tools/px-to-rem-converter', destination: '/px-to-rem-converter', permanent: true },
      { source: '/tools/unminify', destination: '/unminify', permanent: true },
      { source: '/tools/barcode-generator', destination: '/barcode-generator', permanent: true },
      { source: '/tools/qrcode-generator', destination: '/qrcode-generator', permanent: true },
    ];
  },
};

export default nextConfig;
