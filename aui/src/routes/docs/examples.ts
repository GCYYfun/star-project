import type { Component } from 'svelte';
import type { DocName } from './registry.js';

type Example = Component<{ paused?: boolean; initial?: string; rate?: number }>;
const previews = import.meta.glob<Example>('./examples/*.svelte', { import: 'default' });
const sources = import.meta.glob<string>('./examples/*.svelte', { query: '?raw', import: 'default' });

export function loadExample(name: DocName) {
  return previews['./examples/' + name + '.svelte']();
}

export async function exampleCode(name: DocName) {
  const source = await sources['./examples/' + name + '.svelte']();
  return source
    .replaceAll("from '#lib'", "from 'aui'")
    .replaceAll("from '#lib/interactive/index.js'", "from 'aui/interactive'")
    .trim();
}
