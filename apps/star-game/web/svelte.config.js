import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

export default {
  preprocess: vitePreprocess(),
  kit: {
    paths: { base: '/game' },
    // Star Link owns the parent URL and builds separately.
    prerender: { crawl: false, entries: ['/'] },
    adapter: adapter()
  }
};
