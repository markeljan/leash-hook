import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (
            id.includes('/react/') ||
            id.includes('/react-dom/') ||
            id.includes('/scheduler/')
          ) {
            return 'react-vendor';
          }
          if (id.includes('/@tanstack/')) {
            return 'query-vendor';
          }
          if (
            id.includes('/wagmi/') ||
            id.includes('/@wagmi/') ||
            id.includes('/mipd/') ||
            id.includes('/zustand/')
          ) {
            return 'wagmi-vendor';
          }
          if (
            id.includes('/viem/') ||
            id.includes('/abitype/') ||
            id.includes('/@noble/') ||
            id.includes('/@scure/') ||
            id.includes('/ox/')
          ) {
            return 'viem-vendor';
          }
          if (id.includes('/lucide-react/')) {
            return 'icons-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
