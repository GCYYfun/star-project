import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [sveltekit()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Cache geometry/math separately from the renderer and our scene code.
          if (id.endsWith('/three/build/three.core.js')) return 'three-core';
          if (id.endsWith('/three/build/three.module.js')) return 'three-renderer';
        }
      }
    }
  },
  server: {
    strictPort: true, port: 5174,
    proxy: {
      '/swp': { target: 'ws://127.0.0.1:8710', ws: true },
      '/api': 'http://127.0.0.1:8710'
    }
  }
});
