import type { Component } from 'svelte';
import type * as Public from '#lib';
import type { Slug } from '../catalog.js';

type Exports = typeof Public;
export type DocName = {
  [K in keyof Exports]: Exports[K] extends Component<infer _P> ? K : never;
}[keyof Exports];
type Field<K extends DocName> = Exports[K] extends Component<infer P> ? Extract<keyof P, string> : never;
export const groups = [
  { id: 'agent', title: 'AI 交互' },
  { id: 'identity', title: '头像与状态' },
  { id: 'voice', title: '语音反馈' },
  { id: 'liquid', title: '液态交互' },
  { id: 'surface', title: '光效与材质' },
  { id: 'image', title: '图像与转场' },
  { id: 'signals', title: '输入可视化' }
] as const;
export type Category = (typeof groups)[number]['id'];
type Reference<K extends DocName> = {
  group: Category;
  label: string;
  description: string;
  demo: Slug | '';
  props: [Field<K>, string, string][];
};

// Keep the index exhaustive as exports grow, and type-check each documented property.
const entries = {
  AnswerView: {
    group: 'agent',
    label: '交互回答',
    description:
      '在正文里插入图片、滑块与图表。调节时长试试换算，也可以编辑回答内容，观察新声明如何改变预览。',
    demo: '',
    props: [
      ['runtime', 'AnswerRuntime', '必填。每轮一个实例，接收增量并保留本地输入'],
      [
        'textOptions',
        'StreamingMessage 的展示属性',
        '应用到各段正文，文本、状态与暂停由回答视图统一管理'
      ],
      ['onInput', '(event: AnswerInput) => void', '用户改值后通知宿主，挂载和重放不触发'],
      [
        'renderItem',
        'Snippet<[Readonly<AnswerItem>, Snippet]>',
        '按类型替换视图，第二个参数可渲染默认组件'
      ],
      ['paused', 'boolean', '暂停文字光标，保持控件可操作']
    ]
  },
  AgentActivity: {
    group: 'agent',
    label: '任务状态',
    description: '根据任务阶段选择粒子或静态标记。切换示例阶段，观察正文和操作如何跟随宿主更新。',
    demo: '',
    props: [
      ['phase', 'AgentPhase', '必填。思考、检索、等待、执行、生成、完成、失败或取消'],
      ['label', 'string', '必填。提供给用户和屏幕阅读器的简短提示'],
      ['progress', 'number', '有明确工作量时传入 0 到 1 的比例'],
      ['actions', 'Snippet<[AgentPhase]>', '按阶段放置宿主按钮'],
      ['children', 'Snippet<[AgentPhase]>', '正文独立更新，避免重复朗读'],
      ['paused', 'boolean', '暂停动画，仍能使用所有操作']
    ]
  },
  ToolCall: {
    group: 'agent',
    label: '工具调用',
    description: '展开调用查看参数和结果。试试模拟失败，再从详情中重试。传给界面的内容应先由宿主筛选。',
    demo: '',
    props: [
      ['name', 'string', '必填。面向用户的操作名称'],
      ['status', 'ToolCallStatus', '必填。pending、running、success、error、denied 或 cancelled'],
      ['input', 'string', '允许展示的参数摘要，按纯文本呈现'],
      ['output', 'string', '成功后展示的结果'],
      ['error', 'string', '失败原因，失败时可见'],
      ['open', 'boolean', '通过 bind:open 同步详情展开状态'],
      ['onRetry', '() => void', '失败时点击重试触发，由宿主安排新请求'],
      ['retryLabel', 'string', '替换重试按钮的文字'],
      ['children', 'Snippet', '成功后可插入链接或自定义结果'],
      ['statusLabel', 'string', '替换默认状态文本'],
      ['paused', 'boolean', '暂停运行指示与展开动画']
    ]
  },
  PermissionRequest: {
    group: 'agent',
    label: '权限确认',
    description: '在执行前说明操作的范围和影响。组件将选择交给宿主，宿主决定是否授权和执行。',
    demo: '',
    props: [
      ['title', 'string', '必填。请求执行的具体动作'],
      ['scope', 'string', '必填。说明对象、范围、期限和影响'],
      ['status', 'PermissionStatus', 'pending、approved、denied 或 cancelled，默认 pending'],
      [
        'onDecision',
        '(decision: PermissionDecision) => void',
        '必填。点击时传入 allow 或 deny，等待宿主更新状态'
      ],
      ['disabled', 'boolean', '等待提交时禁止再次选择'],
      ['allowLabel', 'string', '自定义确认操作的文字'],
      ['denyLabel', 'string', '自定义拒绝操作的文字'],
      ['statusLabel', 'string', '替换确认、拒绝或取消后的状态文字'],
      ['children', 'Snippet', '附加资源列表或变更预览']
    ]
  },
  StreamingMessage: {
    group: 'agent',
    label: '流式消息',
    description:
      '收到文本后把当前完整内容传给组件。可中途停止并保留已生成的段落，光标的动画与数据流相互独立。',
    demo: '',
    props: [
      ['text', 'string', '必填。已经收到的全部文本，保留换行和空格'],
      ['status', 'StreamStatus', 'streaming、complete、stopped 或 error'],
      ['paused', 'boolean', '暂停光标呼吸，文字仍会更新'],
      ['statusLabel', 'string', '自定义状态提示，可用于朗读或错误说明']
    ]
  },
  BotAvatar: {
    group: 'identity',
    label: '动态头像',
    description: '移动指针或点击头像，观察视线跟随和跳跃反馈。用固定种子区分多个实例。',
    demo: 'bot-avatars',
    props: [
      ['type', 'BotAvatarType', '外形，例如 clover、flower、ghost'],
      ['state', 'BotAvatarState', 'default、working 或 sleeping'],
      ['size', 'number 或 string', '显示尺寸'],
      ['shading', 'BotAvatarShading', '平面、塑料或织物等材质'],
      ['seed', 'number', '让不同实例的动作节奏可重现']
    ]
  },
  BotAvatarDemo: {
    group: 'identity',
    label: '助手组合',
    description: '一组有独立表情的助手。悬停或聚焦其中一位，让它进入工作状态。',
    demo: 'bot-avatars',
    props: [
      ['variant', 'team / roster / chat', '头像组合、助手列表或对话'],
      ['seeds', 'readonly number[]', '为每个位置设置种子'],
      ['paused', 'boolean', '冻结演示时钟']
    ]
  },
  ThinkingOrb: {
    group: 'identity',
    label: '思考粒子',
    description: '用几何运动区分不同的处理阶段。改变状态即可切换粒子运动方式。',
    demo: 'thinking-orbs',
    props: [
      ['state', 'OrbState', '例如 searching、solving、composing'],
      ['size', '20 / 32 / 64', '每个尺寸有相应的粒子预设'],
      ['dots', 'number', '粒子密度倍率'],
      ['gravity', 'boolean', '启用指针引力'],
      ['speed', 'number', '控制运动速度']
    ]
  },
  ThinkingOrbLabel: {
    group: 'identity',
    label: '任务标签',
    description: '将粒子与扫光文案组合为一条任务提示。适合放在深色的状态区域。',
    demo: 'thinking-orbs',
    props: [
      ['state', 'OrbState', '驱动粒子状态和默认提示'],
      ['label', 'string', '替换预设提示'],
      ['compact', 'boolean', '使用紧凑的标签尺寸'],
      ['paused', 'boolean', '同步暂停粒子与扫光']
    ]
  },
  VoiceBeam: {
    group: 'voice',
    label: '语音光带',
    description: '用滑杆改变振幅，观察输入区底部的光带。实际接入时也可以传入应用已取得的音频流。',
    demo: 'voice',
    props: [
      ['level', 'number 或 () => number', '输入 0 到 1 的音量'],
      ['stream', 'MediaStream 或 null', '宿主持有并负责关闭的音轨'],
      ['processing', 'boolean', '在处理阶段显示扫动'],
      ['look', 'VoiceBeamLook', '柔光或像素风格'],
      ['children', 'Snippet', '光带依附的宿主内容']
    ]
  },
  VoiceBeamDemo: {
    group: 'voice',
    label: '语音输入示例',
    description: '在示例输入框里输入文字，再点击语音控件，观察按钮合并和光带变化。使用本地模拟音量。',
    demo: 'voice',
    props: [
      ['type', 'default / pill / mobile', '聊天输入框、计时胶囊或手机文本'],
      ['level', 'number', '模拟振幅倍率'],
      ['offset', 'number', '模拟语音的起始偏移，单位为秒'],
      ['paused', 'boolean', '暂停示例播放']
    ]
  },
  VoiceRing: {
    group: 'voice',
    label: '声环',
    description: '用圆环表现聆听与说话。改变音量和方向，将声音的位置映射到光环。',
    demo: 'voice-ring',
    props: [
      ['type', 'ring / mono', '彩色或单色'],
      ['state', 'VoiceOrbState', 'idle、listening、processing 或 speaking'],
      ['level', 'number 或 () => number', '输入振幅'],
      ['direction', 'number 或 () => number', '声源方向，左侧为 −1，右侧为 1'],
      ['emotion', 'VoiceOrbEmotion', '由宿主提供的情绪标签']
    ]
  },
  VoiceOrb: {
    group: 'voice',
    label: '语音球',
    description: '粒子球随音量形变。用不同的轨道和线束风格区分说话者。',
    demo: 'voice-ring',
    props: [
      ['type', 'VoiceOrbType', '轨道、信号、像素等几何'],
      ['state', 'VoiceOrbState', '聆听、处理、说话或空闲'],
      ['level', 'number 或 () => number', '输入振幅'],
      ['size', 'number', '显示边长']
    ]
  },
  VoiceRingDemo: {
    group: 'voice',
    label: '声环状态对照',
    description: '同时比较彩色与单色在聆听和处理状态下的节奏。',
    demo: 'voice-ring',
    props: [
      ['level', 'number', '模拟声音的强度'],
      ['stream', 'MediaStream 或 null', '改用宿主提供的音频输入'],
      ['paused', 'boolean', '暂停所有实例']
    ]
  },
  Liquid: {
    group: 'liquid',
    label: '融合容器',
    description: '在一个共享的 SVG 图层中融合多个轮廓。点击前景按钮，观察阴影如何随轮廓一起移动。',
    demo: 'gooey',
    props: [
      ['fill', 'string', '共享轮廓的填充色'],
      ['blur', 'number', '模糊半径'],
      ['contrast', 'number', '控制轮廓边缘的对比度'],
      ['shadow', 'string', '共享的 CSS 阴影描述'],
      ['children', 'Snippet', '放置 LiquidItem 子项']
    ]
  },
  LiquidItem: {
    group: 'liquid',
    label: '液态子项',
    description: '置于 Liquid 内。改变位移或缩放目标，前景和 SVG 轮廓会共用同一运动轨迹。',
    demo: 'gooey',
    props: [
      ['effect', 'LiquidEffect', 'morph、move、bend 或 melt'],
      ['x', 'number', '水平目标位移'],
      ['y', 'number', '垂直目标位移'],
      ['transition', 'Transition', '弹簧预设或时长与缓动函数'],
      ['delay', 'number', '开始前的等待时间，单位为毫秒']
    ]
  },
  LiquidMenu: {
    group: 'liquid',
    label: '液态菜单',
    description: '展开加号后选择一个动作。每个按钮独立响应点击和键盘输入。',
    demo: 'gooey',
    props: [
      ['open', 'boolean', '通过 bind:open 控制展开状态'],
      ['labels', 'readonly [string, string, string]', '三个选项的无障碍名称'],
      ['onPick', '(index: number) => void', '返回从 0 开始的选项索引']
    ]
  },
  LiquidSlider: {
    group: 'liquid',
    label: '弹性滑块',
    description: '拖动滑块后反向移动，观察拖尾收缩。聚焦后可用键盘调节。',
    demo: 'gooey',
    props: [
      ['value', 'number', '用 bind:value 绑定 0 到 100 的数值'],
      ['label', 'string', '控件的可访问名称'],
      ['onValueChange', '(value: number) => void', '值变化时通知宿主']
    ]
  },
  LiquidCard: {
    group: 'liquid',
    label: '可拖动卡片',
    description: '按住文件卡片拖动，松开后回弹。键盘方向键也可触发形变。',
    demo: 'gooey',
    props: [
      ['title', 'string', '卡片名称'],
      ['detail', 'string', '补充说明'],
      ['icon', 'Snippet', '替换默认图标'],
      ['paused', 'boolean', '控制持续动效']
    ]
  },
  LiquidImages: {
    group: 'liquid',
    label: '图片融合',
    description: '将两张图片拖近，再把它们拉开。示例使用站内图片，接入时替换为自己的资源地址。',
    demo: 'gooey',
    props: [
      ['images', 'readonly [string, string]', '必填。两张图片的地址'],
      ['alt', 'readonly [string, string]', '每张图片的替代文本'],
      ['melt', 'ImageMeltOptions', '调整图片接触时的混合方式']
    ]
  },
  BorderBeam: {
    group: 'surface',
    label: '边框流光',
    description: '让光沿宿主表面移动。点击按钮切换激活状态，观察光带的进入和退出。',
    demo: 'border-beam',
    props: [
      ['size', 'BorderBeamSize', '选择边框、底线或脉冲'],
      ['look', 'BorderBeamLook', 'glow 或 dither'],
      ['active', 'boolean', '以淡入淡出方式开关效果'],
      ['onActivate', '() => void', '进入动画完成后触发'],
      ['children', 'Snippet', '提供可测量的宿主元素']
    ]
  },
  BorderBeamDemo: {
    group: 'surface',
    label: '边光卡片',
    description: '提示卡片、搜索框和按钮共用边光渲染器。选择尺寸体验不同的内容布局。',
    demo: 'border-beam',
    props: [
      ['size', 'BorderBeamSize', '根据尺寸选择对应布局'],
      ['card', 'boolean', '使用中性卡片'],
      ['active', 'boolean', '切换边光目标状态']
    ]
  },
  MetalFx: {
    group: 'surface',
    label: '金属表面',
    description: '移动指针经过按钮，体验表面弯曲与反光。缺少 WebGL 2 时保留内部操作。',
    demo: 'liquid-metal',
    props: [
      ['preset', 'MetalFxPreset', 'chromatic、gold 或 silver'],
      ['variant', 'button / circle', '按钮或圆形表面'],
      ['bend', 'boolean', '启用指针引起的弯曲'],
      ['strength', 'number', '反光强度']
    ]
  },
  MetalText: {
    group: 'surface',
    label: '金属文字',
    description: '让着色器沿文字轮廓绘制。建议先确定字体，再观察笔画边缘的反射。',
    demo: 'liquid-metal',
    props: [
      ['children', 'Snippet', '要绘制的文字'],
      ['font', 'string', 'CSS 字体速记值'],
      ['color', 'string', '文字基础色'],
      ['glow', 'boolean', '启用发光层']
    ]
  },
  MetalBadge: {
    group: 'surface',
    label: '金属徽章',
    description: '为简短标签添加金属边缘。适合标记当前工作模式。',
    demo: 'liquid-metal',
    props: [
      ['children', 'Snippet', '徽章内容'],
      ['scale', 'number', '整体缩放倍率'],
      ['glow', 'number', '发光强度'],
      ['textColor', 'string', '标签颜色']
    ]
  },
  MetalFxDemo: {
    group: 'surface',
    label: '金属输入示例',
    description: '在搜索框里输入内容，移动指针查看发送按钮在相邻表面上的反射。',
    demo: 'liquid-metal',
    props: [
      ['variant', 'circle / composer / text / badge', '选择组合示例'],
      ['value', 'string', '可绑定的输入文本'],
      ['onSend', '(value: string) => void', '点击发送按钮时触发'],
      ['reflection', 'boolean', '开启邻近反射']
    ]
  },
  ImageGeneration: {
    group: 'image',
    label: '图像显影',
    description: '从像素加载状态过渡到目标图片。图片由宿主提供，接入时替换站内示例地址。',
    demo: 'image-generation',
    props: [
      ['images', 'string 或 string[]', '单图或图集'],
      ['alt', 'string', '图片描述'],
      ['preset', 'ImageGenerationPreset', '选择有机像素、机械像素或渐变'],
      ['revealed', 'boolean', '由宿主控制是否显影'],
      ['onCycle', '(event: ImageGenerationCycleEvent) => void', '获得当前阶段']
    ]
  },
  DistortionWave: {
    group: 'image',
    label: '波纹转场',
    description: '点击按钮在两个可操作的内容面之间切换，转场进行中也可以改变目标。',
    demo: 'distortion-waves',
    props: [
      ['revealed', 'boolean', '设定当前目标面'],
      ['type', 'WaveType', '选择波纹方向'],
      ['revealedContent', 'Snippet', '第二个内容面'],
      ['onFinish', '(revealed: boolean) => void', '转场完成后通知宿主']
    ]
  },
  DistortionWaveDemo: {
    group: 'image',
    label: '波纹操作示例',
    description: '点击示例中的按钮，观察波纹从触发位置扩散。页面只演示视觉反馈。',
    demo: 'distortion-waves',
    props: [
      ['type', 'vertical / horizontal / center / diagonal', '选择演示场景'],
      ['autoPlay', 'boolean', '循环演示'],
      ['paused', 'boolean', '暂停动效']
    ]
  },
  MagneticUI: {
    group: 'signals',
    label: '磁场位置',
    description: '根据传入的坐标展示磁极与强度。使用滑杆改变磁极的位置。',
    demo: 'magnetic-ui',
    props: [
      ['x', 'number', '水平相对坐标，范围 0 到 1'],
      ['y', 'number', '垂直相对坐标，范围 0 到 1'],
      ['strength', 'number', '磁场强度'],
      ['polarity', 'north / south', '磁极方向']
    ]
  },
  MagneticUIDemo: {
    group: 'signals',
    label: '磁吸演示',
    description: '按住模拟屏幕拖动，观察元素靠近与回弹。键盘方向键也可以驱动磁极。',
    demo: 'magnetic-ui',
    props: [
      ['paused', 'boolean', '暂停演示时钟，可双向绑定'],
      ['onPlayback', '(paused: boolean) => void', '用户在演示中切换暂停或播放时触发']
    ]
  },
  VoicePosition: {
    group: 'signals',
    label: '声源位置',
    description: '根据宿主传入的角度、距离和音量标出声源。示例不调用麦克风。',
    demo: 'voice-position',
    props: [
      ['angle', 'number', '前方为 0 度，左负右正'],
      ['distance', 'number', '声源距离，单位为米'],
      ['level', 'number', '输入振幅，范围 0 到 1']
    ]
  },
  VoicePositionDemo: {
    group: 'signals',
    label: '声源移动演示',
    description: '跟随模拟路线，观察声源移动时方向和距离的变化。',
    demo: 'voice-position',
    props: [
      ['paused', 'boolean', '暂停演示时钟，可双向绑定'],
      ['onPlayback', '(paused: boolean) => void', '用户在演示中切换暂停或播放时触发']
    ]
  },
  MoodRecognition: {
    group: 'signals',
    label: '情绪状态',
    description: '用已有的标签和分值呈现交互状态。示例不做设备推断。',
    demo: 'mood-recognition',
    props: [
      ['mood', 'Mood', '情绪类别'],
      ['score', 'number', '当前类别分值'],
      ['x', 'number', '水平相对坐标'],
      ['y', 'number', '垂直相对坐标']
    ]
  },
  MoodRecognitionDemo: {
    group: 'signals',
    label: '情绪变化演示',
    description: '观察模拟结账时光标轨迹与状态提示的同步变化。所有数据由本地示例提供。',
    demo: 'mood-recognition',
    props: [
      ['paused', 'boolean', '暂停演示时钟，可双向绑定'],
      ['onPlayback', '(paused: boolean) => void', '用户在演示中切换暂停或播放时触发']
    ]
  }
} satisfies { [K in DocName]: Reference<K> };

export const components = (Object.keys(entries) as DocName[]).map((name) => ({
  name,
  slug: name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase(),
  ...entries[name]
}));
export type Doc = (typeof components)[number];
export const categories = groups.map((group) => ({
  ...group,
  items: components.filter((entry) => entry.group === group.id)
}));

export function searchComponents(term: string) {
  const normalize = (text: string) =>
    text
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, '');
  const q = normalize(term);
  return components.filter((c) => [c.name, c.label].some((value) => normalize(value).includes(q)));
}
