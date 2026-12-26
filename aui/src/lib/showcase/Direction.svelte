<script module lang="ts">
  // Public showcase geometry and timings, sites/home/src/voice-position.tsx.
  type Source = 'left' | 'front' | 'right';
  type Distance = 'small' | 'large';

  // A speaker moves round the phone: close on the left, far off in front, close
  // on the right, far off in front again. Only combinations the model was tested
  // on: voices far off to one side aren't yet.
  const ROUTE: { source: Source; distance: Distance }[] = [
    { source: 'left', distance: 'small' },
    { source: 'front', distance: 'large' },
    { source: 'right', distance: 'small' },
    { source: 'front', distance: 'large' }
  ];
  const TURN = 5600;
  // what the model takes to commit to a side and to a distance, as on the device
  const SIDE_AFTER = 700;
  const DISTANCE_AFTER = 1250;

  // The stage is laid out at least this wide; narrower, it is scaled down.

  const STAGE_H = 760;
  // the voice screen: 240 px of the design's 402, its top 30 px down the stage
  const PHONE_W = 240;
  const PHONE_TOP = 30;
  const U = PHONE_W / 402;
  // how far out from the phone a close voice on either side is drawn, and a far
  // voice in front
  const SIDE_GAP = 100;
  const FAR_GAP = 150;

  const LABEL: Record<Source, string> = { left: 'Left', front: 'Front', right: 'Right' };
  const PAN: Record<Source, number> = { left: -1, front: 0, right: 1 };
  const ANGLE: Record<Source, number> = { left: -62, front: 0, right: 58 };
  const DISTANCE_LABEL: Record<Distance, string> = { small: 'Small', large: 'Large' };
  // where the simulated voice stands, and the side of the line it reads
  const STANDS: Record<Distance, string> = { small: '40 CM', large: '1 M' };
  const RANGE: Record<Distance, string> = { small: '< 70 cm', large: '≥ 70 cm' };

  interface Reading {
    turn: number;
    /** Where the voice is now; the detector catches up a moment later. */
    source: Source;
    stands: Distance;
    side: Source | null;
    sideConfidence: number;
    distance: Distance | null;
    distanceConfidence: number;
  }

  const BADGE_W = 172,
    BADGE_H = 80;
  function layout(w: number, r: Reading) {
    // laid out at the card's width, or at STAGE_W and scaled down to fit

    const h = STAGE_H;

    // the phone in the middle, a close source a little way out on either side of
    // it at the ring's height, and a far one in front, well below it
    const phone = { l: w / 2 - PHONE_W / 2, r: w / 2 + PHONE_W / 2, b: PHONE_TOP + 874 * U };
    const ringY = PHONE_TOP + 518 * U;
    const at: Record<Source, { x: number; y: number }> = {
      left: { x: phone.l - SIDE_GAP, y: ringY },
      right: { x: phone.r + SIDE_GAP, y: ringY },
      front: { x: w / 2, y: phone.b + FAR_GAP }
    };
    const src = at[r.source];
    // the signal runs from the source to just short of the phone
    const end: Record<Source, { x: number; y: number }> = {
      left: { x: phone.l - 14, y: ringY },
      right: { x: phone.r + 14, y: ringY },
      front: { x: w / 2, y: phone.b + 14 }
    };

    // the readout: centred under a side source, beside the phone for one in
    // front; a dotted leader runs up (or across) to the source
    const front = r.source === 'front';
    const bx = front ? phone.r + 40 : src.x - BADGE_W / 2;
    const by = front ? Math.min(src.y - BADGE_H / 2, h - 24 - BADGE_H) : src.y + 66;

    return { src, end: end[r.source], front, bx, by };
  }
</script>

<script lang="ts">
  import VoiceRing from '../VoiceRing.svelte';
  import Decode from './Decode.svelte';
  import Emitter from './Emitter.svelte';
  import { demoGetter } from './speech.js';
  import './voice-position.css';
  let { w, still }: { w: number; still: boolean } = $props();
  let screen = $state<HTMLDivElement>();
  let r = $state<Reading>({
    turn: 0,
    source: ROUTE[0].source,
    stands: ROUTE[0].distance,
    side: null,
    sideConfidence: 0,
    distance: null,
    distanceConfidence: 0
  });
  const { src, end, front, bx, by } = $derived(layout(w, r));
  const angle = $derived(r.side ? ANGLE[r.side] + (r.turn % 3) - 1 : null);
  let lean = $state(0);
  let large = $state(false);
  let elapsed = $state(0);
  $effect(() => {
    if (still) return;
    const t = r.turn;
    const jitter = (k: number) => 0.84 + ((t * 37 + k * 13) % 11) / 100;
    const side = setTimeout(() => {
      r.side = r.source;
      r.sideConfidence = jitter(1);
      lean = PAN[r.source];
    }, SIDE_AFTER);
    const distance = setTimeout(() => {
      r.distance = r.stands;
      r.distanceConfidence = jitter(2);
      large = r.distance === 'large';
    }, DISTANCE_AFTER);
    const next = setTimeout(() => {
      const point = ROUTE[(t + 1) % ROUTE.length];
      r = {
        turn: t + 1,
        source: point.source,
        stands: point.distance,
        side: null,
        sideConfidence: 0,
        distance: null,
        distanceConfidence: 0
      };
    }, TURN);
    return () => {
      clearTimeout(side);
      clearTimeout(distance);
      clearTimeout(next);
    };
  });
  $effect(() => {
    if (still) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      elapsed += (now - last) / 1000;
      last = now;
    }, 100);
    return () => clearInterval(timer);
  });
</script>

{#snippet meter(value: number)}
  <div class="vp-meter" aria-hidden="true">
    {#each Array(18) as _, i}<i
        data-on={i < Math.round(value * 18)}
        style:transition-delay={i * 22 + 'ms'}
      ></i>{/each}
    <span class="vp-pct">{value ? Math.round(value * 100) + '%' : '··%'}</span>
  </div>
{/snippet}
<div
  role="img"
  aria-label={`模拟声源 ${LABEL[r.source]}，方向 ${r.side ?? '检测中'}，距离 ${r.distance ? RANGE[r.distance] : '检测中'}`}
  style="display:contents"
>
  <svg class="vp-signal" width={w} height={STAGE_H} viewBox={`0 0 ${w} ${STAGE_H}`} aria-hidden="true">
    {#key r.turn}<line data-live={!!r.side} x1={src.x} y1={src.y} x2={end.x} y2={end.y} />{/key}
  </svg>
  <div class="vp-phone" aria-hidden="true">
    <div class="vp-screen" bind:this={screen}>
      <div class="vp-ring">
        <VoiceRing
          size={Math.round((192 * PHONE_W) / 300)}
          state="listening"
          level={demoGetter}
          direction={lean}
          directionBounds={screen}
          directionMargin={Math.round(32 * U)}
          paused={still}
          theme="dark"
        />
      </div>
      <p class="vp-status">Listening</p>
      <div class="vp-composer" data-large={large}>
        <div class="vp-ask"><span>Ask anything</span></div>
        <span class="vp-glass"><span class="vp-icon"></span></span>
        <span class="vp-end"><span class="vp-icon close"></span></span>
      </div>
    </div>
  </div>
  {#key r.turn}
    <Emitter
      x={src.x}
      y={src.y}
      to={{ x: end.x - src.x, y: end.y - src.y }}
      label={LABEL[r.source] + ' · ' + STANDS[r.stands]}
      live={!!r.side}
      paused={still}
    />
    <div
      class="vp-badge"
      data-orient={front ? 'across' : 'down'}
      style:width={BADGE_W + 'px'}
      style:height={BADGE_H + 'px'}
      style:transform={`translate(${bx}px, ${by}px)`}
    >
      <svg class="vp-badge-outline" aria-hidden="true">
        <rect
          class="dots"
          x="0.5"
          y="0.5"
          width={BADGE_W - 1}
          height={BADGE_H - 1}
          rx="9"
          pathLength="100"
        />
      </svg>
      {#each ['tl', 'tr', 'bl', 'br'] as corner}<span class={'vp-corner ' + corner}></span>{/each}
      <span
        class="vp-leader"
        aria-hidden="true"
        style={front
          ? `right:100%;top:${src.y - by}px;width:${bx - src.x - 12}px`
          : `left:${BADGE_W / 2 - 1}px;bottom:100%;height:${Math.max(0, by - src.y - 48)}px`}
      ></span>
      <div class="vp-badge-head">
        <span class="vp-live">LIVE</span><span>VOICE ANALYSIS</span>
        <span class="vp-clock">T+{elapsed.toFixed(1).padStart(5, '0')}s</span>
      </div>
      <div class="vp-row">
        <span class="vp-key">DIRECTION</span>
        <Decode
          class="vp-value"
          text={r.side ? LABEL[r.side] : 'Detecting'}
          pending={!r.side}
          paused={still}
        />
        <span class="vp-read">
          {angle == null ? '—' : (angle > 0 ? '+' : angle < 0 ? '−' : '±') + Math.abs(angle) + '°'}
        </span>
      </div>
      {@render meter(r.sideConfidence)}
      <div class="vp-row">
        <span class="vp-key">DISTANCE</span>
        <Decode
          class="vp-value"
          text={r.distance ? DISTANCE_LABEL[r.distance] : 'Detecting'}
          pending={!r.distance}
          paused={still}
        />
        <span class="vp-read">{r.distance ? RANGE[r.distance] : '—'}</span>
      </div>
      {@render meter(r.distanceConfidence)}
    </div>
  {/key}
</div>
