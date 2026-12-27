<script lang="ts">
  import type { InteractiveState } from '#lib/interactive/state/index.js';
  import type { UIItem } from '#lib/interactive/protocol/index.js';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';

  let {
    source,
    receipts,
    firstContentMs
  }: {
    source: InteractiveState;
    receipts: number;
    firstContentMs?: number;
  } = $props();
  const names: Record<UIItem['type'], string> = {
    text: '正文',
    image: '配图',
    plot: '函数图',
    bars: '条形图',
    slider: '滑块',
    metric: '计算值',
    intervals: '时段',
    detail: '详情',
    building: '正在生成交互图',
    app: '本地交互图',
    notice: '显示提示'
  };
  const blocks = $derived($source.items.filter((item) => item.type !== 'text' || item.text.trim()));
</script>

<details>
  <summary>回答结构 <ChevronDown size={14} /></summary>
  <div>
    <p>
      SWP · {receipts} 条回执 · {$source.revision} 帧{#if firstContentMs !== undefined}
        · <span data-first-content={firstContentMs}>
          首段到达 {firstContentMs < 1000
            ? firstContentMs + ' 毫秒'
            : (firstContentMs / 1000).toFixed(2) + ' 秒'}
        </span>{/if}
    </p>
    <ol>
      {#each blocks as item}
        <li>
          <code>{item.type}</code>
          <span>
            {names[item.type]}{#if 'label' in item}
              · {item.label}{:else if item.type === 'image'}
              · {item.alt}{/if}
            {#if item.type === 'app' && item.steps}
              · 已接收 {item.steps.length} 段{item.pending ? '，仍在生成' : ''}
            {/if}
          </span>
        </li>
      {/each}
    </ol>
  </div>
</details>

<style>
  details {
    align-self: flex-start;
    min-width: 0;
    flex: 1;
    font-size: 12px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  summary {
    width: fit-content;
    display: flex;
    align-items: center;
    gap: 4px;
    cursor: pointer;
    list-style: none;
    padding: 0 9px;
    height: 30px;
    border-radius: 8px;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary:hover {
    background: var(--hover);
    color: var(--text);
  }
  details[open] summary :global(svg) {
    transform: rotate(180deg);
  }
  div {
    border-left: 1px solid var(--line);
    margin: 7px 0 6px 9px;
    padding-left: 12px;
    line-height: 1.5;
  }
  p {
    margin: 0 0 8px;
  }
  ol {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  li {
    display: flex;
    gap: 3px 9px;
    align-items: baseline;
    flex-wrap: wrap;
    margin-block: 5px;
  }
  code {
    min-width: 9ch;
    font-size: 11px;
    color: var(--label);
  }
</style>
