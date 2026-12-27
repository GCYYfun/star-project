import { limits, record, validText } from '../protocol/wire.js';

export type ProgramEvent =
  | { type: 'init' | 'render' | 'tick'; dt?: number }
  | { type: 'tap' | 'down' | 'up' | 'drag'; x: number; y: number; dx: number; dy: number }
  | { type: 'button'; id: string }
  | { type: 'slider'; id: string; value: number };

export type ProgramRequest = {
  source: string;
  state: string;
  event: ProgramEvent;
  progressive?: boolean;
};

export type Shape =
  | { kind: 'path'; d: string; fill: string; stroke: string; width: number }
  | {
      kind: 'oval';
      x: number;
      y: number;
      rx: number;
      ry: number;
      fill: string;
      stroke: string;
      width: number;
    }
  | {
      kind: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      radius: number;
      fill: string;
      stroke: string;
      width: number;
    }
  | {
      kind: 'text';
      x: number;
      y: number;
      label: string;
      color: string;
      size: number;
      align: 'middle' | 'start' | 'end';
    };

type Control =
  | { kind: 'button'; id: string; label: string; selected?: boolean }
  | { kind: 'slider'; id: string; label: string; min: number; max: number; step: number; value: number };

export type Scene = {
  state: string;
  shapes: Shape[];
  controls: Control[];
  metrics: { label: string; value: string; ratio?: number; color?: string }[];
  animate: boolean;
};

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid program output');
}

function number(v: unknown, max = 1e5, min = -max) {
  check(typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max);
  return v;
}

function label(v: unknown, max = 96) {
  const text = typeof v === 'number' ? String(v) : v;
  check(validText(text, max) && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(text));
  return text;
}

// No SVG source, styles, url() paints, references or attribute names cross this boundary.
function paint(v: unknown, fallback = 'ink') {
  if (v === undefined) v = fallback;
  if (v === null || v === 'none' || v === 'transparent') return 'none';
  check(typeof v === 'string');
  if (/^#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/i.test(v)) return v;
  check(/^(ink|muted|grid|surface|accent|blue|orange|purple|red)$/.test(v));
  return 'var(--scene-' + v + ')';
}

function shape(command: unknown[], out: Shape[], budget: { points: number }) {
  const [kind, a, b, c, d, f, g, h, i] = command;
  if (kind === 'poly') {
    check(Array.isArray(a) && a.length >= 2 && (budget.points += a.length) <= 5000);
    const path = a.map((p) => {
      check(Array.isArray(p));
      return number(p[0]) + ' ' + number(p[1]);
    });
    const fill = paint(d, 'none');
    out.push({
      kind: 'path',
      d: 'M' + path.join('L') + (fill === 'none' ? '' : 'Z'),
      stroke: paint(b),
      width: number(c ?? 2, 32, 0),
      fill
    });
    return;
  }

  const x = number(a),
    y = number(b);
  if (kind === 'line' || kind === 'arrow') {
    const tx = number(c),
      ty = number(d),
      stroke = paint(f),
      width = number(g ?? 2, 32, 0);
    out.push({ kind: 'path', d: 'M' + x + ' ' + y + 'L' + tx + ' ' + ty, stroke, width, fill: 'none' });
    if (kind === 'arrow' && (x !== tx || y !== ty)) {
      const t = Math.atan2(ty - y, tx - x),
        r = Math.min(Math.hypot(ty - y, tx - x), 7 + width * 1.5);
      const wing = (v: number) => 'L' + (tx - r * Math.cos(v)) + ' ' + (ty - r * Math.sin(v));
      out.push({
        kind: 'path',
        d: 'M' + tx + ' ' + ty + wing(t - 0.45) + wing(t + 0.45) + 'Z',
        stroke: 'none',
        width: 0,
        fill: stroke
      });
    }
  } else if (kind === 'text') {
    out.push({
      kind,
      x,
      y,
      label: label(c, 120),
      color: paint(d),
      size: number(f ?? 16, 64, 6),
      align: g === 'left' ? 'start' : g === 'right' ? 'end' : 'middle'
    });
  } else if (kind === 'circle' || kind === 'ellipse') {
    const same = kind === 'circle';
    out.push({
      kind: 'oval',
      x,
      y,
      rx: number(c, 1e5, 0),
      ry: number(same ? c : d, 1e5, 0),
      fill: paint(same ? d : f, 'none'),
      stroke: paint(same ? f : g, 'none'),
      width: number((same ? g : h) ?? 1, 32, 0)
    });
  } else if (kind === 'rect') {
    out.push({
      kind,
      x,
      y,
      w: number(c, 1e5, 0),
      h: number(d, 1e5, 0),
      fill: paint(f, 'none'),
      stroke: paint(g, 'none'),
      width: number(h ?? 1, 32, 0),
      radius: number(i ?? 0, 1e5, 0)
    });
  } else check(false);
}

/** Treat even the interpreter's return envelope as untrusted. Copy approved fields only. */
export function decodeScene(output: string): Scene {
  check(validText(output, 192 * 1024));
  const value: unknown = JSON.parse(output);
  check(
    record(value) &&
      validText(value.state, 16384) &&
      record(JSON.parse(value.state)) &&
      Array.isArray(value.commands) &&
      value.commands.length <= 1024
  );
  const scene: Scene = {
    state: value.state,
    shapes: [],
    metrics: [],
    controls: [],
    animate: value.animate === true
  };
  const ids = new Set<string>();
  const budget = { points: 0 };
  for (const row of value.commands) {
    check(Array.isArray(row));
    const [kind, a, b, c, d, f, g] = row;
    if (kind === 'button' || kind === 'slider') {
      check(typeof a === 'string' && /^[\w-]{1,48}$/.test(a) && !ids.has(a) && ids.size < 32);
      ids.add(a);
      if (kind === 'button') {
        scene.controls.push({
          kind,
          id: a,
          label: label(b, 48),
          selected: typeof c === 'boolean' ? c : undefined
        });
      } else {
        const min = number(c, 1e9),
          max = number(d, 1e9),
          step = number(f, 1e9, 1e-8);
        const current = number(g, 1e9);
        check(max > min && (max - min) / step <= 1e6 && current >= min - 1e-8 && current <= max + 1e-8);
        scene.controls.push({ kind, id: a, label: label(b, 48), min, max, step, value: current });
      }
    } else if (kind === 'meter') {
      check(scene.metrics.length < 16);
      const ratio = Math.min(1, Math.max(0, number(b, 1 + 1e-8, -1e-8)));
      scene.metrics.push({
        label: label(a, 48),
        value: (ratio * 100).toFixed(1) + '%',
        ratio,
        color: paint(c, 'accent')
      });
    } else if (kind === 'metric') {
      check(scene.metrics.length < 16);
      scene.metrics.push({ label: label(a, 48), value: label(b, 160) });
    } else {
      shape(row, scene.shapes, budget);
    }
  }
  check(scene.shapes.length + scene.metrics.length + scene.controls.length > 0);
  return scene;
}

export function readings(scene: Scene, caption?: string) {
  const rows = scene.metrics.map((m) => m.label + '  ' + m.value);
  for (const c of scene.controls) {
    if (c.kind === 'slider') rows.push(c.label + '  ' + c.value);
    else if (c.selected) rows.push('已选 ' + c.label);
  }
  let text = caption ?? '';
  for (const row of rows) {
    if (text.length + row.length + 1 > limits.summary) break;
    text += (text ? '\n' : '') + row;
  }
  return text;
}
