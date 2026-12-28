import { interactivePresets } from '../docs/interactive/catalog.js';
import type { ScenePart } from '../agentOptions.js';

// Conversation starters and end-to-end examples exercise the same local hosts.
export const scenes = {
  meeting: {
    title: '安排会议',
    shortcut: '安排会议',
    prompt: '帮我和 Alex 安排下周的设计评审，找一个小时的共同空档，准备议程并发出邀请。',
    description: '选择你和 Alex 都有空的时间，核对邀请后决定是否发送。'
  },
  review: {
    title: '审阅改动',
    shortcut: '审阅改动',
    prompt: '让示例里的助手头像在回复时动起来，改之前给我看看差异。',
    description: '对照修改前后的代码，决定是否应用。改动只保留在当前示例中。'
  },
  tools: {
    title: '检索组件',
    shortcut: '查找组件',
    prompt: '搜索语音组件，帮我挑一个适合聊天输入框的效果。',
    description: '从回复直接打开组件文档，展开搜索记录查看检索条件。'
  },
  permission: {
    title: '日历授权',
    shortcut: '查看日历',
    prompt: '查看示例日历，帮我找出周五下午能开一小时会的时段。',
    description: '允许读取这一次的空闲时段，或拒绝并结束查询。'
  },
  stream: {
    title: '流式写作',
    shortcut: '写封短笺',
    prompt: '写一篇短笺，讲讲海边小镇的一天。',
    description: '正文逐段出现，回复完成后可以复制或重新生成。'
  },
  visual: {
    title: '波形图解',
    shortcut: '波形图解',
    prompt: '频率提高时，波形会怎么变？让我调一调。',
    description: '在回复完成前调节频率，观察波形的变化。'
  },
  prism: {
    title: '旋转棱柱',
    shortcut: '旋转棱柱',
    prompt: '棱柱的底面多一条边，会多几条棱？让我转一转，改改边数。',
    description: '讲解时拖动棱柱，或用方向键旋转。调整底面边数，观察棱数的变化。'
  },
  geometry: {
    title: '分段几何',
    shortcut: '分段几何',
    prompt: '改变长方体的宽度，内切椭球的体积占比会变吗？分步画给我看。',
    description: '长方体出现后就可以旋转、调宽度。内切椭球和体积读数会在同一张图上依次出现。'
  },
  minutes: {
    title: '时长换算',
    shortcut: '时长换算',
    prompt: '我想试试时长换算，几小时对应多少分钟？',
    description: '拖动滑块，用不同的时长换算分钟数。'
  },
  area: {
    title: '正方形面积',
    shortcut: '正方形面积',
    prompt: '正方形面积和边长是什么关系？让我调一调边长。',
    description: '将边长加倍，观察面积如何变化。'
  },
  bars: {
    title: '条形比较',
    shortcut: '条形比较',
    prompt: '用条形图比较周一到周三的示例库存变化。',
    description: '观察零线两侧的条形，比较每天的库存增减。'
  },
  pictures: {
    title: '比较配图',
    shortcut: '比较配图',
    prompt: '比较两张旅行手记的配图，哪张更适合写夜行？',
    description: '按阅读顺序比较两张插画。'
  },
  schedule: {
    title: '邀请草稿',
    shortcut: '邀请草稿',
    prompt: '用示例空档给 Alex 预览邀请，我想先选个时间。',
    description: '在示例空档间改选，查看更新后的草稿。'
  }
} as const;
export type SceneId = keyof typeof scenes;
export const sceneIds = Object.keys(scenes) as SceneId[];
export const interactiveScenes: SceneId[] = interactivePresets.map(([id]) => id);
export const taskScenes = sceneIds.filter((id) => !interactiveScenes.includes(id));

export const sceneParts: Record<SceneId, readonly ScenePart[]> = {
  meeting: [['TaskPlan', 'tools'], ['ChoiceRequest'], ['ActionRequest', 'invite'], ['StreamingMessage']],
  review: [
    ['ActionRequest', 'diff'],
    ['CodeResult', 'diff']
  ],
  tools: [['ToolCall', 'success'], ['StreamingMessage'], ['SourceList', 'compact']],
  permission: [['PermissionRequest', 'calendar'], ['ToolCall'], ['StreamingMessage']],
  visual: [['InteractiveRenderer', 'visual']],
  prism: [['InteractiveRenderer', 'prism']],
  geometry: [['InteractiveRenderer', 'geometry']],
  minutes: [['InteractiveRenderer', 'minutes']],
  area: [['InteractiveRenderer', 'area']],
  bars: [['InteractiveRenderer', 'bars']],
  pictures: [['InteractiveRenderer', 'pictures']],
  schedule: [['InteractiveRenderer', 'schedule']],
  stream: [['AgentActivity', 'thinking'], ['StreamingMessage']]
};
