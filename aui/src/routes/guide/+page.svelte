<script lang="ts">
  import CodeBlock from '../CodeBlock.svelte';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import { exampleFor } from '../examples.js';
  import { defaults } from '../catalog.js';
  import { usePreferences } from '../preferences.svelte.js';
  import ActivityExample from './ActivityExample.svelte';
  import activitySource from './ActivityExample.svelte?raw';

  const prefs = usePreferences();
  const example = activitySource.replace("from '#lib'", "from 'aui'");
</script>

<svelte:head><title>使用指南 · AUI</title></svelte:head>
<article>
  <a href="/" aria-label="返回组件库"><ArrowLeft size={16} />返回组件库</a>
  <h1>使用指南</h1>
  <p>在 Svelte 5 应用里按需导入组件。样式随组件一起加载，支持服务端渲染。</p>
  <p>
    在<a href="/docs">开发文档</a>中按分类浏览组件，或从<a href="#patterns">
      AI 任务状态
    </a>开始，了解如何组合工具调用、权限确认与流式回复。
  </p>
  <h2>构建本地包</h2>
  <p>在 Star Space 仓库根目录运行以下命令。AUI 有自己的锁文件，使用 pnpm 独立构建。</p>
  <CodeBlock
    title="终端"
    code={'pnpm --dir aui install --frozen-lockfile\npnpm --dir aui run package'}
  />
  <h2>接入应用</h2>
  <p>
    在使用方项目中安装本地包。下面以仓库的 <code>apps/star-link/web</code> 为例，其他位置请调整相对路径。需要
    Svelte 5.57.3 或更高的 5.x 版本。
  </p>
  <CodeBlock title="终端" code="pnpm add aui@file:../../../aui" />
  <h2>使用第一个组件</h2>
  <p>将示例粘贴到 .svelte 文件中，修改 state 就能切换<a href="/thinking-orbs">粒子球</a>的工作状态。</p>
  <CodeBlock code={exampleFor('thinking-orbs', defaults('thinking-orbs'))} />
  <section id="patterns" aria-labelledby="activity-title">
    <h2 id="activity-title">AI 任务状态</h2>
    <p>
      <code>AgentActivity</code> 接收应用传入的阶段。点「下一步」模拟一次检索和摘要生成，也可以直接切换阶段，试试拒绝、停止和重试。示例在本地运行，不读取文件。
    </p>
    <ActivityExample paused={prefs.paused} />
    <p>
      用 <code>label</code> 提示当前阶段，正文放入默认插槽，按钮放入
      <code>actions</code>。只有获得实际进度时才传入
      <code>progress</code>，范围为 0 到 1。更新正文时，粒子球继续播放。等待确认和任务结束时，图标静止。
    </p>
    <details>
      <summary>查看并复制完整示例</summary>
      <CodeBlock code={example} title="ActivityExample.svelte" />
    </details>
    <h2>选择交互方式</h2>
    <p>根据用户要判断的事情选一种主要反馈，再把操作留给真实的按钮、输入框或滑块。</p>
    <dl>
      <dt>任务进行到哪一步</dt>
      <dd>
        <a href="/thinking-orbs">粒子球</a>表达阶段，<a href="/border-beam">
          边光
        </a>标出正在工作的输入区。任务结束由应用确认。
      </dd>
      <dt>系统有没有听到我</dt>
      <dd>
        <a href="/voice">语音光带</a>或<a href="/voice-ring">
          声环
        </a>接收音量。让绘制时钟独立运行，减少音量变化时的跳动。
      </dd>
      <dt>拖动和点击会发生什么</dt>
      <dd>
        <a href="/gooey">液态控件</a>和<a href="/liquid-metal">
          金属按钮
        </a>跟随指针，松开后回弹。保留可聚焦的原生控件。
      </dd>
      <dt>结果什么时候可用</dt>
      <dd>
        <a href="/image-generation">图像显影</a>和<a href="/distortion-waves">
          波纹转场
        </a>衔接前后内容。新请求取代旧请求时，只显示仍然有效的结果。
      </dd>
    </dl>
  </section>
  <h2>主题、动效和数据</h2>
  <p>
    设置容器的 <code>data-theme="dark"</code> 或
    <code>data-theme="light"</code>。支持自动主题的组件会读取最近的主题容器。传入 <code>paused</code> 可以停止持续动效，默认跟随系统减少动态设置。
  </p>
  <p>
    <a href="/voice">Voice</a> 和 <a href="/voice-ring">Voice ring</a> 可以接收音量或媒体流。只有预览页的麦克风按钮会发起权限请求。宿主提供的音轨需要由宿主关闭。
  </p>
  <p>
    图片显影需要提供图片地址。「手动控制」可以显示、隐藏图片或重新生成。语音示例的手机文本为预设内容，仅显示节奏跟随音量。
  </p>
  <p>
    <a href="/magnetic-ui">磁吸</a>支持按住拖动或方向键。<a href="/voice-position">声源位置</a>和<a
      href="/mood-recognition"
    >
      交互情绪
    </a>按脚本循环播放。调整参数会切换到手动模式，代码也会替换为接收外部数据的组件。
  </p>
  <h2>来源和范围</h2>
  <p>
    九组动效采用 <a
      href="https://github.com/Jakubantalik/Libraries.dev/tree/3ea7a872c6d1e4ce0176c52925307891dde8d855/packages"
      rel="noreferrer"
      target="_blank"
    >
      Libraries.dev 公开仓库的 3ea7a87 版本 ↗
    </a> 的渲染代码。AUI 使用 Svelte 组件管理生命周期与交互。付费插件、设备端模型和 Studio 未包含在包内。
  </p>
  <p>
    官网部分选项虽然锁定，公开包里仍有对应实现，例如 Thinking orbs 的 Weaving 和 Shaping。 Border beam 的
    Fall、Wave 和 Voice 的 Mosaic、Dots、Lines 需要额外插件。
  </p>
  <p><a href="/licenses.txt" rel="external">第三方许可与声明</a></p>
</article>

<style>
  article {
    margin-inline: auto;
    max-width: 720px;
  }
  a {
    color: var(--text);
    text-decoration: underline;
    text-underline-offset: 4px;
    text-decoration-color: var(--subtle);
  }
  article > a {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 13px;
    color: var(--muted);
    text-decoration: none;
  }
  a:hover {
    color: var(--accent);
  }
  h1 {
    margin: 25px 0 17px;
  }
  h2 {
    margin: 34px 0 12px;
  }
  p {
    line-height: 1.85;
    color: var(--muted);
    font-size: 15px;
    margin: 12px 0 16px;
  }
  code {
    font-size: 13px;
    color: var(--label);
    overflow-wrap: anywhere;
  }
  #patterns {
    scroll-margin-block-start: 24px;
  }
  summary {
    cursor: pointer;
    color: var(--label);
    font-size: 14px;
    padding-block: 6px;
  }
  details[open] summary {
    margin-bottom: 12px;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    column-gap: 28px;
    row-gap: 16px;
    line-height: 1.75;
    font-size: 14px;
  }
  dt {
    font-weight: 550;
  }
  dd {
    margin: 0;
    color: var(--muted);
  }
  @media (max-width: 560px) {
    dl {
      grid-template-columns: minmax(0, 1fr);
      row-gap: 5px;
    }
    dd {
      margin-bottom: 12px;
    }
  }
</style>
