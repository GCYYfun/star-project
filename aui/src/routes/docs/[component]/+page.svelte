<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import Preview from '../Preview.svelte';
  import CodeBlock from '../../CodeBlock.svelte';
  import { categories, type DocName } from '../registry.js';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  const entry = $derived(data.entry);
  const category = $derived(categories.find((c) => c.id === entry.group));
  const chat: Partial<Record<DocName, string>> = {
    AnswerView: 'visual',
    ToolCall: 'tools',
    PermissionRequest: 'permission',
    StreamingMessage: 'stream'
  };
  let revision = $state(0);
</script>

<svelte:head><title>{entry.name} · AUI 开发文档</title></svelte:head>
<nav aria-label="面包屑">
  <a href="/docs">组件总览</a><ChevronRight size={14} />
  <a href={'/docs?group=' + entry.group}>{category?.title}</a><ChevronRight size={14} />
  <span>{entry.label}</span>
</nav>
<h1>{entry.name}</h1>
<p>{entry.description}</p>
<section>
  <div class="toolbar">
    <h2>交互演示</h2>
    <button type="button" class="small-btn" onclick={() => (revision += 1)} aria-label="重置演示">
      <RotateCcw size={14} />重置
    </button>
    {#if chat[entry.name]}
      <a class="small-btn" href={'/chat?demo=' + chat[entry.name]}>
        在 Chat 中体验<ArrowUpRight size={15} />
      </a>
    {:else if entry.demo}
      <a class="small-btn" href={'/' + entry.demo}>调节参数<ArrowUpRight size={15} /></a>
    {:else}
      <a class="small-btn" href="/guide#patterns">交互模式<ArrowUpRight size={15} /></a>
    {/if}
  </div>
  {#key entry.name + revision}
    <Preview {entry} Example={data.Example} />
  {/key}
</section>
<section>
  <h2>主要属性</h2>
  <table>
    <thead><tr><th>属性</th><th>类型</th><th>说明</th></tr></thead>
    <tbody>
      {#each entry.props as [field, type, description]}
        <tr>
          <th scope="row"><code>{field}</code></th><td><code>{type}</code></td><td>{description}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</section>
<section>
  <div class="toolbar">
    <h2>示例代码</h2>
    <a class="start" href="/guide">安装与使用 <ArrowUpRight size={14} /></a>
  </div>
  {#if entry.name === 'LiquidImages' || entry.name === 'ImageGeneration'}
    <p class="note">使用时请将 /images/ 下的示例路径替换为自己的图片地址。</p>
  {/if}
  <CodeBlock code={data.code} title={entry.name + '.svelte'} />
</section>
<nav aria-label="切换组件" class="pagination">
  {#if data.previous}<a href={'/docs/' + data.previous.slug} rel="prev">
      <ArrowLeft size={15} />{data.previous.name}
    </a>{/if}
  {#if data.next}<a href={'/docs/' + data.next.slug} rel="next">
      {data.next.name}<ArrowRight size={15} />
    </a>{/if}
</nav>

<style>
  nav,
  .toolbar,
  nav a,
  .start {
    display: flex;
    align-items: center;
  }
  nav {
    gap: 8px;
    color: var(--muted);
    font-size: 13px;
    flex-wrap: wrap;
  }
  nav a,
  .start {
    gap: 5px;
  }
  nav a:hover,
  .start:hover {
    color: var(--text);
  }
  span {
    color: var(--label);
  }
  h1 {
    margin: 18px 0 10px;
    overflow-wrap: anywhere;
  }
  p {
    color: var(--label);
    max-width: 47em;
    line-height: 1.8;
  }
  section {
    margin-top: 36px;
  }
  h2 {
    margin: 0 0 14px;
  }
  .toolbar {
    margin-bottom: 14px;
    gap: 8px;
    flex-wrap: wrap;
  }
  .toolbar h2 {
    margin: 0 auto 0 0;
  }
  .start {
    color: var(--label);
    font-size: 13px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 14px;
    color: var(--label);
    text-align: left;
    table-layout: fixed;
  }
  tr {
    border-bottom: 1px solid var(--line);
  }
  tr:first-child {
    border-top: 1px solid var(--line);
  }
  thead {
    font-size: 13px;
    color: var(--muted);
  }
  th,
  td {
    vertical-align: top;
    padding: 13px 14px 13px 0;
    overflow-wrap: anywhere;
  }
  th {
    font-weight: 500;
  }
  th:first-child {
    width: 22%;
  }
  th:nth-child(2) {
    width: 31%;
  }
  tbody th {
    color: var(--text);
  }
  code {
    font-size: 13px;
  }
  .note {
    font-size: 14px;
    margin-bottom: 14px;
    color: var(--muted);
  }
  .pagination {
    margin-top: 23px;
    justify-content: space-between;
    font-size: 14px;
    color: var(--label);
  }
  .pagination a {
    padding-block: 12px;
  }
  .pagination [rel='next'] {
    margin-left: auto;
  }
  @media (max-width: 620px) {
    h1 {
      font-size: 26px;
    }
    h2 {
      font-size: 16px;
    }
    .small-btn {
      padding: 6px 9px;
      gap: 4px;
      font-size: 12px;
    }
    table,
    tbody {
      display: block;
    }
    thead {
      display: none;
    }
    tr {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 6px 14px;
      padding-block: 12px;
    }
    td,
    th {
      padding: 0;
    }
    tbody th:first-child {
      width: auto;
    }
    td:nth-child(2) {
      text-align: right;
      color: var(--muted);
    }
    td:last-child {
      grid-column: 1/-1;
    }
    .pagination {
      font-size: 13px;
    }
  }
</style>
