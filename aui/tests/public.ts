// Resolve the package export map without SvelteKit's ambient declarations.
// Host projects do not necessarily load Vite's declarations for stylesheets.
import type {
  AgentActivityProps,
  AgentPhase,
  VoiceBeamDemoProps,
  BotAvatarDemoProps,
  MetalFxDemoProps,
  DistortionWaveDemoProps,
  VoiceRingProps,
  LiquidItemProps,
  ImageGenerationProps
} from 'aui';

const phone: VoiceBeamDemoProps = { type: 'mobile', offset: 4.5, onLevel: (level) => level.toFixed(2) };
const phase: AgentPhase = 'waiting';
export const task: AgentActivityProps = { phase, label: 'Review changes' };
// @ts-expect-error Task progress does not decide a display phase.
export const invalidTask: AgentActivityProps = { label: 'Indexing', progress: 0.5 };
// @ts-expect-error Host actions are separate from display states.
export const invalidPhase: AgentPhase = 'approve';
const roster: BotAvatarDemoProps = { variant: 'roster' };
const input: MetalFxDemoProps = { variant: 'composer', onSend: (value) => value.trim() };
const wave: DistortionWaveDemoProps = { type: 'diagonal' };
const ring: VoiceRingProps = { type: 'mono', state: 'listening' };
const card: LiquidItemProps = { effect: 'bend' };
const picture: ImageGenerationProps = { images: ['/photo.jpg'] };
// @ts-expect-error Unsupported states must stay a type error.
const invalid: VoiceRingProps = { state: 'loading' };

export { phone, roster, input, wave, ring, card, picture, invalid };

import type {
  ToolCallProps,
  PermissionRequestProps,
  StreamingMessageProps,
  PermissionDecision
} from 'aui';
export const approved: PermissionDecision = 'allow';
// @ts-expect-error A decision cannot be a permanent grant.
export const permanent: PermissionDecision = 'always';
// @ts-expect-error Host must handle the user's choice.
export const noHandler: PermissionRequestProps = { title: 'Calendar', scope: 'Today' };
// @ts-expect-error The host must supply the execution state.
export const noState: ToolCallProps = { name: 'Lookup' };
// @ts-expect-error Streams take plain text.
export const htmlStream: StreamingMessageProps = { text: { html: 'content' } };

import {
  createTask,
  applyTaskEvent,
  type TaskChange,
  type TaskReceipt,
  type AgentTask,
  type AgentMessage
} from 'aui';
const queued = createTask({
  id: 'id',
  conversationId: 'thread',
  agentId: 'agent',
  title: 'Plan',
  createdAt: 1,
  steps: [{ id: 'review', title: 'Review' }]
});
const active = applyTaskEvent(queued, {
  type: 'start',
  taskId: 'id',
  revision: 1,
  at: 1,
  label: 'Started'
});
export const message: AgentMessage = {
  id: 'msg',
  conversationId: active.conversationId,
  agentId: active.agentId,
  role: 'assistant',
  parts: [{ type: 'task', task: active }],
  createdAt: 1
};
// @ts-expect-error Waiting for approval requires the exact action under review.
export const missingPreview: AgentTask = { ...queued, status: 'waiting_approval' };
// @ts-expect-error Decisions apply only to the request that created the option.
export const detachedChoice: TaskChange = { type: 'choose', optionId: 'slot' };
// @ts-expect-error A receipt identifies the submitted operation.
export const unidentifiedReceipt: TaskReceipt = { status: 'success', detail: 'Sent' };

import {
  xingLingBot,
  xingLingTones,
  xingLingStates,
  type XingLingState,
  xingLingMotifs,
  streamEffects,
  type BotAvatarProps,
  type StreamEffect,
  type XingLingTone,
  type XingLingMotif,
  type XingLingAvatarProps,
  type XingLingPickerProps
} from 'aui';
const tone: XingLingTone = 'iris';
const motif: XingLingMotif = 'halo';
export const appearance: XingLingAvatarProps = {
  tone,
  motif,
  size: 120,
  label: xingLingTones[tone].label + xingLingMotifs[motif]
};
export const picker: XingLingPickerProps = { tone, motif, detailed: true, state: 'listening' };
export const states: readonly XingLingState[] = xingLingStates.map(([id]) => id);
export const toolAvatar: XingLingAvatarProps = { state: 'tool' };
// @ts-expect-error Task feedback belongs to the XingLing series.
export const unsupportedPose: BotAvatarProps = { state: 'tool' };
export const personal: BotAvatarProps = { ...xingLingBot, state: 'working' };
export const arrivals: readonly StreamEffect[] = streamEffects;
export const waveArrival: StreamingMessageProps = { text: 'Hello', effect: 'wave' };
// @ts-expect-error Static or motionless display is controlled by paused.
export const invalidArrival: StreamingMessageProps = { text: '', effect: 'random' };

import type { SourceListProps, CodeResultProps } from 'aui';
export const sources: SourceListProps = { items: [{ label: 'API', href: '/docs' }], limit: 2 };
export const code: CodeResultProps = { code: '<button>Submit</button>', wrap: true };
// @ts-expect-error Results require both a user-visible label and a link.
export const badResult: SourceListProps = { items: [{ href: '/docs' }] };

import type {
  AttachmentUploader,
  AttachmentUploads,
  ActionState,
  ActionRequestProps,
  ChatComposerProps,
  TaskPlanProps
} from 'aui';

export const transport: AttachmentUploader = async (file, { signal, attempt, report }) => {
  if (signal.aborted || attempt < 1) return;
  report(file.size ? 0.5 : 1);
  // @ts-expect-error Progress is a fraction, not a formatted label.
  report('50%');
};
export function bindUploads(uploads: AttachmentUploads): ChatComposerProps['uploads'] {
  return uploads;
}
export const composer: ChatComposerProps = {
  reasoning: 'standard',
  files: [],
  onSend(text, level, files) {
    void text;
    void level;
    files.map((file) => file.name);
    // @ts-expect-error The host clears its bound draft, not the send snapshot.
    files.pop();
  }
};
// @ts-expect-error A chat draft needs a host to receive send intents.
export const unhandledComposer: ChatComposerProps = { value: 'draft' };
export const change: CodeResultProps = { code: '-line\n+new', diff: true };
export const plan: TaskPlanProps = {
  task: { ...active, tools: [{ id: 'calendar', name: 'Calendar', status: 'running' }] }
};
export const approval: ActionRequestProps = {
  state: { status: 'waiting_approval', action: { id: 'edit', title: 'Apply', fields: [] } },
  onDecision: (id, decision) => {
    void id;
    void decision;
  }
};
// @ts-expect-error The submitted action snapshot cannot be omitted.
export const noAction: ActionState = { status: 'submitted' };
export const noReference: ActionState = {
  status: 'resolved',
  // @ts-expect-error A lookup result must refer to the original operation.
  receipt: { status: 'unknown', detail: 'Waiting' }
};

import type { InteractiveRendererProps } from 'aui';
import type { InteractiveRendererProps as RendererProps } from 'aui/interactive/renderer';
import { InteractiveRuntime } from 'aui/interactive/runtime';
import { createChatHistory, type ChatQuestion } from 'aui/interactive/adapters/swp';
import { createChatInstructions } from 'aui/interactive/prompt';
import { hasUIContent, type UIExpression, type UIFrame, type UIInput } from 'aui/interactive/protocol';
import { StreamingCompiler } from 'aui/interactive/compiler';
import { createStateAdapter } from 'aui/interactive/state';
import { createInteractiveStream } from 'aui/interactive';
// @ts-expect-error The component barrel does not expose the retired SDK.
import type { AnswerRuntime } from 'aui';
export const compiler = new StreamingCompiler('example');
export const status = createStateAdapter(
  createInteractiveStream('state').runtime.state,
  (s) => s.status
);

export const visual: InteractiveRendererProps = {
  runtime: new InteractiveRuntime('example'),
  onInput: (input: UIInput) => String(input.value)
};
export const renderer: RendererProps = visual;
export const prepared: string = createChatInstructions({ instructions: 'Be concise.' });
export const readable: boolean = hasUIContent(visual.runtime.snapshot.items);
export const followup: ChatQuestion = {
  question: 'What is the current value?',
  assistant: 'standard',
  history: createChatHistory([{ user: 'Show the curve', answer: visual.runtime.snapshot }])
};
export const formula: UIExpression = ['*', '$hours', 60];
// @ts-expect-error Only bounded numeric expressions are part of this vocabulary.
export const invalidExpression: UIExpression = ['eval', '$hours'];
// @ts-expect-error UI frames cannot approve a request.
export const invalidApproval: UIFrame['blocks'][number] = { type: 'approve', id: 'request' };
