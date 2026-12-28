<script lang="ts">
  import CodeBlock from '../CodeBlock.svelte';
  import { name, version, peerDependencies } from '../../../package.json';
  import { usePreferences } from '../preferences.svelte.js';
  import ActivityExample from './ActivityExample.svelte';
  import activitySource from './ActivityExample.svelte?raw';

  const prefs = usePreferences();
  const example = activitySource.replace("from '#lib'", "from 'aui'");
</script>

<svelte:head><title>使用指南 · AUI</title></svelte:head>
<article>
  <h1>快速开始</h1>
  <p>AUI 为 Svelte 5 提供对话、任务和动效组件。应用负责业务状态与数据，组件负责渲染和交互。</p>
  <h2>安装</h2>
  <p>
    当前版本通过本地压缩包分发，要求 <code>svelte {peerDependencies.svelte}</code>。将
    <code>{name}-{version}.tgz</code> 放入应用根目录后运行
  </p>
  <CodeBlock title="终端" code={'pnpm add ./' + name + '-' + version + '.tgz'} />
  <details>
    <summary>从仓库构建安装包</summary>
    <p>在仓库根目录执行下列命令，生成的压缩包位于 <code>aui/</code>。</p>
    <CodeBlock title="终端" code={'pnpm --dir aui install --frozen-lockfile\npnpm --dir aui pack'} />
  </details>
  <h2>使用第一个组件</h2>
  <p>
    在 Svelte 页面中导入 <a href="/docs/thinking-orb">ThinkingOrb</a>。样式随组件加载，改变
    <code>state</code> 即可切换粒子状态。
  </p>
  <CodeBlock
    title="App.svelte"
    code={`<script lang="ts">
  import { ThinkingOrb } from 'aui';
<\/script>

<ThinkingOrb state="searching" size={64} />`}
  />
  <h2 id="appearance">主题与动效</h2>
  <p>
    支持自动主题的组件会读取最近容器上的 <code>data-theme="light"</code> 或
    <code>data-theme="dark"</code>。没有显式主题时，Agent 控件沿用宿主的 <code>color-scheme</code>。使用
    <code>paused</code> 控制持续动画，保留键盘操作和已接收的内容。示例默认遵循系统的减少动态设置。
  </p>
  <p>
    <a href="/docs/voice-beam">VoiceBeam</a> 和 <a href="/docs/voice-ring">VoiceRing</a>
    可直接接收音量或音频流。应用负责申请麦克风权限和关闭音轨。图片示例里的 <code>/images/</code> 路径需要换成自己的资源地址。
  </p>
  <h2 id="motion">动效设计</h2>
  <p>先确定用户在等什么，再选择动作。每个视图只保留一个主要运动区域，让标题、操作和已有内容保持稳定。</p>
  <dl>
    <dt>持续等待</dt>
    <dd>
      <a href="/thinking-orbs">思考粒子</a>用同一组粒子切换状态。<a href="/agent-progress">
        任务状态
      </a>在检索时持续运动，等待确认或结束时静止。只有拿到已完成的工作量才显示进度。
    </dd>
    <dt>跟随输入</dt>
    <dd>
      <a href="/voice-ring">声环</a>按输入强度改变形态，起音快、衰减慢。<a href="/gooey">
        液态控件
      </a>按距离融合，松开后回到稳定位置。两者都由输入驱动。
    </dd>
    <dt>增量出现</dt>
    <dd>
      <a href="/agent-messages">流式消息</a>只为新到的字形做入场，保留前文和换行。原速淡入为 520
      毫秒，速度可在 0.5 到 2 倍间调节。真实消息直接传入已收到的前缀。
    </dd>
    <dt>确认与结果</dt>
    <dd>
      <a href="/agent-decisions">确认操作</a>保持按钮位置不动。<a
        href="/agent-messages?component=source-list"
      >
        检索来源
      </a>在 240 毫秒内上移 4 像素并淡入，相邻项错开 35 毫秒，最多延后 140 毫秒。减少动态时立即展示结果。
    </dd>
  </dl>
  <section id="patterns" aria-labelledby="activity-title">
    <h2 id="activity-title">AI 交互模式</h2>
    <dl>
      <dt><a href="/agent-input">对话输入</a></dt>
      <dd>
        用 ChatComposer 绑定草稿和思考程度。绑定 files 后可多选、拖入或粘贴附件，点击卡片可<a
          href="/chat?demo=preview"
        >
          浏览图片与文档
        </a>。应用在发送时获取本轮文件。需要先上传时，可用 <a href="/docs/chat-composer"> 上传控制器 </a> 跟踪进度并处理取消和重试。听写结果由用户确认后插入草稿，语音对话独立成轮。
      </dd>
      <dt><a href="/agent-progress">执行进度</a></dt>
      <dd>
        短暂等待用 AgentActivity。只有一次调用时用 ToolCall，多个步骤则用 TaskPlan，展开后再显示分项。
      </dd>
      <dt><a href="/agent-decisions">提问与确认</a></dt>
      <dd>
        追问用 ChoiceRequest，访问数据前用 PermissionRequest。修改文件或发送邀请前，用 ActionRequest
        核对具体内容并决定是否执行。
      </dd>
      <dt><a href="/agent-messages">回复内容</a></dt>
      <dd>
        StreamingMessage 展示正文。用 SourceList 附上可直接打开的引用，CodeResult
        支持复制代码和查看行级差异。需要让读者调节参数、比较图片或选择时段时，使用
        <a href="/docs/interactive-renderer">
          InteractiveRenderer
        </a>。从接收文字增量到展示可操作的图表，参见
        <a href="/docs/interactive">Interactive UI 接入指南</a>。 模型可以组合<a
          href="/docs/interactive/protocol#declarations"
        >
          预制组件
        </a>或
        <a href="/docs/interactive/prompt">生成交互程序</a>。应用可<a href="/docs/interactive/custom">
          按需加载自定义模块
        </a>。 绘图过程中，<a href="/docs/interactive-loading">InteractiveLoading</a> 会提示当前状态。
      </dd>
    </dl>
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
    <p>
      涉及多个步骤、授权或回执时，参考<a href="/docs/lifecycle">任务生命周期</a>中的事件模型。<a
        href="/chat?demo=meeting"
      >
        安排会议
      </a>展示多步骤任务。<a href="/examples?demo=review">
        审阅改动
      </a>展示如何在确认前对比文件内容，并在确认后查看结果。
    </p>
  </section>
  <h2 id="sources">来源和范围</h2>
  <p>
    九组动效采用 <a
      href="https://github.com/Jakubantalik/Libraries.dev/tree/3ea7a872c6d1e4ce0176c52925307891dde8d855/packages"
      rel="noreferrer"
      target="_blank"
    >
      Libraries.dev 公开仓库的 3ea7a87 版本 ↗
    </a> 的渲染代码。AUI 使用 Svelte 组件管理生命周期与交互。付费插件、设备端模型和 Studio 未包含在包内。
  </p>

  <p><a href="/licenses.txt" rel="external">第三方许可与声明</a></p>
</article>

<style>
  article {
    max-width: 760px;
  }
  a {
    color: var(--text);
    text-decoration: underline;
    text-underline-offset: 4px;
    text-decoration-color: var(--subtle);
  }
  a:hover {
    color: var(--accent);
  }
  h1 {
    margin: 0 0 17px;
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
  dt {
    font-size: 15px;
    font-weight: 560;
  }
  dd {
    margin: 5px 0 18px;
    font-size: 15px;
    color: var(--muted);
    line-height: 1.85;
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
  details {
    margin-top: 16px;
  }
</style>
