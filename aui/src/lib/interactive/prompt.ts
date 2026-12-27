import { bindResources } from './resources.js';
import {
  baseVersion,
  chatVersion,
  type ChatUIVersion,
  programVersion,
  sceneVersion,
  type UIVersion,
  type UIResources
} from './protocol/wire.js';

/** Add this to the authoring agent's instructions only for a display-capable turn. */
export function createInteractivePrompt(
  resources: UIResources = {},
  version: UIVersion = baseVersion
): string {
  const { images, intervals } = bindResources(resources);
  const pictures = [...images.keys()];
  const schedules = [...intervals.keys()];
  const progressive = version === sceneVersion;
  const programs = progressive || version === programVersion;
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
  if (version !== baseVersion)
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
  if (version !== baseVersion)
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
  if (programs)
    lines.push(programInstructions(progressive), progressive ? sceneInstructions : programExample);
  return lines.join('\n');
}

// The model chooses the medium. No task-specific renderer or lookup.
const programInstructions = (progressive: boolean) =>
  `
另一种形式是本地可编程交互图 @app。日常简答用文字，普通比较、换算、单函数图优先上面的 @ui。需要展示具体结构、空间关系、直接拖拽、编辑对象、分步模拟或标准组件表达不了的交互时，主动用 @app 实现实物图解和操作，不要以字符图、只有参数滑块或代码教程代替。在正文先用一句话告诉用户怎么操作。每轮最多一个独立程序，上轮只保留读数，若要新功能请生成完整程序。
格式严格为行首 @app 空格 短标题，换行写多行原始 JS 函数体，最后另起一行 @end，不要 Markdown 围栏，不用 JSON 包裹。每次事件重跑函数体并清空重绘。仅有标准 JS 数学和下面的 API，无 DOM、ctx、网络、库或计时器。不要声明外层函数。保持精简。
s 是本图持久 JSON 对象，初始 {}，用 ??= 赋初值。e.type 为 init、down、drag、up、tap、button、slider 或 tick。指针 e.x,e.y 是画布绝对坐标，drag 有增量 e.dx,e.dy，tap 仅未拖动时触发。控件 e.id 和滑块 e.value。调用 animate() 自愿请求下一帧 tick，e.dt 为秒，只有必要时使用。先处理输入，再从 s 计算重绘，不能依赖跨帧变量。
每帧都调用控件函数，按原生布局放在画布外。button(id,标题,选中=false) 被本次点击时返回 true。slider(id,标题,min,max,step,当前值) 返回最新数值，需写回 s。id 必须唯一且仅含英文字母、数字、下划线或短横线。最多 32 个控件、16 个读数，滑块当前值必须在范围内。metric(标签,数或短字符串) 显示实时结果，保留合理小数。宿主自带复位。
画布固定 W=480,H=300，左上为原点。仅有这些绘图函数，按调用顺序叠加，颜色传字符串 'ink','muted','grid','surface','accent','blue','orange','purple','red','none' 或 #RRGGBB。保持边距，文字与图形不重叠。
line(x1,y1,x2,y2,color,width=2)，arrow 同参数。poly([[x,y],...],stroke,width=2,fill='none')。circle(cx,cy,r,fill,stroke='none',width=1)，ellipse(cx,cy,rx,ry,fill,stroke,width)，rect(x,y,w,h,fill,stroke,width,radius)。text(x,y,内容,color='ink',size=16,align='center') 垂直居中，align 可为 left/right。
三维图必须可旋转。每帧调用一次 const P=orbit(240,150,100)，自动处理拖动视角，P(x,y,z) 或 P([x,y,z]) 把三维点投影成 [屏幕x,屏幕y,深度]，z向上，深度正值在前。poly 可直接传投影点数组，单条至少两点，每帧共不超过 5000 点、1024 条指令。其他绘图函数请只传投影点前两项，例如 const [px,py]=P(v); circle(px,py,4,'accent'); 不可展开三项。用同一个 P 投影所有线、对象与标签，区分远近，标注留在图内。unit([x,y,z]) 返回单位向量。另用图外控件修改对象自身和切换预设。始终先算真实状态，再投影，检查归一化、边界、守恒等约束，不能用屏幕坐标当物理值。
涉及流程、结构或组合时，特别是追问“可以交互”时，要能真正编辑。${progressive ? '使用下面的 sequence 操作集合来增删有序步骤' : '用数组存可变步骤，提供增删/替换、顺序或开关等操作'}，按当前配置依次运算，图形和关键结果同步更新。不能只显示说明或切换预制步骤。${progressive ? '按钮处理只写 if(button(...)) 这一种，勿再通过 e.id 或 e.type 处理按钮，否则一次点击会重复触发。可以在后段加按钮，状态改变后宿主会自动重绘前面各段。列表长度要有界，图中各项需自适应画布宽度。' : "先处理 e.type==='button' 与 e.id 再画选中态。"}避免重复标题和复位按钮，不在图里放大段文字。
`.trim();

const programExample = `格式示例
@app 调整线段
s.x ??= 310;
if (e.type==='drag') s.x=Math.max(60,Math.min(420,s.x+e.dx));
if (button('short','缩短')) s.x=Math.max(60,s.x-20);
line(40,150,s.x,150,'accent',4);
circle(s.x,150,10,'blue');
metric('长度',Math.round(s.x-40));
@end`.trim();

const sceneInstructions = `
三维几何优先直接调用 P 的绘制方法，不要手算投影或用平面图代替。第一段先 const P=orbit(); 随即绘制主体并 @show。三维物体直接用 P.ellipsoid(半轴数组=[1,1,1],中心数组=[0,0,0],轮廓色='muted') 画带网格的球体或椭球，或 P.box(边长数组=[1,1,1],中心数组=[0,0,0],颜色='muted') 画长方体。P.axes(长度=1.12,标签数组=['x','y','z']) 绘制旋转坐标架。P.ring(法向量数组=[0,0,1],半径=1,颜色='grid',线宽=1,中心数组=[0,0,0]) 绘制任意空间圆环。P.vector(向量数组,颜色='accent',线宽=3) 从原点画箭头。立体物体必须画出完整外轮廓和稀疏网格，优先用上面的几何体方法，再叠加坐标和向量。多个选择用单独按钮，传选中态。给主要结果保留醒目颜色，深色和浅色主题均需清楚。
输出 @app 时边解释边画。用户在你写下一段时就能操作上一段。必须尽早交付第一笔，用 2 至 5 次独占行的 @show 短讲解 分段（最多 7 次），最后用 @end 收尾。每次写 @show 前，累计代码必须能独立运行并显示真实图形。首个 @show 必须在前 100 个字符内，先画结构基准线、初始对象或空间坐标，暂缓数组、循环和计算。第二段就让用户操作。随后尽早提供核心操作，再补结构、注记、计算和读数，每个阶段有可见增量。每句讲解用十几字告诉用户此刻能观察什么或如何动手，避免描述生成进度。不要把讲解写进 JS 代码或画布。
各段是同一个 JS 函数体的连续部分，共享变量，不能重复声明、重复画已有内容或引用后面才定义的变量。@show 前必须闭合括号和语句。新增一段时用 e.type==='render' 和用户当前状态重绘，不能重置状态，初始化用 ??=，只在对应输入事件上修改。保留已有控件 id 与布局，先给每个控件可工作的行为，再加细节。避免堆叠文字，利用图外 metric 精简展示，浮点结果限合理小数。
流程、节点序列或链式运算直接用 flow(短标签数组,y=104,选中下标=-1,颜色='blue') 自动排出水平节点与连线，不用自己计算框和箭头。每帧在用户操作后重画一次，最多 12 个节点，含首尾。分数比例用 meter(短标签,0到1的比例,颜色='accent') 在画布外显示带数值的横条，成对比例分别调用，例如 meter('占比',p,'blue')。meter 也记录读数，不重复调用 metric。每次 @show 时画面必须可用，新按钮在本段就能触发可见变化，例如同时绘出更新后的序列、选中态或一个即时读数，不要等后段才有反馈。
增删步骤、编辑一组连续操作时用 sequence(id,初值,变换函数表,预置步骤名数组=[])，返回 {steps,value}。每个变换都是接收当前值返回新值的函数。自动生成对应的添加、删除末项、清空按钮，最多八步。只持久化顺序，按 steps 从左到右作用于初值，value 就是结果。勿重复生成按钮或手动处理点击。
每组操作只写一次 sequence 和一次 flow，在同一段直接用 value 显示所需读数，然后才 @show。后段直接用前段变量，不重新声明 steps、value 或重写变换表。flow 已含首尾和连线，给它独留一条横带。其他图形另占一行。聚焦本轮的操作和观测量，别把上轮的图也叠上去。
模拟或多步运算直接按定义计算，选最简单的精确表示。用户没指定操作全集时，给两三种有代表性且能验证的操作即可。每种变换与初值结构一致，用解构同时更新所有分量，保留正负号和复数等影响后续步骤的信息，最后才求模或取整。逐一检查变换对各个基向量的作用，再验证组合、逆操作和边界情况。比例直接交给 meter。
分步运算示例
@app 分配总量
line(40,200,440,200,'grid',8);
@show 横线代表总量一百份
const {steps,value}=sequence('mix',[60,40],{'甲减半':([a,b])=>[a/2,b+a/2],'交换':([a,b])=>[b,a]});
flow(['开始',...steps,'结束'],95);
const [a,b]=value;
meter('甲',a/100,'blue');
meter('乙',b/100,'orange');
@show 试试先交换再分配，比较两边占比
circle(40+4*a,200,9,'blue');
@end
拖动示例
@app 移动端点
s.x ??= 310;
if (e.type==='drag') s.x=Math.max(60,Math.min(420,s.x+e.dx));
line(40,150,s.x,150,'blue',4);
circle(s.x,150,10,'blue');
@show 左右拖动端点，观察线段长度
if (button('short','缩短')) s.x=Math.max(60,s.x-20);
if (button('long','加长')) s.x=Math.min(420,s.x+20);
@show 每按一次，长度变化二十个单位
metric('长度',Math.round(s.x-40));
@end`.trim();

export type ChatContext = { resources?: UIResources; instructions?: string };

/** Shared by the Agent and hosts preparing a thread with fixed public instructions. */
export function createChatInstructions(
  context: ChatContext = {},
  version: ChatUIVersion = chatVersion
): string {
  return [context.instructions, createInteractivePrompt(context.resources, version)]
    .filter(Boolean)
    .join('\n');
}
