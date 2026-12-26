import { createAnswerStream, type AnswerResources, type AnswerSlot } from '#lib/answer/index.js';

export const answerPrompts = {
  visual: '频率提高时，波形会怎么变？让我调一调。',
  pictures: '比较两张旅行手记的配图，哪张更适合写夜行？',
  schedule: '用示例空档给 Alex 预览邀请，我想先选个时间。'
} as const;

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
function slot(id: string, label: string, hour: number): AnswerSlot {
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

function compose(text: string): { source: string; resources?: AnswerResources } | undefined {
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

// Stand in for a model token stream. Only this adapter knows the local examples.
export function answerDemo(text: string, id: string) {
  const demo = compose(text);
  if (!demo) return;
  const stream = createAnswerStream(id, demo.resources);
  let offset = 0;
  return {
    runtime: stream.runtime,
    advance() {
      const next = demo.source.slice(offset, offset + 10);
      offset += next.length;
      stream.push(next);
      if (offset === demo.source.length) stream.finish();
      return stream.runtime.snapshot;
    }
  };
}
