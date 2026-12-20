import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    // The browser only ever talks to the Vite origin, and Vite forwards /api to the backend,
    // so there is no cross-origin request and the backend needs no CORS setup.
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  test: {
    // jsdom gives the tests a browser-like document, so components render as they do in Chrome.
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
});
