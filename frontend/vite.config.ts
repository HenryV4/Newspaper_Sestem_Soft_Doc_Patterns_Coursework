import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The API runs on :4000 during development; "/api" is proxied so no CORS setup is needed in the browser.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/api-docs': 'http://localhost:4000',
      '/uploads': 'http://localhost:4000',
    },
  },
});
