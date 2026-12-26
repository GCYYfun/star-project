// Public fixtures from sites/home/src/distortion-waves/Components.tsx.
import { defaultStyle, type WaveType } from '../../engines/distortion-waves/model.js';
import type { WaveStyleInput } from '../../engines/distortion-waves/controller.js';
export type Scene = WaveType | 'diagonal';
export const reviewRows = [
  ['From', 'Everyday ·· 4821'],
  ['Arrives', 'In seconds'],
  ['Fee', 'Free'],
  ['Note', 'Studio rent']
];
export const features = [
  'Balance goes to $85.73 right away',
  'Use credits for document rewrites',
  'Credits never expire'
];
const FIGURES =
  'Stablecoin volume grew 38% this quarter, driven by faster settlement on Solana and two new payout partners. Average fees fell to $0.002 per transfer.';

/* The draft as in the design, and its rewrite. Each press of Rewrite carries
   the card to the other one. */
export const docs = [
  { heading: 'Q3 at a glance', body: [FIGURES, `${FIGURES}...`] },
  {
    heading: 'A strong third quarter',
    body: [
      'Transfers settled faster and cost less this quarter. Stablecoin volume rose 38% as Solana settlement sped up and two payout partners went live.',
      'The average fee is now $0.002 per transfer, and most payments arrive in seconds. Three more payout corridors open next quarter...'
    ]
  }
];

export const corner = { x: -1, y: -1, w: 2, h: 2 };
export function styleFor(scene: Scene, lean: boolean) {
  const kind = scene === 'diagonal' ? 'center' : scene;
  const { type, palette, cornerRadius, ...options } = defaultStyle(kind);
  const style: WaveStyleInput = options;
  if (scene === 'vertical' && !lean) style.orientation = 0;
  if (scene === 'diagonal') {
    Object.assign(style, {
      anticipation: 0,
      pull: 0,
      inhale: 0,
      gatherGlow: 0,
      gatherDots: 0,
      travel: 4.287,
      strength: 0.3,
      rimStrength: 0.3,
      hairlineOpacity: 0.9,
      linger: -0.437,
      rimFade: 3.137,
      hairlineLinger: 1.2,
      hairlineFade: 3.75,
      particleLife: options.particleLife / 0.8
    });
  }
  return { kind, style, anticipation: options.anticipation, travel: options.travel };
}
