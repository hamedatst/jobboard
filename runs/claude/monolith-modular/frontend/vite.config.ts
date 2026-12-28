import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// During `npm run dev`, API calls to /api are proxied to the backend so the
// browser talks to a single origin, exactly as with the nginx container.
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:8000';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: apiProxyTarget, changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    unstubGlobals: true,
    // Stylesheets are not applied in tests, but their source can be imported
    // with `?raw` (contrast and responsive layout checks of the CSS).
    css: { include: [/\.css\?raw$/] },
  },
});
