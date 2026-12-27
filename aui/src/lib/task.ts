import type { SourceItem } from './SourceList.svelte';
import type { StreamStatus } from './StreamingMessage.svelte';

export type TaskStep = { id: string; title: string };
export type ChoiceOption = Readonly<{ id: string; label: string; detail?: string; disabled?: boolean }>;
export type TaskChoice = Readonly<{ id: string; title: string; options: readonly ChoiceOption[] }>;
/** Only include information the host intends the viewer to see. */
export type TaskAction = {
  readonly id: string;
  readonly title: string;
  readonly fields: readonly { readonly label: string; readonly value: string }[];
  readonly description?: string;
};
type Receipt<S extends string> = { actionId: string; status: S; detail: string; reference?: string };
export type TaskReceipt =
  Receipt<'success'> | Receipt<'unknown'> | Receipt<'rejected' | 'failed' | 'expired'>;

export type TaskTool = { id: string; name: string; input?: string } & (
  | { status: 'running' | 'denied' | 'cancelled' }
  | { status: 'success'; output: string }
  | { status: 'error'; error: string }
);

export type TaskChange =
  | { type: 'start' | 'pause' | 'resume' | 'advance' | 'cancel' | 'complete' }
  | { type: 'tool_start'; tool: { id: string; name: string; input?: string } }
  | { type: 'tool_result'; toolId: string; output: string }
  | { type: 'tool_error'; toolId: string; error: string }
  | { type: 'ask'; choice: TaskChoice }
  | { type: 'choose'; requestId: string; optionId: string }
  | { type: 'review'; action: TaskAction }
  | { type: 'submit' | 'deny'; actionId: string }
  | { type: 'receipt'; receipt: TaskReceipt }
  | { type: 'fail'; reason: string };

/** A host-issued fact, not a command. Times are milliseconds since the Unix epoch. */
export type TaskEvent = TaskChange & { taskId: string; revision: number; at: number; label: string };
export type TaskSpec = {
  id: string;
  conversationId: string;
  agentId: string;
  title: string;
  steps: readonly TaskStep[];
  createdAt: number;
};

type TaskState =
  | { status: 'queued' }
  | { status: 'running' }
  | { status: 'paused' }
  | { status: 'waiting_input'; choice: TaskChoice }
  | { status: 'waiting_approval'; action: TaskAction }
  | { status: 'submitted'; action: TaskAction }
  | { status: 'unknown'; action: TaskAction; receipt: Receipt<'unknown'> }
  | { status: 'completed'; receipt?: Receipt<'success'> }
  | { status: 'failed'; reason: string; receipt?: Receipt<'failed' | 'rejected' | 'expired'> }
  | { status: 'cancelled'; reason: 'stopped' | 'denied' };

export type TaskStatus = TaskState['status'];
type TaskData = TaskSpec & {
  revision: number;
  updatedAt: number;
  /** Index of the current step, or the last step on completion. */
  stepIndex: number;
  tools: readonly TaskTool[];
  events: readonly TaskEvent[];
};
export type AgentTask = TaskData & TaskState;

export type MessagePart =
  | { type: 'text'; text: string; status: StreamStatus }
  | { type: 'code'; code: string }
  | { type: 'image'; src: string; alt: string }
  | { type: 'activity'; label: string }
  | {
      type: 'tool';
      tool: TaskTool;
      links?: readonly SourceItem[];
    }
  | { type: 'permission'; id: string; title: string; scope: string }
  | { type: 'choice'; choice: TaskChoice }
  | { type: 'action'; action: TaskAction }
  | { type: 'receipt'; receipt: TaskReceipt }
  | { type: 'task'; task: AgentTask };

export type AgentMessage = {
  id: string;
  conversationId: string;
  agentId?: string;
  role: 'user' | 'assistant' | 'system';
  parts: MessagePart[];
  createdAt: number;
};

function distinctIds(items: readonly { id: string }[]) {
  return (
    items.every((item) => item.id.trim()) && new Set(items.map((item) => item.id)).size === items.length
  );
}

export function createTask(spec: TaskSpec): AgentTask {
  if (
    !spec.id.trim() ||
    !spec.agentId.trim() ||
    !spec.conversationId.trim() ||
    !spec.title.trim() ||
    !Number.isFinite(spec.createdAt) ||
    !spec.steps.length ||
    !distinctIds(spec.steps) ||
    spec.steps.some((step) => !step.title.trim())
  )
    throw new TypeError(
      'A task requires an identity, a timestamp and a non-empty plan with unique step IDs.'
    );
  return {
    id: spec.id,
    agentId: spec.agentId,
    conversationId: spec.conversationId,
    title: spec.title,
    createdAt: spec.createdAt,
    steps: spec.steps.map((step) => ({ ...step })),
    status: 'queued',
    revision: 0,
    updatedAt: spec.createdAt,
    stepIndex: 0,
    tools: [],
    events: []
  };
}

/**
 * Project an ordered event onto a task. An unchanged reference signals a stale or illegal
 * transition. A revision gap requires the host to recover missing events before resuming.
 */
export function applyTaskEvent(task: AgentTask, event: TaskEvent): AgentTask {
  if (
    event.taskId !== task.id ||
    event.revision !== task.revision + 1 ||
    !Number.isFinite(event.at) ||
    event.at < task.updatedAt ||
    !event.label.trim()
  )
    return task;
  const { id, agentId, conversationId, title, steps, createdAt, tools, events, stepIndex, status } =
    task;
  const last = stepIndex === steps.length - 1;
  const busy = tools.some((tool) => tool.status === 'running');
  const idle = status === 'running' && !busy;
  // Rebuild the base explicitly. Leaving a wait must remove its old request or approval.
  function next(
    state: TaskState,
    changes: Partial<Pick<TaskData, 'stepIndex' | 'tools'>> = {},
    record: TaskEvent = event
  ): AgentTask {
    return {
      id,
      agentId,
      conversationId,
      title,
      steps,
      createdAt,
      stepIndex,
      tools,
      ...changes,
      revision: event.revision,
      updatedAt: event.at,
      events: [...events, { ...record }],
      ...state
    };
  }
  const stopTools = () =>
    tools.map((tool): TaskTool => (tool.status === 'running' ? { ...tool, status: 'cancelled' } : tool));
  if (status === 'completed' || status === 'failed' || status === 'cancelled') return task;
  if (status === 'submitted' || status === 'unknown') {
    if (event.type !== 'receipt' || event.receipt.actionId !== task.action.id) return task;
    const receipt = { ...event.receipt };
    if (
      !receipt.detail.trim() ||
      !['success', 'unknown', 'failed', 'expired', 'rejected'].includes(receipt.status)
    )
      return task;
    const record = { ...event, receipt };
    if (receipt.status === 'unknown')
      return status === 'unknown'
        ? task
        : next({ status: 'unknown', action: task.action, receipt }, {}, record);
    if (receipt.status === 'success')
      return last
        ? next({ status: 'completed', receipt }, {}, record)
        : next({ status: 'running' }, { stepIndex: stepIndex + 1 }, record);
    return next({ status: 'failed', receipt, reason: receipt.detail }, {}, record);
  }
  switch (event.type) {
    case 'start':
      return status === 'queued' ? next({ status: 'running' }) : task;
    case 'pause':
      return status === 'running' ? next({ status: 'paused' }) : task;
    case 'resume':
      return status === 'paused' ? next({ status: 'running' }) : task;
    case 'cancel':
      return next({ status: 'cancelled', reason: 'stopped' }, { tools: stopTools() });
    case 'fail':
      return status === 'running'
        ? next({ status: 'failed', reason: event.reason }, { tools: stopTools() })
        : task;
    case 'advance':
      return idle && !last ? next({ status: 'running' }, { stepIndex: stepIndex + 1 }) : task;
    case 'complete':
      return idle && last ? next({ status: 'completed' }) : task;
    case 'tool_start': {
      const tool = { ...event.tool };
      if (
        status !== 'running' ||
        !tool.id.trim() ||
        !tool.name.trim() ||
        tools.some((item) => item.id === tool.id)
      )
        return task;
      return next(
        { status: 'running' },
        { tools: [...tools, { ...tool, status: 'running' }] },
        { ...event, tool }
      );
    }
    case 'tool_result':
    case 'tool_error': {
      if (
        status !== 'running' ||
        !tools.some((tool) => tool.id === event.toolId && tool.status === 'running')
      )
        return task;
      const updated = tools.map((tool): TaskTool =>
        tool.id !== event.toolId
          ? tool
          : event.type === 'tool_result'
            ? { ...tool, status: 'success', output: event.output }
            : { ...tool, status: 'error', error: event.error }
      );
      return next({ status: 'running' }, { tools: updated });
    }
    case 'ask': {
      const { choice } = event;
      if (
        (!idle && status !== 'waiting_approval') ||
        !choice.id.trim() ||
        !choice.title.trim() ||
        !distinctIds(choice.options) ||
        choice.options.some((o) => !o.label.trim()) ||
        !choice.options.some((o) => !o.disabled) ||
        events.some((item) => item.type === 'ask' && item.choice.id === choice.id)
      )
        return task;
      const snapshot = Object.freeze({
        ...choice,
        options: Object.freeze(choice.options.map((o) => Object.freeze({ ...o })))
      });
      return next({ status: 'waiting_input', choice: snapshot }, {}, { ...event, choice: snapshot });
    }
    case 'choose':
      return status === 'waiting_input' &&
        event.requestId === task.choice.id &&
        task.choice.options.some((o) => o.id === event.optionId && !o.disabled)
        ? next({ status: 'running' })
        : task;
    case 'review': {
      const { action } = event;
      if (
        !idle ||
        !action.id.trim() ||
        !action.title.trim() ||
        !action.fields.length ||
        action.fields.some((field) => !field.label.trim() || !field.value.trim()) ||
        events.some((item) => item.type === 'review' && item.action.id === action.id)
      )
        return task;
      const snapshot = Object.freeze({
        ...action,
        fields: Object.freeze(action.fields.map((field) => Object.freeze({ ...field })))
      });
      return next({ status: 'waiting_approval', action: snapshot }, {}, { ...event, action: snapshot });
    }
    case 'deny':
    case 'submit':
      if (status !== 'waiting_approval' || task.action.id !== event.actionId) return task;
      return event.type === 'deny'
        ? next({ status: 'cancelled', reason: 'denied' })
        : next({ status: 'submitted', action: task.action });
    default:
      return task;
  }
}
