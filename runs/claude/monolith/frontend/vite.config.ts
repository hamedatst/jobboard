/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type ProxyOptions } from 'vite';

// The browser always calls the API on the same origin under /api. During local development
// the Vite server forwards those requests to the backend (API_PROXY_TARGET); in Docker,
// nginx performs the same role. No CORS configuration is therefore required.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiProxy: Record<string, ProxyOptions> = {
    '/api': { target: env.API_PROXY_TARGET || 'http://localhost:8000', changeOrigin: true },
  };

  return {
    plugins: [react()],
    server: { proxy: apiProxy },
    preview: { proxy: apiProxy },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      restoreMocks: true,
      unstubGlobals: true,
    },
  };
});
