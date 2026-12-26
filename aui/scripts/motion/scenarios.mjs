// Each step advances virtual time by ms *after* applying the input. Keeping
// one mounted instance through every step also checks interrupted transitions.
export const scenarios = [];
function add(kind, name, props, steps) {
  scenarios.push({ kind, name: kind + '-' + name, props, steps });
}

const dark = { theme: 'dark' };
const move = (x, y, ms) => ({ pointer: [x, y], ms });
const click = (ms) => ({ click: true, ms });
const patch = (props, ms) => ({ props, ms });
const call = (method, ms, options) => ({ method, options, ms });
const switchOff = [
  click(48),
  patch({ active: false }, 192),
  { ms: 400 },
  patch({ active: true }, 320),
  { ms: 416 }
];

for (const size of ['sm', 'md', 'line', 'pulse-inner', 'pulse-outside']) {
  const props = { ...dark, size, borderRadius: 32 };
  add('BorderBeam', size, props, [{ ms: 96 }, { ms: 544 }, { ms: 464 }, ...switchOff]);
  add('BorderBeam', 'dither-' + size, { ...props, look: 'dither' }, [
    { ms: 240 },
    { ms: 448 },
    patch({ mood: 'confused' }, 288),
    patch({ mood: 'frustrated' }, 288),
    patch({ done: true }, 432),
    patch({ done: false, active: false }, 64),
    patch({ active: true }, 656)
  ]);
}
for (const type of ['default', 'pill', 'mobile'])
  for (const look of ['glow', 'dither'])
    add('VoiceBeam', type + '-' + look, { ...dark, type, look, level: 0, borderRadius: 32 }, [
      { ms: 144 },
      { ms: 528 },
      patch({ level: 0.92 }, 96),
      { ms: 256 },
      patch({ level: 0.05 }, 256),
      ...switchOff
    ]);

for (const effect of ['morph', 'move', 'bend', 'melt']) {
  const pair = (offset, y = 0) =>
    [0, 1].map((i) => ({ effect, radius: 27, x: i ? -offset : offset, y: i ? -y : y }));
  add('Liquid', effect, { fill: '#87cdfe', items: pair(-40) }, [
    { ms: 96 },
    patch({ items: pair(-10, 2) }, 64),
    patch({ items: pair(8, 8) }, 96),
    { ms: 176 },
    patch({ items: pair(-24) }, 128),
    { ms: 464 },
    { click: [177, 180], ms: 80 }
  ]);
}
for (const type of ['vertical', 'horizontal', 'center']) {
  add('DistortionWave', type, { type, revealed: false, reducedMotion: 'never' }, [
    { ms: 96 },
    call('prepare', 160),
    click(0),
    patch({ revealed: true }, 144),
    { ms: 288 },
    { ms: 1376 },
    { ms: 3408 },
    click(0),
    patch({ revealed: false }, 320),
    patch({ revealed: true }, 288),
    { ms: 1568 },
    { ms: 3408 },
    click(0),
    patch({ revealed: false }, 5008),
    click(16),
    patch({ scrub: 0.44 }, 128)
  ]);
}
const bend = [
  { ms: 32 },
  { ms: 64 },
  move(265, 176, 256),
  move(327, 189, 224),
  { down: true, ms: 96 },
  { up: true, ms: 176 },
  move(16, 16, 368)
];
for (const preset of ['chromatic', 'gold', 'silver']) {
  add('MetalFx', preset, { ...dark, preset, bend: true }, bend);
}
add('MetalFx', 'circle', { ...dark, variant: 'circle', preset: 'silver', bend: true }, bend);
add('MetalBadge', 'highlight', dark, [...bend, patch({ scale: 1.2 }, 256)]);
add('MetalText', 'highlight', { ...dark, font: '600 32px/1.2 sans-serif', color: '#868686' }, [
  ...bend,
  patch({ color: '#ffc15b' }, 256)
]);
for (const preset of ['pixels-organic', 'pixels-mechanic', 'sweep-gradient']) {
  add('ImageGeneration', preset, { ...dark, preset, borderRadius: 28 }, [
    { ms: 160 },
    call('triggerReveal', 80, { hold: 'manual' }),
    { ms: 528 },
    { ms: 1120 },
    { ms: 1632 },
    call('triggerRegenerate', 256, { durationMs: 512 }),
    { ms: 416 },
    { ms: 1056 },
    { ms: 2240 },
    call('triggerHide', 144),
    { ms: 368 }
  ]);
}

add(
  'ImageGeneration',
  'automatic',
  {
    ...dark,
    preset: 'pixels-organic',
    autoReveal: true,
    revealInitialDelay: 0.16,
    revealDelayRange: [0.25, 0.25],
    revealHoldMs: 400
  },
  [
    { ms: 96 },
    { ms: 224 },
    patch({ speed: 1.5 }, 400),
    patch({ pixelScale: 1.25 }, 512),
    { ms: 2176 },
    { ms: 288 },
    { ms: 416 },
    { ms: 480 }
  ]
);
add('ImageGeneration', 'pause', { ...dark, preset: 'pixels-mechanic' }, [
  { ms: 112 },
  call('triggerReveal', 336, { hold: 'manual' }),
  { ms: 320 },
  patch({ paused: true }, 304),
  { ms: 512 },
  patch({ paused: false }, 352),
  { ms: 2800 },
  call('triggerHide', 352)
]);
for (const kind of ['VoiceBeam', 'BorderBeam'])
  add(kind, 'interrupt', { ...dark, active: false }, [
    { ms: 80 },
    patch({ active: true }, 288),
    patch({ active: false }, 160),
    patch({ active: true }, 176),
    { ms: 320 },
    { ms: 320 },
    { ms: 480 },
    click(16)
  ]);
for (const state of [
  'working',
  'searching',
  'solving',
  'listening',
  'connecting',
  'weaving',
  'composing',
  'breathing',
  'shaping'
])
  add('ThinkingOrb', state, { ...dark, state, size: 64, gravity: true }, [
    { ms: 64 },
    move(260, 196, 192),
    move(297, 208, 160),
    move(20, 20, 272),
    patch({ dots: 1.4, dotSize: 1.2, speed: 1.5 }, 288),
    patch({ paused: true }, 144),
    patch({ paused: false }, 96)
  ]);
for (const shading of ['flat', 'crisp', 'smooth', 'plastic', 'fabric'])
  add('BotAvatar', shading, { ...dark, type: 'clover', size: 144, seed: 0.35, shading }, [
    { ms: 112 },
    move(310, 136, 240),
    click(112),
    { ms: 272 },
    move(36, 288, 240),
    patch({ state: 'working' }, 496),
    patch({ state: 'sleeping' }, 800),
    patch({ state: 'default' }, 368)
  ]);

for (const kind of ['VoiceOrb', 'VoiceRing']) {
  const types =
    kind === 'VoiceOrb'
      ? ['orbit', 'sash', 'signal', 'swell', 'pixel', 'aura-mono', 'aura']
      : ['ring', 'mono'];
  for (const type of types)
    add(kind, type, { ...dark, type, size: 200, level: 0, state: 'idle', hoverBend: true }, [
      { ms: 112 },
      move(314, 176, 240),
      patch({ level: 0.92, state: 'listening' }, 128),
      { ms: 240 },
      patch({ level: 0.26, emotion: 'positive' }, 272),
      patch({ level: 0, state: 'processing' }, 432),
      patch({ level: 0.76, state: 'speaking', direction: -0.5 }, 288),
      patch({ direction: 0.8 }, 304)
    ]);
}

const shapes = [
  'clover',
  'flower',
  'triangle',
  'square',
  'blob',
  'ghost',
  'circle',
  'drop',
  'star',
  'droid',
  'mech',
  'alien',
  'hexagon',
  'cat',
  'cloud',
  'pill',
  'pebble',
  'puddle'
];
for (const [n, type] of shapes.entries()) {
  add(
    'BotAvatar',
    'shape-' + type,
    { ...dark, type, size: 96, seed: 0.17 + n * 0.031, shading: 'plastic' },
    [
      { ms: 80 },
      move(282, 171, 208),
      click(96),
      move(185, 224, 208),
      patch({ state: 'working' }, 512),
      patch({ state: 'sleeping' }, 464),
      patch({ state: 'default' }, 400)
    ]
  );
}
add('BotAvatar', 'wardrobe', { ...dark, type: 'clover', seed: 0.88, size: 96, shading: 'plastic' }, [
  { ms: 160 },
  patch({ hat: 'crown', glasses: 'round' }, 256),
  move(278, 166, 208),
  click(80),
  patch({ hat: 'beanie', glasses: 'none', headphones: true }, 256),
  patch({ face: 'mouth', bowTie: true }, 336),
  patch({ shading: 'smooth' }, 160),
  patch({ type: 'star' }, 384)
]);
add(
  'DistortionWave',
  'diagonal',
  {
    type: 'center',
    palette: 'mono',
    source: { x: -1, y: -1, w: 2, h: 2 },
    reducedMotion: 'never',
    waveStyle: {
      anticipation: 0,
      pull: 0,
      inhale: 0,
      gatherGlow: 0,
      gatherDots: 0,
      strength: 0.3,
      rimStrength: 0.3
    },
    revealed: false
  },
  [
    { ms: 64 },
    call('prepare', 160),
    click(0),
    patch({ revealed: true }, 176),
    { ms: 304 },
    { ms: 656 },
    { ms: 2496 },
    click(0),
    patch({ revealed: false }, 272),
    { ms: 4432 },
    click(16)
  ]
);
for (const look of ['glow', 'dither']) {
  add(
    'VoiceBeam',
    'motion-' + look,
    { ...dark, level: 0.12, look, type: 'default', pixelMagnet: 0, borderRadius: 32 },
    [
      { ms: 144 },
      { ms: 608 },
      patch({ level: 0.9, motion: { gather: 0.35, offset: 0.3, stretch: 0.4 } }, 192),
      patch(
        { motion: { gather: 1, offset: -0.7, stretch: 1, heldLevel: 0.78, cornerFollow: 0.9 } },
        224
      ),
      patch({ motion: { gather: 1, offset: 0.83, stretch: 0.6, heldLevel: 0.66 } }, 256),
      patch({ motion: null, level: 0.42 }, 320),
      click(176)
    ]
  );
  add('BorderBeam', 'tuning-' + look, { ...dark, look, size: 'md', borderRadius: 32 }, [
    { ms: 112 },
    { ms: 512 },
    patch({ strength: 0.37, duration: 1.84 }, 192),
    patch({ strength: 1, colorVariant: 'mono' }, 224),
    patch({ size: 'pulse-outside' }, 400),
    patch({ size: 'line', theme: 'light' }, 192),
    click(472)
  ]);
}
const dissolving = (shift, strength) =>
  [-1, 1].map((n) => ({ effect: 'morph', observe: true, radius: 26, x: n * shift, dissolve: strength }));
add('Liquid', 'dissolve', { fill: '#95cfff', items: dissolving(22, 0.32) }, [
  { ms: 112 },
  patch({ items: dissolving(2, 0.67) }, 48),
  { ms: 112 },
  patch({ items: dissolving(-4, 0.93) }, 64),
  patch({ items: dissolving(9, 0.4) }, 96),
  { ms: 400 },
  { click: [189, 180], ms: 64 }
]);
const slide = (x, delay, transition) => [{ effect: 'morph', radius: 24, x, y: -8, transition, delay }];
add('Liquid', 'spring', { fill: '#a9d3fc', items: slide(0, 0, 'bouncy') }, [
  { ms: 64 },
  patch({ items: slide(82, 48, 'bouncy') }, 32),
  { ms: 64 },
  { ms: 128 },
  patch({ items: slide(-53, 0, 'bouncy') }, 96),
  { ms: 112 },
  patch({ items: slide(51, 0, 'smooth') }, 64),
  { ms: 480 }
]);
add(
  'VoiceRing',
  'edges',
  { ...dark, type: 'ring', level: 0.82, size: 240, direction: -1, directionMargin: 15 },
  [
    { ms: 80 },
    { ms: 480 },
    { ms: 928 },
    patch({ direction: 1 }, 192),
    { ms: 384 },
    { ms: 1200 },
    patch({ direction: 0 }, 304),
    patch({ paused: true }, 160),
    { ms: 464 },
    patch({ paused: false }, 416)
  ]
);
add('VoiceOrb', 'dynamic', { ...dark, type: 'sash', level: 0.35, size: 184, state: 'listening' }, [
  { ms: 80 },
  patch({ direction: 0.2, color: '#ff6600' }, 192),
  patch({ direction: -1, type: 'aura', size: 248 }, 256),
  patch({ level: 0.93, emotion: 'calm' }, 304),
  patch({ level: 0.17, emotion: 'negative', direction: 0.9 }, 320),
  patch({ theme: 'light', direction: 0, speed: 1.5 }, 224),
  { ms: 464 }
]);
add('ThinkingOrb', 'dynamic', { ...dark, state: 'listening', size: 64 }, [
  { ms: 80 },
  patch({ state: 'solving', size: 32 }, 288),
  patch({ state: 'searching', size: 20 }, 192),
  patch({ size: 64, state: 'breathing', speed: 0.7 }, 304),
  patch({ state: 'working', theme: 'light' }, 256)
]);
for (const kind of ['VoiceRing', 'VoiceOrb']) {
  add(
    kind,
    'daylight',
    { theme: 'light', size: 208, state: 'listening', level: 0.58, direction: 0.77 },
    [
      { ms: 96 },
      { ms: 480 },
      patch({ theme: 'dark', direction: -0.68 }, 352),
      patch({ accent: 'blue', direction: 1 }, 480),
      patch({ theme: 'light', speed: 0.6 }, 288),
      patch({ type: kind === 'VoiceRing' ? 'mono' : 'signal' }, 368)
    ]
  );
}
// The actual public Gooey examples use these targets, delays and release
// gestures. Sample the composed surfaces as well as their clickable content.
const press = (ms) => ({ down: true, ms }),
  release = (ms) => ({ up: true, ms });
add('LiquidMenu', 'actions', dark, [
  { ms: 80 },
  { click: [230, 210], ms: 80 },
  { ms: 80 },
  { ms: 144 },
  { ms: 336 },
  { click: [230, 146], ms: 48 },
  { ms: 112 },
  { ms: 144 },
  { ms: 448 },
  { click: [230, 210], ms: 192 },
  { click: [230, 210], ms: 144 },
  { ms: 768 }
]);
add('LiquidSlider', 'scrub', dark, [
  { ms: 96 },
  move(220, 182, 16),
  press(32),
  move(254, 182, 48),
  move(339, 209, 48),
  { ms: 144 },
  move(170, 166, 32),
  move(48, 210, 48),
  release(32),
  { ms: 176 },
  { ms: 528 }
]);
add('LiquidCard', 'drag', dark, [
  { ms: 112 },
  move(230, 180, 16),
  press(48),
  move(252, 206, 32),
  move(390, 296, 64),
  move(255, 137, 48),
  move(108, 96, 64),
  { ms: 192 },
  release(48),
  { ms: 96 },
  { ms: 128 },
  { ms: 160 },
  { ms: 432 }
]);
add(
  'LiquidImages',
  'drag',
  {
    images: ['/images/melt-a.jpg', '/images/melt-b.jpg'],
    melt: {
      blur: 7,
      contrast: 40,
      reach: 0.8,
      fade: 17,
      warp: 0,
      mix: 1,
      mixBlur: 8,
      gravity: 1.9,
      waviness: 12
    }
  },
  [
    { ms: 128 },
    move(178, 180, 16),
    press(48),
    move(201, 186, 64),
    move(240, 199, 96),
    move(118, 151, 80),
    release(32),
    move(282, 180, 16),
    press(32),
    move(226, 157, 80),
    move(177, 170, 144),
    release(80),
    { ms: 368 }
  ]
);
const cta = (ms) => ({ cta: true, ms });
for (const [type, steps] of Object.entries({
  vertical: [
    { ms: 272 },
    cta(64),
    { ms: 240 },
    { ms: 224 },
    { ms: 416 },
    { ms: 256 },
    { ms: 640 },
    // The 500 ms glow fade starts 2324 ms after release.
    { ms: 464 },
    { ms: 64 },
    { ms: 208 },
    { ms: 208 },
    { ms: 80 },
    { ms: 3200 },
    cta(112)
  ],
  center: [
    { ms: 256 },
    cta(96),
    { ms: 224 },
    { ms: 832 },
    { ms: 144 },
    { ms: 224 },
    { ms: 144 },
    { ms: 368 },
    { ms: 624 },
    { ms: 1824 },
    { ms: 3424 },
    cta(160)
  ],
  horizontal: [
    { ms: 192 },
    { ms: 464 },
    { ms: 400 },
    { ms: 432 },
    { ms: 208 },
    { ms: 224 },
    { ms: 528 },
    { ms: 1920 },
    { ms: 2352 },
    { ms: 1424 }
  ],
  diagonal: [
    { ms: 224 },
    cta(96),
    { ms: 272 },
    { ms: 576 },
    { ms: 192 },
    { ms: 224 },
    { ms: 560 },
    { ms: 2336 },
    { ms: 4448 },
    cta(320)
  ]
})) {
  scenarios.push({
    kind: 'DistortionWaveDemo',
    name: 'DistortionWaveDemo-' + type,
    props: { type, autoPlay: type === 'horizontal' },
    viewport: { width: 460, height: 500 },
    steps: steps.flatMap((step) => (step.cta ? [cta(80), release(step.ms)] : [step]))
  });
}
for (const preset of ['pixels-organic', 'pixels-mechanic', 'sweep-gradient']) {
  add(
    'ImageGeneration',
    'gallery-' + preset,
    {
      preset,
      theme: 'dark',
      borderRadius: 20,
      cardBg: '#1b1b1b',
      images: ['/images/gen-1.jpg', '/images/gen-2.jpg', '/images/gen-3.jpg']
    },
    [
      { ms: 128 },
      call('triggerReveal', 112, { hold: 'manual' }),
      { ms: 496 },
      { ms: 896 },
      { ms: 2192 },
      call('triggerRegenerate', 208, { durationMs: 3000 }),
      { ms: 1216 },
      { ms: 1584 },
      { ms: 640 },
      { ms: 2608 },
      call('triggerHide', 176),
      { ms: 560 }
    ]
  );
}

// The gallery uses the engine's natural delay and hold, including the
// randomized first reveal. Observe the first hide and the next selection.
add(
  'ImageGeneration',
  'gallery-cycle',
  {
    preset: 'pixels-organic',
    theme: 'dark',
    borderRadius: 20,
    cardBg: '#1b1b1b',
    autoReveal: true,
    images: ['/images/gen-1.jpg', '/images/gen-2.jpg', '/images/gen-3.jpg']
  },
  [96, 384, 640, 880, 1040, 960, 672, 416, 352, 896, 1520, 1104, 1344, 1440, 1296].map((ms) => ({ ms }))
);
for (const size of ['md', 'sm', 'line']) {
  add('BorderBeamDemo', 'example-' + size, { size, duration: size === 'line' ? 3.1 : 1.96 }, [
    { ms: 80 },
    { ms: 464 },
    { ms: 144 },
    { ms: 512 },
    { ms: 672 },
    { ms: 544 },
    { ms: 800 }
  ]);
}
for (const size of ['md', 'sm', 'line', 'pulse-inner', 'pulse-outside']) {
  const props = { size, card: true, active: false };
  if (size === 'pulse-outside')
    props.style =
      '--sub-glow-offset-x:1px;--sub-glow-offset-y:0px;--sub-core-blur:10px;--sub-bloom-blur:19px;--sub-glow-opacity-mul:1.71';
  add('BorderBeamDemo', 'card-' + size, props, [
    { ms: 80 },
    patch({ active: true }, 96),
    { ms: 544 },
    { ms: 608 },
    patch({ active: false }, 112),
    { ms: 640 },
    patch({ active: true, look: 'dither' }, 112),
    move(198, 132, 448),
    move(325, 224, 336),
    move(98, 212, 320),
    { ms: 640 }
  ]);
}

for (const state of [
  'listening',
  'solving',
  'composing',
  'working',
  'searching',
  'connecting',
  'weaving',
  'breathing',
  'shaping'
]) {
  add('ThinkingOrbLabel', state, { state }, [
    { ms: 64 },
    { ms: 416 },
    { ms: 368 },
    { ms: 256 },
    { ms: 512 },
    { ms: 624 }
  ]);
}
// React 18 assigns these ids to an isolated root's avatars. Give the
// Svelte example the same seeds so that blinks have the same phase.
const seeds = Array.from({ length: 4 }, (_, i) => {
  const id = ':r' + i + ':';
  let hash = 2166136261;
  for (const c of id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return ((hash >>> 0) % 1000) / 1000;
});
add('BotAvatarDemo', 'team', { variant: 'team', seeds }, [
  { ms: 192 },
  move(82, 106, 112),
  move(79, 116, 304),
  move(225, 110, 320),
  move(375, 115, 224),
  move(233, 248, 96),
  click(144),
  move(30, 320, 384),
  { ms: 848 }
]);
add('BotAvatarDemo', 'roster', { variant: 'roster', seeds }, [
  { ms: 240 },
  move(149, 146, 144),
  move(126, 196, 224),
  move(134, 248, 368),
  move(340, 241, 448),
  move(10, 120, 256),
  { ms: 640 }
]);
add('BotAvatarDemo', 'chat', { variant: 'chat', seeds }, [
  { ms: 320 },
  { ms: 832 },
  move(78, 187, 672),
  move(20, 48, 752),
  { ms: 64 },
  { ms: 128 },
  { ms: 256 },
  { ms: 352 },
  { ms: 400 },
  { ms: 384 },
  { ms: 432 },
  { ms: 1168 },
  { ms: 128 },
  { ms: 608 }
]);

for (const width of [840, 416])
  scenarios.push({
    kind: 'VoiceRingDemo',
    name: 'VoiceRingDemo-' + width,
    viewport: { width, height: width > 600 ? 340 : 500 },
    props: {},
    steps: [
      { ms: 112 },
      { ms: 416 },
      move(129, 143, 224),
      move(251, 151, 496),
      move(342, 218, 320),
      { ms: 736 },
      { ms: 944 },
      { ms: 1184 }
    ]
  });

for (const [look, width] of [
  ['glow', 460],
  ['dither', 460],
  ['dither', 320]
]) {
  scenarios.push({
    kind: 'VoiceBeamDemo',
    name: 'VoiceBeamDemo-chat-' + look + '-' + width,
    props: { type: 'default', look },
    viewport: { width, height: 360 },
    steps: [
      { ms: 80 },
      { ms: 160 },
      move(width / 2 - 98, 174, 304),
      { input: 'Remind me at 9', ms: 288 },
      move(width / 2 + 57, 201, 416),
      move(width / 2 + 107, 201, 320),
      move(width - 8, 20, 304),
      { input: '', ms: 448 },
      { ms: 720 },
      { ms: 1120 }
    ]
  });
}
scenarios.push({
  kind: 'VoiceBeamDemo',
  name: 'VoiceBeamDemo-phone',
  props: { type: 'mobile', offset: 4.5 },
  viewport: { width: 460, height: 400 },
  steps: [80, 160, 304, 288, 416, 320, 304, 448, 720, 1120, 960, 1104, 1408, 752, 400, 528].map(
    (ms) => ({ ms })
  )
});
add(
  'VoiceBeamDemo',
  'pill',
  { type: 'pill' },
  [80, 160, 304, 288, 416, 320, 304, 448, 720, 1120].map((ms) => ({ ms }))
);

for (const look of ['glow', 'dither']) {
  const press = (ms) => ({ pointer: [385, 201], down: true, ms });
  const release = (ms) => ({ up: true, ms });
  add('VoiceBeamDemo', 'actions-' + look, { type: 'default', look, interactive: true }, [
    { ms: 240 },
    move(385, 201, 80),
    press(64),
    release(48),
    { ms: 96 },
    { ms: 112 },
    { ms: 192 },
    { ms: 304 },
    press(96),
    release(64),
    { ms: 128 },
    { ms: 160 },
    { ms: 304 },
    press(48),
    release(96),
    press(48),
    release(80),
    move(424, 79, 784)
  ]);
}

for (const variant of ['circle', 'text', 'composer', 'badge']) {
  const edit = variant === 'circle' || variant === 'composer';
  const x = variant === 'composer' ? 418 : variant === 'circle' ? 326 : 260;
  const y = variant === 'composer' ? 198 : 180;
  add('MetalFxDemo', variant, { variant }, [
    { ms: 80 },
    { ms: 272 },
    move(x - 32, y - 14, 96),
    move(x - 16, y + 3, 160),
    move(x + 5, y + 9, 160),
    { pointer: [x + 11, y + 3], down: true, ms: 64 },
    { up: true, ms: 96 },
    move(x - 9, y - 12, 320),
    move(65, 44, 384),
    ...(edit ? [{ input: 'Launch', ms: 240 }] : []),
    ...(['circle', 'text'].includes(variant)
      ? [patch({ reflection: false }, 352), patch({ reflection: true, glow: false }, 336)]
      : []),
    { ms: 768 }
  ]);
}

// Replay identical gestures against a light host. Keep the dark-only
// fixtures (for example the public phone mock) in their original theme.
for (const name of [
  'BorderBeam-md',
  'BorderBeam-dither-md',
  'ThinkingOrb-working',
  'LiquidMenu-actions',
  'LiquidSlider-scrub',
  'LiquidCard-drag',
  'VoiceBeam-default-glow',
  'VoiceBeam-mobile-dither',
  'VoiceBeamDemo-actions-glow',
  'VoiceBeamDemo-actions-dither',
  'VoiceBeamDemo-chat-glow-460',
  'VoiceBeamDemo-pill',
  'VoiceRing-ring',
  'VoiceOrb-sash',
  'BotAvatar-plastic',
  'MetalFx-circle'
]) {
  const scene = scenarios.find((s) => s.name === name);
  if (!scene) throw Error('缺少深色参照 ' + name);
  scenarios.push({
    ...scene,
    name: name + '-light',
    surface: 'light',
    props: { ...scene.props, theme: 'light' }
  });
}
