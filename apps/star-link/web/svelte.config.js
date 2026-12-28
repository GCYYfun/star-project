import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

export default {
  preprocess: vitePreprocess(),
  kit: {
    // The game has its own build at /game/.
    prerender: { crawl: false, entries: ['/'] },
    adapter: adapter()
  }
};
