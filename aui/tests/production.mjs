import { resolve } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { build } from 'vite';

// A production CSS transform may depend on variables that only exist in the demo site.
// Serve a real application build from memory without its theme, global reset or aliases.
export async function visitPackage(page) {
  const root = resolve(import.meta.dirname, '..');
  const entry = 'tests/package.html';
  const { output } = await build({
    root,
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    plugins: [svelte({ configFile: false })],
    build: { write: false, rolldownOptions: { input: resolve(root, entry) } }
  });
  const origin = 'http://127.0.0.1';
  await page.route(origin + '/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const asset = output.find((o) => '/' + o.fileName === path);
    if (!asset) return route.abort();
    const contentType = path.endsWith('.css')
      ? 'text/css'
      : path.endsWith('.js')
        ? 'text/javascript'
        : 'text/html';
    await route.fulfill({ contentType, body: asset.code ?? asset.source });
  });
  await page.goto(origin + '/' + entry);
  await page.locator('[data-composer]').waitFor();
}
