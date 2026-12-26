<script lang="ts">
  import { untrack } from 'svelte';
  import { motion } from './motion.svelte.js';
  import {
    geomKey,
    readGeom,
    type CardGeom,
    type ImageMeltEntry
  } from '../engines/liquid-gooey/imageMelt.js';
  let {
    group,
    first,
    second,
    width,
    height,
    paused
  }: {
    group: HTMLElement;
    first: ImageMeltEntry;
    second: ImageMeltEntry;
    width: number;
    height: number;
    paused: boolean;
  } = $props();
  const id = $props.id();
  const uid = 'lgm-' + id.replace(/[^\w-]/g, '');
  const srcA = $derived(first.src);
  const srcB = $derived(second.src);
  const {
    blur: gooBlur,
    contrast,
    reach,
    fade,
    warp,
    mix,
    mixBlur,
    gravity,
    waviness
  } = $derived(first.opts);
  let geometry = $state.raw<{ a: CardGeom; b: CardGeom }>();
  const empty = { x: 0, y: 0, w: 0, h: 0, r: 0 };
  const a = $derived(geometry?.a ?? empty);
  const b = $derived(geometry?.b ?? empty);
  let last = '';
  let amount = $state(0);

  $effect(() => {
    const nodes = [first.el, second.el];
    const old = nodes.map((node) => node.style.opacity);
    nodes.forEach((el) => (el.style.opacity = '0'));
    return () => nodes.forEach((el, i) => (el.style.opacity = old[i]));
  });
  function measure(node: HTMLElement) {
    const a = readGeom(node, first.el);
    const b = readGeom(node, second.el);
    const key = geomKey(a) + '|' + geomKey(b);
    if (last !== key) {
      geometry = { a, b };
      last = key;
    }
  }
  motion(
    () => group,
    () => ({ paused }),
    measure
  );
  $effect(() => {
    if (!paused) return;
    // Layout can change without a resize, e.g. a CSS transform triggered
    // by a button while the host has opted out of continuous animation.
    const sync = () => measure(group);
    const resize = new ResizeObserver(sync);
    const observer = new MutationObserver(sync);
    for (const el of [first.el, second.el]) {
      resize.observe(el);
      observer.observe(el, { attributeFilter: ['style', 'class'] });
    }
    return () => {
      resize.disconnect();
      observer.disconnect();
    };
  });
  const ca = $derived({ x: a.x + a.w / 2, y: a.y + a.h / 2 });
  const cb = $derived({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  const gap = $derived(
    Math.max(
      0,
      Math.hypot(
        Math.max(Math.abs(ca.x - cb.x) - (a.w + b.w) / 2, 0),
        Math.max(Math.abs(ca.y - cb.y) - (a.h + b.h) / 2, 0)
      )
    )
  );
  const near = $derived(Math.max(0, Math.min(1, 1 - gap / Math.max(8, gooBlur * 2.6))));
  const proxTarget = $derived(near * near * (3 - 2 * near));
  const prox = $derived(amount);
  const intercept = $derived(Math.round((0.5 - contrast * (5 / 12)) * 100) / 100);
  const rA = $derived((Math.hypot(a.w, a.h) / 2) * reach * prox);
  const rB = $derived((Math.hypot(b.w, b.h) / 2) * reach * prox);
  const seam = $derived({ x: (ca.x + cb.x) / 2, y: (ca.y + cb.y) / 2 });
  const dxc = $derived(cb.x - ca.x);
  const dyc = $derived(cb.y - ca.y);
  const dc = $derived(Math.max(1e-3, Math.hypot(dxc, dyc)));
  const tx = $derived(-dyc / dc);
  const ty = $derived(dxc / dc);
  const ovx = $derived(Math.max(0, (a.w + b.w) / 2 - Math.abs(dxc)));
  const ovy = $derived(Math.max(0, (a.h + b.h) / 2 - Math.abs(dyc)));
  const tanHalf = $derived(0.5 * (ovx * Math.abs(tx) + ovy * Math.abs(ty)) * prox);
  const seamDeg = $derived(Math.round((Math.atan2(ty, tx) * 180) / Math.PI));
  const mixAmt = $derived(Math.round(mix * prox * 100) / 100);
  const blurEff = $derived(Math.round((2 + (gooBlur - 2) * prox) * 10) / 10);
  const warpEff = $derived(Math.round(warp * prox * 10) / 10);
  const colorBlur = $derived(Math.round(blurEff * 2.5 * 10) / 10);
  const edgeSoft = $derived(Math.round((0.4 + (2 + gooBlur * 0.8) * prox) * 10) / 10);
  const gA = $derived(`translate(${a.x}, ${a.y})`);
  const gB = $derived(`translate(${b.x}, ${b.y})`);
  $effect(() => {
    const target = proxTarget;
    let current = untrack(() => amount);
    if (paused) {
      amount = target;
      return;
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      current += (target - current) * (1 - Math.exp(-14 * Math.min(0.05, (now - last) / 1000)));
      last = now;
      if (Math.abs(current - target) < 0.004) current = target;
      amount = current;
      if (current !== target) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  });
</script>

{#if geometry}
  <svg
    aria-hidden="true"
    focusable="false"
    data-gooey-imagemelt=""
    {width}
    {height}
    viewBox={`0 0 ${width} ${height}`}
    style="position:absolute;inset:0;overflow:visible;pointer-events:none"
  >
    <defs>
      <pattern id={`${uid}-pa`} patternUnits="userSpaceOnUse" width={a.w} height={a.h}>
        <image href={srcA} width={a.w} height={a.h} preserveAspectRatio="xMidYMid slice" />
      </pattern>
      <pattern id={`${uid}-pb`} patternUnits="userSpaceOnUse" width={b.w} height={b.h}>
        <image href={srcB} width={b.w} height={b.h} preserveAspectRatio="xMidYMid slice" />
      </pattern>

      <filter
        id={`${uid}-goo`}
        x="-15%"
        y="-15%"
        width="130%"
        height="130%"
        color-interpolation-filters="sRGB"
      >
        <feGaussianBlur in="SourceGraphic" stdDeviation={blurEff} result="b" />
        <feColorMatrix
          in="b"
          type="matrix"
          values={`1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ${contrast} ${intercept}`}
          result="goo"
        />
        <feGaussianBlur in="SourceGraphic" stdDeviation={colorBlur} result="bc" />
        <feComposite in="bc" in2="goo" operator="in" result="mix" />
        <feTurbulence
          type="fractalNoise"
          baseFrequency={(2 + waviness * 1.2) / 1000}
          numOctaves={2}
          seed="4"
          result="wn"
        />
        <feDisplacementMap
          in="mix"
          in2="wn"
          scale={warpEff}
          xChannelSelector="R"
          yChannelSelector="G"
          result="warped"
        />

        <feComposite in="warped" in2="warped" operator="over" result="s1" />
        <feComposite in="s1" in2="s1" operator="over" result="s2" />
        <feComposite in="s2" in2="s2" operator="over" result="solid" />
        <feGaussianBlur in="solid" stdDeviation="0.6" />
      </filter>
      <filter id={`${uid}-soft`} x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation={fade} />
      </filter>

      {#if mixAmt > 0.01}
        <filter
          id={`${uid}-marble`}
          x="-25%"
          y="-25%"
          width="150%"
          height="150%"
          color-interpolation-filters="sRGB"
        >
          <feGaussianBlur in="SourceGraphic" stdDeviation={mixBlur} result="c" />
          <feTurbulence type="fractalNoise" baseFrequency="0.011" numOctaves={2} seed="5" result="n1" />
          <feDisplacementMap
            in="c"
            in2="n1"
            scale={mixAmt * 90}
            xChannelSelector="R"
            yChannelSelector="G"
            result="d1"
          />
          <feTurbulence type="fractalNoise" baseFrequency="0.019" numOctaves={2} seed="11" result="n2" />
          <feDisplacementMap
            in="d1"
            in2="n2"
            scale={mixAmt * 50}
            xChannelSelector="R"
            yChannelSelector="G"
            result="d2"
          />
          <feComposite in="d2" in2="d2" operator="over" result="m1" />
          <feComposite in="m1" in2="m1" operator="over" result="m2" />
          <feGaussianBlur in="m2" stdDeviation="0.6" result="marble" />
          <feGaussianBlur in="SourceGraphic" stdDeviation={blurEff} result="mb" />
          <feColorMatrix
            in="mb"
            type="matrix"
            values={`1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ${contrast} ${intercept}`}
            result="mg"
          />
          <feTurbulence
            type="fractalNoise"
            baseFrequency={(2 + waviness * 1.2) / 1000}
            numOctaves={2}
            seed="4"
            result="mwn"
          />
          <feDisplacementMap
            in="mg"
            in2="mwn"
            scale={warpEff}
            xChannelSelector="R"
            yChannelSelector="G"
            result="mshape"
          />
          <feComposite in="marble" in2="mshape" operator="in" />
        </filter>
      {/if}
      {#if mixAmt > 0.01}
        <mask id={`${uid}-marblemask`} maskUnits="userSpaceOnUse" x="0" y="0" {width} {height}>
          <g filter={`url(#${uid}-soft)`}>
            <ellipse
              cx={seam.x}
              cy={seam.y}
              rx={(rA + rB) / 2 + tanHalf}
              ry={((rA + rB) / 2) * gravity}
              transform={`rotate(${seamDeg}, ${seam.x}, ${seam.y})`}
              fill="#fff"
            />
          </g>
        </mask>
      {/if}
      <filter id={`${uid}-edge`} x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation={edgeSoft} />
      </filter>

      <mask id={`${uid}-ma`} maskUnits="userSpaceOnUse" x="0" y="0" {width} {height}>
        <g filter={`url(#${uid}-edge)`}>
          <g transform={gA}>
            <rect width={a.w} height={a.h} rx={a.r} fill="#fff" />
          </g>
        </g>
        <g filter={`url(#${uid}-soft)`}>
          <ellipse
            cx={seam.x}
            cy={seam.y}
            rx={rB + tanHalf}
            ry={rB}
            transform={`rotate(${seamDeg}, ${seam.x}, ${seam.y})`}
            fill="#000"
          />
        </g>
      </mask>
      <mask id={`${uid}-mb`} maskUnits="userSpaceOnUse" x="0" y="0" {width} {height}>
        <g filter={`url(#${uid}-edge)`}>
          <g transform={gB}>
            <rect width={b.w} height={b.h} rx={b.r} fill="#fff" />
          </g>
        </g>
        <g filter={`url(#${uid}-soft)`}>
          <ellipse
            cx={seam.x}
            cy={seam.y}
            rx={rA + tanHalf}
            ry={rA}
            transform={`rotate(${seamDeg}, ${seam.x}, ${seam.y})`}
            fill="#000"
          />
        </g>
      </mask>
    </defs>

    <g filter={`url(#${uid}-goo)`}>
      <g transform={gA}><rect width={a.w} height={a.h} rx={a.r} fill={`url(#${uid}-pa)`} /></g>
      <g transform={gB}><rect width={b.w} height={b.h} rx={b.r} fill={`url(#${uid}-pb)`} /></g>
    </g>

    {#if mixAmt > 0.01}
      <g mask={`url(#${uid}-marblemask)`}>
        <g filter={`url(#${uid}-marble)`}>
          <g transform={gA}><rect width={a.w} height={a.h} rx={a.r} fill={`url(#${uid}-pa)`} /></g>
          <g transform={gB}><rect width={b.w} height={b.h} rx={b.r} fill={`url(#${uid}-pb)`} /></g>
        </g>
      </g>
    {/if}

    <g mask={`url(#${uid}-ma)`}>
      <g transform={gA}><rect width={a.w} height={a.h} rx={a.r} fill={`url(#${uid}-pa)`} /></g>
    </g>
    <g mask={`url(#${uid}-mb)`}>
      <g transform={gB}><rect width={b.w} height={b.h} rx={b.r} fill={`url(#${uid}-pb)`} /></g>
    </g>
  </svg>
{/if}
