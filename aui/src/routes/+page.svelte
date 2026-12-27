<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import SearchField from './ui/SearchField.svelte';
  import { componentTerms, familyHref, normalize, relatedComponents } from './docs/registry.js';
  import { families, familyKinds } from './catalog.js';
  import { usePreferences } from './preferences.svelte.js';
  import Mark from './Mark.svelte';
  import Thumbnail from './Thumbnail.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  const prefs = usePreferences();
  const currentUrl = $derived(page.shallow?.url ?? page.url);
  const filters = [['all', '全部'], ...familyKinds] as const;
  const kind = $derived(
    filters.find(([key]) => key === currentUrl.searchParams.get('category'))?.[0] ?? prefs.kind
  );
  onMount(() => {
    prefs.kind = kind;
  });
  function showCategory(value: (typeof filters)[number][0]) {
    prefs.kind = value;
    const url = new URL(currentUrl.href);
    if (value === 'all') url.searchParams.delete('category');
    else url.searchParams.set('category', value);
    void goto(url, { shallow: true, replace: true });
  }
  function preload(value: (typeof filters)[number][0]) {
    if (value === 'agent') void import('./AgentThumbnail.svelte');
  }
  const query = $derived(normalize(prefs.query));
  // A component name should open the selected variant, even when the family
  // normally starts with a different example.
  function destination(item: (typeof families)[number]) {
    if (!query) return familyHref(item);
    const matches = relatedComponents(item.slug).filter((c) =>
      componentTerms(c).some((value) => normalize(value).includes(query))
    );
    const exact = matches.find((c) => componentTerms(c).some((value) => normalize(value) === query));
    return familyHref(item, exact ?? (matches.length === 1 ? matches[0] : undefined));
  }
  const list = $derived(
    families.filter(
      (item) =>
        (kind === 'all' || item.kind === kind) &&
        [
          item.name,
          ...(item.kind === 'agent' ? [item.title] : []),
          item.hint,
          item.slug,
          ...relatedComponents(item.slug).flatMap(componentTerms)
        ].some((text) => normalize(text).includes(query))
    )
  );
</script>

<svelte:head><title>组件库 · AUI</title></svelte:head>

<section aria-label="组件库">
  <h1>组件库</h1>
  <div class="tools">
    <div class="filters" role="group" aria-label="组件类型">
      {#each filters as [key, label]}
        <button
          aria-pressed={kind === key}
          onclick={() => showCategory(key)}
          onpointerenter={() => preload(key)}
          onfocus={() => preload(key)}
        >
          {label}
        </button>
      {/each}
    </div>
    <SearchField label="搜索组件" bind:value={prefs.query} />
  </div>
  <div class="catalog" data-category={kind}>
    {#each list as item (item.slug)}
      <article data-family={item.kind}>
        <div class="art" inert aria-hidden="true">
          <Thumbnail
            {item}
            agent={data.agent}
            initial={item.kind === 'agent' ? undefined : data.first[item.slug]}
          />
          {#if item.kind === 'model'}<span>模拟输入</span>{/if}
        </div>
        <div class="caption">
          <Mark slug={item.slug} />
          <div class="info">
            <h2><a href={destination(item)} data-card={item.slug}>{item.name}</a></h2>
            <p>{item.hint}</p>
          </div>
        </div>
      </article>
    {:else}
      <div class="empty" role="status">
        <h2>没有匹配的组件</h2>
        <button
          class="small-btn"
          onclick={() => {
            prefs.query = '';
            showCategory('all');
          }}
        >
          查看全部组件
        </button>
      </div>
    {/each}
  </div>
</section>

<style>
  h1 {
    position: absolute;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
    overflow: hidden;
  }
  .tools,
  .filters,
  .caption,
  .art,
  .empty {
    display: flex;
    align-items: center;
  }
  .tools {
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 24px;
  }
  .filters {
    gap: 4px;
  }
  .filters button {
    white-space: nowrap;
    font-size: 14px;
    font-weight: 510;
    padding: 8px 14px;
    border-radius: 24px;
    color: var(--muted);
  }
  .filters button:hover {
    color: var(--text);
    background: var(--card);
  }
  .filters button[aria-pressed='true'] {
    color: var(--text);
    background: var(--hover);
  }
  .catalog {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 24px;
  }
  article {
    position: relative;
    background: var(--card);
    border: 1px solid var(--stroke);
    border-radius: 23px;
    padding: 11px;
    transition:
      border-color 0.2s,
      background-color 0.2s;
  }
  article:hover {
    border-color: color-mix(in srgb, var(--subtle) 60%, var(--stroke));
    background: color-mix(in srgb, var(--card) 80%, var(--hover));
  }
  .art {
    justify-content: center;
    position: relative;
    isolation: isolate;
    aspect-ratio: 1.165;
    width: 100%;
    overflow: hidden;
    border-radius: 14px;
    background: var(--stage);
    box-shadow: 0 0 0 1px var(--stroke);
  }
  .art > span {
    position: absolute;
    inset: 12px auto auto 14px;
    color: var(--muted);
    font-size: 11px;
  }
  .caption {
    padding: 16px 4px 4px;
    gap: 12px;
  }
  .caption :global(.mark) {
    width: 46px;
    height: 46px;
  }
  .info {
    min-width: 0;
  }
  h2 {
    font-size: 15px;
    font-weight: 530;
    letter-spacing: -0.22px;
    white-space: nowrap;
  }
  article a::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 2;
    border-radius: 23px;
  }
  article a:focus-visible {
    outline: none;
  }
  article a:focus-visible::after {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  p {
    color: var(--muted);
    margin-top: 2px;
    font-size: 13px;
    line-height: 1.5;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .empty {
    grid-column: 1/-1;
    flex-direction: column;
    justify-content: center;
    height: 300px;
    gap: 16px;
    color: var(--muted);
  }
  @media (min-width: 931px) {
    .catalog {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
    article {
      grid-column: span 2;
    }
    article[data-family='agent'] {
      grid-column: span 3;
    }
    article[data-family='agent'] .art {
      aspect-ratio: 1.84;
    }
  }
  @media (min-width: 931px) and (max-height: 910px) {
    .catalog[data-category='agent'] {
      row-gap: 16px;
    }
    [data-category='agent'] article .art {
      max-height: clamp(174px, 50svh - 191px, 258px);
    }
    [data-category='agent'] .caption {
      padding-block: 10px 0;
    }
  }
  @media (max-width: 1000px) {
    .catalog {
      gap: 16px;
    }
  }
  @media (max-width: 930px) {
    .catalog {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .art {
      aspect-ratio: 1.32;
    }
  }
  @media (max-width: 730px) {
    .tools {
      flex-direction: column-reverse;
      align-items: stretch;
      margin-bottom: 16px;
    }
    .tools :global(.search) {
      width: 100%;
    }
    .filters {
      justify-content: space-between;
    }
    .filters button {
      font-size: 13px;
      padding: 8px clamp(8px, 2vw, 14px);
    }
  }
  @media (max-width: 610px) {
    .catalog {
      grid-template-columns: 1fr;
    }
    .art {
      aspect-ratio: 1.35;
    }
  }
  @media (max-width: 370px) {
    .filters button {
      padding: 8px 6px;
      font-size: 12px;
    }
  }
</style>
