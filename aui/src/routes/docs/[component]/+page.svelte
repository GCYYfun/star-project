<script lang="ts">
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { interactivePresets, loadingVariants } from '../interactive/catalog.js';
  import { configuredExample } from '../../agentOptions.js';
  import ReferenceHeader from '../ReferenceHeader.svelte';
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
  const sections = $derived.by(() => {
    const links: [string, string][] = [['preview', '演示']];
    if (entry.name === 'XingLingAvatar') links.push(['design', '形象设计']);
    links.push(['usage', '用法'], ['api', 'API']);
    return links;
  });
  const url = $derived(page.shallow?.url ?? page.url);
  const preset = $derived(
    entry.name === 'InteractiveRenderer'
      ? (interactivePresets.find(([id]) => id === url.searchParams.get('preset'))?.[0] ??
          interactivePresets[0][0])
      : undefined
  );
  const loading = $derived(
    entry.name === 'InteractiveLoading'
      ? (loadingVariants.find(([id]) => id === url.searchParams.get('preset'))?.[0] ?? 'region')
      : undefined
  );
  const initial = $derived(preset ?? loading);
  function selectPreset(value: string) {
    const next = new URL(url.href);
    next.searchParams.set('preset', value);
    void goto(next, { replace: true, shallow: true });
  }
</script>

<svelte:head><title>{entry.name} · {entry.label} · AUI</title></svelte:head>
<article>
  <ReferenceHeader
    title={entry.name}
    label={entry.label}
    description={entry.description}
    parent={category && { href: '/docs?group=' + entry.group, label: category.title }}
    {sections}
  />
  {#if initial}
    <ExamplePanel {entry} Example={data.Example} {initial}>
      {#snippet heading()}
        <select
          aria-label={loading ? '展示位置' : '回答示例'}
          value={initial}
          onchange={(e) => selectPreset(e.currentTarget.value)}
        >
          {#each loading ? loadingVariants : interactivePresets as [id, label]}
            <option value={id}>{label}</option>
          {/each}
        </select>
      {/snippet}
    </ExamplePanel>
  {:else}
    <ExamplePanel {entry} Example={data.Example} />
  {/if}
  <RelatedLinks title="相关示例" links={relatedExamples(entry, preset, loading)} />
  {#if entry.name === 'XingLingAvatar'}<XingLingDesign />{/if}
  <section id="usage">
    <h2>用法</h2>
    {#if preset}
      <p class="note">
        通过 <a href="/docs/interactive">createInteractiveStream</a> 建立一轮回答，把新增文字交给
        <code>push</code>，结束时调用 <code>finish</code>。将同一个
        <a href="/docs/interactive/runtime">runtime</a>
        传给渲染器。可以从 <code>aui</code> 具名导入，也可从 <code>aui/interactive/renderer</code> 默认导入。
      </p>
      <p class="note">
        用 <code>textOptions</code> 设置<a href="/docs/streaming-message">正文动效</a>，用
        <code>--aui-interactive-accent</code>
        和 <code>--aui-interactive-surface</code> 调整强调色与底色。通过 <code>renderItem</code>
        <a href="/docs/interactive/custom">按需加载自定义模块</a>，其他类型沿用默认视图。
      </p>
      <p class="note">
        模型可使用 <a href="/docs/interactive/protocol#declarations">预制组件</a> 或
        <a href="/docs/interactive/prompt">生成交互程序</a>。收到程序标题后，
        <a href="/docs/interactive-loading">InteractiveLoading</a> 会自动提示绘制状态。
      </p>
      <p class="note">
        <code>onInput</code> 通知用户的本地选择。要在其他组件里显示计算结果，可<a
          href="/docs/interactive/state"
        >
          订阅状态
        </a>。发出邀请等操作仍由宿主确认并执行。
      </p>
      {#if preset === 'prism' || preset === 'geometry'}
        <p class="note">
          本例采用 <a href="/docs/interactive/protocol#versions">
            {preset === 'prism' ? 'aui/3 交互程序' : 'aui/4 分段绘图'}
          </a>。 程序在独立的模块 Worker 中运行。构建工具和浏览器需支持模块 Worker 与
          WebAssembly。图形支持拖动或用方向键旋转。
        </p>
      {/if}
      {#if preset === 'pictures'}
        <p class="note">
          请将 <code>/dunes.svg</code> 和 <code>/mountains.svg</code> 换为应用已授权的图片地址。
        </p>
      {/if}
    {/if}
    {#if loading}
      <p class="note">
        <a href="/docs/interactive-renderer?preset=geometry">InteractiveRenderer</a>
        会预留首帧位置，流光沿整个区域移动，已画出的内容可以直接操作。
        <a href="/distortion-waves">Distortion waves</a> 的边缘光带会跟随区域大小变化。 最后一段绘制成功后，光圈向外扩散一次。停止或失败时只更新文字。
      </p>
      <p class="note">
        自行接入时，保持组件挂载，用 <code>status</code> 更新状态。可用
        <code>--aui-interactive-accent</code> 设置强调色。按需加载
        <a href="/docs/interactive/custom">自定义模块</a> 时，也可以用行内模式。
      </p>
    {/if}
    {#if entry.name === 'ChatComposer'}
      <h3>附件预览</h3>
      <p class="note">
        用 <code>bind:files</code> 绑定草稿即可预览本地附件。<a href="/chat?demo=preview">
          在 Chat 试用三张照片和三份文档
        </a>。点击缩略图或文件名打开，按 Esc 或点右上角关闭。草稿和每条已发消息各自成组，预览不影响上传。
      </p>
      <p class="note">
        用左右方向键、箭头或横滑切图。双击在适应窗口与两倍之间切换，也可用滚轮、双指或加减按钮缩放至 1–6
        倍。放大后拖动画面，点百分比或按 0 复位。切图时恢复初始比例。
      </p>
      <p class="note">
        Markdown 显示标题、列表和代码块，JSON 可格式化时自动缩进，CSV 与 TSV
        显示表格，文本与代码按原文显示。最多读取前 256 KiB，表格最多 200 行、24 列，Markdown 最多 1,000
        行。预览截断时可下载原件。
      </p>
      <p class="note">
        音频可在卡片中播放，视频与 PDF 使用浏览器内置能力。不支持的格式和无法解码的文件可下载后查看。
      </p>
      <h3>上传与重试</h3>
      <p class="note">
        可选的 <code>createAttachmentUploads</code> 接收文件列表的读取函数和上传函数。多会话应用可在页面级传入所有草稿文件，切换预览时会继续上传。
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
    <CodeBlock
      code={initial ? configuredExample(data.code, { initial }) : data.code}
      title={entry.name + '.svelte'}
    />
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
  select {
    border: 1px solid var(--line);
    background: var(--card);
    color: var(--text);
    padding: 7px 10px;
    font-size: 14px;
    border-radius: 8px;
  }
  p {
    line-height: 1.8;
    max-width: 70ch;
    overflow-wrap: anywhere;
  }
  section {
    margin-top: 34px;
  }
  h2 {
    margin-bottom: 16px;
  }
  h3 {
    margin: 18px 0 8px;
    font-size: 16px;
  }
  .note a {
    color: var(--ui-highlight);
    text-decoration: underline;
    text-underline-offset: 3px;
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
