<script module lang="ts">
  import type { BotAvatarState } from './engines/bot-avatars/types.js';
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
    state?: BotAvatarState;
    paused?: boolean;
    interactive?: boolean;
    label?: string;
  };
</script>

<script lang="ts">
  import BotAvatar from './BotAvatar.svelte';
  import { xingLingBot } from './xingLingBot.js';
  import { stopped } from './internal/motion.svelte.js';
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
  const still = $derived(stopped(paused) || pace === 0);
  const d = $derived(Number.isFinite(size) ? Math.max(size, 1) : 128);
</script>

{#snippet ornament(front: boolean)}
  <svg
    class={{ front }}
    viewBox="-80 -80 160 160"
    fill="none"
    stroke="currentColor"
    stroke-width="1.3"
    stroke-linecap="round"
    aria-hidden="true"
  >
    {#if motif === 'halo' && front}
      <g class="float">
        <g transform="translate(0,-50) rotate(-9)">
          <ellipse rx="30" ry="7.5" stroke-width="6" opacity=".18" />
          <ellipse rx="30" ry="7.5" stroke-width="2.5" />
          <path d="M-28 -2 Q-13 -10 14 -6" stroke="white" />
          <circle cx="22" cy="5" r="2.9" fill="white" />
        </g>
      </g>
    {:else if motif === 'quantum' && !front}
      <g class="orbit">
        {#each [0, 120, 240] as angle}
          <g transform={'rotate(' + angle + ')'}>
            <path d="M-5 -58 A58 58 0 0 1 40 -42" opacity=".65" stroke-dasharray="1 5" />
            <circle cx="-6" cy="-58" r="7" fill="currentColor" opacity=".18" />
            <circle cx="-6" cy="-58" r="3.6" fill="currentColor" />
            <circle cx="-20" cy="-55" r="1.4" fill="currentColor" opacity=".65" />
            <path d="M 52 -30 v8 M 48 -26 h8" stroke-width="1.6" />
          </g>
        {/each}
      </g>
    {:else if motif === 'entangled'}
      <g class="tilt">
        {#each [-32, 32] as angle}
          <g transform={'rotate(' + angle + ')'}>
            <path
              d={front ? 'M-65 0 A65 21 0 0 0 65 0' : 'M-65 0 A65 21 0 0 1 65 0'}
              stroke={front ? 'var(--thread)' : 'currentColor'}
              stroke-width="1.5"
            />
            {#if front}<circle cx={angle < 0 ? -54 : 54} cy="11.5" r="3.5" fill="var(--thread)" />{/if}
          </g>
        {/each}
      </g>
    {:else if motif === 'superposition' && !front}
      {#each [-1, 1] as side}
        <g class="echo" style:--side={side}>
          <path
            d={xingLingBot.path}
            transform={'translate(' + (side * 15 - 50) + ' -50)'}
            fill="currentColor"
            fill-opacity=".16"
            stroke-opacity=".72"
          />
        </g>
      {/each}
    {/if}
  </svg>
{/snippet}

<span
  class={['xingling', { still }]}
  style:--color={ink.color}
  style:--pace={pace || 1}
  style:width={d + 'px'}
  style:height={d + 'px'}
  data-motif={motif}
  data-tone={tone}
  role="img"
  aria-label={label ?? '星灵 · ' + ink.label + ' · ' + xingLingMotifs[motif]}
>
  {#if motif !== 'plain' && motif !== 'halo'}{@render ornament(false)}{/if}
  <span class="body">
    <BotAvatar
      {...xingLingBot}
      color={ink.color}
      size={d}
      speed={pace}
      {paused}
      {state}
      {interactive}
      aria-hidden="true"
    />
  </span>
  {#if motif === 'halo' || motif === 'entangled'}{@render ornament(true)}{/if}
</span>

<style>
  .xingling {
    display: inline-grid;
    position: relative;
    vertical-align: middle;
    isolation: isolate;
    flex: none;
    color: color-mix(in srgb, var(--color), CanvasText 15%);
    --thread: color-mix(in srgb, var(--color), white 68%);
  }
  .body {
    display: flex;
    position: absolute;
    inset: 0;
  }
  svg {
    pointer-events: none;
    overflow: visible;
    position: absolute;
    width: 160%;
    height: 160%;
    top: -30%;
    left: -30%;
  }
  .front {
    z-index: 1;
  }
  .float {
    animation: float calc(4s / var(--pace)) ease-in-out infinite alternate;
  }
  .orbit {
    animation: orbit calc(22s / var(--pace)) linear infinite;
  }
  .tilt {
    animation: tilt calc(6s / var(--pace)) ease-in-out infinite alternate;
  }
  .echo {
    animation: echo calc(3.5s / var(--pace)) ease-in-out infinite alternate;
  }
  .still svg g {
    animation-play-state: paused;
  }
  @keyframes float {
    from {
      transform: translateY(2px);
    }
    to {
      transform: translateY(-3px);
    }
  }
  @keyframes orbit {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes tilt {
    from {
      transform: rotate(-7deg);
    }
    to {
      transform: rotate(7deg);
    }
  }
  @keyframes echo {
    from {
      transform: translateX(calc(-6px * var(--side)));
    }
    to {
      transform: translateX(calc(3px * var(--side)));
    }
  }
</style>
