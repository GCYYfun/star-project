<script lang="ts">
  import ReferenceHeader from '../../ReferenceHeader.svelte';
  import ExamplePanel from '../../ExamplePanel.svelte';
  import CodeBlock from '../../../CodeBlock.svelte';
  import RelatedLinks from '../../../ui/RelatedLinks.svelte';
  import { components } from '../../registry.js';
  import { publicExample } from '../../examples.js';
  import Example from './Answer.svelte';
  import source from './Answer.svelte?raw';
  import chart from './SamplePlot.svelte?raw';

  const renderer = components.find((entry) => entry.name === 'InteractiveRenderer')!;
</script>

<svelte:head><title>自定义模块 · Interactive UI · AUI</title></svelte:head>

<article>
  <ReferenceHeader
    title="自定义模块"
    label="自定义模块"
    description="把同一条回答里的曲线换成应用自己的采样图。先调节频率，再切换图表样式，观察滑块和周期数如何保持同步。"
    parent={{ href: '/docs/interactive', label: 'Interactive UI' }}
    sections={[
      ['preview', '演示'],
      ['usage', '按需加载'],
      ['module', '图表模块']
    ]}
  />
  <ExamplePanel entry={renderer} {Example}>
    {#snippet heading()}<h2>预制组件与自定义模块</h2>{/snippet}
  </ExamplePanel>
  <RelatedLinks
    title="相关示例"
    links={[
      { label: '模型生成', href: '/docs/interactive/prompt' },
      { label: 'InteractiveRenderer', href: '/docs/interactive-renderer?preset=visual' },
      { label: '生成等待', href: '/docs/interactive-loading' }
    ]}
  />
  <section id="usage">
    <h2>按需加载</h2>
    <p>
      模型照常输出 <code>@ui</code>。渲染器把已校验的展示项和默认渲染片段交给
      <code>renderItem</code>。应用只为 <code>plot</code> 加载本地模块，其他项调用
      <code>fallback()</code>。模块加载失败时仍可查看原来的曲线。
    </p>
    <p>
      将两个文件放在同一目录。导入路径由应用指定，不能用模型给出的网址、文件名或表达式拼接。
      <code>@app</code> 在独立的隔离环境运行，不能导入应用模块。
    </p>
    <CodeBlock code={publicExample(source)} title="Answer.svelte" />
  </section>
  <section id="module">
    <h2>图表模块</h2>
    <p>
      图表只接收当前曲线的只读采样。频率变化后由原运行时重算，已加载的组件直接接收新值。
      复制回答仍然使用同一份文字投影。
    </p>
    <CodeBlock code={publicExample(chart)} title="SamplePlot.svelte" />
  </section>
</article>

<style>
  article {
    max-width: 920px;
  }
  h2 {
    margin-bottom: 16px;
  }
  section {
    margin-top: 36px;
  }
  :global(.tools) h2 {
    font-size: 14px;
    font-weight: 550;
    margin: 0;
    letter-spacing: 0;
  }
  p {
    font-size: 14px;
    color: var(--label);
    line-height: 1.8;
    margin-bottom: 16px;
    overflow-wrap: anywhere;
  }
</style>
