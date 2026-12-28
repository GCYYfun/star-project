<script lang="ts">
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import { declarations } from '../reference.js';
  import { interactiveGuides, interactiveModules, moduleHref } from '../catalog.js';
  import { components } from '../../registry.js';
  import ReferenceHeader from '../../ReferenceHeader.svelte';
  import ExamplePanel from '../../ExamplePanel.svelte';
  import CodeBlock from '../../../CodeBlock.svelte';
  import RelatedLinks from '../../../ui/RelatedLinks.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  const entry = $derived(data.entry);
  const chapter = $derived(data.chapter);
  const start = $derived(entry.id === 'start');
  const title = $derived(start ? 'Interactive UI' : entry.title);
  const renderer = components.find((c) => c.name === 'InteractiveRenderer')!;
  const scene = $derived(
    entry.id === 'protocol'
      ? { id: 'geometry', title: '分段几何' }
      : entry.id === 'prompt'
        ? { id: 'prism', title: '旋转棱柱' }
        : entry.id === 'runtime'
          ? { id: 'schedule', title: '邀请草稿' }
          : { id: 'visual', title: '波形图解' }
  );
  const sections = $derived.by(() => {
    const items: [string, string][] = [['preview', '演示']];
    if (entry.id === 'prompt') items.push(['generation', '模型如何选择']);
    if (start) items.push(['modules', '模块目录']);
    if (entry.id === 'protocol') items.push(['versions', '协议版本'], ['declarations', '声明与引用']);
    items.push(['usage', '用法'], ['api', entry.id === 'protocol' ? '帧字段' : 'API']);
    return items;
  });
</script>

<svelte:head><title>{start ? 'Interactive UI' : title + ' · Interactive UI'} · AUI</title></svelte:head>
{#key entry.id}
  <article>
    <ReferenceHeader
      {title}
      label={title}
      parent={start ? undefined : { href: moduleHref('start'), label: 'Interactive UI' }}
      description={chapter.intro}
      {sections}
    />
    {#if start}
      <nav class="guides" aria-label="生成与扩展">
        {#each interactiveGuides as guide}
          <a href={guide.href}>
            <strong>{guide.label}</strong>
            <code>{guide.api}</code>
            <span>{guide.description}</span>
            <ChevronRight size={16} />
          </a>
        {/each}
      </nav>
    {/if}
    <div class="demo">
      <ExamplePanel entry={renderer} Example={data.Example}>
        {#snippet heading()}<h2>{chapter.demo}</h2>{/snippet}
      </ExamplePanel>
    </div>
    <RelatedLinks
      title="相关示例"
      links={[
        { label: 'InteractiveRenderer', href: moduleHref('renderer') },
        { label: scene.title, href: '/examples?demo=' + scene.id },
        { label: '在 Chat 中体验', href: '/chat?demo=' + scene.id }
      ]}
    />
    {#if start}
      <section id="modules">
        <h2>模块目录</h2>
        <p>
          同一应用内可直接使用组合入口。需要拆分服务端和客户端时，在服务端生成提示、编译回答，在客户端接收帧、订阅状态并渲染。
        </p>
        <nav aria-label="模块目录">
          {#each interactiveModules as item}
            <a href={item.id === 'start' ? '#usage' : moduleHref(item.id)}>
              <span>{item.title}<code>{item.path}</code></span>
              <span>{item.description}</span>
              <ChevronRight size={16} />
            </a>
          {/each}
        </nav>
      </section>
    {:else if entry.id === 'prompt'}
      <section id="generation">
        <h2>模型如何选择</h2>
        <p>
          将本轮提示放在 Agent 指令中。普通换算可以直接回答，想调节参数时可用
          <a href="/docs/interactive/protocol#declarations">
            @ui 预制组件
          </a>。例如用滑块改变频率，再用曲线和读数展示变化。
        </p>
        <p>
          要让读者旋转一个立体图形，可以启用 <code>aui/3</code> 或 <code>aui/4</code>， 把模型输出的
          <code>@app</code>
          程序交给同版本的编译器。<a href="/chat?demo=prism">旋转棱柱</a>
          在 <code>@end</code> 闭合后绘制。<a href="/chat?demo=geometry">分段几何</a>
          在每次 <code>@show</code> 时扩展同一张图，后续内容到达前就能操作。
        </p>
        <p>
          以上示例在本地重放增量。程序在隔离环境中运行，不能导入模块。要加载应用自己的组件，请使用
          <a href="/docs/interactive/custom">自定义模块</a>。等待首帧和追加绘制时，渲染器自动显示
          <a href="/docs/interactive-loading">InteractiveLoading</a>。
        </p>
      </section>
    {:else if entry.id === 'protocol'}
      <section id="versions">
        <h2>协议版本</h2>
        <p>
          从 <code>aui/interactive/protocol</code> 导入版本常量和对应的工具契约、帧结构。例如第四版对应
          <code>sceneVersion</code>、<code>sceneContract</code> 和
          <code>sceneFrameSchema</code>。双方在生成前约定版本。
        </p>
        <dl>
          <div>
            <dt><code>aui/1 · baseVersion</code></dt>
            <dd>
              用 slider 调参数，metric 显示读数，plot 绘制曲线。用 image 引用图片，intervals 和 detail
              联动时段与详情。
            </dd>
          </div>
          <div>
            <dt><code>aui/2 · chatVersion</code></dt>
            <dd>增加 bars 条形比较。Chat 请求支持携带已完成轮次的文字历史。</dd>
          </div>
          <div>
            <dt><code>aui/3 · programVersion</code></dt>
            <dd>
              增加隔离运行的交互程序。用 @app 开始，等 @end 闭合后再绘制。<a
                href="/docs/interactive-renderer?preset=prism"
              >
                旋转棱柱
              </a>
            </dd>
          </div>
          <div>
            <dt><code>aui/4 · sceneVersion</code></dt>
            <dd>
              用 @show 交付可操作的阶段，用 @say 追加讲解。后续阶段可以沿用先前的选择。<a
                href="/docs/interactive-renderer?preset=geometry"
              >
                分段几何
              </a>
            </dd>
          </div>
        </dl>
      </section>
      <section id="declarations">
        <h2>声明与引用</h2>
        <p>
          标准声明以 <code>@ui </code> 开头，每行一个 JSON 对象。先声明滑块，再用 <code>"$id"</code>
          引用数值。曲线中的 <code>"$x"</code> 代表横坐标。表达式用数组表示，如
          <code>["*", "$n", 24]</code>。
        </p>
        <p>
          图片和时段用 <code>dataRef</code> 指向宿主提供的资源名。<code>detail.selection</code>
          指向先前可选时段的 <code>id</code>。同一轮中控件 ID 必须唯一。
        </p>
        <p>
          每条声明都要给出 <code>
            type
          </code>。以下列出各类型的其余字段，带问号的可选。点击类型名查看对应示例。
        </p>
        <dl>
          {#each Object.entries(declarations) as [type, declaration]}
            <div>
              <dt>
                <a href={moduleHref('renderer') + '?preset=' + declaration.preset}>
                  <code>{type}</code>
                </a>
              </dt>
              <dd><code>{declaration.fields}</code><br />{declaration.hint}</dd>
            </div>
          {/each}
        </dl>
      </section>
    {/if}
    <section id="usage">
      <h2>用法</h2>
      {#if start}<p>
          首次接入请先按<a href="/guide">使用指南</a>安装 AUI。把下面的示例放入 Svelte 5
          页面，用实际收到的文字增量替换示例中的三条声明。
        </p>{/if}
      <p>{chapter.note}</p>
      <CodeBlock code={data.code} title={entry.path} />
    </section>
    <section id="api">
      <h2>{entry.id === 'protocol' ? '帧字段' : 'API'}</h2>
      <dl>
        {#each chapter.terms as [signature, explanation]}
          <div>
            <dt><code>{signature}</code></dt>
            <dd>{explanation}</dd>
          </div>
        {/each}
      </dl>
    </section>
    <nav aria-label="切换模块" class="pagination">
      {#if data.previous}<a href={moduleHref(data.previous.id)} rel="prev">
          <ArrowLeft size={15} />{data.previous.title}
        </a>{/if}
      {#if data.next}<a href={moduleHref(data.next.id)} rel="next">
          {data.next.title}<ArrowRight size={15} />
        </a>{/if}
    </nav>
  </article>
{/key}

<style>
  article {
    max-width: 920px;
  }
  .guides {
    margin-bottom: 24px;
    border-bottom: 1px solid var(--line);
  }
  .guides a {
    display: grid;
    grid-template-columns: 5em 7em 1fr auto;
    align-items: center;
    gap: 5px 16px;
    padding: 13px 2px;
    font-size: 14px;
    line-height: 1.6;
    border-top: 1px solid var(--line);
  }
  .guides strong {
    font-weight: 550;
  }
  .guides code {
    color: var(--muted);
  }
  .guides span {
    color: var(--label);
  }
  .guides a:hover {
    color: var(--ui-highlight);
  }
  .demo h2 {
    font-size: 14px;
    font-weight: 550;
    letter-spacing: 0;
    padding-inline: 4px;
  }
  .demo :global(.sample-controls) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin: 16px 0 0;
    font-size: 14px;
    color: var(--label);
  }
  .demo :global(.sample-controls button) {
    cursor: pointer;
    padding: 9px 14px;
    border-radius: 10px;
    color: var(--text);
    background: var(--tile);
    border: 1px solid var(--line);
  }
  .demo :global(.sample-controls button:hover) {
    border-color: var(--muted);
  }
  section {
    margin-top: 36px;
  }
  section h2,
  p {
    margin-bottom: 16px;
  }
  p,
  dd,
  #modules a span + span {
    font-size: 14px;
    line-height: 1.8;
    color: var(--label);
  }
  dl a {
    white-space: nowrap;
  }
  dl a,
  p a {
    color: var(--ui-highlight);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  dl,
  dd {
    margin: 0;
  }
  dl div,
  #modules a {
    display: grid;
    border-top: 1px solid var(--line);
    grid-template-columns: minmax(0, 36%) 1fr;
    align-items: baseline;
    gap: 5px 24px;
    padding: 16px 0;
    font-size: 15px;
    overflow-wrap: anywhere;
  }
  dl div:last-child,
  #modules a:last-child {
    border-bottom: 1px solid var(--line);
  }
  #modules a {
    grid-template-columns: minmax(0, 36%) 1fr auto;
    align-items: center;
  }
  code {
    font-size: 13px;
    line-height: 1.7;
  }
  #modules code {
    display: block;
    color: var(--muted);
    margin-top: 4px;
  }
  #modules a:hover,
  #modules a:hover code,
  .pagination a:hover {
    color: var(--ui-highlight);
  }
  .pagination,
  .pagination a {
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--label);
    font-size: 14px;
    min-height: 42px;
  }
  .pagination {
    margin-top: 24px;
  }
  .pagination [rel='next'] {
    margin-left: auto;
  }
  @media (max-width: 740px) {
    .guides a {
      grid-template-columns: auto 1fr auto;
    }
    .guides span {
      grid-area: 2 / 1 / 3 / 3;
    }
    .guides a :global(svg) {
      grid-area: 1 / 3 / 3 / 4;
    }
    dl div {
      grid-template-columns: 1fr;
    }
    #modules a {
      grid-template-columns: 1fr auto;
    }
    #modules a span + span {
      grid-column: 1;
    }
    #modules a :global(svg) {
      grid-column: 2;
      grid-row: 1/3;
    }
  }
</style>
