import { avatarSeriesLabels, families } from '../catalog.js';
import { familyHref, type DocName, type Doc } from './registry.js';
import { scenes } from '../chat/scenes.js';
import type { InteractivePreset, loadingVariants } from './interactive/catalog.js';
import api from './api.generated.json';

type API = typeof api;
type Name<K> = K extends `${infer Field}?` ? Field : K;
type Notes = { [C in DocName]: { [F in keyof API[C] as Name<F>]: string } };

const audio = {
  level: '输入振幅',
  stream: '宿主提供并负责释放的音频流',
  analyser: '复用宿主的音频分析节点',
  sensitivity: '输入音量的增益',
  threshold: '触发响应的音量阈值',
  attack: '音量升高时的响应参数',
  release: '音量降低时的衰减参数',
  idle: '无输入时的基础振幅',
  calm: '静音时的运动幅度',
  voiceSpeed: '声音驱动的运动速度',
  emotionColors: '覆盖各情绪对应的颜色',
  saturation: '饱和度倍率',
  accent: '自定义强调色',
  gradientAngle: '渐变角度',
  gradientSpin: '渐变旋转速度',
  directionMove: '跟随方向移动的幅度',
  directionPull: '朝声源牵引的强度',
  directionDeform: '方向变化产生的形变',
  directionSquash: '方向变化时的压缩量',
  directionLens: '透镜形变强度',
  directionStretch: '朝声源方向的拉伸量',
  directionSplit: '方向变化时的分离量',
  directionBlur: '方向移动时的模糊程度',
  directionBounce: '跟随方向后回弹的幅度',
  directionMargin: '移动范围的边距',
  directionBounds: '限定移动范围的元素',
  hoverBend: '悬停弯曲开关或强度',
  neutral: '渐变起点的中性色占比',
  colorBrightness: '渐变亮度倍率',
  colorHue: '色相偏转角度',
  gradientStart: '渐变起点',
  gradientWidth: '渐变过渡宽度',
  theme: '跟随宿主主题或指定深浅配色',
  speed: '动画速度倍率',
  paused: '暂停持续动效',
  color: '自定义绘制颜色',
  dots: '粒子密度倍率',
  dotSize: '单个粒子的尺寸',
  opts: '覆盖当前模式的绘制参数',
  onLevel: '返回当前振幅',
  style: '根元素的内联样式'
};
const playback = {
  paused: '暂停演示时钟，可双向绑定',
  onPlayback: '用户在演示中切换暂停或播放时触发',
  class: '追加到根元素的样式类',
  style: '根元素的内联样式'
};

// The package declares names, optionality and types. Authors supply only the usage notes.
const notes = {
  ChatComposer: {
    value: '通过 bind:value 同步草稿。高度随内容和可用宽度变化，发送后由应用清空',
    reasoning: '下一轮思考程度，支持 bind:reasoning，默认 standard',
    placeholder: '空草稿提示文字',
    paused: '暂停光带与图标动画。布局和进度值直接更新，上传仍可继续',
    busy: '等待回复或等待操作结果时锁定发送',
    onStop: '等待中请求停止。省略后显示不可中断的等待状态',
    files:
      '用 bind:files 绑定 File[] 开启多选、拖入和粘贴。初始值为 []，按加入顺序展示，允许同名文件。点击卡片可在本地预览，图片按当前列表成组浏览。宿主负责上传和清空',
    uploads:
      '可选的上传控制器。用 createAttachmentUploads(() => files, upload) 创建。逐项显示状态，保留的文件全部完成后才能发送。省略时可直接发送本地文件',
    onSend: '依次提供原文、思考程度和本轮文件列表快照。可单独发送附件。无内容时不可触发',
    onDictate: '显示听写图标并向应用请求开始听写',
    onVoice: '草稿为空时用语音对话代替发送',
    onAttach:
      '自定义加号菜单，参数为触发按钮。绑定 files 后可从菜单调用组件实例的 chooseFiles() 打开多选框',
    attachment: '自定义预览插槽，传入即允许发送。内容不计入 files，移除后传 undefined',
    panel: '用听写、语音或录音面板临时替换文字输入，保留草稿',
    stream: '应用提供的音频流，仅用于输入光带，生命周期由应用管理',
    notice: '在草稿上方呈现附件错误等提示'
  },
  SourceList: {
    compact: '折叠时在答案下方并排显示来源标题，展开显示摘要',
    items: '按引用次序提供标题、摘要和链接。支持 HTTP(S) 或相对路径。',
    label: '列表的无障碍名称',
    limit: '默认显示的条数，最少一条，默认三条',
    expanded: '是否显示全部，可双向绑定',
    paused: '关闭条目的错峰入场'
  },
  CodeResult: {
    code: '按原样展示的代码文本，不解析 HTML',
    label: '语言、文件名或标题',
    wrap: '是否自动换行，可双向绑定',
    diff: '用行首加减号区分统一差异文本中的增删行，显示数量，不负责计算补丁',
    lineNumbers: '在行首显示行号，不写入代码文本'
  },
  AgentActivity: {
    phase: '思考、检索、等待、执行、生成、完成、失败或取消',
    label: '提供给用户和屏幕阅读器的简短提示',
    progress: '有明确工作量时传入 0 到 1 的比例',
    actions: '按阶段放置宿主按钮',
    children: '正文独立更新，避免重复朗读',
    paused: '暂停动画，仍能使用所有操作',
    theme: '跟随宿主主题或指定深浅配色'
  },
  ToolCall: {
    name: '面向用户的操作名称',
    status: 'pending、running、success、error、denied 或 cancelled',
    input: '允许展示的参数摘要，按纯文本呈现',
    output: '成功后展示的结果',
    error: '失败原因，失败时可见',
    open: '通过 bind:open 同步详情展开状态',
    onRetry: '失败时点击重试触发，由宿主安排新请求',
    retryLabel: '替换重试按钮的文字',
    children: '成功后可插入链接或自定义结果',
    statusLabel: '替换默认状态文本',
    paused: '暂停运行指示与展开动画'
  },
  PermissionRequest: {
    title: '请求执行的具体动作',
    scope: '说明对象、范围、期限和影响',
    status: 'pending、approved、denied 或 cancelled，默认 pending',
    onDecision: '点击时传入 allow 或 deny，等待宿主更新状态',
    disabled: '等待提交时禁止再次选择',
    allowLabel: '自定义确认操作的文字',
    denyLabel: '自定义拒绝操作的文字',
    statusLabel: '替换确认、拒绝或取消后的状态文字',
    secondary: '在操作区起始位置放置次要操作，例如修改时间',
    children: '附加资源列表或变更预览'
  },
  InteractiveRenderer: {
    runtime: '本轮的 InteractiveRuntime 实例，换轮时替换实例',
    paused: '暂停文字、入场和程序动效，保留手动操作',
    textOptions: '传给正文的 StreamingMessage 配置，默认使用 fade。正文、状态和暂停由渲染器管理',
    onInput: '滑块或时段的值有效改变后通知宿主，携带 answerId、revision、id、value。重放时不触发',
    renderItem: '接收只读展示项和默认渲染片段。可按 item.type 替换部分视图，其他项调用默认片段'
  },
  InteractiveLoading: {
    variant: 'region 让流光贴合内容边界（默认）。inline 适用于局部模块加载',
    status: 'loading、complete、stopped 或 error。仅从 loading 进入 complete 时向外扩散一次',
    heading: '区域标题，跟随内容显示',
    children: '区域中已可用的内容。尺寸改变时轮廓自动跟随，控件始终可操作',
    actions: '标题右侧的操作，如放大或重置',
    label: '覆盖当前状态的文字，供用户和屏幕阅读器识别',
    paused: '暂停流光并关闭完成光圈。省略时跟随系统减少动态偏好',
    speed: '动效速度倍率，默认 1。设为 0 时静止，不影响内容到达时间'
  },
  StreamingMessage: {
    text: '已经收到的全部文本，保留换行和空格',
    effect: 'typewriter（默认）、fade、scale、rise 或 wave。切换后仅影响后续文字',
    status: 'streaming、complete、stopped 或 error',
    speed: '新文字的动效倍速，范围 0.5 到 2，默认 1。不会推迟外部输入。',
    paused: '关闭入场动画，文字仍会更新',
    statusLabel: '自定义状态提示，可用于朗读或错误说明'
  },
  TaskPlan: {
    task: '任务标题、步骤、当前索引和状态。可带 tools 数组，展开后逐项查看',
    open: '通过 bind:open 控制步骤列表',
    onPause: '请求暂停正在执行的任务',
    onResume: '请求继续已暂停的任务',
    paused: '暂停工作粒子和展开动画'
  },
  ChoiceRequest: {
    description: '选项共用的上下文，例如日期和时区',
    choice: '请求标识、问题和选项列表',
    onChoose: '通知宿主核对当前请求',
    disabled: '禁用整个请求，各选项也可单独禁用'
  },
  ActionRequest: {
    state: 'waiting_approval 和 submitted 携带 action，resolved 携带对应的 receipt',
    allowLabel: '明确动作，例如「确认发送」',
    denyLabel: '拒绝动作的名称',
    editLabel: '调整参数的入口名称',
    onEdit: '带原动作标识请求修改。修改后应分配新标识',
    onDecision: '仅待确认时报告操作标识与 allow 或 deny。省略时禁用审批',
    checking: '核对期间防止重复点击',
    onCheck: '结果未知时查询原操作，请勿重新提交',
    children: '待确认时附加的预览，如 CodeResult 文件差异',
    paused: '暂停提交中的等待动效'
  },
  XingLingAvatar: {
    tone: 'mint（默认）、sky、iris、rose、apricot。可从 xingLingTones 读取色值与名称',
    motif: 'plain（默认）、halo、quantum、entangled、superposition。名称见 xingLingMotifs',
    size: '头像尺寸，默认 128 像素。配饰向外延伸，请预留边距',
    state:
      '基础姿态为 default、working 和 sleeping。任务阶段为 thinking、tool、waiting、streaming，语音另有 listening 和 speaking',
    speed: '动作与配饰的倍速，默认 1，设为 0 时静止',
    paused: '同时暂停表情、动作与配饰',
    interactive: '允许指针跟随与点击跳跃，默认开启',
    label: '供读屏软件使用的形象名称'
  },
  XingLingPicker: {
    tone: 'bind:tone 同步色调',
    motif: 'bind:motif 同步配饰',
    detailed: '显示状态、尺寸和速度设置，默认关闭',
    state: 'bind:state 同步基础姿态和 Agent 阶段，绑定变量使用 XingLingState',
    size: 'bind:size 同步头像尺寸，可选 32、64、96 或 144 像素',
    speed: 'bind:speed 同步动作速度，0.15 至 2.5 倍'
  },
  ThinkingLevel: {
    value: 'bind:value 选择 quick、standard（默认）或 deep',
    disabled: '禁用选择'
  },
  Dictation: {
    status: 'ready、listening、review 或 error',
    text: '临时或待确认的听写结果',
    message: '自定义提示或失败原因',
    simulated: '标记示例',
    onListen: '请求开始识别。省略时隐藏入口',
    onSample: '可选的无麦克风演示',
    onFinish: '结束采集并等待最终结果',
    onConfirm: '仅在确认后写入草稿',
    onCancel: '放弃听写，宿主清理识别会话',
    paused: '暂停波形'
  },
  VoiceMode: {
    status: 'ready、listening、thinking、speaking 或 error',
    text: '本次用户发言',
    reply: '助手回复',
    message: '提示或错误说明',
    simulated: '标记示例',
    onListen: '请求开始一轮识别',
    onSample: '可选的无麦克风演示',
    onInterrupt: '打断当前识别或播报',
    onEnd: '退出并清理语音会话',
    tone: '个人形象色调',
    motif: '个人形象配饰',
    paused: '暂停形象动作'
  },
  BotAvatar: {
    type: '外形，例如 clover、flower、ghost',
    state: 'default、working 或 sleeping',
    size: '显示尺寸',
    path: '自定义 100 × 100 SVG 轮廓，xingLingBot 使用圆润四瓣形',
    ink: '眼睛和嘴的颜色',
    shading: 'glass 使用透亮边缘和柔和投影，也可用 plastic 或 fabric',
    seed: '让不同实例的动作节奏可重现',
    face: '面部样式',
    color: '自定义绘制颜色',
    brightness: '亮度倍率',
    saturation: '饱和度倍率',
    speed: '动画速度倍率',
    paused: '暂停持续动效',
    hat: '头饰样式',
    glasses: '眼镜样式',
    headphones: '显示耳机',
    bowTie: '显示领结',
    accessoryColor: '配饰颜色',
    shadow: '阴影强度',
    highlight: '高光强度',
    depth: '表面深度',
    roundness: '边缘圆润程度',
    furLength: '绒毛长度',
    furDensity: '绒毛密度',
    furFuzz: '绒毛的蓬松程度',
    furClumps: '绒毛成束程度',
    furCurl: '绒毛卷曲程度',
    furGravity: '绒毛下垂程度',
    light: '主光强度',
    rim: '轮廓光强度',
    backLight: '背光强度',
    lightFront: '正面光照',
    shine: '镜面高光强度',
    sheen: '表面光泽',
    backSoftness: '背光柔和程度',
    spread: '扩散范围',
    pose: '指定偏航、俯仰和翻滚角度',
    interactive: '响应指针移动与点击',
    theme: '跟随宿主主题或指定深浅配色',
    turn: '转身幅度',
    whirl: '旋转效果强度',
    whirlSize: '旋转轨迹尺寸',
    whirlWidth: '旋转轨迹宽度',
    whirlLength: '旋转轨迹长度',
    whirlTilt: '旋转轨迹倾角',
    jumpHeight: '跳跃高度',
    jumpTime: '跳跃时长',
    jumpStretch: '起跳时的拉伸程度',
    jumpSquash: '起跳时的压缩程度',
    jumpSquashTime: '蓄力时长',
    jumpSquashEase: '蓄力阶段的缓动曲线',
    jumpGroundTime: '触地阶段的时长',
    jumpGroundEase: '触地阶段的缓动曲线',
    jumpRiseTime: '上升阶段的时长',
    jumpRiseEase: '上升阶段的缓动曲线',
    jumpClickSquashTime: '点击后起跳前的压缩时长',
    jumpSpin: '跳跃时的旋转幅度',
    jumpLean: '跳跃时的倾斜程度',
    jumpEvery: '自动跳跃间隔，设为 0 可关闭',
    jumpLand: '落地反馈强度',
    class: '追加到根元素的样式类',
    style: '根元素的内联样式'
  },
  BotAvatarDemo: {
    variant: '头像组合、助手列表或对话',
    seeds: '为每个位置设置种子',
    paused: '冻结演示时钟'
  },
  ThinkingOrb: {
    state: '例如 searching、solving、composing',
    size: '每个尺寸有相应的粒子预设',
    dots: '粒子密度倍率',
    gravity: '启用指针引力',
    speed: '控制运动速度',
    theme: '跟随宿主主题或指定深浅配色',
    paused: '暂停持续动效',
    color: '自定义绘制颜色',
    dotSize: '单个粒子的尺寸',
    opts: '覆盖当前模式的绘制参数',
    frame: '自定义逐帧绘制函数',
    style: '根元素的内联样式'
  },
  ThinkingOrbLabel: {
    state: '驱动粒子状态和默认提示',
    label: '替换预设提示',
    compact: '使用紧凑的标签尺寸',
    paused: '同步暂停粒子与扫光',
    speed: '动画速度倍率',
    color: '自定义绘制颜色',
    gravity: '启用或配置指针引力',
    dots: '粒子密度倍率',
    dotSize: '单个粒子的尺寸'
  },
  VoiceBeam: {
    level: '输入 0 到 1 的音量',
    stream: '宿主持有并负责关闭的音轨',
    processing: '在处理阶段显示扫动',
    look: '柔光或像素风格',
    children: '光带依附的宿主内容',
    type: '光带的布局类型',
    pixelSize: '像素块尺寸',
    pixelGlow: '像素块发光强度',
    pixelDust: '像素微粒密度',
    pixelDome: '像素分布的弧度',
    pixelMagnet: '像素吸附强度',
    pixelExitTarget: '退出动画中像素汇聚的目标元素',
    dotSize: '点阵单元的尺寸',
    dotGap: '圆点间距',
    dotShape: '点阵形状',
    lineWidth: '线条宽度',
    lineGap: '线条间距',
    linePattern: '线条排列方式',
    seeThrough: '允许透出底层内容',
    texture: '表面纹理强度',
    gravity: '光带对指针的吸引强度',
    surfaceHeight: '表面高度',
    surfaceCurve: '表面弯曲程度',
    surfaceTail: '尾部长度',
    surfaceTailPosition: '尾部位置',
    surfaceTailCurve: '尾部曲率',
    surfaceFade: '表面边缘的淡出程度',
    scale: '缩放倍率',
    sensitivity: '输入音量的增益',
    threshold: '触发响应的音量阈值',
    attack: '音量升高时的响应参数',
    release: '音量降低时的衰减参数',
    idle: '无输入时的基础振幅',
    breatheDuration: '呼吸动画的周期',
    reach: '光带的延伸距离',
    spread: '扩散范围',
    bands: '启用分层色带',
    flow: '光带流动幅度',
    motion: '自定义运动参数或实时取值函数',
    colorVariant: '配色预设',
    colors: '自定义颜色序列',
    tint: '叠加色调',
    tintAmount: '色调混合比例',
    bandColors: '分别设置各条色带的颜色',
    theme: '跟随宿主主题或指定深浅配色',
    staticColors: '保持颜色不随时间变化',
    hueRange: '色相变化范围',
    hueDuration: '色相变化周期',
    active: '切换显示与退出状态',
    paused: '暂停持续动效',
    borderRadius: '外轮廓的圆角半径',
    brightness: '亮度倍率',
    saturation: '饱和度倍率',
    glowSize: '发光范围',
    strokeOpacity: '描边不透明度',
    innerOpacity: '内层不透明度',
    bloomOpacity: '泛光不透明度',
    bend: '弯曲效果',
    bandStrength: '色带强度',
    bandWidth: '色带宽度',
    bandPosition: '色带位置',
    bandCurve: '色带曲率',
    bandSpread: '色带扩散范围',
    bandSkew: '色带偏斜程度',
    bandOffset: '色带偏移量',
    bandTail: '色带尾部长度',
    bandTailPosition: '色带尾部位置',
    bandTailCurve: '色带尾部曲率',
    bandTailOverflow: '色带尾部的溢出范围',
    bandAberration: '色带的色散程度',
    distortion: '扭曲幅度',
    distortionDetail: '扭曲细节',
    glowWidth: '发光区域的宽度',
    glowHeight: '发光区域的高度',
    lobeSpacing: '相邻波峰的间距',
    rangeWidth: '横向活动范围',
    rangeHeight: '纵向活动范围',
    softness: '边缘柔和程度',
    coreSize: '光芯尺寸',
    coreLight: '光芯亮度',
    coreLightWidth: '光芯高亮区域宽度',
    coreLightHeight: '光芯高亮区域高度',
    strokeScale: '描边缩放倍率',
    innerScale: '内层缩放倍率',
    innerHeight: '内层高度',
    bloomScale: '泛光缩放倍率',
    bloomHeight: '泛光高度',
    strength: '效果强度',
    class: '追加到根元素的样式类',
    style: '根元素的内联样式',
    css: '为当前实例补充的 CSS 规则',
    onLevel: '返回当前振幅',
    onActivate: '进入动画完成时触发',
    onDeactivate: '退出动画完成时触发'
  },
  VoiceBeamDemo: {
    type: '聊天输入框、计时胶囊或手机文本',
    level: '模拟振幅倍率',
    offset: '模拟语音的起始偏移，单位为秒',
    paused: '暂停示例播放',
    look: '绘制风格，扩展效果由宿主提供',
    colorVariant: '配色预设',
    strength: '效果强度',
    theme: '跟随宿主主题或指定深浅配色',
    stream: '宿主提供并负责释放的音频流',
    processing: '显示处理中状态',
    onLevel: '返回当前振幅'
  },
  VoiceRing: {
    ...audio,
    type: '彩色或单色',
    state: 'idle、listening、processing 或 speaking',
    direction: '声源方向，左侧为 −1，右侧为 1',
    emotion: '由宿主提供的情绪标签',
    size: '绘制尺寸'
  },
  VoiceOrb: {
    ...audio,
    type: '轨道、信号、像素等几何',
    state: '聆听、处理、说话或空闲',
    size: '显示边长',
    emotion: '为当前情绪选用色调',
    direction: '声源方向或实时取值函数',
    frame: '自定义逐帧绘制函数'
  },
  VoiceRingDemo: {
    level: '模拟声音的强度',
    stream: '改用宿主提供的音频输入',
    paused: '暂停所有实例'
  },
  Liquid: {
    fill: '共享轮廓的填充色',
    blur: '模糊半径',
    contrast: '控制轮廓边缘的对比度',
    shadow: '共享的 CSS 阴影描述',
    children: '放置 LiquidItem 子项',
    element: '通过 bind:element 获取容器节点',
    filterPadding: '扩展滤镜的绘制边界',
    waviness: '轮廓起伏幅度',
    wavinessFreq: '轮廓起伏频率',
    paused: '暂停持续动效',
    filter: '自定义 SVG 滤镜片段'
  },
  LiquidItem: {
    effect: 'morph、move、bend 或 melt',
    x: '水平目标位移',
    y: '垂直目标位移',
    transition: '弹簧预设或时长与缓动函数',
    delay: '开始前的等待时间，单位为毫秒',
    morph: '轮廓变形参数',
    move: '位移动效参数',
    bend: '弯曲动效参数',
    melt: '图片融合参数',
    dissolve: '溶解效果开关、强度或详细参数',
    scale: '缩放倍率',
    observe: '跟踪元素尺寸与位置的变化',
    radius: '圆角半径，支持逐角设置',
    class: '追加到根元素的样式类',
    style: '根元素的内联样式',
    children: '内部内容'
  },
  LiquidMenu: {
    open: '通过 bind:open 控制展开状态',
    labels: '三个选项的无障碍名称',
    onPick: '返回从 0 开始的选项索引',
    paused: '暂停持续动效',
    theme: '跟随宿主主题或指定深浅配色',
    blur: '融合边缘的模糊程度',
    contrast: '融合轮廓的对比度',
    icon: '按选项索引渲染图标'
  },
  LiquidSlider: {
    value: '用 bind:value 绑定 0 到 100 的数值',
    label: '控件的可访问名称',
    onValueChange: '值变化时通知宿主',
    paused: '暂停持续动效',
    theme: '跟随宿主主题或指定深浅配色',
    blur: '融合边缘的模糊程度',
    contrast: '融合轮廓的对比度'
  },
  LiquidCard: {
    title: '卡片名称',
    detail: '补充说明',
    icon: '替换默认图标',
    paused: '控制持续动效',
    theme: '跟随宿主主题或指定深浅配色',
    blur: '融合边缘的模糊程度',
    contrast: '融合轮廓的对比度',
    label: '控件的可访问名称'
  },
  LiquidImages: {
    images: '两张图片的地址',
    alt: '每张图片的替代文本',
    melt: '调整图片接触时的混合方式',
    paused: '暂停持续动效'
  },
  BorderBeam: {
    size: '选择边框、底线或脉冲',
    look: 'glow 或 dither',
    active: '以淡入淡出方式开关效果',
    onActivate: '进入动画完成后触发',
    children: '提供可测量的宿主元素',
    mood: '点阵边光的情绪反馈',
    done: '触发已完成状态',
    success: '由宿主提供的完成动效插件',
    colorVariant: '配色预设',
    theme: '跟随宿主主题或指定深浅配色',
    staticColors: '保持颜色不随时间变化',
    duration: '流光运行一周的秒数',
    paused: '暂停持续动效',
    borderRadius: '外轮廓的圆角半径',
    brightness: '亮度倍率',
    saturation: '饱和度倍率',
    glowSize: '发光范围',
    hueRange: '色相变化范围',
    strength: '效果强度',
    class: '追加到根元素的样式类',
    style: '根元素的内联样式',
    css: '为当前实例补充的 CSS 规则',
    onDeactivate: '退出动画完成时触发'
  },
  BorderBeamDemo: {
    size: '根据尺寸选择对应布局',
    card: '使用中性卡片',
    active: '切换边光目标状态',
    style: '根元素的内联样式',
    look: '绘制风格，扩展效果由宿主提供',
    colorVariant: '配色预设',
    strength: '效果强度',
    duration: '流光运行一周的秒数',
    paused: '暂停持续动效',
    onActivate: '进入动画完成时触发',
    onDeactivate: '退出动画完成时触发'
  },
  MetalFx: {
    preset: 'chromatic、gold 或 silver',
    variant: '按钮或圆形表面',
    bend: '启用指针引起的弯曲',
    strength: '反光强度',
    children: '内部内容',
    theme: '跟随宿主主题或指定深浅配色',
    glowGain: '发光增益',
    paused: '暂停持续动效',
    borderRadius: '外轮廓的圆角半径',
    normalizeHostStyles: '统一宿主表面的基础样式',
    reflectionTargets: '接收反光的相邻元素及配置',
    disableGlow: '禁用发光层',
    innerShadow: '内阴影设置',
    shaderScale: '着色器绘制倍率',
    ringCssPx: '以 CSS 像素指定光环宽度',
    scale: '缩放倍率',
    mask: '自定义遮罩函数',
    glowMode: '选择遮罩或环形发光',
    class: '追加到根元素的样式类',
    style: '根元素的内联样式'
  },
  MetalText: {
    children: '要绘制的文字',
    font: 'CSS 字体速记值',
    color: '文字基础色',
    glow: '启用发光层',
    innerShadow: '内阴影设置',
    metalOpacity: '金属反射层的不透明度',
    class: '追加到根元素的样式类',
    strength: '效果强度',
    paused: '暂停持续动效',
    theme: '跟随宿主主题或指定深浅配色',
    preset: '金属材质预设',
    glowGain: '发光增益',
    reflectionTargets: '接收反光的相邻元素及配置',
    shaderScale: '着色器绘制倍率'
  },
  MetalBadge: {
    children: '徽章内容',
    scale: '整体缩放倍率',
    glow: '发光强度',
    textColor: '标签颜色',
    metalOpacity: '金属反射层的不透明度',
    core: '徽章中心材质',
    gradient: '渐变强度',
    class: '追加到根元素的样式类',
    strength: '效果强度',
    paused: '暂停持续动效',
    theme: '跟随宿主主题或指定深浅配色',
    preset: '金属材质预设',
    reflectionTargets: '接收反光的相邻元素及配置',
    shaderScale: '着色器绘制倍率'
  },
  MetalFxDemo: {
    variant: '选择组合示例',
    value: '可绑定的输入文本',
    onSend: '点击发送按钮时触发',
    reflection: '开启邻近反射',
    strength: '效果强度',
    paused: '暂停持续动效',
    bend: '弯曲效果',
    preset: '金属材质预设',
    glow: '启用发光效果'
  },
  ImageGeneration: {
    images: '单图或图集',
    alt: '图片描述',
    preset: '选择有机像素、机械像素或渐变',
    revealed: '由宿主控制是否显影',
    onCycle: '获得当前阶段',
    children: '内部内容',
    onImageError: '图片载入失败时返回来源和原因',
    theme: '跟随宿主主题或指定深浅配色',
    strength: '效果强度',
    speed: '动画速度倍率',
    pixelScale: '像素绘制倍率',
    cardBg: '图片容器的底色',
    colors: '自定义颜色序列',
    autoReveal: '自动循环显影与隐藏',
    revealDelayRange: '每轮显影前的等待区间，单位为毫秒',
    revealInitialDelay: '首次显影前的等待时间或区间，单位为毫秒',
    revealHoldMs: '显影后停留的毫秒数或区间',
    revealFadeOutMs: '隐藏过渡的毫秒数',
    borderRadius: '外轮廓的圆角半径',
    paused: '暂停持续动效',
    fragmentShader: '自定义片元着色器',
    excludeSrcs: '返回本次选图需要排除的地址',
    class: '追加到根元素的样式类',
    style: '根元素的内联样式'
  },
  DistortionWave: {
    revealed: '设定当前目标面',
    type: '选择波纹方向',
    revealedContent: '第二个内容面',
    onFinish: '转场完成后通知宿主',
    children: '转场前的内容',
    overlay: '覆盖在内容面上的片段',
    source: '设置波纹的起始区域',
    focus: '波纹的焦点位置',
    waveStyle: '覆盖波纹的运动与外观',
    palette: '波纹配色',
    appearance: '指定明暗外观或跟随环境',
    scale: '缩放倍率',
    cornerRadius: '内容区域的圆角',
    scrub: '手动设置过渡进度',
    capture: '控制画面捕获或提供自定义捕获函数',
    live: '控制过渡中是否持续更新画面',
    prewarm: '预先准备渲染资源',
    resolution: '绘制分辨率倍率',
    reducedMotion: '减少动效的策略'
  },
  DistortionWaveDemo: {
    type: '选择演示场景',
    autoPlay: '循环演示',
    paused: '暂停动效',
    palette: '波纹配色',
    scale: '缩放倍率',
    lean: '使用简化的波纹样式',
    onView: '触发查看操作时回调'
  },
  MagneticUI: {
    x: '水平相对坐标，范围 0 到 1',
    y: '垂直相对坐标，范围 0 到 1',
    strength: '磁场强度',
    polarity: '磁极方向',
    angle: '磁场的方向角',
    theme: '跟随宿主主题或指定深浅配色',
    style: '根元素的内联样式',
    paused: '暂停持续动效',
    speed: '动画速度倍率'
  },
  MagneticUIDemo: playback,
  VoicePosition: {
    angle: '前方为 0 度，左负右正',
    distance: '声源距离，单位为米',
    level: '输入振幅，范围 0 到 1',
    theme: '跟随宿主主题或指定深浅配色',
    style: '根元素的内联样式',
    paused: '暂停持续动效',
    speed: '动画速度倍率'
  },
  VoicePositionDemo: playback,
  MoodRecognition: {
    mood: '情绪类别',
    score: '当前类别分值',
    x: '水平相对坐标',
    y: '垂直相对坐标',
    scores: '各情绪分类对应的分值',
    theme: '跟随宿主主题或指定深浅配色',
    style: '根元素的内联样式',
    paused: '暂停持续动效',
    speed: '动画速度倍率'
  },
  MoodRecognitionDemo: playback
} satisfies Notes;

export function fieldsFor(name: DocName) {
  const declarations: Record<string, string> = api[name];
  return Object.entries(notes[name]).map(([field, description]) => ({
    field,
    description,
    required: Object.hasOwn(declarations, field),
    type: declarations[field] ?? declarations[field + '?']
  }));
}

export function relatedExamples(
  entry: Doc,
  preset?: InteractivePreset,
  loading?: (typeof loadingVariants)[number][0]
) {
  const scene = families.find((item) => item.slug === entry.demo);
  const initial = preset ?? loading;
  const links: { href: string; label: string }[] = [];
  if (scene)
    links.push({
      label: scene.name + (entry.series ? ' · ' + avatarSeriesLabels[entry.series] : ''),
      href:
        familyHref(scene, entry) +
        (initial && initial !== 'minutes' && initial !== 'region' ? '&preset=' + initial : '')
    });
  if (entry.name === 'ChatComposer')
    links.push(
      { label: '模拟上传', href: '/agent-input?component=chat-composer&preset=upload' },
      { label: '附件预览', href: '/agent-input?component=chat-composer&preset=preview' }
    );
  if (preset)
    links.push(
      { label: 'Interactive UI SDK', href: '/docs/interactive' },
      { label: '自定义模块', href: '/docs/interactive/custom' },
      { label: scenes[preset].title, href: '/examples?demo=' + preset }
    );
  if (entry.name === 'InteractiveLoading')
    links.push(
      { label: '交互回答', href: '/docs/interactive-renderer?preset=prism' },
      { label: '分段几何', href: '/chat?demo=geometry' }
    );
  const chat = preset ?? entry.chat;
  if (chat)
    links.push({
      label: '在 Chat 中体验',
      href: chat === 'home' ? '/chat' : '/chat?demo=' + chat
    });
  if (entry.group === 'tasks' || entry.group === 'requests')
    links.push({ label: '任务生命周期', href: '/docs/lifecycle' });
  if (entry.name === 'AgentActivity') links.push({ label: 'AI 交互模式', href: '/guide#patterns' });
  return links;
}
