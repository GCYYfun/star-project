import { interactivePresets, loadingVariants } from './docs/interactive/catalog.js';
import type { ComponentProps } from 'svelte';
import type { AgentName, Doc } from './docs/registry.js';
import { loadExample, exampleCode } from './docs/examples.js';

// Constrain each preset to the source example's actual prop, without eagerly
// importing any Svelte module on the home page.
type Examples = {
  InteractiveRenderer: typeof import('./docs/examples/InteractiveRenderer.svelte').default;
  InteractiveLoading: typeof import('./docs/examples/InteractiveLoading.svelte').default;
  ChatComposer: typeof import('./docs/examples/ChatComposer.svelte').default;
  Dictation: typeof import('./docs/examples/Dictation.svelte').default;
  VoiceMode: typeof import('./docs/examples/VoiceMode.svelte').default;
  StreamingMessage: typeof import('./docs/examples/StreamingMessage.svelte').default;
  CodeResult: typeof import('./docs/examples/CodeResult.svelte').default;
  AgentActivity: typeof import('./docs/examples/AgentActivity.svelte').default;
  TaskPlan: typeof import('./docs/examples/TaskPlan.svelte').default;
  ToolCall: typeof import('./docs/examples/ToolCall.svelte').default;
  SourceList: typeof import('./docs/examples/SourceList.svelte').default;
  ChoiceRequest: typeof import('./docs/examples/ChoiceRequest.svelte').default;
  PermissionRequest: typeof import('./docs/examples/PermissionRequest.svelte').default;
  ActionRequest: typeof import('./docs/examples/ActionRequest.svelte').default;
};
export type ScenePart = {
  [N in AgentName]: readonly [
    component: N,
    preset?: NonNullable<ComponentProps<Examples[N]>['initial']>
  ];
}[AgentName];
type Controls = {
  [N in AgentName]: {
    label: string;
    items: [NonNullable<ComponentProps<Examples[N]>['initial']>, string][];
  };
};
const controls: Controls = {
  InteractiveRenderer: {
    label: '示例',
    items: interactivePresets.map(([id, label]) => [id, label])
  },
  InteractiveLoading: {
    label: '展示位置',
    items: loadingVariants.map(([id, label]) => [id, label])
  },
  ChatComposer: {
    label: '输入状态',
    items: [
      ['empty', '空白'],
      ['draft', '草稿'],
      ['attachments', '多附件'],
      ['upload', '模拟上传'],
      ['preview', '附件预览'],
      ['sending', '回复中']
    ]
  },
  Dictation: {
    label: '听写阶段',
    items: [
      ['review', '待确认'],
      ['listening', '听写中'],
      ['ready', '就绪']
    ]
  },
  VoiceMode: {
    label: '对话状态',
    items: [
      ['listening', '聆听'],
      ['thinking', '思考'],
      ['speaking', '回复'],
      ['ready', '就绪']
    ]
  },
  StreamingMessage: {
    label: '文字动效',
    items: [
      ['fade', '淡入'],
      ['typewriter', '打字机'],
      ['scale', '缩放'],
      ['rise', '上浮'],
      ['wave', '波浪']
    ]
  },
  CodeResult: {
    label: '显示方式',
    items: [
      ['numbered', '行号'],
      ['diff', '差异'],
      ['plain', '纯文本'],
      ['wrap', '自动换行']
    ]
  },
  AgentActivity: {
    label: '工作阶段',
    items: [
      ['searching', '检索'],
      ['thinking', '思考'],
      ['streaming', '撰写'],
      ['completed', '完成']
    ]
  },
  TaskPlan: {
    label: '展示内容',
    items: [
      ['steps', '步骤'],
      ['tools', '附带工具'],
      ['compact', '收起']
    ]
  },
  ToolCall: {
    label: '调用结果',
    items: [
      ['success', '完成'],
      ['running', '查询中'],
      ['error', '失败']
    ]
  },
  SourceList: {
    label: '来源展示',
    items: [
      ['compact', '行内'],
      ['short', '列表'],
      ['full', '全部']
    ]
  },
  ChoiceRequest: {
    label: '选项状态',
    items: [
      ['all', '可选择'],
      ['conflict', '时间冲突']
    ]
  },
  PermissionRequest: {
    label: '访问范围',
    items: [
      ['calendar', '日历'],
      ['files', '文件'],
      ['location', '位置']
    ]
  },
  ActionRequest: {
    label: '确认场景',
    items: [
      ['diff', '文件修改'],
      ['invite', '发送邀请'],
      ['delayed', '核对结果']
    ]
  }
};

export async function loadVariant(doc: Doc) {
  if (!Object.hasOwn(controls, doc.name)) throw new Error('Missing controls for ' + doc.name);
  const [Example, source] = await Promise.all([loadExample(doc.name), exampleCode(doc.name)]);
  return { doc, Example, source, options: controls[doc.name as AgentName] };
}
export type Variant = Awaited<ReturnType<typeof loadVariant>>;

// Preserve the public prop types and all callbacks in the copied component.
// A literal object in place of $props() would narrow the other valid states away.
export function configuredExample(source: string, props: { initial: string; rate?: number }) {
  const initial = /\binitial\s*=\s*'\w+'/;
  const rate = /\brate\s*=\s*undefined/;
  if (!initial.test(source) || (props.rate !== undefined && !rate.test(source))) {
    throw new Error('Missing example prop defaults');
  }
  const configured = source.replace(initial, () => "initial = '" + props.initial + "'");
  return props.rate === undefined ? configured : configured.replace(rate, 'rate = ' + props.rate);
}
