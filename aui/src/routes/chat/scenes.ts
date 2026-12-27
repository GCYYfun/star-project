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
  }
} as const;
export type SceneId = keyof typeof scenes;
export const sceneIds = Object.keys(scenes) as SceneId[];

export const sceneParts: Record<SceneId, readonly ScenePart[]> = {
  meeting: [['TaskPlan', 'tools'], ['ChoiceRequest'], ['ActionRequest', 'invite'], ['StreamingMessage']],
  review: [
    ['ActionRequest', 'diff'],
    ['CodeResult', 'diff']
  ],
  tools: [['ToolCall', 'success'], ['StreamingMessage'], ['SourceList', 'compact']],
  permission: [['PermissionRequest', 'calendar'], ['ToolCall'], ['StreamingMessage']],
  stream: [['AgentActivity', 'thinking'], ['StreamingMessage']]
};
