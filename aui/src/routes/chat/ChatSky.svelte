<script lang="ts">
  import { xingLingTones, type XingLingTone } from '#lib';
  import { usePreferences } from '../preferences.svelte.js';

  let { tone, compact = false }: { tone: XingLingTone; compact?: boolean } = $props();
  const prefs = usePreferences();
  // Deterministic positions keep server and client rendering in sync.
  const stars = Array.from({ length: 84 }, (_, i) => ({
    x: (i * 157 + i * i * 19) % 1440,
    y: ((i * 131 + i * i * 7) % 690) + 12,
    radius: i % 9 === 0 ? 1.6 : i % 4 === 0 ? 1.12 : 0.68,
    delay: -((i * 7.7) % 12)
  }));
  const ribbon = 'M-68 494 C206 522 424 182 720 214 S1188 498 1510 262';
  const id = $props.id();
</script>

<div
  class={['sky', { still: prefs.paused, compact }]}
  data-sky={tone}
  aria-hidden="true"
  style:--tint={xingLingTones[tone].color}
>
  <div class="glow"></div>
  {#if !compact}
    <svg viewBox="0 0 1440 900" width="100%" height="100%" preserveAspectRatio="none" fill="none">
      <defs>
        <linearGradient id={id + '-light'} x1="0" y1="0" x2="1" y2="0" gradientUnits="objectBoundingBox">
          <stop stop-color="currentColor" stop-opacity=".08" />
          <stop offset=".22" stop-color="currentColor" stop-opacity=".64" />
          <stop offset=".43" stop-color="currentColor" stop-opacity=".13" />
          <stop offset=".56" stop-color="currentColor" stop-opacity=".06" />
          <stop offset=".81" stop-color="currentColor" stop-opacity=".6" />
          <stop offset="1" stop-color="currentColor" stop-opacity=".1" />
        </linearGradient>
      </defs>
      <g
        class="threads"
        stroke={'url(#' + id + '-light)'}
        stroke-width=".8"
        vector-effect="non-scaling-stroke"
      >
        <path d={ribbon} />
        {#each [1, 2, 3, 4, 5, 6, 7, 8] as n}
          <path
            d={'M-68 ' +
              (494 - n * 10) +
              ' C206 ' +
              (522 + n * 12) +
              ' 424 ' +
              (182 + n * 3) +
              ' 720 ' +
              (214 - n * 3) +
              ' S1188 ' +
              (498 + n * 18) +
              ' 1510 ' +
              (262 - n * 16)}
            opacity={0.75 - n * 0.075}
          />
        {/each}
        <path
          class="trail"
          d={ribbon}
          stroke="currentColor"
          pathLength="1000"
          stroke-dasharray="1 155 2 384 1 457"
          stroke-width="3"
          stroke-linecap="round"
        />
      </g>
    </svg>
  {/if}
  <div class="stars">
    {#each stars as star, i}
      <i
        class={{ spark: i % 12 === 0 }}
        style:left={star.x / 14.4 + '%'}
        style:top={star.y / 9 + '%'}
        style:--diameter={star.radius * 2 + 'px'}
        style:animation-delay={star.delay + 's'}
      ></i>
    {/each}
  </div>
</div>

<style>
  .sky {
    position: absolute;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    pointer-events: none;
    color: color-mix(in srgb, var(--tint), light-dark(black, white) 30%);
    mask-image: linear-gradient(transparent, #000 16%, #000 45%, transparent 82%);
  }
  .glow,
  .stars,
  svg {
    position: absolute;
    inset: 0;
  }
  .glow {
    inset: -7%;
    background:
      radial-gradient(
        ellipse 24% 31% at 50% 32%,
        color-mix(in srgb, var(--tint) 17%, transparent),
        transparent
      ),
      radial-gradient(
        ellipse 51% 25% at 31% 43%,
        color-mix(in srgb, var(--tint) 9%, transparent),
        transparent
      ),
      radial-gradient(ellipse 42% 31% at 71% 29%, light-dark(#638dd213, #6f96ed1c), transparent);
    animation: breathe 13s ease-in-out infinite alternate;
  }
  .threads {
    opacity: 0.38;
    transform-origin: center 33%;
    animation: sway 19s ease-in-out infinite alternate;
  }
  .trail {
    animation: travel 100s linear infinite;
  }
  .stars {
    animation: drift 38s ease-in-out infinite alternate;
  }
  i {
    position: absolute;
    display: block;
    width: var(--diameter);
    aspect-ratio: 1;
    background: currentColor;
    border-radius: 50%;
    opacity: 0.48;
  }
  i:nth-child(3n),
  .spark {
    animation: shine 6s ease-in-out infinite alternate;
  }
  .spark {
    width: 9px;
    clip-path: polygon(50% 0, 61% 39%, 100% 50%, 61% 61%, 50% 100%, 39% 61%, 0 50%, 39% 39%);
  }
  .still * {
    animation-play-state: paused !important;
  }
  @keyframes shine {
    0% {
      opacity: 0.12;
      transform: scale(0.76);
    }
    100% {
      opacity: 0.86;
      transform: scale(1.12);
    }
  }
  @keyframes sway {
    from {
      transform: translateY(-1.2%) rotate(-2deg);
    }
    to {
      transform: translateY(1.4%) rotate(2deg);
    }
  }
  @keyframes drift {
    to {
      transform: translate(1.5%, -3%);
    }
  }
  @keyframes breathe {
    to {
      transform: translate(-2%, 2.4%) scale(1.12);
      opacity: 0.8;
    }
  }
  @keyframes travel {
    to {
      stroke-dashoffset: -1000;
    }
  }
  @media (max-width: 700px) {
    .sky {
      mask-image: linear-gradient(transparent, #000 14%, #000 43%, transparent 75%);
    }
    svg {
      width: 155%;
      left: -27.5%;
      height: 84%;
    }
    .glow {
      left: -42%;
      right: -42%;
    }
    i:nth-child(odd) {
      display: none;
    }
  }
  .sky.compact {
    width: min(680px, 96vw);
    height: 300px;
    inset: 50% auto auto 50%;
    translate: -50% -45%;
    mask-image: radial-gradient(ellipse, black 10%, transparent 70%);
  }
  .compact .glow {
    inset: 0;
    background: radial-gradient(
      ellipse 42% 48% at 50% 44%,
      color-mix(in srgb, var(--tint) 13%, transparent),
      transparent
    );
  }
  .compact i {
    opacity: 0.28;
  }
  .compact i:nth-child(2n),
  .compact .spark {
    display: none;
  }
</style>
