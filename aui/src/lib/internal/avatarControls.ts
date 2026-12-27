import type { BotAvatarState } from '../engines/bot-avatars/types.js';

export const avatarSizes = [
  [32, '32 px'],
  [64, '64 px'],
  [96, '96 px'],
  [144, '144 px']
] as const;

export const avatarStates = [
  ['default', '待机'],
  ['working', '工作'],
  ['sleeping', '睡眠']
] as const satisfies readonly (readonly [BotAvatarState, string])[];

export const xingLingStates = [
  ...avatarStates,
  ['thinking', '思考'],
  ['tool', '调用工具'],
  ['waiting', '待确认'],
  ['listening', '聆听'],
  ['speaking', '说话'],
  ['streaming', '写回复']
] as const;
export type XingLingState = (typeof xingLingStates)[number][0];

export const avatarSpeed = { label: '速度', min: 0.15, max: 2.5, step: 0.05, unit: '×' } as const;
