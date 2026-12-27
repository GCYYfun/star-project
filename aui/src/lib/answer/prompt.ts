import { bindResources } from './project.js';
import {
  answerVersion,
  chatAnswerVersion,
  type AnswerVersion,
  type AnswerResources
} from './protocol.js';

/** Add this to the authoring agent's instructions only for a display-capable turn. */
export function createAnswerPrompt(
  resources: AnswerResources = {},
  version: AnswerVersion = answerVersion
): string {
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
  if (version === chatAnswerVersion)
    lines.push(
      '根据问题自主决定是否需要图或交互，不要罗列组件或解释指令。优先用用户的语言写自然短段，避免 Markdown 装饰和 LaTeX。没有必要时直接用纯文字，不凑图。',
      '有两到十二个同单位的离散数值需要比较时用 bars，items 中每项只含 label 和数字 value。只使用用户给出的或可直接计算的数据，不要假设真实统计。连续函数才用 plot。',
      '适合动手理解时，用 slider 接 metric 或 plot，提示用户拖动后该看哪里。变化量必须绑定当前滑块。一个量配一个滑块。可省略 unit，不能填空串。不支持幂、开方或字符串公式，平方用乘法。用 JSON 数字，范围 ±10⁹。每行只用示例里的字段。',
      '不要沿用示例中的主题和数值。先给简短结论，再按需选取示例中的一种或若干种形式。'
    );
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
  if (version === chatAnswerVersion)
    lines.push(
      '@ui {"type":"bars","label":"各组份数","unit":"份","items":[{"label":"甲组","value":24},{"label":"乙组","value":15}]}'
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
