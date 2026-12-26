import { catalog, type Slug } from './catalog.js';
import { loadDemo, type DemoComponent } from './demos.js';

export async function load() {
  const first: Partial<Record<Slug, DemoComponent>> = {};
  await Promise.all(
    catalog.slice(0, 3).map(async ({ slug }) => {
      first[slug] = await loadDemo(slug);
    })
  );
  return { first };
}
