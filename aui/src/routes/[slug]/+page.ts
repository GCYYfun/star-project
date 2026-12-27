import { error, redirect } from '@sveltejs/kit';
import { families } from '../catalog.js';
import { agentVariants } from '../docs/registry.js';
import { loadDemo } from '../demos.js';
import { loadVariant } from '../agentOptions.js';
import type { PageLoad } from './$types';

export const load = (async ({ params, url }) => {
  const variant = url.searchParams.get('component');
  if (params.slug === 'bot-avatars' && url.searchParams.get('series') === 'mint')
    redirect(307, '/bot-avatars?series=xingling');
  if (params.slug === 'agent-tools') {
    if (variant === 'source-list') redirect(307, '/agent-messages?component=source-list');
    if (variant === 'tool-call') redirect(307, '/agent-progress?component=tool-call');
    redirect(307, '/agent-progress?component=task-plan&preset=tools');
  }
  if (params.slug === 'agent-actions') {
    const preset = variant === 'action-preview' ? 'invite' : 'delayed';
    redirect(307, '/agent-decisions?component=action-request&preset=' + preset);
  }
  if (params.slug === 'agent-progress' && variant === 'task-timeline')
    redirect(307, '/docs/lifecycle#events');
  if (params.slug === 'agent-input' && variant === 'thinking-level')
    redirect(307, '/agent-input?component=chat-composer');
  const item = families.find((entry) => entry.slug === params.slug);
  if (!item) error(404, '没有找到这个组件');
  if (item.kind === 'agent') {
    const variants = await Promise.all(agentVariants(item.slug).map(loadVariant));
    return { item, variants };
  }
  return { item, Demo: await loadDemo(item.slug) };
}) satisfies PageLoad;
