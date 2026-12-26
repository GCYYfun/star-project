// Resolve the package export map without SvelteKit's ambient declarations.
// Host projects do not necessarily load Vite's declarations for stylesheets.
import type {
  AgentActivityProps,
  AnswerViewProps,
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
import { AnswerRuntime, type AnswerExpression, type AnswerFrame, type AnswerInput } from 'aui/answer';
export const visual: AnswerViewProps = {
  runtime: new AnswerRuntime('example'),
  onInput: (input: AnswerInput) => String(input.value)
};
export const formula: AnswerExpression = ['*', '$hours', 60];
// @ts-expect-error Only bounded numeric expressions are part of this vocabulary.
export const invalidExpression: AnswerExpression = ['eval', '$hours'];
// @ts-expect-error UI frames cannot approve a request.
export const invalidApproval: AnswerFrame['blocks'][number] = { type: 'approve', id: 'request' };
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
