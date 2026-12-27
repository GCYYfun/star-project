import { catalog, familyKinds, type Slug } from './catalog.js';
import { loadDemo, type DemoComponent } from './demos.js';
import type { PageLoad } from './$types';

export const load = (async ({ url }) => {
  const category = familyKinds.find(([key]) => key === url.searchParams.get('category'))?.[0];
  const first: Partial<Record<Slug, DemoComponent>> = {};
  if (category === 'agent') {
    const agent = (await import('./AgentThumbnail.svelte')).default;
    return { first, agent };
  }
  await Promise.all(
    catalog
      .filter((item) => !category || item.kind === category)
      .slice(0, 3)
      .map(async (item) => {
        first[item.slug] = await loadDemo(item.slug);
      })
  );
  return { first, agent: undefined };
}) satisfies PageLoad;
