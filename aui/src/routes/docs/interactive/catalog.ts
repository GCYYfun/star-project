// A package subpath is not necessarily a component. Keep the renderer's
// existing component URL as its only reference page.
export const interactiveModules = [
  {
    id: 'start',
    title: '快速接入',
    path: 'aui/interactive',
    description: '在同一个应用中把回答增量交给 Svelte 视图。'
  },
  {
    id: 'protocol',
    title: '预制组件与协议',
    path: 'aui/interactive/protocol',
    description: '选定版本，约定控件、资源引用和增量帧的格式。'
  },
  {
    id: 'prompt',
    title: '模型生成与提示',
    path: 'aui/interactive/prompt',
    description: '对比各版本的模型提示，选用预制组件或生成绘图程序。'
  },
  {
    id: 'compiler',
    title: '流式编译器',
    path: 'aui/interactive/compiler',
    description: '将逐次到达的正文和声明编译成有序帧。'
  },
  {
    id: 'runtime',
    title: '运行时',
    path: 'aui/interactive/runtime',
    description: '接收帧，校验用户输入，生成当前回答的文字版本。'
  },
  {
    id: 'state',
    title: '状态订阅',
    path: 'aui/interactive/state',
    description: '让其他视图只订阅当前选择或某个读数。'
  },
  {
    id: 'swp',
    title: 'SWP 适配器',
    path: 'aui/interactive/adapters/swp',
    description: '在提供方与接收方之间传递进度和最终结果。'
  },
  {
    id: 'renderer',
    title: 'Svelte 渲染器',
    path: 'aui/interactive/renderer',
    description: '挂载 InteractiveRenderer，配置动效、输入回调与自定义渲染。'
  }
] as const;
export const interactivePresets = [
  ['minutes', '时长换算'],
  ['area', '正方形面积'],
  ['visual', '波形图解'],
  ['bars', '条形比较'],
  ['pictures', '比较配图'],
  ['schedule', '邀请草稿'],
  ['prism', '旋转棱柱'],
  ['geometry', '分段几何']
] as const;
export const loadingVariants = [
  ['region', '交互区域'],
  ['inline', '行内']
] as const;

export type InteractivePreset = (typeof interactivePresets)[number][0];

export type InteractiveModule = (typeof interactiveModules)[number];
export type Topic = Exclude<InteractiveModule['id'], 'renderer'>;
export function moduleHref(id: InteractiveModule['id']) {
  if (id === 'renderer') return '/docs/interactive-renderer';
  return id === 'start' ? '/docs/interactive' : '/docs/interactive/' + id;
}

// Recipes and component references are navigation destinations, not new SDK exports.
export const interactiveNav = [
  ...interactiveModules.map(({ id, title }) => ({ href: moduleHref(id), title })),
  { href: '/docs/interactive/custom', title: '自定义模块' },
  { href: '/docs/interactive-loading', title: '生成等待' }
];

export const interactiveGuides = [
  {
    label: '预制组件',
    href: moduleHref('protocol') + '#declarations',
    api: '@ui',
    description: '用滑块、图表、读数等已有控件组合回答。'
  },
  {
    label: '模型生成',
    href: moduleHref('prompt'),
    api: '@app',
    description: '让模型按问题编写可拖动、可分段绘制的交互图。'
  },
  {
    label: '自定义模块',
    href: '/docs/interactive/custom',
    api: 'renderItem',
    description: '由应用按需加载自己的 Svelte 组件，替换指定视图。'
  }
];
