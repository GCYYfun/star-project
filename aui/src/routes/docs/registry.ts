import { interactiveModules, interactivePresets } from './interactive/catalog.ts';
import type { Component } from 'svelte';
import type * as Public from '#lib';
import {
  agentCatalog,
  avatarSeriesLabels,
  type Family,
  type FamilySlug,
  type AgentEntry
} from '../catalog.ts';

type Exports = typeof Public;
export type DocName = {
  [K in keyof Exports]: Exports[K] extends Component<infer _P> ? K : never;
}[keyof Exports];

const groups = [
  ...agentCatalog.map(({ id, title }) => ({ id, title, section: 'Agent 交互' }) as const),
  { id: 'personal', title: '个人助手', section: '视觉与交互' },
  { id: 'identity', title: '头像与状态', section: '视觉与交互' },
  { id: 'voice', title: '语音反馈', section: '视觉与交互' },
  { id: 'liquid', title: '液态交互', section: '视觉与交互' },
  { id: 'surface', title: '光效与材质', section: '视觉与交互' },
  { id: 'image', title: '图像与转场', section: '视觉与交互' },
  { id: 'signals', title: '输入可视化', section: '视觉与交互' },
  { id: 'showcase', title: '示例组件', section: '预设组合' }
] as const;
export type Category = (typeof groups)[number]['id'];
type Reference = {
  keywords?: readonly string[];
  group: Category;
  label: string;
  description: string;
  demo: FamilySlug;
  series?: 'xingling';
  chat?: import('../chat/scenes.js').SceneId | 'home' | 'upload';
  controlFor?: DocName;
  assets?: boolean;
  dark?: boolean;
  wide?: boolean;
};

function role<T extends AgentEntry['id']>(id: T) {
  const family = agentCatalog.find((entry) => entry.id === id)!;
  return { group: id, demo: family.slug };
}

const entries = {
  ChatComposer: {
    ...role('input'),
    label: '消息输入框',
    description:
      '输入栏随文字和附件展开。可多选、拖入或粘贴文件，点击缩略图或文件名预览。示例并行模拟上传，排期.csv 首次会失败。点进度环取消，点回转箭头重试，或移除该项。所有保留附件就绪后即可发送。',
    chat: 'upload'
  },
  ThinkingLevel: {
    ...role('input'),
    label: '思考程度',
    controlFor: 'ChatComposer',
    description:
      '点击输入栏右下角的档位，或用方向键和 Enter 选择下一轮的思考程度。已发送的消息保持原设置。',
    chat: 'home'
  },
  Dictation: {
    ...role('input'),
    label: '听写',
    description: '预览识别结果，确认后插入草稿，保留发送前的编辑机会。',
    chat: 'home'
  },
  VoiceMode: {
    ...role('input'),
    label: '语音对话',
    description: '独立的语音回合，支持聆听、回复和打断。识别与播报由应用处理。',
    chat: 'home'
  },
  AgentActivity: {
    ...role('tasks'),
    label: '状态提示',
    description: '用一行提示当前工作。只有能测量进度时才显示百分比。',
    chat: 'stream'
  },
  TaskPlan: {
    ...role('tasks'),
    label: '任务计划',
    description: '折叠时显示当前步骤。展开查看计划和分项调用，可以请求暂停或继续。',
    chat: 'meeting'
  },
  ToolCall: {
    ...role('tasks'),
    label: '工具调用',
    description: '简述正在执行的动作，展开查看输入和结果。失败时可向应用请求重试。',
    chat: 'tools'
  },
  ChoiceRequest: {
    ...role('requests'),
    label: '追问选择',
    description: '让用户补充一个决定。用方向键在可用选项间移动，按回车选择。',
    chat: 'meeting'
  },
  PermissionRequest: {
    ...role('requests'),
    label: '权限确认',
    description: '说明访问对象、范围和期限。用户可以拒绝或只允许本次访问。',
    chat: 'permission'
  },
  ActionRequest: {
    ...role('requests'),
    label: '操作确认',
    description: '在确认前核对邀请或文件差异。提交后原位显示结果，结果未知时只核对原操作。',
    chat: 'review'
  },
  InteractiveRenderer: {
    ...role('results'),
    label: '交互回答',
    description:
      'Interactive UI 支持预制组件、模型生成的绘图程序和应用自定义的 Svelte 视图。切换示例可查看对应的声明或程序。',
    keywords: [
      'Interactive UI',
      'Intelligent UI',
      '交互式回答',
      '图文回答',
      '自定义模块',
      '模块加载',
      '按需加载',
      'renderItem',
      '预制组件',
      '模型生成',
      '@app',
      '@ui',
      ...interactivePresets.map(([, label]) => label),
      '模型提示',
      '回答协议',
      'StreamingCompiler',
      'InteractiveRuntime',
      'createInteractiveStream',
      'createStateAdapter',
      'createInteractivePrompt',
      'createChatInstructions',
      'createInteractiveTool',
      'createChatTool',
      'streamFrames',
      'receiveOutcome',
      'createChatHistory',
      'UIFrame',
      ...interactiveModules.flatMap((item) => [item.path, item.title])
    ],
    chat: 'visual'
  },
  InteractiveLoading: {
    ...role('results'),
    label: '生成等待',
    description:
      '流光沿正在生成的区域移动，内容增长时边界随之扩展。点“补充图表”再点“完成绘制”，观察向外淡出的光圈。',
    keywords: ['等待动效', '加载动效', '交互图等待', 'loading'],
    chat: 'prism'
  },
  StreamingMessage: {
    ...role('results'),
    label: '流式消息',
    description: '逐段呈现应用传入的文本。五种动效只作用于追加的内容，可在播放时调速。',
    chat: 'stream'
  },
  SourceList: {
    ...role('results'),
    label: '引用来源',
    description: '把引用放在回答旁，展开查看其他文档。无效链接仍可读。',
    chat: 'tools'
  },
  CodeResult: {
    ...role('results'),
    label: '代码与差异',
    description: '保留代码、空白和换行。按需显示行号或增删行，复制时只取原文。',
    chat: 'review'
  },
  XingLingAvatar: {
    group: 'personal',
    label: avatarSeriesLabels.xingling,
    description: '星灵用眼神和动作表现思考、工具调用、等待确认和语音对话。可组合五种配色与五种配饰。',
    demo: 'bot-avatars',
    series: 'xingling',
    chat: 'home'
  },
  XingLingPicker: {
    group: 'personal',
    label: '形象选择器',
    description: '用按钮组切换星灵的配色与配饰。开启详细设置后可选尺寸、状态并拖动滑杆调节速度。',
    demo: 'bot-avatars',
    series: 'xingling',
    chat: 'home'
  },
  BotAvatar: {
    group: 'identity',
    label: '动态头像',
    description: '使用预设或自定义轮廓渲染助手头像，支持视线跟随、点击反馈和多种材质。',
    demo: 'bot-avatars'
  },
  BotAvatarDemo: {
    group: 'showcase',
    label: '助手组合',
    description: '一组有独立表情的助手。悬停或聚焦其中一位，让它进入工作状态。',
    demo: 'bot-avatars',
    dark: true
  },
  ThinkingOrb: {
    group: 'identity',
    label: '思考粒子',
    description: '通过粒子运动表现搜索、思考、撰写等不同状态。',
    demo: 'thinking-orbs'
  },
  ThinkingOrbLabel: {
    group: 'identity',
    label: '任务标签',
    description: '将粒子与扫光文案组合为一条任务提示。适合放在深色的状态区域。',
    demo: 'thinking-orbs',
    dark: true
  },
  VoiceBeam: {
    group: 'voice',
    label: '语音光带',
    description: '沿内容底部绘制音量光带，可接收振幅或宿主提供的音频流。',
    demo: 'voice'
  },
  VoiceBeamDemo: {
    group: 'showcase',
    label: '语音输入示例',
    description: '将光带与输入框、计时器或移动端字幕组合，默认使用模拟音量。',
    demo: 'voice',
    dark: true
  },
  VoiceRing: {
    group: 'voice',
    label: '声环',
    description: '用光环呈现声音方向、音量和当前对话状态。',
    demo: 'voice-ring'
  },
  VoiceOrb: {
    group: 'voice',
    label: '语音球',
    description: '粒子球随音量形变。用不同的轨道和线束风格区分说话者。',
    demo: 'voice-ring'
  },
  VoiceRingDemo: {
    group: 'showcase',
    label: '声环状态对照',
    description: '同时比较彩色与单色在聆听和处理状态下的节奏。',
    demo: 'voice-ring',
    dark: true,
    wide: true
  },
  Liquid: {
    group: 'liquid',
    label: '融合容器',
    description: '将子项放在共享的 SVG 滤镜中，让相邻轮廓融合并保留前景交互。',
    demo: 'gooey'
  },
  LiquidItem: {
    group: 'liquid',
    label: '液态子项',
    description: '置于 Liquid 内。平移或缩放时，前景与 SVG 轮廓同步运动。',
    demo: 'gooey'
  },
  LiquidMenu: {
    group: 'liquid',
    label: '液态菜单',
    description: '展开加号后选择一个动作。每个按钮独立响应点击和键盘输入。',
    demo: 'gooey'
  },
  LiquidSlider: {
    group: 'liquid',
    label: '弹性滑块',
    description: '支持拖动和键盘调节的滑块，移动时滑块尾部随速度伸缩。',
    demo: 'gooey'
  },
  LiquidCard: {
    group: 'liquid',
    label: '可拖动卡片',
    description: '支持拖动和方向键操作的内容卡片，松开后回弹。',
    demo: 'gooey'
  },
  LiquidImages: {
    group: 'liquid',
    label: '图片融合',
    description: '让两张可拖动的图片在靠近时融合，分离后恢复各自的轮廓。',
    demo: 'gooey',
    assets: true
  },
  BorderBeam: {
    group: 'surface',
    label: '边框流光',
    description: '在内容边缘绘制移动的光带，支持激活和退出动画。',
    demo: 'border-beam'
  },
  BorderBeamDemo: {
    group: 'showcase',
    label: '边光卡片',
    description: '提示卡片、搜索框和按钮共用边光渲染器。选择尺寸体验不同的内容布局。',
    demo: 'border-beam',
    dark: true
  },
  MetalFx: {
    group: 'surface',
    label: '金属表面',
    description: '移动指针经过按钮，体验表面弯曲与反光。缺少 WebGL 2 时保留内部操作。',
    demo: 'liquid-metal'
  },
  MetalText: {
    group: 'surface',
    label: '金属文字',
    description: '让着色器沿文字轮廓绘制。建议先确定字体，再观察笔画边缘的反射。',
    demo: 'liquid-metal',
    dark: true
  },
  MetalBadge: {
    group: 'surface',
    label: '金属徽章',
    description: '为简短标签添加金属边缘。适合标记当前工作模式。',
    demo: 'liquid-metal',
    dark: true
  },
  MetalFxDemo: {
    group: 'showcase',
    label: '金属输入示例',
    description: '在搜索框里输入内容，移动指针查看发送按钮在相邻表面上的反射。',
    demo: 'liquid-metal',
    dark: true
  },
  ImageGeneration: {
    group: 'image',
    label: '图像显影',
    description: '用像素或渐变效果揭示传入的图片，支持手动控制和自动轮播。',
    demo: 'image-generation',
    assets: true
  },
  DistortionWave: {
    group: 'image',
    label: '波纹转场',
    description: '点击按钮在两个可操作的内容面之间切换，转场进行中也可以改变目标。',
    demo: 'distortion-waves'
  },
  DistortionWaveDemo: {
    group: 'showcase',
    label: '波纹操作示例',
    description: '点击示例中的按钮，观察波纹从触发位置扩散。页面只演示视觉反馈。',
    demo: 'distortion-waves',
    dark: true
  },
  MagneticUI: {
    group: 'signals',
    label: '磁场位置',
    description: '根据传入的坐标、方向与强度绘制磁场。',
    demo: 'magnetic-ui'
  },
  MagneticUIDemo: {
    group: 'showcase',
    label: '磁吸演示',
    description: '按住模拟屏幕拖动，观察元素靠近与回弹。键盘方向键也可以驱动磁极。',
    demo: 'magnetic-ui',
    wide: true
  },
  VoicePosition: {
    group: 'signals',
    label: '声源位置',
    description: '根据方向、距离和音量标出声源位置，数据由宿主提供。',
    demo: 'voice-position'
  },
  VoicePositionDemo: {
    group: 'showcase',
    label: '声源移动演示',
    description: '跟随模拟路线，观察声源移动时方向和距离的变化。',
    demo: 'voice-position',
    wide: true
  },
  MoodRecognition: {
    group: 'signals',
    label: '情绪状态',
    description: '用已有的标签和分值呈现交互状态。示例不做设备推断。',
    demo: 'mood-recognition'
  },
  MoodRecognitionDemo: {
    group: 'showcase',
    label: '情绪变化演示',
    description: '观察模拟结账时光标轨迹与状态提示的同步变化。所有数据由本地示例提供。',
    demo: 'mood-recognition',
    wide: true
  }
} satisfies Record<DocName, Reference>;

export type AgentName = {
  [Name in DocName]: (typeof entries)[Name] extends { controlFor: DocName }
    ? never
    : (typeof entries)[Name]['demo'] extends AgentEntry['slug']
      ? Name
      : never;
}[DocName];

export type Doc = Reference & { name: DocName; slug: string };
export const categories = groups.map((group) => ({
  ...group,
  items: (Object.keys(entries) as DocName[])
    .filter((name) => entries[name].group === group.id)
    .map((name): Doc => ({
      name,
      ...entries[name],
      slug: name
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
        .toLowerCase()
    }))
}));

// Traversal, search and the component grid always follow the same editorial order.
export const components = categories.flatMap((group) => group.items);
export const componentSections = [...new Set(groups.map((group) => group.section))].map((title) => ({
  title,
  groups: categories.filter((group) => group.section === title)
}));
export function relatedComponents(slug: FamilySlug) {
  return components.filter((entry) => entry.demo === slug);
}

export function agentVariants(slug: AgentEntry['slug']) {
  return relatedComponents(slug).filter((c) => !c.controlFor);
}

export function familyHref(family: Family, component?: Doc) {
  const path = '/' + family.slug;
  if (!component || component.demo !== family.slug) return path;
  if (family.kind === 'agent') {
    const target = components.find((c) => c.name === component.controlFor) ?? component;
    return path + '?component=' + target.slug;
  }
  return component.series ? path + '?series=' + component.series : path;
}

export function normalize(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\s_.-]+/g, '');
}

export function componentTerms(c: Doc) {
  return [c.name, c.label, ...(c.keywords ?? [])];
}

export function searchComponents(term: string) {
  const q = normalize(term);
  return components.filter((c) => componentTerms(c).some((value) => normalize(value).includes(q)));
}
