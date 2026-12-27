import { error, redirect } from '@sveltejs/kit';
import { interactiveModules, moduleHref } from '../catalog.js';
import { chapters } from '../reference.js';
import { publicExample, type Example } from '../../examples.js';
import type { PageLoad } from './$types';

const previews = import.meta.glob<Example>('../samples/*.svelte', { import: 'default' });
const sources = import.meta.glob<string>('../samples/*.svelte', { query: '?raw', import: 'default' });

export const load: PageLoad = async ({ params }) => {
  const index = interactiveModules.findIndex(({ id }) => id === (params.topic ?? 'start'));
  const entry = interactiveModules[index];
  if (!entry) error(404, '找不到这个 Interactive UI 模块');
  if (entry.id === 'renderer' || params.topic === 'start') redirect(307, moduleHref(entry.id));
  const path = '../samples/' + entry.id + '.svelte';
  const [Example, source] = await Promise.all([previews[path](), sources[path]()]);
  return {
    entry,
    chapter: chapters[entry.id],
    Example,
    code: publicExample(source),
    previous: interactiveModules[index - 1],
    next: interactiveModules[index + 1]
  };
};
