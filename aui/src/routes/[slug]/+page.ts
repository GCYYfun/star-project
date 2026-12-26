import { error } from '@sveltejs/kit';
import { catalog } from '../catalog.js';
import { loadDemo } from '../demos.js';
import type { PageLoad } from './$types';

export const load = (async ({ params }) => {
  const item = catalog.find((entry) => entry.slug === params.slug);
  if (!item) error(404, '没有找到这个组件');
  return { item, Demo: await loadDemo(item.slug) };
}) satisfies PageLoad;
