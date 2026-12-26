// Public voice mock's button merge from Libraries.dev (MIT).
// The Svelte owner cancels the browser animations on the next change.
const GOO = {
  openMs: 550,
  closeMs: 250,
  bouncy: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  snappy: 'cubic-bezier(0.22, 1, 0.36, 1)',
  anticipPx: 5,
  anticipMs: 700,
  iconInMs: 180,
  iconInDelay: 120,
  iconOutMs: 120,
  swapMs: 250,
  blur: 6,
  contrast: 18
};

/** The merged silhouette of two circles as one clip path: both circles
    plus a metaball bridge (Sato's construction) that thins to nothing at
    the distance where the goo filter lets go, so a single frost layer can
    follow the liquid without the two buttons' frost edges crossing. All
    subpaths run clockwise, so the nonzero union has no holes. */
function metaballPath(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
  release: number
): string {
  const circle = (x: number, y: number, r: number) =>
    `M${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}Z`;
  let out = circle(ax, ay, ar) + circle(bx, by, br);
  const d = Math.hypot(bx - ax, by - ay);
  const maxD = ar + br + release;
  if (d >= maxD || d <= Math.abs(ar - br) + 0.5) return out;
  const u1 = d < ar + br ? Math.acos((ar * ar + d * d - br * br) / (2 * ar * d)) : 0;
  const u2 = d < ar + br ? Math.acos((br * br + d * d - ar * ar) / (2 * br * d)) : 0;
  const between = Math.atan2(by - ay, bx - ax);
  const spread = Math.acos(Math.max(-1, Math.min(1, (ar - br) / d)));
  // 0.5 is the classic neck; it closes to 1 (no neck) as the gap opens.
  const v = 0.5 + 0.5 * Math.max(0, Math.min(1, (d - ar - br) / release));
  const a1 = between + u1 + (spread - u1) * v;
  const a2 = between - u1 - (spread - u1) * v;
  const a3 = between + Math.PI - u2 - (Math.PI - u2 - spread) * v;
  const a4 = between - Math.PI + u2 + (Math.PI - u2 - spread) * v;
  const at = (x: number, y: number, a: number, r: number) => [x + r * Math.cos(a), y + r * Math.sin(a)];
  const p1 = at(ax, ay, a1, ar),
    p2 = at(ax, ay, a2, ar),
    p3 = at(bx, by, a3, br),
    p4 = at(bx, by, a4, br);
  const k =
    Math.min(1.2, Math.hypot(p1[0] - p3[0], p1[1] - p3[1]) / (ar + br)) *
    Math.min(1, (d * 2) / (ar + br));
  const h1 = at(p1[0], p1[1], a1 - Math.PI / 2, ar * k),
    h2 = at(p2[0], p2[1], a2 + Math.PI / 2, ar * k);
  const h3 = at(p3[0], p3[1], a3 + Math.PI / 2, br * k),
    h4 = at(p4[0], p4[1], a4 - Math.PI / 2, br * k);
  const pts = [p1, p3, p4, p2];
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const [x0, y0] = pts[i],
      [x1, y1] = pts[(i + 1) % 4];
    area += x0 * y1 - x1 * y0;
  }
  const f = (q: number[]) => `${q[0].toFixed(2)} ${q[1].toFixed(2)}`;
  out +=
    area >= 0
      ? `M${f(p1)}C${f(h1)} ${f(h3)} ${f(p3)}L${f(p4)}C${f(h4)} ${f(h2)} ${f(p2)}Z`
      : `M${f(p2)}C${f(h2)} ${f(h4)} ${f(p4)}L${f(p3)}C${f(h3)} ${f(h1)} ${f(p1)}Z`;
  return out;
}

type ShadowLayer = { x: number; y: number; blur: number; spread: number; color: string; inset: boolean };

/** Computed `box-shadow` → layers (colour may sit anywhere in a layer). */
function parseBoxShadow(input: string): ShadowLayer[] {
  if (!input || input === 'none') return [];
  const split = (str: string, comma: boolean) => {
    const out: string[] = [];
    let depth = 0,
      cur = '';
    for (const ch of str) {
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (depth === 0 && (comma ? ch === ',' : /\s/.test(ch))) {
        if (cur.trim()) out.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  };
  return split(input, true).map((layer) => {
    const tokens = split(layer, false);
    const nums: number[] = [];
    const color: string[] = [];
    for (const tk of tokens) {
      if (tk === 'inset') continue;
      if (nums.length < 4 && /^[+-]?(\d+\.?\d*|\.\d+)(px)?$/.test(tk)) nums.push(parseFloat(tk));
      else color.push(tk);
    }
    const [x = 0, y = 0, blur = 0, spread = 0] = nums;
    return {
      x,
      y,
      blur,
      spread,
      color: color.join(' ') || 'rgba(0,0,0,0.35)',
      inset: tokens.includes('inset')
    };
  });
}

/** The goo chain: blur → alpha threshold (the silhouette, in the button's
    fill colour and opacity), then each box-shadow layer as a pass on the
    binarized silhouette — outer drops clipped off the shape (CSS paints
    none under the box), insets clipped inside it. */
function gooFilterMarkup(fill: string, shadow: string): string {
  const m = fill.match(/rgba?\(([^)]+)\)/);
  const [r, g, b, a = 1] = m
    ? m[1]
        .split(/[\s,/]+/)
        .filter(Boolean)
        .map(Number)
    : [255, 255, 255, 0.1];
  const intercept = Math.round((0.5 - GOO.contrast * (5 / 12)) * 100) / 100;
  const out: string[] = [
    `<feGaussianBlur in="SourceGraphic" stdDeviation="${GOO.blur}" result="blur"/>`,
    `<feColorMatrix in="blur" type="matrix" values="0 0 0 0 ${r / 255} 0 0 0 0 ${g / 255} 0 0 0 0 ${b / 255} 0 0 0 ${GOO.contrast} ${intercept}" result="goo"/>`,
    `<feColorMatrix in="goo" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 60 -29.5" result="bin"/>`,
    `<feColorMatrix in="bin" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 ${a} 0" result="fill"/>`
  ];
  const layers = parseBoxShadow(shadow);
  layers.forEach((s, i) => {
    let src = 'bin';
    const esc = s.color.replace(/"/g, '');
    if (s.inset) {
      if (s.spread) {
        out.push(
          `<feMorphology in="${src}" operator="${s.spread > 0 ? 'erode' : 'dilate'}" radius="${Math.abs(s.spread)}" result="s${i}e"/>`
        );
        src = `s${i}e`;
      }
      if (s.x || s.y) {
        out.push(`<feOffset in="${src}" dx="${s.x}" dy="${s.y}" result="s${i}o"/>`);
        src = `s${i}o`;
      }
      if (s.blur) {
        out.push(`<feGaussianBlur in="${src}" stdDeviation="${s.blur / 2}" result="s${i}b"/>`);
        src = `s${i}b`;
      }
      out.push(
        `<feComposite in="bin" in2="${src}" operator="out" result="s${i}band"/>`,
        `<feFlood flood-color="${esc}" result="s${i}c"/>`,
        `<feComposite in="s${i}c" in2="s${i}band" operator="in" result="s${i}"/>`
      );
    } else {
      if (s.spread) {
        out.push(
          `<feMorphology in="${src}" operator="${s.spread > 0 ? 'dilate' : 'erode'}" radius="${Math.abs(s.spread)}" result="s${i}e"/>`
        );
        src = `s${i}e`;
      }
      if (s.blur) {
        out.push(`<feGaussianBlur in="${src}" stdDeviation="${s.blur / 2}" result="s${i}b"/>`);
        src = `s${i}b`;
      }
      if (s.x || s.y) {
        out.push(`<feOffset in="${src}" dx="${s.x}" dy="${s.y}" result="s${i}o"/>`);
        src = `s${i}o`;
      }
      out.push(
        `<feFlood flood-color="${esc}" result="s${i}c"/>`,
        `<feComposite in="s${i}c" in2="${src}" operator="in" result="s${i}t"/>`,
        `<feComposite in="s${i}t" in2="bin" operator="out" result="s${i}"/>`
      );
    }
  });
  // CSS stacking: the first listed shadow on top; outer ones under the
  // fill, insets over it.
  const outer = layers
    .map((s, i) => (s.inset ? -1 : i))
    .filter((i) => i >= 0)
    .reverse();
  const inner = layers
    .map((s, i) => (s.inset ? i : -1))
    .filter((i) => i >= 0)
    .reverse();
  out.push(
    '<feMerge>',
    ...outer.map((i) => `<feMergeNode in="s${i}"/>`),
    `<feMergeNode in="fill"/>`,
    ...inner.map((i) => `<feMergeNode in="s${i}"/>`),
    '</feMerge>'
  );
  return out.join('');
}

export function mergeVoiceButtons(h: HTMLDivElement, closed: boolean) {
  const m = h.querySelector<HTMLElement>('[data-goo-part=mic]');
  const c = h.querySelector<HTMLButtonElement>('[data-goo-part=close]');
  const f = h.querySelector('filter');
  const b = h.querySelector<HTMLDivElement>('.mock-goo');
  const fr = h.querySelector<HTMLDivElement>('.mock-goo-frost');
  if (!m || !c || !b || !f || !fr || !c.animate) return;
  let frostRaf = 0,
    live = true;
  const animations: Animation[] = [];
  // The liquid takes the button's own fill and shadow, read while the
  // buttons still show them (before data-goo clears them).
  const cs = getComputedStyle(c);
  f.innerHTML = gooFilterMarkup(cs.backgroundColor, cs.boxShadow);
  // The frost (pixel looks) moves off the buttons onto one layer under
  // the liquid, clipped to the merged shape each frame: two frosted
  // circles would show each other's edges, and a frost above the liquid
  // would blur its hairline away.
  const frostValue = cs.backdropFilter && cs.backdropFilter !== 'none' ? cs.backdropFilter : '';
  fr.style.backdropFilter = frostValue;
  fr.style.setProperty('-webkit-backdrop-filter', frostValue);

  // Layout boxes (offsets ignore the phone's scale and any press scale).
  const pad = 24;
  const [mb, cb] = Array.from(b.children) as HTMLElement[];
  const place = (blob: HTMLElement, el: HTMLElement) => {
    blob.style.left = `${el.offsetLeft + pad}px`;
    blob.style.top = `${el.offsetTop + pad}px`;
    blob.style.width = `${el.offsetWidth}px`;
    blob.style.height = `${el.offsetHeight}px`;
  };
  place(mb, m);
  place(cb, c);
  const dx = c.offsetLeft + c.offsetWidth / 2 - (m.offsetLeft + m.offsetWidth / 2);
  const tx = (x: number) => ({ transform: `translateX(${x}px)` });
  const hidden = { opacity: 0, filter: 'blur(2px)', transform: 'scale(0.5)' };
  const shown = { opacity: 1, filter: 'blur(0px)', transform: 'scale(1)' };
  const xIcon = c.querySelector('[data-icon="x"]');
  const startIcon = c.querySelector('[data-icon="start"]');

  h.setAttribute('data-goo', '');
  const go = (el: Element | null | undefined, kf: Keyframe[], o: KeyframeAnimationOptions) => {
    if (el) animations.push(el.animate(kf, o));
  };
  if (closed) {
    // Held at the × until the anticipation settles, so the merged mic
    // stays inside the liquid rather than snapping back to its slot.
    const travel: KeyframeAnimationOptions = {
      duration: GOO.closeMs,
      easing: GOO.snappy,
      fill: 'forwards'
    };
    go(m, [tx(0), tx(dx)], travel);
    go(mb, [tx(0), tx(dx)], travel);
    go(
      m.firstElementChild,
      [
        { opacity: 1, filter: 'blur(0px)' },
        { opacity: 0, filter: 'blur(2px)' }
      ],
      { duration: GOO.iconOutMs, easing: 'ease', fill: 'forwards' }
    );
    // Anticipation: the liquid and the button it lands in nudge along
    // the incoming momentum and settle (each segment Snappy, as in CSS).
    const nudge: Keyframe[] = [
      { offset: 0, transform: 'translateX(0px)', easing: GOO.snappy },
      { offset: 0.3, transform: `translateX(${GOO.anticipPx}px)`, easing: GOO.snappy },
      { offset: 1, transform: 'translateX(0px)' }
    ];
    go(b, nudge, { duration: GOO.anticipMs });
    go(c, nudge, { duration: GOO.anticipMs });
    go(xIcon, [shown, hidden], { duration: GOO.swapMs, easing: 'ease-in-out', fill: 'forwards' });
    go(startIcon, [hidden, shown], { duration: GOO.swapMs, easing: 'ease-in-out' });
  } else {
    const travel = { duration: GOO.openMs, easing: GOO.bouncy };
    go(m, [tx(dx), tx(0)], travel);
    go(mb, [tx(dx), tx(0)], travel);
    go(
      m.firstElementChild,
      [
        { opacity: 0, filter: 'blur(2px)' },
        { opacity: 1, filter: 'blur(0px)' }
      ],
      { duration: GOO.iconInMs, delay: GOO.iconInDelay, easing: 'ease', fill: 'backwards' }
    );
    go(startIcon, [shown, hidden], { duration: GOO.swapMs, easing: 'ease-in-out', fill: 'forwards' });
    go(xIcon, [hidden, shown], { duration: GOO.swapMs, easing: 'ease-in-out' });
  }

  if (frostValue) {
    const [mbl, cbl] = [mb, cb];
    const tick = () => {
      const box = fr.getBoundingClientRect();
      const k = box.width / (fr.offsetWidth || 1); // the phone's scale
      const ra = mbl.getBoundingClientRect(),
        rb = cbl.getBoundingClientRect();
      const ar = Math.min(ra.width, ra.height) / 2 / k,
        br = Math.min(rb.width, rb.height) / 2 / k;
      fr.style.clipPath = `path("${metaballPath(
        (ra.x + ra.width / 2 - box.x) / k,
        (ra.y + ra.height / 2 - box.y) / k,
        ar,
        (rb.x + rb.width / 2 - box.x) / k,
        (rb.y + rb.height / 2 - box.y) / k,
        br,
        // Where blur 6 / contrast 18 lets go, ~8px at a 36px button.
        8 * (ar / 18)
      )}")`;
      if (live) frostRaf = requestAnimationFrame(tick);
    };
    tick();
  }

  function stop() {
    if (!live) return;
    live = false;
    cancelAnimationFrame(frostRaf);
    h.removeAttribute('data-goo');
    animations.forEach((a) => a.cancel());
  }
  Promise.all(animations.map((a) => a.finished)).then(stop, stop);
  return stop;
}
