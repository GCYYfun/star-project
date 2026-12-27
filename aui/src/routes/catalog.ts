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
  XingLingState,
  XingLingTone,
  XingLingMotif,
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
    hint: '随指针吸附、松开回弹的控件',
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
    hint: '跟随指针轨迹变化的情绪读数',
    ref: 'mood-recognition',
    kind: 'model'
  }
] as const;
export type Entry = (typeof catalog)[number];
export type Slug = Entry['slug'];

// Navigation and API categories share the same conversation roles.
export const agentCatalog = [
  {
    slug: 'agent-input',
    id: 'input',
    title: '对话输入',
    featured: 'ChatComposer',
    name: 'Composer',
    hint: '输入消息、添加附件、听写或开始语音对话',
    kind: 'agent'
  },
  {
    slug: 'agent-progress',
    id: 'tasks',
    title: '执行进度',
    featured: 'TaskPlan',
    name: 'Activity',
    hint: '查看当前步骤、任务计划和工具调用',
    kind: 'agent'
  },
  {
    slug: 'agent-decisions',
    id: 'requests',
    title: '提问与确认',
    featured: 'ActionRequest',
    name: 'Requests',
    hint: '回答追问、授予权限或审阅改动',
    kind: 'agent'
  },
  {
    slug: 'agent-messages',
    id: 'results',
    title: '回复内容',
    featured: 'StreamingMessage',
    name: 'Responses',
    hint: '阅读流式回复、操作图表、查阅来源和代码',
    kind: 'agent'
  }
] as const;
export type AgentEntry = (typeof agentCatalog)[number];
export type Family = Entry | AgentEntry;
export type FamilySlug = Family['slug'];

export const families: readonly Family[] = [
  ...catalog.filter((c) => c.kind === 'effect'),
  ...agentCatalog,
  ...catalog.filter((c) => c.kind === 'model')
];
export const familyKinds = [
  ['effect', '视觉动效'],
  ['agent', 'Agent 交互'],
  ['model', '输入可视化']
] as const;

export const avatarSeriesLabels = { classic: '经典', xingling: '星灵系列' } as const;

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
  avatarSeries: keyof typeof avatarSeriesLabels;
  tone: XingLingTone;
  motif: XingLingMotif;
  xingLingSize: number;
  xingLingState: XingLingState;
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
    avatarSeries: 'classic',
    tone: 'mint',
    motif: 'plain',
    xingLingSize: 144,
    xingLingState: 'default',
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
