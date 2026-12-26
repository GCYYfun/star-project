import { bindResources } from './project.js';
import type { AnswerResources } from './protocol.js';

/** Add this to the authoring agent's instructions only for a display-capable turn. */
export function createAnswerPrompt(resources: AnswerResources = {}): string {
  const { images, intervals } = bindResources(resources);
  const pictures = [...images.keys()];
  const schedules = [...intervals.keys()];
  const lines = [
    '用简洁正文回答。只有图解、比较或动手试验更清楚时才插入 AUI。简单问题用一句话。',
    '界面指令必须独占一行，以 @ui 和一个空格开始，随后是一个完整 JSON 对象，行末换行。不要给指令套代码围栏。讲解语法时用代码围栏展示字面量。',
    '控件 id 用英文字母开头，只含字母、数字、短横线和下划线，不超过 48 个字符，每个只声明一次，保留 x。先声明滑块，再用 "$id" 引用其当前数值。min、max、initial 必须在同一正步长网格上。',
    'metric 显示计算值。plot 用递增的 domain 和 range，"$x" 只用于横轴。表达式只允许数字、引用、二元数组 ["运算符",a,b]（+ - * / min max）和一元数组 ["函数",a]（sin cos abs，弧度）。使用短表达式。',
    '只用本轮提供的资源名。不要编造业务数据、网址、审批或回执，不要输出 HTML、脚本或工具动作。控件只修改本地预览。保持正文在纯文本端也有用。'
  ];
  if (pictures.length)
    lines.push('image 使用 dataRef 和有意义的 alt。本轮图片名 ' + JSON.stringify(pictures) + '。');
  if (schedules.length)
    lines.push(
      'intervals 按统一刻度比较时段，加 id 才能改选。detail 的 selection 引用先前时段 id，显示宿主草稿。本轮时段名 ' +
        JSON.stringify(schedules) +
        '。'
    );
  lines.push(
    '示例输出',
    '每多记录一小时，就会多出 60 分钟。',
    '@ui {"type":"slider","id":"hours","label":"时长","min":1,"max":8,"step":1,"initial":1,"unit":"小时"}',
    '@ui {"type":"metric","label":"换算结果","value":["*","$hours",60],"unit":"分钟"}',
    '下图展示各个时数占当前时长的比例。',
    '@ui {"type":"plot","label":"占当前时长的比例","domain":[0,8],"range":[0,8],"value":["/","$x","$hours"]}'
  );
  if (pictures.length)
    lines.push('@ui ' + JSON.stringify({ type: 'image', dataRef: pictures[0], alt: '示例配图' }));
  if (schedules.length)
    lines.push(
      '@ui ' +
        JSON.stringify({ type: 'intervals', dataRef: schedules[0], id: 'slot', label: '可选时段' }),
      '@ui {"type":"detail","selection":"slot","label":"所选时段的草稿"}'
    );
  return lines.join('\n');
}
