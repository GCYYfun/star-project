<script module lang="ts">
  export type SourceItem = { label: string; description?: string; href: string };
  export type SourceListProps = {
    items: readonly SourceItem[];
    label?: string;
    limit?: number;
    compact?: boolean;
    expanded?: boolean;
    paused?: boolean;
  };

  function link(href: string) {
    // Only web URLs and local paths. Keep malformed or unsupported links readable.
    if (!href.trim()) return;
    try {
      const url = new URL(href, 'https://example.invalid/');
      if (url.protocol === 'https:' || url.protocol === 'http:') return href;
    } catch {
      return;
    }
  }
</script>

<script lang="ts">
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import { stopped } from './internal/motion.svelte.js';
  let {
    items,
    label = '参考来源',
    limit = 3,
    compact = false,
    expanded = $bindable(false),
    paused
  }: SourceListProps = $props();
  const count = $derived(Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 3);
  const visible = $derived(expanded ? items : items.slice(0, count));
  const id = $props.id();
</script>

{#if items.length}
  <div data-sources class={{ still: stopped(paused), compact: compact && !expanded }}>
    <ol {id} aria-label={label}>
      {#each visible as item, i}
        <li style:--delay={Math.min(4, i) * 35 + 'ms'}>
          {#snippet content()}
            <span aria-hidden="true">{i + 1}</span>
            <div>
              {item.label}{#if item.description}<small>{item.description}</small>{/if}
            </div>
          {/snippet}
          {#if link(item.href)}
            <a href={item.href} title={item.description} target="_blank" rel="noopener noreferrer">
              {@render content()}
              <ArrowUpRight size={14} />
            </a>
          {:else}<div class="plain">{@render content()}</div>{/if}
        </li>
      {/each}
    </ol>
    {#if items.length > count}
      <button
        type="button"
        aria-controls={id}
        aria-expanded={expanded}
        onclick={() => (expanded = !expanded)}
      >
        {expanded ? '收起来源' : '另外 ' + (items.length - count) + ' 条来源'}
      </button>
    {/if}
  </div>
{/if}

<style>
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 5px;
  }
  a,
  .plain {
    display: flex;
    gap: 10px;
    padding: 10px 12px;
    align-items: center;
    text-decoration: none;
    color: inherit;
    border-radius: 9px;
    font: inherit;
    font-size: 14px;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  span {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    flex: none;
    border-radius: 50%;
    background: color-mix(in srgb, currentColor 7%, transparent);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  small {
    display: block;
    font-size: 12px;
    opacity: 0.72;
  }
  a :global(svg) {
    flex: none;
    margin-left: auto;
    opacity: 0.7;
  }
  button {
    cursor: pointer;
    background: none;
    color: inherit;
    border: 0;
    font: inherit;
    font-size: 13px;
    padding: 8px 12px;
    margin-top: 5px;
    border-radius: 9px;
  }
  .compact,
  .compact ol {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .compact li {
    min-width: 0;
    max-width: 100%;
  }
  .compact a,
  .compact .plain,
  .compact button {
    gap: 6px;
    border: 0;
    border-radius: 18px;
    background: color-mix(in srgb, currentColor 7%, transparent);
    padding: 6px 10px;
    font-size: 12px;
    line-height: 1.5;
    margin: 0;
    color: color-mix(in srgb, currentColor 82%, transparent);
  }
  .compact button {
    font-weight: 500;
  }
  .compact span,
  .compact small {
    display: none;
  }
  .compact a:hover,
  .compact button:hover {
    background: color-mix(in srgb, currentColor 13%, transparent);
    color: inherit;
  }
  @media (pointer: coarse) {
    .compact a,
    .compact button {
      min-height: 38px;
    }
  }
  a:hover,
  button:hover {
    background: color-mix(in srgb, currentColor 7%, transparent);
  }
  :focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }
  div:not(.still)[data-sources] li {
    animation: arrive 240ms cubic-bezier(0.18, 0.75, 0.26, 1) var(--delay) backwards;
  }
  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(4px);
    }
  }
</style>
