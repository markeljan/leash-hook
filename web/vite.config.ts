/// <reference types="vitest/config" />

import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    // React Compiler 1.0 (babel-plugin-react-compiler) runs through @rolldown/plugin-babel.
    // The preset ships its own filter, so only files that look like React code reach Babel.
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  build: {
    // No `target`: Vite 8's default ('baseline-widely-available') keeps the vendor prefixes
    // Safari < 18 needs (e.g. -webkit-backdrop-filter). 'esnext' makes Lightning CSS drop them.
    rolldownOptions: {
      output: {
        codeSplitting: {
          // Vendor code changes far less often than app code, so it gets its own long-lived
          // chunks. `tags: ['$initial']` limits a group to modules the entry imports eagerly,
          // which keeps anything reached only through import() in its own lazy chunk.
          // Higher priority claims a module first; React is a leaf, so it goes first.
          groups: [
            {
              name: 'react-vendor',
              test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
              tags: ['$initial'],
              priority: 20,
            },
            {
              name: 'vendor',
              test: /[\\/]node_modules[\\/]/,
              tags: ['$initial'],
              priority: 10,
            },
          ],
        },
      },
    },
  },
  test: {
    // happy-dom, not jsdom: the app's modals call <dialog>.showModal(), which jsdom 31 lacks.
    environment: 'happy-dom',
    // Explicit: test files import describe/test/expect from 'vitest' (no ambient globals,
    // so no "vitest/globals" entry is needed in tsconfig `types`).
    globals: false,
    include: ['src/**/*.test.{ts,tsx}'],
    // Tests never read a developer's .env.local: with a real Privy app ID there the suite would
    // start in Privy mode and call Privy's servers. The Privy tests mock the mode themselves.
    env: { VITE_PRIVY_APP_ID: '', VITE_WALLETCONNECT_PROJECT_ID: '' },
  },
});
