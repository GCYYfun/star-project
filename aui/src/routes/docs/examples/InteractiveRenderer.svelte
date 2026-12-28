<script module lang="ts">
  import {
    createInteractiveStream,
    chatVersion,
    baseVersion,
    programVersion,
    sceneVersion,
    type UIResources
  } from '#lib/interactive/index.js';

  // 每个示例的协议版本与内容一起定义，便于分片接收或一次性预览。
  const minutes = [
    '每多记录一小时，就会多出 60 分钟。',
    '@ui {"type":"slider","id":"hours","label":"时长","min":1,"max":8,"step":1,"initial":2,"unit":"小时"}',
    '@ui {"type":"metric","label":"换算结果","value":["*","$hours",60],"unit":"分钟"}'
  ];
  const area = [
    '把正方形边长加倍，面积会变成原来的几倍？',
    '@ui {"type":"slider","id":"side","label":"边长","min":1,"max":10,"step":1,"initial":3,"unit":"米"}',
    '@ui {"type":"metric","label":"面积","value":["*","$side","$side"],"unit":"平方米"}'
  ];
  const bars = [
    '周一到周三的库存净变化，零线左侧表示减少。',
    '@ui {"type":"bars","label":"库存变化","unit":"箱","items":[{"label":"周一","value":18},{"label":"周二","value":-7},{"label":"周三","value":12}]}'
  ];
  const visual = [
    '调高频率，在两秒里能数出几个波峰？',
    '@ui {"type":"slider","id":"f","label":"频率","min":1,"max":6,"step":1,"initial":2,"unit":"Hz"}',
    '@ui {"type":"plot","label":"振幅随时间的变化 · 秒","domain":[0,2],"range":[-1,1],"value":["sin",["*",6.283185307179586,["*","$x","$f"]]]}',
    '@ui {"type":"metric","label":"两秒内的周期数","value":["*",2,"$f"],"unit":"个"}'
  ];

  const pictures = [
    '暖色的落日适合表现出发前的片刻。',
    '@ui {"type":"image","dataRef":"dunes","alt":"夕阳下的沙丘"}',
    '想表现夜行，可以用雪山和远处的月亮。',
    '@ui {"type":"image","dataRef":"peaks","alt":"月光下的雪山"}'
  ];
  const schedule = [
    '选择一个共同空档，预览邀请内容。',
    '@ui {"type":"intervals","id":"slot","label":"下周 · 北京时间","dataRef":"free"}',
    '@ui {"type":"detail","label":"邀请草稿","selection":"slot"}'
  ];
  const prism = [
    '拖动棱柱旋转视角，改变底面边数，观察棱的数量。',
    '@app 正棱柱',
    's.n = slider("sides","底面边数",3,10,1,s.n ?? 5);',
    'const P = orbit(240,150,100,-0.4,0.42);',
    'const ring = z => Array.from({length:s.n}, (_,i) => {',
    '  const a = 2*Math.PI*i/s.n;',
    '  return P(Math.cos(a), Math.sin(a), z);',
    '});',
    'const top = ring(0.74), bottom = ring(-0.74);',
    'poly(bottom,"muted",1.5,"#4AA6BA18");',
    'top.forEach(([x,y,d],i) => line(x,y,bottom[i][0],bottom[i][1],d < 0 ? "muted" : "accent",2));',
    'poly(top,"accent",2,"#28ABAA35");',
    'for(const [x,y] of [...top,...bottom]) circle(x,y,4,"accent");',
    'metric("棱数",3*s.n);',
    '@end'
  ];
  const geometry = [
    '宽度改变，体积比保持不变。拖动长方体，试试不同的宽度。',
    '@app 内切椭球',
    's.w = slider("width","宽度",1,2,0.1,s.w ?? 1.6);',
    'const P = orbit(240,150,87);',
    'P.box([s.w,1.2,1]);',
    '@show 拖动旋转，或调整宽度',
    'P.ellipsoid([s.w/2,0.6,0.5],[0,0,0],"accent");',
    '@show 椭球与六个面相切',
    'metric("长方体体积",(s.w*1.2).toFixed(2));',
    'metric("内切椭球体积",(Math.PI*s.w*0.2).toFixed(2));',
    'metric("体积比",(100*Math.PI/6).toFixed(2)+"%");',
    '@end'
  ];

  export const sharedExamples = {
    minutes: { version: baseVersion, lines: minutes },
    area: { version: baseVersion, lines: area },
    bars: { version: chatVersion, lines: bars },
    visual: { version: baseVersion, lines: visual },
    pictures: { version: baseVersion, lines: pictures },
    schedule: { version: baseVersion, lines: schedule },
    prism: { version: programVersion, lines: prism },
    geometry: { version: sceneVersion, lines: geometry }
  } as const;
</script>

<script lang="ts">
  import { InteractiveRenderer } from '#lib';
  import { untrack } from 'svelte';
  let {
    paused,
    initial = 'minutes'
  }: {
    paused?: boolean;
    initial?: keyof typeof sharedExamples;
  } = $props();

  const preset = untrack(() => initial);
  const { version, lines } = sharedExamples[preset];
  const template = lines.join('\n');
  let source = $state(template);

  // 每轮只提供该示例允许使用的资源。
  const resources: UIResources = {};
  if (preset === 'pictures') resources.images = { dunes: '/dunes.svg', peaks: '/mountains.svg' };
  if (preset === 'schedule')
    resources.intervals = {
      free: [
        {
          id: 'tue',
          label: '周二',
          start: 840,
          end: 900,
          detail: '周二 14:00 一起评审设计稿，方便吗？'
        },
        {
          id: 'wed',
          label: '周三',
          start: 600,
          end: 660,
          detail: '周三 10:00 一起评审设计稿，方便吗？'
        },
        {
          id: 'thu',
          label: '周四',
          start: 960,
          end: 1020,
          detail: '周四 16:00 一起评审设计稿，方便吗？'
        }
      ]
    };
  let attempt = 0;
  function compile(text: string) {
    const answer = createInteractiveStream('example-' + ++attempt, resources, version);
    answer.push(text);
    answer.finish();
    return answer.runtime;
  }
  let runtime = $state.raw(compile(template));
</script>

<InteractiveRenderer {runtime} {paused} />
<details class="actions">
  <summary>编辑回答内容</summary>
  <textarea aria-label="回答内容" rows="8" bind:value={source} spellcheck="false"></textarea>
  <button type="button" onclick={() => (runtime = compile(source))}>更新预览</button>
</details>

<style>
  details {
    margin-top: 16px;
    font-size: 14px;
  }
  summary,
  button {
    cursor: pointer;
  }
  textarea {
    display: block;
    width: 100%;
    box-sizing: border-box;
    resize: vertical;
    font: 13px/1.6 monospace;
    color: inherit;
    background: transparent;
    border: 1px solid #8886;
    border-radius: 10px;
    padding: 12px;
    margin-block: 12px;
  }
  button {
    font: inherit;
    background: none;
    color: inherit;
    border: 1px solid #8886;
    border-radius: 20px;
    padding: 7px 14px;
  }
</style>
