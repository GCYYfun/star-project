import type { BotAvatarProps } from './engines/bot-avatars/types.js';

/** Four rounded lobes in BotAvatar's 100 × 100 body space. */
export const xingLingBot = {
  type: 'clover',
  path: 'M50 3 C62 3 67 10 71.5 19 Q74.5 25.5 81 28.5 C90 33 97 38 97 50 C97 62 90 67 81 71.5 Q74.5 74.5 71.5 81 C67 90 62 97 50 97 C38 97 33 90 28.5 81 Q25.5 74.5 19 71.5 C10 67 3 62 3 50 C3 38 10 33 19 28.5 Q25.5 25.5 28.5 19 C33 10 38 3 50 3Z',
  color: '#40bb9e',
  ink: '#ffffff',
  shading: 'glass',
  brightness: 1,
  saturation: 1,
  depth: 1.65,
  jumpEvery: 0,
  turn: 0.48
} as const satisfies BotAvatarProps;
