<script lang="ts">
  import { page } from '$app/state';
  import { afterNavigate } from '$app/navigation';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import IndexHeader from '../ui/IndexHeader.svelte';
  import RelatedLinks from '../ui/RelatedLinks.svelte';
  import ExamplePanel from './ExamplePanel.svelte';
  import Preview from './Preview.svelte';
  import { categories, searchComponents, normalize } from './registry.js';

  const group = $derived(categories.find((g) => g.id === page.url.searchParams.get('group')));
  let query = $state('');
  let choice = $state('xing-ling-avatar');
  const personal = $derived(
    group?.id === 'personal' ? group.items.find((c) => c.slug === choice) : undefined
  );
  afterNavigate(({ from, to }) => {
    if (from?.url.searchParams.get('group') !== to?.url.searchParams.get('group')) query = '';
  });
  const matches = $derived(searchComponents(query));
  const sections = $derived(
    (group ? [group] : categories)
      .map((section) => ({
        ...section,
        items: normalize(section.title).includes(normalize(query))
          ? section.items
          : section.items.filter((c) => matches.includes(c))
      }))
      .filter((s) => s.items.length)
  );
  const count = $derived(sections.reduce((n, s) => n + s.items.length, 0));
  const title = $derived(group?.title ?? '组件总览');
</script>

<svelte:head><title>{title} · AUI 使用文档</title></svelte:head>
<IndexHeader
  {title}
  label="搜索组件"
  count={count + ' 个组件' + (group ? '' : ' · ' + sections.length + ' 个分类')}
  bind:query
/>
{#if personal && group && !query.trim()}
  <ExamplePanel entry={personal}>
    {#snippet heading()}
      <select aria-label="演示组件" bind:value={choice}>
        {#each group.items as item}<option value={item.slug}>{item.label} · {item.name}</option>{/each}
      </select>
    {/snippet}
    {#snippet extra()}
      <a class="usage" href={'/docs/' + personal.slug}>组件用法 <ArrowRight size={14} /></a>
    {/snippet}
  </ExamplePanel>
{:else}
  {#each sections as section (section.id)}
    <section>
      {#if !group}
        <h2><a href={'/docs?group=' + section.id}>{section.title}<ChevronRight size={16} /></a></h2>
      {/if}
      <div class={['grid', { large: section.id === 'input' || section.id === 'personal' }]}>
        {#each section.items as item (item.name)}
          <article>
            <Preview entry={item} />
            <a class="caption" data-component={item.name} href={'/docs/' + item.slug}>
              <strong>{item.name}</strong><span>{item.label}</span>
            </a>
          </article>
        {/each}
      </div>
      {#if section.items.some((c) => c.name === 'InteractiveRenderer')}
        <RelatedLinks
          title="交互回答"
          links={[
            { href: '/docs/interactive', label: 'Interactive UI SDK' },
            { href: '/examples?demo=visual', label: '波形图解' },
            { href: '/examples?demo=schedule', label: '邀请草稿' }
          ]}
        />
      {/if}
    </section>
  {:else}
    <div class="empty" role="status">
      <h2>没有匹配的组件</h2>
      <button class="small-btn" onclick={() => (query = '')}>清空搜索</button>
    </div>
  {/each}
{/if}
{#if group?.id === 'tasks' || group?.id === 'requests'}
  <RelatedLinks title="使用指南" links={[{ href: '/docs/lifecycle', label: '任务生命周期' }]} />
{/if}

<style>
  section + section {
    margin-top: 38px;
  }
  h2 a {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 15px;
  }
  h2 :global(svg) {
    color: var(--muted);
  }
  h2 a:hover,
  .usage:hover {
    color: var(--ui-highlight);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 18px;
  }
  .grid.large {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  article {
    position: relative;
    border-radius: var(--panel-radius);
    overflow: hidden;
    border: 1px solid var(--line);
    min-width: 0;
    transition: border-color 0.15s;
  }
  article:hover {
    border-color: var(--subtle);
  }
  article:focus-within {
    outline: 2px solid var(--ui-highlight);
    outline-offset: 4px;
  }
  .caption::after {
    position: absolute;
    inset: 0;
    content: '';
  }
  .caption {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 3px 9px;
    padding: 14px 16px;
    min-height: 54px;
  }
  .caption:focus-visible {
    outline: none;
  }
  .caption strong {
    font-size: 14px;
    font-weight: 570;
    overflow-wrap: anywhere;
    letter-spacing: -0.24px;
  }
  .caption span {
    font-size: 13px;
    color: var(--muted);
  }
  .empty {
    text-align: center;
    padding: 90px 0;
  }
  .empty h2 {
    margin-bottom: 18px;
  }
  .usage {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 13px;
    white-space: nowrap;
    padding: 7px;
  }
  select {
    flex: 1 1 0;
    min-width: 0;
    max-width: 260px;
    background: var(--tile);
    border: 1px solid var(--line);
    border-radius: var(--ui-radius);
    text-overflow: ellipsis;
    font-size: 14px;
    min-height: 36px;
    padding: 6px 8px;
    cursor: pointer;
  }
  @media (max-width: 1100px) {
    .grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 650px) {
    .grid,
    .grid.large {
      grid-template-columns: minmax(0, 1fr);
      gap: 14px;
    }
    .usage {
      padding-inline: 2px;
    }
    select {
      font-size: 13px;
    }
  }
</style>
