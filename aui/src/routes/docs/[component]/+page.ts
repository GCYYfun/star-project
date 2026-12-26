import { error } from '@sveltejs/kit';
import { components } from '../registry.js';
import { exampleCode, loadExample } from '../examples.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ params }) => {
  const index = components.findIndex((c) => c.slug === params.component);
  if (index < 0) error(404, '找不到该组件');
  const entry = components[index];
  const [Example, code] = await Promise.all([loadExample(entry.name), exampleCode(entry.name)]);
  return { entry, Example, code, previous: components[index - 1], next: components[index + 1] };
};
