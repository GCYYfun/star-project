<script module lang="ts">
  import { xingLingStates, type XingLingState } from './internal/avatarControls.js';
  export const xingLingTones = {
    mint: { label: '薄荷', color: '#40bb9e' },
    sky: { label: '晴空', color: '#479adc' },
    iris: { label: '鸢尾', color: '#9270d9' },
    rose: { label: '蔷薇', color: '#de7194' },
    apricot: { label: '杏橙', color: '#ed9448' }
  } as const;
  export const xingLingMotifs = {
    plain: '原形',
    halo: '光环',
    quantum: '量子',
    entangled: '纠缠',
    superposition: '叠加'
  } as const;
  export type XingLingTone = keyof typeof xingLingTones;
  export type XingLingMotif = keyof typeof xingLingMotifs;
  export type XingLingAvatarProps = {
    tone?: XingLingTone;
    motif?: XingLingMotif;
    size?: number;
    speed?: number;
    state?: XingLingState;
    paused?: boolean;
    interactive?: boolean;
    label?: string;
  };
</script>

<script lang="ts">
  import BotAvatar from './BotAvatar.svelte';
  import { xingLingBot } from './xingLingBot.js';
  import { setContext } from 'svelte';
  import { avatarScene, type AvatarScene } from './engines/bot-avatars/draw.js';
  import { createXingLingScene } from './engines/bot-avatars/xingLing.js';
  let {
    tone = 'mint',
    motif = 'plain',
    state = 'default',
    size = 128,
    speed = 1,
    paused,
    interactive = true,
    label
  }: XingLingAvatarProps = $props();
  const ink = $derived(xingLingTones[tone]);
  const pace = $derived(Number.isFinite(speed) ? Math.max(0, speed) : 1);
  const pose = $derived(state === 'working' || state === 'sleeping' ? state : 'default');
  const descriptionId = $props.id();
  const description = $derived(xingLingStates.find(([id]) => id === state)?.[1]);
  const d = $derived(Number.isFinite(size) ? Math.max(size, 1) : 128);
  setContext<AvatarScene>(
    avatarScene,
    createXingLingScene(
      () => state,
      () => motif,
      () => d
    )
  );
</script>

<span
  class="xingling"
  style:--pace={pace}
  style:width={d + 'px'}
  style:height={d + 'px'}
  data-state={state}
  data-motif={motif}
  data-tone={tone}
  role="img"
  aria-label={label ?? '星灵 · ' + ink.label + ' · ' + xingLingMotifs[motif]}
  aria-describedby={descriptionId}
>
  <span hidden id={descriptionId}>{description}</span>
  <BotAvatar
    {...xingLingBot}
    color={ink.color}
    size={d}
    speed={pace}
    {paused}
    state={pose}
    {interactive}
    aria-hidden="true"
  />
</span>

<style>
  .xingling {
    display: inline-flex;
    vertical-align: middle;
    flex: none;
  }
</style>
