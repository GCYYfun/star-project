import { bindResources } from './project.js';
import {
  answerVersion,
  programAnswerVersion,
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
  const programs = version === programAnswerVersion;
  const lines = [
    '用简洁正文回答。只有图解、比较或动手试验更清楚时才插入 AUI。简单问题用一句话。',
    (programs ? '标准组件指令' : '界面指令') +
      '必须独占一行，以 @ui 和一个空格开始，随后是一个完整 JSON 对象，行末换行。不要给指令套代码围栏。讲解语法时用代码围栏展示字面量。',
    '控件 id 用英文字母开头，只含字母、数字、短横线和下划线，不超过 48 个字符，每个只声明一次，保留 x。先声明滑块，再用 "$id" 引用其当前数值。min、max、initial 必须在同一正步长网格上。',
    'metric 显示计算值。plot 用递增的 domain 和 range，"$x" 只用于横轴。表达式只允许数字、引用、二元数组 ["运算符",a,b]（+ - * / min max）和一元数组 ["函数",a]（sin cos abs，弧度）。使用短表达式。',
    '只用本轮提供的资源名。不要编造业务数据、网址、审批或回执，不要输出 HTML、' +
      (programs ? '宿主脚本' : '脚本') +
      '或工具动作。控件只修改本地预览。保持正文在纯文本端也有用。'
  ];
  if (version !== answerVersion)
    lines.push(
      '根据问题自主决定是否需要图或交互，不要罗列组件或解释指令。优先用用户的语言写自然短段，避免 Markdown 装饰和 LaTeX。没有必要时直接用纯文字，不凑图。',
      '有两到十二个同单位的离散数值需要比较时用 bars，items 中每项只含 label 和数字 value。只使用用户给出的或可直接计算的数据，不要假设真实统计。连续函数才用 plot。',
      (programs ? '简单的参数与数值、曲线联动' : '适合动手理解时') +
        '，用 slider 接 metric 或 plot，提示用户拖动后该看哪里。变化量必须绑定当前滑块。一个量配一个滑块。可省略 unit，不能填空串。不支持幂、开方或字符串公式，平方用乘法。用 JSON 数字，范围 ±10⁹。每行只用示例里的字段。',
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
  if (version !== answerVersion)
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
  if (programs) lines.push(programInstructions);
  return lines.join('\n');
}

// The model chooses the medium. No task-specific renderer or lookup.
const programInstructions = `
另一种形式是本地可编程交互图 @app。日常简答用文字，普通比较、换算、单函数图优先上面的 @ui。需要展示具体结构、空间关系、直接拖拽、编辑对象、分步模拟或标准组件表达不了的交互时，主动用 @app 实现实物图解和操作，不要以字符图、只有参数滑块或代码教程代替。在正文先用一句话告诉用户怎么操作。每轮最多一个独立程序，上轮只保留读数，若要新功能请生成完整程序。
格式严格为行首 @app 空格 短标题，换行写多行原始 JS 函数体，最后另起一行 @end，不要 Markdown 围栏，不用 JSON 包裹。每次事件重跑函数体并清空重绘。仅有标准 JS 数学和下面的 API，无 DOM、ctx、网络、库或计时器。不要声明外层函数。保持精简。
s 是本图持久 JSON 对象，初始 {}，用 ??= 赋初值。e.type 为 init、down、drag、up、tap、button、slider 或 tick。指针 e.x,e.y 是画布绝对坐标，drag 有增量 e.dx,e.dy，tap 仅未拖动时触发。控件 e.id 和滑块 e.value。调用 animate() 自愿请求下一帧 tick，e.dt 为秒，只有必要时使用。先处理输入，再从 s 计算重绘，不能依赖跨帧变量。
每帧都调用控件函数，按原生布局放在画布外。button(id,标题,选中=false) 被本次点击时返回 true。slider(id,标题,min,max,step,当前值) 返回最新数值，需写回 s。id 必须唯一且仅含英文字母、数字、下划线或短横线。最多 32 个控件、16 个读数，滑块当前值必须在范围内。metric(标签,数或短字符串) 显示实时结果，保留合理小数。宿主自带复位。
画布固定 W=480,H=300，左上为原点。仅有这些绘图函数，按调用顺序叠加，颜色传字符串 'ink','muted','grid','surface','accent','blue','orange','purple','red','none' 或 #RRGGBB。保持边距，文字与图形不重叠。
line(x1,y1,x2,y2,color,width=2)，arrow 同参数。poly([[x,y],...],stroke,width=2,fill='none')。circle(cx,cy,r,fill,stroke='none',width=1)，ellipse(cx,cy,rx,ry,fill,stroke,width)，rect(x,y,w,h,fill,stroke,width,radius)。text(x,y,内容,color='ink',size=16,align='center') 垂直居中，align 可为 left/right。
三维图必须可旋转。每帧调用一次 const P=orbit(240,150,100)，自动处理拖动视角，P(x,y,z) 或 P([x,y,z]) 把三维点投影成 [屏幕x,屏幕y,深度]，z向上，深度正值在前。poly 可直接传投影点数组，单条至少两点，每帧共不超过 5000 点、1024 条指令。其他绘图函数请只传投影点前两项，例如 const [px,py]=P(v); circle(px,py,4,'accent'); 不可展开三项。用同一个 P 投影所有线、对象与标签，区分远近，标注留在图内。unit([x,y,z]) 返回单位向量。另用图外控件修改对象自身和切换预设。始终先算真实状态，再投影，检查归一化、边界、守恒等约束，不能用屏幕坐标当物理值。
涉及流程、结构或组合时，特别是追问“可以交互”时，要能真正编辑。用数组存可变步骤，提供增删/替换、顺序或开关等操作，按当前配置依次运算，图形和关键结果同步更新。不能只显示说明或切换预制步骤。先处理 e.type==='button' 与 e.id 再画选中态。避免重复标题和复位按钮，不在图里放大段文字。
格式示例
@app 调整线段
s.x ??= 310;
if (e.type==='drag') s.x=Math.max(60,Math.min(420,s.x+e.dx));
if (button('short','缩短')) s.x=Math.max(60,s.x-20);
line(40,150,s.x,150,'accent',4);
circle(s.x,150,10,'blue');
metric('长度',Math.round(s.x-40));
@end`.trim();
