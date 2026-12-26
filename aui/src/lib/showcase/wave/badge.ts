// Canvas morph from Libraries.dev sites/home/src/distortion-waves/Components.tsx (MIT).
import { bezierEase } from '../../engines/distortion-waves/model.js';
import avatar from './assets/avatar.png';
import token from './assets/token-usdc-credits.svg';
import coins from './assets/coins-stacked.svg';
import toast from './assets/token-usdc.svg';
import glyph from './assets/success-glyph.svg';
export type BadgeKind = 'send' | 'credits' | 'toast';

/** What a badge shows: its face and size, whether it has turned into the
    check, and whether it is dipping for the ring's anticipation. */
export type BadgeState = { kind: BadgeKind; size: number; done: boolean; dip?: boolean };

/** Room the badge's canvas keeps around it for the hop, the pop and the blur. */
export const BADGE_PAD = 8;

/* The curves of the app's CheckBadge (Demo/Sources/TransferScreen.swift). */
const FILL = bezierEase(0.34, 1.35, 0.64, 1);
const SETTLE = bezierEase(0.22, 1, 0.36, 1);
const LAND = bezierEase(0.14, 2.56, 0.94, 1);
const POP_BACK = bezierEase(0.34, 1.96, 0.94, 1);
const EASE_OUT = bezierEase(0, 0, 0.58, 1);
/** How far the badge squeezes while the ring gathers, and how: from the start
    of the anticipation, 0.4 s on a smooth ease-out, held until the check pops
    it back. */
const DIP = 0.9;
const DIP_IN = 0.4;
const DIP_EASE = bezierEase(0.33, 1, 0.68, 1);

const unit = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

const urls = { avatar, credits: token, coins, toast, glyph };
const images = new Map<string, HTMLImageElement>();
export function loadImages(redraw: () => void, signal: AbortSignal): BadgeImages {
  const result = {} as BadgeImages;
  for (const key of Object.keys(urls) as (keyof BadgeImages)[]) {
    const url = urls[key];
    let img = images.get(url);
    if (!img) {
      img = new Image();
      images.set(url, img);
      img.src = url;
    }
    if (!img.complete) img.addEventListener('load', redraw, { once: true, signal });
    result[key] = img;
  }
  return result;
}
const ready = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0;

const FILTERS =
  typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

/** The dip's scale, `ms` after it began. */
export const dipLevel = (ms: number) => 1 - (1 - DIP) * DIP_EASE(unit(ms / 1000 / DIP_IN));

type BadgeImages = Record<'avatar' | 'credits' | 'coins' | 'toast' | 'glyph', HTMLImageElement>;

/** Draws the badge as it is at `now`; true while it is still moving. */
export function drawBadge(
  canvas: HTMLCanvasElement,
  layer: HTMLCanvasElement,
  img: BadgeImages,
  b: BadgeState,
  clock: { doneAt: number; dipAt: number; level: number },
  now: number,
  quiet: boolean
): boolean {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const S = b.size;
  const full = S + BADGE_PAD * 2;
  const px = Math.round(full * dpr);
  for (const c of [canvas, layer]) {
    if (c.width !== px || c.height !== px) {
      c.width = px;
      c.height = px;
    }
  }

  // Where the morph is.
  let rest = 1;
  let green = 0;
  let blur = 0;
  let hop = 0;
  let scale = 1;
  let wipe = 0.17;
  let moving = false;
  if (b.done && clock.doneAt >= 0) {
    const t = (now - clock.doneAt) / 1000;
    if (quiet) {
      rest = 0;
      green = 1;
      wipe = 0.85;
    } else {
      const cross = (1.5 * S) / 62;
      const rise = (6 * S) / 62;
      rest = 1 - EASE_OUT(unit(t / 0.245));
      green = Math.min(1, FILL(unit(t / 0.35)));
      blur =
        t < 0.1575
          ? cross * FILL(t / 0.1575)
          : t < 0.4075
            ? cross * (1 - SETTLE((t - 0.1575) / 0.25))
            : 0;
      hop = t < 0.25 ? -rise * FILL(t / 0.25) : t < 0.55 ? -rise * (1 - LAND((t - 0.25) / 0.3)) : 0;
      scale =
        t < 0.15 ? 1 - 0.1 * SETTLE(t / 0.15) : t < 0.5 ? 0.9 + 0.1 * POP_BACK((t - 0.15) / 0.35) : 1;
      // Back up from the dip while it squeezes, so the two meet.
      scale *= clock.level + (1 - clock.level) * SETTLE(unit(t / 0.15));
      wipe = 0.17 + 0.68 * SETTLE(unit((t - 0.23) / 0.6));
      moving = t < 0.85;
    }
  } else if (b.dip && clock.dipAt >= 0 && !quiet) {
    const ms = now - clock.dipAt;
    scale = dipLevel(ms);
    moving = ms < DIP_IN * 1000;
  }

  // The faces on a layer, so the blur softens the badge as one surface.
  const x = layer.getContext('2d');
  const out = canvas.getContext('2d');
  if (!x || !out) return false;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.clearRect(0, 0, px, px);
  x.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (full / 2), dpr * (full / 2 + hop));
  x.translate(-S / 2, -S / 2);
  if (rest > 0.001) {
    x.globalAlpha = rest;
    face(x, b.kind, S, dpr, img);
  }
  if (green > 0.001) {
    x.globalAlpha = green;
    success(x, S, wipe, img.glyph);
  }
  x.globalAlpha = 1;

  out.setTransform(1, 0, 0, 1, 0, 0);
  out.clearRect(0, 0, px, px);
  if (blur > 0.01 && FILTERS) out.filter = `blur(${blur * dpr}px)`;
  out.drawImage(layer, 0, 0);
  out.filter = 'none';
  return moving;
}

/** The avatar or the token, in a `size` box at the origin. */
function face(x: CanvasRenderingContext2D, kind: BadgeKind, S: number, dpr: number, img: BadgeImages) {
  const r = S / 2;
  if (kind === 'send') {
    x.save();
    circle(x, r, r, r);
    x.clip();
    if (ready(img.avatar)) x.drawImage(img.avatar, 0, 0, S, S);
    x.restore();
    // Its 1px inner ring.
    circle(x, r, r, r - 0.5);
    x.lineWidth = 1;
    x.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    x.stroke();
    return;
  }
  // The token's box shadows, then the token.
  if (kind === 'credits') {
    outerShadow(x, S, dpr, 1, 0.5, 'rgba(0, 0, 0, 0.24)');
  } else {
    outerShadow(x, S, dpr, 1.25, 0.625, 'rgba(0, 0, 0, 0.04)');
    outerShadow(x, S, dpr, 1.25, 1.875, 'rgba(0, 0, 0, 0.04)');
  }
  const token = kind === 'credits' ? img.credits : img.toast;
  if (ready(token)) x.drawImage(token, 0, 0, S, S);
  if (kind === 'credits') {
    if (ready(img.coins)) x.drawImage(img.coins, r - 12, r - 12, 24, 24);
    topLight(x, S, 0.06);
  }
}

/** A disc's box-shadow: drawn outside the disc only, as CSS draws it. Shadow
    lengths are in device pixels, whatever the transform. */
function outerShadow(
  x: CanvasRenderingContext2D,
  S: number,
  dpr: number,
  y: number,
  blur: number,
  color: string
) {
  const r = S / 2;
  x.save();
  x.beginPath();
  x.rect(-S, -S, S * 3, S * 3);
  x.arc(r, r, r, 0, Math.PI * 2, true);
  x.clip('evenodd');
  x.shadowColor = color;
  x.shadowOffsetY = y * dpr;
  x.shadowBlur = blur * dpr;
  circle(x, r, r, r);
  x.fillStyle = '#000';
  x.fill();
  x.restore();
}

/** The green disc and its check, drawn in up to `wipe` of the glyph's box. */
function success(x: CanvasRenderingContext2D, S: number, wipe: number, glyph: HTMLImageElement) {
  const r = S / 2;
  circle(x, r, r, r);
  x.fillStyle = '#35ba00';
  x.fill();
  topLight(x, S, 0.3);
  if (!ready(glyph)) return;
  const g = S / 2;
  x.save();
  x.beginPath();
  x.rect(S / 4, S / 4, g * wipe, g);
  x.clip();
  x.drawImage(glyph, S / 4, S / 4, g, g);
  x.restore();
}

/** A disc's inset 0 1px 0 highlight: a 1px crescent along its top. */
function topLight(x: CanvasRenderingContext2D, S: number, alpha: number) {
  const r = S / 2;
  x.save();
  circle(x, r, r, r);
  x.clip();
  x.beginPath();
  x.arc(r, r, r, 0, Math.PI * 2);
  x.arc(r, r + 1, r, 0, Math.PI * 2, true);
  x.fillStyle = `rgba(255, 255, 255, ${alpha})`;
  x.fill('evenodd');
  x.restore();
}

function circle(x: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  x.beginPath();
  x.arc(cx, cy, r, 0, Math.PI * 2);
}
