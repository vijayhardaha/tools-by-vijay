/**
 * ======================================================================
 * Vitest Configuration
 * ======================================================================
 * Purpose: Defines test execution, coverage, and alias resolution for the
 *          CLI test suite.
 * Docs:    https://vitest.dev/config/
 * ======================================================================
 */

import path from 'path';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // ---- Plugins ----
  // Enable React transformation support for TSX files. Required only when
  // testing React components. Safe to remove if tests are Node-only.
  plugins: [react()],

  // ---- Module Resolution ----
  // Resolve @ alias to the src directory for absolute-style imports.
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },

  // ---- Test Runtime ----
  test: {
    // Node environment (default for CLI utils). To test React components
    // or browser-dependent code, switch to 'jsdom' or 'happy-dom'.
    environment: 'jsdom',

    // Reuse worker module graph across test files — tests clean up their own
    // mocks and globals, and this avoids re-importing heavy modules per file.
    // Note: disables per-file isolation. If tests need full isolation,
    // remove this and consider pool: 'vmThreads' for a faster isolated setup.
    isolate: false,

    // Generous per-test budget: coverage instrumentation slows cold imports
    // of heavy config graphs past the 5s default under load spikes.
    testTimeout: 20000,

    // Register shared test setup logic (console mocks) before each file runs.
    setupFiles: ['./vitest.setup.ts'],

    // Expose describe/it/expect/vi globally without explicit imports.
    globals: true,

    // Limit discovery to test and spec files written in TS/TSX.
    include: ['**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}'],

    // ---- Coverage ----
    coverage: {
      // Use V8 native instrumentation for fast coverage collection.
      provider: 'v8',

      // Generate terminal, machine-readable, and browsable reports.
      reporter: ['text', 'json', 'html'],

      // Only measure TS/TSX files under src/.
      include: ['src/**/*.{ts,tsx}'],

      // Enforce the documented 100% target: vitest exits non-zero when any
      // metric in any file drops below it, instead of only printing numbers.
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },

      // Exclude setup, generated, build, and non-target files from coverage.
      exclude: [
        'node_modules/',
        'vitest.config.ts',
        'vitest.setup.ts',
        '**/*.test.ts',
        '**/*.test.tsx',
        '**/*.spec.ts',
        '**/*.spec.tsx',
        '**/dist/',
        '**/build/',
        '**/.next/',
        '**/public/',
        // App Router page files are thin wrappers covered via their components
        'src/app/**/page.tsx',
        'src/app/**/layout.tsx',
        // API routes and the proxy guard run on the server; not unit-tested
        'src/app/api/**',
        'src/proxy.ts',
      ],
    },
  },
});
