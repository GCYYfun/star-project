import { error, redirect } from '@sveltejs/kit';
import { fieldsFor } from '../reference.js';
import { components } from '../registry.js';
import { exampleCode, loadExample } from '../examples.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ params }) => {
  switch (params.component) {
    case 'mint-avatar':
      redirect(307, '/docs/xing-ling-avatar');
    case 'mint-picker':
      redirect(307, '/docs/xing-ling-picker');
    case 'task-timeline':
      redirect(307, '/docs/lifecycle#events');
    case 'tool-group':
      redirect(307, '/docs/task-plan');
    case 'action-preview':
    case 'action-receipt':
      redirect(307, '/docs/action-request');
  }
  const index = components.findIndex((c) => c.slug === params.component);
  if (index < 0) error(404, '找不到该组件');
  const entry = components[index];
  const [Example, code] = await Promise.all([loadExample(entry.name), exampleCode(entry.name)]);
  return {
    entry,
    fields: fieldsFor(entry.name),
    Example,
    code,
    previous: components[index - 1],
    next: components[index + 1]
  };
};
