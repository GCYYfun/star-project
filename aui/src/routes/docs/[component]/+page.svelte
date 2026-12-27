<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import ExamplePanel from '../ExamplePanel.svelte';
  import CodeBlock from '../../CodeBlock.svelte';
  import XingLingDesign from '../../XingLingDesign.svelte';
  import RelatedLinks from '../../ui/RelatedLinks.svelte';
  import PropertyTable from '../PropertyTable.svelte';
  import { categories } from '../registry.js';
  import { relatedExamples } from '../reference.js';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  const entry = $derived(data.entry);
  const category = $derived(categories.find((c) => c.id === entry.group));
</script>

<svelte:head><title>{entry.name} · {entry.label} · AUI</title></svelte:head>
<article>
  <nav class="crumbs" aria-label="面包屑">
    <a href="/docs">组件总览</a><ChevronRight size={14} />
    <a href={'/docs?group=' + entry.group}>{category?.title}</a><ChevronRight size={14} />
    <span aria-current="page">{entry.label}</span>
  </nav>
  <h1>{entry.name}</h1>
  <p>{entry.description}</p>
  <nav class="sections" aria-label="本页目录">
    <a href="#preview">演示</a>
    {#if entry.name === 'XingLingAvatar'}<a href="#design">形象设计</a>{/if}
    <a href="#usage">用法</a><a href="#api">API</a>
  </nav>
  <ExamplePanel {entry} Example={data.Example} />
  <RelatedLinks title="相关示例" links={relatedExamples(entry)} />
  {#if entry.name === 'XingLingAvatar'}<XingLingDesign />{/if}
  <section id="usage">
    <h2>用法</h2>
    {#if entry.name === 'ChatComposer'}
      <p class="note">
        用 <code>bind:files</code> 保存草稿附件。可选的 <code>createAttachmentUploads</code> 接收文件列表的读取函数和上传函数。多会话应用可在页面级传入所有草稿文件，切换预览时会继续上传。
      </p>
      <p class="note">
        上传函数接收 <code>file</code> 和 <code>{'{ signal, report, attempt }'}</code>。用
        <code>report</code>
        上报 0 到 1 的进度，将 <code>signal</code> 交给实际请求。服务端确认后兑现
        Promise，失败时拒绝。重试会获得新的信号，<code>attempt</code> 从 1 递增。
      </p>
      <p class="note">
        取消会保留文件，移除会清理该项。全部就绪后需主动发送。示例仅在本页模拟，点重置可重放。
      </p>
    {/if}
    {#if entry.assets}<p class="note">
        请将 <code>/images/</code> 下的示例路径替换为应用自己的图片地址。
      </p>{/if}
    {#if entry.name === 'SourceList'}<p class="note">
        示例链接指向本站，接入时请替换为应用核准的来源地址。
      </p>{/if}
    <CodeBlock code={data.code} title={entry.name + '.svelte'} />
  </section>
  {#key entry.name}<PropertyTable fields={data.fields} />{/key}
  <nav aria-label="切换组件" class="pagination">
    {#if data.previous}<a href={'/docs/' + data.previous.slug} rel="prev">
        <ArrowLeft size={15} />{data.previous.name}
      </a>{/if}
    {#if data.next}<a href={'/docs/' + data.next.slug} rel="next">
        {data.next.name}<ArrowRight size={15} />
      </a>{/if}
  </nav>
</article>

<style>
  article {
    max-width: 920px;
  }
  nav,
  nav a {
    display: flex;
    align-items: center;
    gap: 7px;
    flex-wrap: wrap;
    font-size: 13px;
    color: var(--muted);
  }
  a:hover {
    color: var(--ui-highlight);
  }
  h1 {
    margin: 19px 0 10px;
    overflow-wrap: anywhere;
  }
  p {
    color: var(--label);
    line-height: 1.8;
    max-width: 70ch;
  }
  .sections {
    gap: 25px;
    margin: 13px 0 20px;
  }
  .sections a {
    font-size: 14px;
    color: var(--text);
    min-height: 32px;
    text-decoration: underline;
    text-underline-offset: 5px;
    text-decoration-color: var(--subtle);
  }
  .sections a:hover {
    color: var(--ui-highlight);
  }
  section {
    margin-top: 34px;
  }
  h2 {
    margin-bottom: 16px;
  }
  .note {
    margin-bottom: 13px;
    font-size: 14px;
    color: var(--muted);
  }
  .pagination {
    margin-top: 24px;
    justify-content: space-between;
  }
  .pagination a {
    font-size: 14px;
    color: var(--label);
    min-height: 42px;
    overflow-wrap: anywhere;
  }
  .pagination a:hover {
    color: var(--ui-highlight);
  }
  .pagination [rel='next'] {
    margin-left: auto;
  }
  @media (max-width: 540px) {
    .pagination a {
      font-size: 12px;
    }
  }
</style>
