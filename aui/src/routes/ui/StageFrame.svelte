<script lang="ts">
  import type { Snippet } from 'svelte';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import Mark from '../Mark.svelte';
  import RelatedLinks from './RelatedLinks.svelte';
  import { relatedComponents } from '../docs/registry.js';
  import { families, type Family } from '../catalog.js';
  import CodeBlock from '../CodeBlock.svelte';

  let {
    entry,
    panel,
    preview,
    tools,
    below,
    code,
    note,
    reset,
    pinPreview = false,
    darkExample = false,
    showcase = false
  }: {
    entry: Family;
    panel: Snippet;
    preview: Snippet;
    tools?: Snippet;
    below?: Snippet;
    code: string;
    note: string;
    reset: () => void;
    pinPreview?: boolean;
    darkExample?: boolean;
    showcase?: boolean;
  } = $props();
  const slug = $derived(entry.slug);
  const position = $derived(families.findIndex((item) => item.slug === slug));
  const previous = $derived(families.at(position - 1));
  const next = $derived(families[(position + 1) % families.length]);
</script>

<div class="crumbs">
  <a href="/"><ArrowLeft size={16} />返回组件库</a>
  <nav aria-label="切换组件组">
    {#if previous}<a
        class="icon-btn"
        href={'/' + previous.slug}
        aria-label={'上一组 · ' + previous.name}
        title={previous.name}
      >
        <ArrowLeft size={16} />
      </a>{/if}
    <a class="icon-btn" href={'/' + next.slug} aria-label={'下一组 · ' + next.name} title={next.name}>
      <ArrowRight size={16} />
    </a>
  </nav>
</div>
<div class="lead">
  <Mark {slug} />
  <div>
    <h1>{entry.name}</h1>
    <p>{entry.hint}</p>
  </div>
</div>

<div class="layout">
  <div class={['workbench', { pinned: pinPreview }]}>
    <div class="demo">
      <div class={['stage', { showcase, darkExample }]} data-stage="">
        {@render preview()}
        {#if entry.kind === 'model'}<span class="sim">模拟输入</span>{/if}
      </div>
      {@render below?.()}
    </div>
    <aside data-controls="" aria-label="参数设置">
      <div class="head">
        <h2>参数设置</h2>
        {@render tools?.()}
        <button aria-label="重置参数" onclick={reset}><RotateCcw size={14} />重置</button>
      </div>
      {@render panel()}
    </aside>
  </div>

  <div class="example">
    <h2>使用示例</h2>
    <p>{note}</p>
    <CodeBlock {code} />
    <RelatedLinks
      title="使用文档"
      links={relatedComponents(slug).map((c) => ({ href: '/docs/' + c.slug, label: c.name }))}
    />
  </div>
</div>

<style>
  .crumbs,
  .crumbs a,
  .lead,
  .head,
  .head button,
  nav {
    display: flex;
    align-items: center;
  }
  .crumbs,
  .head {
    justify-content: space-between;
  }
  nav {
    gap: 6px;
  }
  nav a {
    border-radius: 50%;
    background: var(--tile);
  }
  .crumbs {
    margin-top: -14px;
  }
  .crumbs a,
  .head button {
    font-size: 13px;
    color: var(--muted);
    gap: 7px;
    min-height: 32px;
  }
  .crumbs a:hover,
  .head button:hover {
    color: var(--text);
  }
  .lead {
    gap: 15px;
    margin: 23px 0 30px;
  }
  .lead h1 {
    font-size: 30px;
    letter-spacing: -1px;
  }
  .lead p,
  .example p {
    margin-top: 5px;
    color: var(--muted);
    font-size: 14px;
  }
  .lead :global(.mark) {
    width: 56px;
    height: 56px;
    border-radius: 16px;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(310px, 33%);
    gap: 30px;
    align-items: start;
  }
  .workbench {
    display: contents;
  }
  .demo {
    min-width: 0;
  }
  .stage {
    display: flex;
    justify-content: center;
    align-items: center;
    position: relative;
    isolation: isolate;
    min-height: 402px;
    overflow: hidden;
    border-radius: 21px;
    border: 1px solid var(--line);
    background: var(--stage);
    box-shadow: inset 0 1px 0 #ffffff02;
  }
  .darkExample {
    color-scheme: dark;
    color: #eee;
    background: #111;
  }
  .showcase {
    background: #171717;
    min-height: 0;
  }
  .showcase .sim {
    pointer-events: none;
    color: #aaa;
    left: 14px;
    top: 10px;
    font-size: 11px;
  }
  .sim {
    position: absolute;
    top: 17px;
    left: 20px;
    font-size: 12px;
    color: var(--muted);
  }
  aside {
    grid-column: 2;
    grid-row: 1 / span 2;
    min-width: 0;
    padding: 19px 22px 24px;
    background: var(--card);
    border: 1px solid var(--stroke);
    border-radius: 20px;
  }
  .head {
    border-bottom: 1px solid var(--line);
    padding-bottom: 12px;
  }
  .head h2 {
    font-size: 16px;
    font-weight: 560;
  }
  .example {
    min-width: 0;
  }
  .example p {
    margin: 9px 0 18px;
    line-height: 1.8;
  }
  @media (max-width: 860px) {
    .layout {
      gap: 18px;
      grid-template-columns: minmax(0, 1fr) 295px;
    }
    aside {
      padding: 15px;
    }
  }
  @media (min-width: 741px) and (min-height: 520px) {
    .pinned .demo {
      position: sticky;
      top: 12px;
    }
  }
  @media (max-width: 740px) and (min-height: 540px) {
    .pinned {
      --preview-height: clamp(210px, 30dvh, 260px);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .pinned .demo {
      display: contents;
    }
    .pinned .stage:not(.showcase) {
      position: sticky;
      top: 0;
      z-index: 1;
      min-height: var(--preview-height);
    }
    .pinned .demo > :global(:not([data-stage])) {
      order: 1;
    }
    .pinned aside :global(:is(button, input)) {
      scroll-margin-top: calc(var(--preview-height) + 12px);
    }
  }
  @media (max-width: 740px) {
    .layout {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 20px;
    }
    .lead {
      margin: 17px 0 22px;
      gap: 12px;
    }
    .lead h1 {
      font-size: 24px;
    }
    .lead p {
      font-size: 13px;
    }
    .lead :global(.mark) {
      width: 48px;
      height: 48px;
      border-radius: 14px;
    }
    .stage:not(.showcase) {
      min-height: 328px;
    }
    aside {
      padding: 14px 17px 21px;
    }
    .example {
      padding-top: 6px;
    }
  }
</style>
