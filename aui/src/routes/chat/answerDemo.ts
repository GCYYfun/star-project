import { createInteractiveStream, type UIResources, type UISlot } from '#lib/interactive/index.js';
import { sharedExamples } from '../docs/examples/InteractiveRenderer.svelte';
import { scenes } from './scenes.js';

const wave = [
  '频率越高，同样的时间里，波峰就越密。试着调高频率，数一数两秒里有几个波峰。',
  '@ui {"type":"slider","id":"frequency","label":"频率","min":1,"max":6,"step":1,"initial":2,"unit":"Hz"}',
  '@ui {"type":"plot","label":"振幅随时间的变化 · 秒","domain":[0,2],"range":[-1,1],"value":["sin",["*",6.283185307179586,["*","$x","$frequency"]]]}',
  '@ui {"type":"metric","label":"两秒内的周期数","value":["*",2,"$frequency"],"unit":"个"}',
  '每个完整的起伏是一个周期。频率加倍，周期时长减半，波峰的高度保持不变。'
].join('\n');

const pictures = [
  '写夜行，我会选雪山。把两张图放在一起，更容易看出光线怎样改变故事的开头。',
  '@ui {"type":"image","dataRef":"dunes","alt":"夕阳下的沙丘"}',
  '橙色的沙丘把视线引向落日，适合写天黑前的最后一段路。',
  '@ui {"type":"image","dataRef":"peaks","alt":"月光下的雪山"}',
  '雪山上方的深蓝色天空留给标题。月亮小而亮，像远处一盏带路的灯。'
].join('\n');

const clock = (hour: number) => String(hour).padStart(2, '0') + ':00';
function slot(id: string, label: string, hour: number): UISlot {
  return {
    id,
    label,
    start: hour * 60,
    end: (hour + 1) * 60,
    detail:
      'Alex，你好！想约你在下周' +
      label +
      ' ' +
      clock(hour) +
      '–' +
      clock(hour + 1) +
      '（北京时间）一起评审设计稿。这个时间方便吗？'
  };
}

const available = [slot('tue', '周二', 14), slot('wed', '周三', 10), slot('thu', '周四', 16)];

function compose(text: string): { source: string; resources?: UIResources } | undefined {
  if (/波形|调节频率|声波图解/.test(text)) return { source: wave };
  if (/比较.*(配图|插画)|对比.*配图/.test(text))
    return { source: pictures, resources: { images: { dunes: '/dunes.svg', peaks: '/mountains.svg' } } };
  if (/最早.*(有空|空档)/.test(text)) {
    const first = available[0];
    return {
      source:
        '示例中最早的空档是下周' +
        first.label +
        ' ' +
        clock(first.start / 60) +
        '–' +
        clock(first.end / 60) +
        '（北京时间）。'
    };
  }
  const selectable = /预览邀请|邀请草稿/.test(text);
  if (!selectable && !/比较.*空档|哪几天有空/.test(text)) return;
  const intro = selectable
    ? '选一个时段，下面的邀请草稿会跟着更新。这里只预览，不会发送。'
    : '示例里有三段共同空档。周二和周四在下午，周三在上午。';
  const source = [
    intro,
    '@ui ' +
      JSON.stringify({
        type: 'intervals',
        label: '下周共同空档 · 北京时间',
        dataRef: 'available',
        id: selectable ? 'slot' : undefined
      })
  ];
  if (selectable) source.push('@ui {"type":"detail","selection":"slot","label":"邀请草稿"}');
  return { source: source.join('\n'), resources: { intervals: { available } } };
}

function* chunks(text: string, size: number) {
  for (let start = 0; start < text.length; start += size) yield text.slice(start, start + size);
}

const geometryNotes = [
  '先看长方体。宽度加倍时，另外两条边的长度不变，所以长方体的体积加倍。',
  '再放入椭球。它的三条半轴分别是对应边长的一半，宽度加倍时，椭球的体积也加倍。'
];

// Feed program fragments to the same compiler as a model stream. Only @show
// and @end can expose a drawing. A complete @say line adds prose in between.
function* programDeltas(example: 'prism' | 'geometry') {
  const [intro, ...lines] = sharedExamples[example].lines;
  yield* chunks(intro + '\n', 2);
  let code = '';
  let stage = 0;
  for (const line of lines) {
    code += line + '\n';
    if (!line.startsWith('@show')) continue;
    yield* chunks(code, 36);
    code = '';
    const note = geometryNotes[stage++];
    if (note) for (const text of chunks(note, 2)) yield '@say ' + text + '\n';
  }
  yield* chunks(code, 36);
  const explanation =
    example === 'prism'
      ? '每增加一条底边，棱柱就多出 3 条棱。试着把五棱柱调成六棱柱，棱数从 15 变成 18。上下两个底面各多出一条棱，连接它们的侧棱也多出一条。'
      : '\n两个体积相除，宽度就约掉了。比值始终是 π/6，约为 52.36%。';
  yield* chunks(explanation, 2);
}

const prompts = [
  ['geometry', /分段几何|内切椭球/],
  ['prism', /棱柱/],
  ['minutes', /时长换算/],
  ['area', /正方形.*面积/],
  ['bars', /条形比较/]
] as const;
function localAnswer(text: string) {
  const preset = prompts.find(([id, alias]) => text === scenes[id].prompt || alias.test(text))?.[0];
  if (preset) {
    const { version, lines } = sharedExamples[preset];
    const deltas =
      preset === 'geometry' || preset === 'prism' ? programDeltas(preset) : chunks(lines.join('\n'), 10);
    return { deltas, version, resources: undefined };
  }
  const demo = compose(text);
  if (demo) return { deltas: chunks(demo.source, 10), version: undefined, resources: demo.resources };
}

// Only this adapter knows the local examples. A retry gets a new iterator and runtime.
export function answerDemo(text: string, id: string) {
  const demo = localAnswer(text);
  if (!demo) return;
  const stream = createInteractiveStream(id, demo.resources, demo.version);
  let next = demo.deltas.next();
  return {
    runtime: stream.runtime,
    advance() {
      if (!next.done) {
        stream.push(next.value);
        next = demo.deltas.next();
        if (next.done) stream.finish();
      }
      return stream.runtime.snapshot;
    }
  };
}
