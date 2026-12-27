<script lang="ts">
  import { untrack } from 'svelte';
  import InteractiveRenderer from 'aui/interactive/renderer';
  import { StreamingCompiler } from 'aui/interactive/compiler';
  import { InteractiveRuntime } from 'aui/interactive/runtime';
  import {
    baseVersion,
    programVersion,
    sceneVersion,
    type UIFrame,
    type UIResources,
    type UIVersion
  } from 'aui/interactive/protocol';

  type Example = {
    name: string;
    question: string;
    source: string[];
    resources?: UIResources;
    version?: UIVersion;
  };
  const examples: Example[] = [
    {
      name: '波形图解',
      question: '提高频率，波形会怎么变？',
      source: [
        '调高频率，看看两秒内能数出几个波峰。',
        '@ui {"type":"slider","id":"f","label":"频率","min":1,"max":6,"step":1,"initial":2,"unit":"Hz"}',
        '@ui {"type":"plot","label":"振幅随时间的变化 · 秒","domain":[0,2],"range":[-1,1],"value":["sin",["*",6.283185307179586,["*","$x","$f"]]]}',
        '@ui {"type":"metric","label":"两秒内的周期数","value":["*",2,"$f"],"unit":"个"}',
        '频率加倍，周期时长减半。波峰的高度保持不变。'
      ]
    },
    {
      name: '时长换算',
      question: '记录几小时，相当于多少分钟？',
      source: [
        '每多记录一小时，就会多出 60 分钟。',
        '@ui {"type":"slider","id":"hours","label":"时长","min":1,"max":8,"step":1,"initial":1,"unit":"小时"}',
        '@ui {"type":"metric","label":"换算结果","value":["*","$hours",60],"unit":"分钟"}'
      ]
    },
    {
      name: '邀请草稿',
      question: '哪天适合约 Alex 一起评审？',
      source: [
        '从三段共同空档里选一个。这里只预览草稿，不会发送邀请。',
        '@ui {"type":"intervals","id":"choice","label":"下周共同空档 · 北京时间","dataRef":"free"}',
        '@ui {"type":"detail","selection":"choice","label":"邀请草稿"}'
      ],
      resources: {
        intervals: {
          free: [
            {
              id: 'tue',
              label: '周二',
              start: 840,
              end: 900,
              detail: 'Alex，你好！下周二 14:00–15:00（北京时间）方便一起评审设计稿吗？'
            },
            {
              id: 'wed',
              label: '周三',
              start: 600,
              end: 660,
              detail: 'Alex，你好！下周三 10:00–11:00（北京时间）方便一起评审设计稿吗？'
            },
            {
              id: 'thu',
              label: '周四',
              start: 960,
              end: 1020,
              detail: 'Alex，你好！下周四 16:00–17:00（北京时间）方便一起评审设计稿吗？'
            }
          ]
        }
      }
    },
    {
      name: '旋转棱柱',
      version: programVersion,
      question: '底面多一条边，棱柱会多几条棱？',
      source: [
        '拖动图形改变视角，再调整底面的边数，观察顶点和棱的数量。',
        '@app 正棱柱',
        's.n = slider("sides","底面边数",3,10,1,s.n ?? 5);',
        'const P = orbit(240,150,104,-0.4,0.42);',
        'const ring = z => Array.from({length:s.n},(_,i)=>{',
        '  const a = 2*Math.PI*i/s.n;',
        '  return P(Math.cos(a),Math.sin(a),z);',
        '});',
        'const low = ring(-0.74), high = ring(0.74);',
        'poly(low,"muted",1.5,"#4AA6BA18");',
        'for (let i=0;i<s.n;i++) {',
        '  const [x,y,d]=low[i], [u,v]=high[i];',
        '  line(x,y,u,v,d < -0.3 ? "grid" : "accent",2);',
        '}',
        'poly(high,"accent",2,"#28ABAA35");',
        'for(const [x,y] of [...low,...high]) circle(x,y,4,"accent");',
        'metric("顶点",2*s.n);',
        'metric("棱",3*s.n);',
        'metric("面",s.n+2);',
        '@end',
        '底面每增加一条边，上下各多一条棱，连接两个底面的侧棱也多一条。'
      ]
    },
    {
      name: '分段几何',
      version: sceneVersion,
      question: '改变长方体的宽度，内切椭球占比会变吗？',
      source: [
        '先拖动观察长方体，再试试改变宽度。',
        '@app 空间几何',
        's.w=slider("width","宽度",1,2,0.1,s.w??1.6);',
        'const P=orbit(240,150,87);',
        'P.box([s.w,1.2,1]);',
        '@show 拖动旋转，或调整宽度',
        'P.ellipsoid([s.w/2,.6,.5],[0,0,0],"accent");',
        '@show 椭球与六个面相切',
        'metric("长方体体积",(s.w*1.2).toFixed(2));',
        'metric("内切椭球体积",(Math.PI*s.w*.2).toFixed(2));',
        'metric("体积比",(100*Math.PI/6).toFixed(2)+"%");',
        '@end',
        '三个方向的尺度在比值中约去，体积比始终为 π/6。'
      ]
    }
  ];
  const panels = ['模型输出', '协议帧', '纯文本'];
  let example = $state.raw(examples[0]);
  let source = $state(examples[0].source.join('\n'));
  let panel = $state(0);
  let pass = 0;
  let frames = $state.raw<UIFrame[]>([]);
  let runtime = $state.raw(new InteractiveRuntime('initial'));
  let applied = $state('');
  const pending = $derived($runtime.revision < frames.length);
  const dirty = $derived(source !== applied);

  // Model messages are split on lines here to make the moment of first interaction repeatable.
  function start(step = false) {
    const id = 'example-' + ++pass;
    const compiler = new StreamingCompiler(id, example.version);
    const lines = source.split('\n');
    const output: UIFrame[] = [];
    for (const [index, line] of lines.entries()) {
      const frame =
        index + 1 === lines.length ? compiler.finish('complete', line) : compiler.push(line + '\n');
      if (frame) output.push(frame);
    }
    const next = new InteractiveRuntime(id, example.resources, example.version);
    const control = output.findIndex((frame) =>
      frame.blocks.some(
        (block) =>
          block.type === 'slider' ||
          block.type === 'stage' ||
          block.type === 'app' ||
          (block.type === 'intervals' && block.id)
      )
    );
    const count = step ? Math.max(1, control + 1) : output.length;
    for (const frame of output.slice(0, count)) {
      if (!next.receive(frame)) throw new Error('回答帧无效');
    }
    applied = source;
    frames = output;
    runtime = next;
  }
  function receiveNext() {
    const frame = frames[runtime.snapshot.revision];
    if (frame && !runtime.receive(frame)) throw new Error('回答帧无效');
  }
  function select(exampleToShow: Example) {
    example = exampleToShow;
    source = example.source.join('\n');
    start(example.version === sceneVersion);
  }
  untrack(() => start());
</script>

<header>
  <div class="brand">
    <svg width="26" height="26" viewBox="0 0 40 40" aria-hidden="true">
      <path fill="currentColor" d="M5 31 16 8h6L11 31zm9 0 9.3-19.6L34 31h-7l-3.6-7.6L20 31z" />
    </svg>
    AUI <span>Interactive UI</span>
  </div>
  <div class="badge">离线示例 <code>{example.version ?? baseVersion}</code></div>
</header>

<main>
  <nav aria-label="选择示例">
    {#each examples as item}
      <button aria-pressed={example === item} onclick={() => select(item)}>{item.name}</button>
    {/each}
  </nav>
  <div class="workspace">
    <article>
      <h1>{applied === example.source.join('\n') ? example.question : '自定义回答'}</h1>
      <InteractiveRenderer {runtime} paused={example.version === sceneVersion ? undefined : true} />
      <div class="controls">
        {#if pending}
          <button class="solid" onclick={receiveNext}>接收下一帧</button>
          <button class="quiet" disabled={!source.trim()} onclick={() => start(true)}>从头分步</button>
        {:else}
          <button class="solid" disabled={!source.trim()} onclick={() => start(true)}>分步回放</button>
          <button class="quiet" onclick={() => select(example)}>重置示例</button>
        {/if}
        <span role="status">已接收 {$runtime.revision} / {frames.length} 帧</span>
      </div>
      <p class="hint">
        {pending
          ? '试着操作已经出现的控件。后续内容会沿用当前选择。'
          : '点「分步回放」，在第一个控件出现时试着改值，再接收下文。'}
      </p>
    </article>
    <section aria-label="查看与编辑">
      <div class="modes" role="group" aria-label="内容格式">
        {#each panels as name, i}
          <button aria-pressed={panel === i} onclick={() => (panel = i)}>{name}</button>
        {/each}
      </div>
      {#if panel === 0}
        <textarea aria-label="模型输出" spellcheck="false" maxlength="32768" bind:value={source}
        ></textarea>
        <div class="apply">
          <span>
            {dirty
              ? '有未应用的修改'
              : example.version === sceneVersion
                ? '可编辑分段程序和 @show 讲解'
                : example.version === programVersion
                  ? '可编辑正文、@ui 和 @app'
                  : '可编辑正文和 @ui 指令'}
          </span>
          <button class="quiet" disabled={!source.trim()} onclick={() => start()}>应用并重放</button>
        </div>
      {:else if panel === 1}
        <pre aria-label="已收到的协议帧">{frames
            .slice(0, $runtime.revision)
            .map((frame) => JSON.stringify(frame, null, 2))
            .join('\n\n')}</pre>
        <p>按接收顺序排列。本地操作不改变协议帧。</p>
      {:else}
        <pre class="plain" aria-label="纯文本回答">{$runtime.text}</pre>
        <p>纯文本端和复制操作会得到当前所选的结果。</p>
      {/if}
    </section>
  </div>
</main>

<style>
  :global(html) {
    color-scheme: light dark;
    --base: light-dark(#fefefd, #141515);
    --ink: light-dark(#191e1d, #eff2ef);
    --dim: light-dark(#515f5b, #adbab6);
    --line: light-dark(#dfe4e1, #3d4342);
    --accent: light-dark(#076b68, #75dad0);
    --soft: light-dark(#f3f6f5, #1f2323);
    background: var(--base);
    color: var(--ink);
    font-family: Inter, system-ui, 'PingFang SC', 'Microsoft Yahei', sans-serif;
    caret-color: var(--accent);
    scrollbar-color: var(--dim) var(--soft);
  }
  :global(body) {
    margin: 0;
  }
  :global(*) {
    box-sizing: border-box;
  }
  :global(::selection) {
    background: light-dark(#b4e6df, #285d56);
  }
  :global(:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  header,
  .brand,
  .badge,
  nav,
  .controls,
  .apply,
  .modes {
    display: flex;
    align-items: center;
  }
  header {
    justify-content: space-between;
    padding: 0 clamp(18px, 4vw, 66px);
    height: 68px;
    border-bottom: 1px solid var(--line);
  }
  .brand {
    font-weight: 690;
    font-size: 20px;
    gap: 6px;
  }
  .brand span {
    font-size: 17px;
    font-weight: 480;
    margin-left: 3px;
  }
  .badge {
    font-size: 13px;
    color: var(--dim);
    gap: 14px;
  }
  code {
    font-size: 13px;
  }
  main {
    max-width: 1240px;
    margin: 0 auto;
    padding: clamp(14px, 3vw, 38px) clamp(16px, 5vw, 58px);
  }
  button {
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    padding: 0 12px;
    border-radius: 9px;
    font-size: 14px;
    min-height: 40px;
    cursor: pointer;
  }
  button:hover {
    background: var(--soft);
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  nav {
    gap: 4px;
    flex-wrap: wrap;
  }
  nav [aria-pressed='true'] {
    background: var(--soft);
    color: var(--accent);
    font-weight: 620;
  }
  .workspace {
    display: grid;
    grid-template-columns: minmax(0, 1.28fr) minmax(0, 1fr);
    gap: clamp(28px, 5.3vw, 76px);
    margin-top: 32px;
  }
  h1 {
    font-size: clamp(23px, 2.3vw, 32px);
    line-height: 1.4;
    margin: 0 0 20px;
    letter-spacing: -0.02em;
    font-weight: 620;
    text-wrap: balance;
  }
  article {
    line-height: 1.75;
    --aui-interactive-surface: var(--soft);
    --aui-interactive-accent: var(--accent);
  }
  .controls,
  .apply {
    gap: 10px;
    font-size: 13px;
    color: var(--dim);
    flex-wrap: wrap;
  }
  .controls {
    border-top: 1px solid var(--line);
    padding-top: 20px;
    margin-top: 24px;
  }
  .controls span {
    margin-left: auto;
    font-variant-numeric: tabular-nums;
  }
  .solid {
    color: var(--base);
    background: var(--ink);
    padding-inline: 17px;
    font-weight: 580;
  }
  .solid:hover {
    background: var(--accent);
  }
  .quiet {
    border: 1px solid var(--line);
    color: var(--ink);
    background: var(--base);
  }
  p {
    font-size: 13px;
    line-height: 1.65;
    color: var(--dim);
    margin: 12px 0 0;
  }
  section {
    min-width: 0;
  }
  .modes {
    border-bottom: 1px solid var(--line);
    gap: 24px;
  }
  .modes button {
    border-radius: 0;
    border-bottom: 2px solid transparent;
    color: var(--dim);
    font-weight: 500;
    padding-inline: 0;
  }
  .modes button:hover {
    color: var(--ink);
    background: none;
  }
  .modes button[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 640;
  }
  textarea,
  pre {
    background: var(--soft);
    padding: 18px;
    color: var(--ink);
    border: 0;
    margin: 16px 0 0;
    outline-offset: 1px;
    display: block;
    width: 100%;
    height: clamp(350px, 50vh, 560px);
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    border-radius: 12px;
    font:
      13px/1.75 ui-monospace,
      Menlo,
      Consolas,
      monospace;
    tab-size: 2;
    resize: vertical;
  }
  .plain {
    font: inherit;
    line-height: 1.85;
  }
  .apply {
    justify-content: space-between;
    margin-top: 14px;
  }
  @media (max-width: 840px) {
    .workspace {
      grid-template-columns: minmax(0, 1fr);
      gap: 32px;
      margin-top: 22px;
    }
    main {
      max-width: 680px;
      padding-bottom: 36px;
    }
    header {
      height: 58px;
    }
    button {
      min-height: 44px;
    }
    textarea,
    pre {
      height: 370px;
    }
    textarea {
      font-size: 16px;
    }
    .controls span {
      margin-left: 0;
    }
  }
  @media (max-width: 430px) {
    .badge code {
      display: none;
    }
    nav {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    nav button {
      padding: 0 9px;
    }
    .controls {
      gap: 8px;
      padding-top: 15px;
      margin-top: 18px;
    }
    .controls span {
      font-size: 12px;
      margin-left: auto;
    }
    .modes {
      justify-content: space-between;
    }
    h1 {
      font-size: 22px;
    }
    .hint {
      margin-top: 9px;
    }
  }
  @media (max-width: 365px) {
    .controls span {
      width: 100%;
    }
    .brand span {
      font-size: 15px;
    }
  }
</style>
