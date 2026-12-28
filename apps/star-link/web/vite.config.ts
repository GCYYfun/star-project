import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [sveltekit()],
  server: {
    strictPort: true,
    proxy: {
      '/swp': { target: 'ws://127.0.0.1:8710', ws: true },
      '/api': 'http://127.0.0.1:8710',
      '/game': 'http://127.0.0.1:8710'
    }
  }
});
