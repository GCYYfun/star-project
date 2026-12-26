<script module lang="ts">
  const TRACE = [
    { a: 44, o: -18, w: 20, h: 16, d: 0.75, alpha: 0.8, tag: true },
    { a: 74, o: 12, w: 24, h: 18, d: 0.95, alpha: 0.35, tag: false },
    { a: 100, o: -22, w: 16, h: 12, d: 1.15, alpha: 0.6, tag: false },
    { a: 60, o: 26, w: 18, h: 14, d: 1.35, alpha: 0.45, tag: true },
    { a: 112, o: 8, w: 14, h: 12, d: 1.55, alpha: 0.25, tag: false },
    { a: 88, o: -36, w: 22, h: 16, d: 1.75, alpha: 0.55, tag: false }
  ];
  const SCAN = [
    { x: -36, y: -6, w: 16, h: 12, d: 0, alpha: 0.5 },
    { x: 36, y: -22, w: 20, h: 14, d: 0.1, alpha: 0.8 },
    { x: -32, y: 14, w: 16, h: 12, d: 0.2, alpha: 0.3 },
    { x: 34, y: 12, w: 14, h: 10, d: 0.3, alpha: 0.6 }
  ];
  // the box locked round the source (its size is in the CSS too)
  const LOCK = { w: 28, h: 22 };

  /** How far along (dx, dy), in its own units, a `w` × `h` box's edge is from its centre. */
  const toEdge = (w: number, h: number, dx: number, dy: number) =>
    Math.min(dx ? w / 2 / Math.abs(dx) : Infinity, dy ? h / 2 / Math.abs(dy) : Infinity);

  type Rect = { x: number; y: number; w: number; h: number };
  function locate(x: number, y: number, to: { x: number; y: number }) {
    const ox = Math.round(x);
    const oy = Math.round(y);
    const reach = Math.hypot(to.x, to.y) || 1;
    const u = { x: to.x / reach, y: to.y / reach };
    // a source just under the phone has no room on the way to it, so its
    // boxes spread out across the way instead
    const spread = reach < 80 ? 2.6 : 1;
    const trace = TRACE.map((q) => {
      const a = Math.min(q.a, reach - toEdge(q.w, q.h, u.x, u.y) - 8);
      const cx = u.x * a - u.y * q.o * spread;
      const cy = u.y * a + u.x * q.o * spread;
      const from = toEdge(LOCK.w, LOCK.h, cx, cy);
      const into = 1 - toEdge(q.w, q.h, cx, cy);
      return {
        ...q,
        x: Math.round(cx - q.w / 2),
        y: Math.round(cy - q.h / 2),
        link: into > from ? [cx * from, cy * from, cx * into, cy * into] : null
      };
    });

    return { ox, oy, trace };
  }
</script>

<script lang="ts">
  import Decode from './Decode.svelte';
  let {
    x,
    y,
    to,
    label,
    live,
    paused
  }: {
    x: number;
    y: number;
    to: { x: number; y: number };
    label: string;
    live: boolean;
    paused: boolean;
  } = $props();
  const { ox, oy, trace } = $derived(locate(x, y, to));
</script>

{#snippet box(type: string, delay: number, alpha: number, rect?: Rect, tag?: string)}
  <span
    class={'vp-box ' + type}
    style:--d={delay + 's'}
    style:opacity={alpha}
    style:left={rect ? Math.round(rect.x) + 'px' : null}
    style:top={rect ? Math.round(rect.y) + 'px' : null}
    style:width={rect ? rect.w + 'px' : null}
    style:height={rect ? rect.h + 'px' : null}
  >
    {#if tag}<span class="vp-box-tag"><Decode text={tag} pending={tag === 'SCAN'} {paused} /></span>{/if}
  </span>
{/snippet}
<div class="vp-emitter" data-live={live} style:left={ox + 'px'} style:top={oy + 'px'} aria-hidden="true">
  <svg class="vp-links" width="1" height="1">
    {#each trace as q}
      {#if q.link}<line
          x1={q.link[0]}
          y1={q.link[1]}
          x2={q.link[2]}
          y2={q.link[3]}
          style:--d={q.d + 's'}
          style:stroke-opacity={q.alpha}
        />{/if}
    {/each}
  </svg>
  {#each SCAN as q}
    {@render box('scan', q.d, q.alpha, { x: q.x - q.w / 2, y: q.y - q.h / 2, w: q.w, h: q.h })}
  {/each}
  {#each trace as q}
    {@render box('trace', q.d, q.alpha, q, q.tag ? `${ox + q.x}, ${oy + q.y}` : undefined)}
  {/each}
  {@render box('lock', 0, 1, undefined, live ? ox + ', ' + oy : 'SCAN')}
  <span class="vp-emitter-label">
    SRC · {#key label}{label.toUpperCase()}{/key}
  </span>
</div>
