import type {
  BorderBeamColorVariant,
  BorderBeamLook,
  BorderBeamSize,
  BotAvatarFace,
  BotAvatarGlasses,
  BotAvatarHat,
  BotAvatarShading,
  BotAvatarState,
  BotAvatarType,
  ImageGenerationPreset,
  LiquidEffect,
  MetalFxPreset,
  Mood,
  OrbSize,
  OrbState,
  PaletteName,
  VoiceBeamType,
  VoiceOrbEmotion,
  VoiceOrbState,
  VoiceOrbType,
  VoiceRingType,
  WaveType
} from '#lib';

export const catalog = [
  {
    slug: 'border-beam',
    name: 'Border beam',
    hint: '沿边框游走的柔和流光',
    ref: 'beam',
    kind: 'effect'
  },
  {
    slug: 'thinking-orbs',
    name: 'Thinking orbs',
    hint: '用粒子运动呈现思考状态',
    ref: 'orbs',
    kind: 'effect'
  },
  { slug: 'gooey', name: 'Gooey', hint: '像液滴一样融合与分离', ref: 'gooey', kind: 'effect' },
  { slug: 'voice', name: 'Voice', hint: '随音量起伏的光带', ref: 'voice', kind: 'effect' },
  {
    slug: 'voice-ring',
    name: 'Voice ring',
    hint: '跟随声音变化的光环',
    ref: 'voice-ring',
    kind: 'effect'
  },
  {
    slug: 'distortion-waves',
    name: 'Distortion waves',
    hint: '用扭曲波纹衔接两个画面',
    ref: 'waves',
    kind: 'effect'
  },
  {
    slug: 'bot-avatars',
    name: 'Bot avatars',
    hint: '会眨眼、转身和打盹的头像',
    ref: 'bots',
    kind: 'effect'
  },
  {
    slug: 'liquid-metal',
    name: 'Liquid Metal',
    hint: '在元素表面流动的金属光泽',
    ref: 'metal',
    kind: 'effect'
  },
  {
    slug: 'image-generation',
    name: 'Image generation',
    hint: '从加载动效过渡到完整图片',
    ref: 'image',
    kind: 'effect'
  },
  {
    slug: 'magnetic-ui',
    name: 'Magnetic UI',
    hint: '按住拖动，让控件靠近磁极，松开后回弹',
    ref: 'magnetic',
    kind: 'model'
  },
  {
    slug: 'voice-position',
    name: 'Voice position',
    hint: '标出声源的方向和距离',
    ref: 'voice-position',
    kind: 'model'
  },
  {
    slug: 'mood-recognition',
    name: 'Mood recognition',
    hint: '观察模拟结账时指针轨迹和情绪读数的变化',
    ref: 'mood-recognition',
    kind: 'model'
  }
] as const;
export type Entry = (typeof catalog)[number];
export type Slug = Entry['slug'];

export interface Settings {
  showcase: boolean;
  color: BorderBeamColorVariant;
  look: BorderBeamLook;
  size: BorderBeamSize;
  beamScene: 'examples' | 'card' | 'input';
  duration: number;
  strength: number;
  orb: OrbState;
  orbSize: OrbSize;
  orbLabel: boolean;
  gravity: boolean;
  dots: number;
  speed: number;
  effect: LiquidEffect;
  blur: number;
  contrast: number;
  meltBlur: number;
  meltContrast: number;
  level: number;
  voice: VoiceBeamType;
  processing: boolean;
  ringGroup: boolean;
  hoverRing: boolean;
  ring: VoiceRingType | Exclude<VoiceOrbType, 'aura' | 'aura-mono'>;
  status: VoiceOrbState;
  emotion: VoiceOrbEmotion | null;
  angle: number;
  wave: WaveType | 'diagonal';
  waveScene: 'showcase' | 'message';
  loopWave: boolean;
  palette: PaletteName;
  scale: number;
  avatar: BotAvatarType;
  avatarSize: number;
  avatarScene: 'single' | 'team' | 'roster' | 'chat';
  face: BotAvatarFace;
  shading: BotAvatarShading;
  pose: BotAvatarState;
  hat: BotAvatarHat;
  glasses: BotAvatarGlasses;
  headphones: boolean;
  bowTie: boolean;
  material: MetalFxPreset;
  metal: 'button' | 'composer' | 'circle' | 'text' | 'badge';
  bend: boolean;
  reflection: boolean;
  glow: boolean;
  image: ImageGenerationPreset;
  autoReveal: boolean;
  scene: 'reference' | 'mountains' | 'dunes';
  x: number;
  y: number;
  polarity: 'north' | 'south';
  distance: number;
  mood: Mood;
  score: number;
}
export function defaults(slug: Slug): Settings {
  return {
    showcase: true,
    color: 'colorful',
    look: 'glow',
    size: 'md',
    beamScene: 'examples',
    duration: 1.96,
    strength: slug === 'liquid-metal' ? 0.81 : 1,
    orb: 'listening',
    gravity: false,
    orbSize: 64,
    orbLabel: false,
    dots: 1,
    speed: 1,
    effect: 'morph',
    blur: 6,
    contrast: 18,
    meltBlur: 7,
    meltContrast: 40,
    level: slug === 'voice' || slug === 'voice-ring' ? 1 : 0.34,
    voice: 'default',
    processing: false,
    ringGroup: false,
    hoverRing: false,
    ring: 'ring',
    status: 'listening',
    emotion: null,
    wave: 'vertical',
    waveScene: 'showcase',
    loopWave: false,
    palette: 'colorful',
    scale: 1,
    avatar: 'clover',
    avatarSize: 96,
    avatarScene: 'single',
    face: 'eyes',
    shading: 'plastic',
    pose: 'default',
    hat: 'none',
    glasses: 'none',
    headphones: false,
    bowTie: false,
    material: 'chromatic',
    metal: 'circle',
    bend: true,
    reflection: true,
    glow: true,
    image: 'pixels-organic',
    autoReveal: false,
    scene: 'reference',
    x: slug === 'mood-recognition' ? 0.34 : 0.5,
    y: 0.5,
    polarity: 'north',
    angle: slug === 'voice-position' ? 58 : 0,
    distance: 1,
    mood: 'confused',
    score: 0.68
  };
}
export const pulseStyle =
  '--sub-glow-offset-x:1px;--sub-glow-offset-y:0px;--sub-core-blur:10px;--sub-bloom-blur:19px;--sub-glow-opacity-mul:1.71';
export const diagonalSource = { x: -1, y: -1, w: 2, h: 2 };
export const diagonalStyle = {
  anticipation: 0,
  pull: 0,
  inhale: 0,
  gatherGlow: 0,
  gatherDots: 0,
  strength: 0.3,
  rimStrength: 0.3
};
