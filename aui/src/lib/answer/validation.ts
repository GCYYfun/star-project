import {
  keys,
  record,
  validKey,
  validText,
  limits,
  answerVersion,
  type AnswerVersion,
  type AnswerDeclaration,
  type AnswerSlider
} from './protocol.js';

export type Controls = Map<string, 'slider' | 'intervals'>;

function scalar(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1e9;
}

function axis(value: unknown) {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    scalar(value[0]) &&
    scalar(value[1]) &&
    value[1] - value[0] >= 0.000001
  );
}

// Convert each endpoint before subtracting. Near ±1e9, subtracting floats first
// can make a legal 10,000-step interval look longer than the allowed range.
function ticks(value: number) {
  return Math.round(value * 1e6);
}

function decimal(value: unknown): value is number {
  return scalar(value) && ticks(value) / 1e6 === value;
}

export function onGrid(
  value: unknown,
  slider: Pick<AnswerSlider, 'min' | 'max' | 'step'>
): value is number {
  if (!decimal(value) || value < slider.min || value > slider.max) return false;
  return (ticks(value) - ticks(slider.min)) % ticks(slider.step) === 0;
}

function expression(input: unknown, controls: Controls, plot: boolean) {
  let remaining = 64;
  function visit(value: unknown, depth: number): boolean {
    if (depth > 8 || --remaining < 0) return false;
    if (scalar(value)) return true;
    if (typeof value === 'string') {
      if (value === '$x') return plot;
      return value.startsWith('$') && controls.get(value.slice(1)) === 'slider';
    }
    if (!Array.isArray(value)) return false;
    if (value.length === 2 && ['sin', 'cos', 'abs'].includes(value[0]))
      return visit(value[1], depth + 1);
    return (
      value.length === 3 &&
      ['+', '-', '*', '/', 'min', 'max'].includes(value[0]) &&
      visit(value[1], depth + 1) &&
      visit(value[2], depth + 1)
    );
  }
  return visit(input, 0);
}

export function label(v: unknown, length = 120): v is string {
  return validText(v, length) && !!v.trim() && !/[\u0000-\u001f]/.test(v);
}

/** Only commit an id to the caller's (possibly tentative) registry after the entire declaration passes. */
export function declare(v: unknown, controls: Controls, version: AnswerVersion): v is AnswerDeclaration {
  if (!record(v)) return false;
  if (v.type === 'image') return keys(v, 'type dataRef alt') && validKey(v.dataRef) && label(v.alt, 300);
  if (!label(v.label) || ('unit' in v && !label(v.unit, 24))) return false;
  if ('id' in v && (!validKey(v.id) || v.id === 'x' || controls.has(v.id))) return false;
  switch (v.type) {
    case 'bars':
      return (
        version !== answerVersion &&
        keys(v, 'type label unit items') &&
        Array.isArray(v.items) &&
        v.items.length >= 2 &&
        v.items.length <= limits.bars &&
        Array.from(v.items).every(
          (row) => record(row) && keys(row, 'label value') && label(row.label, 48) && scalar(row.value)
        )
      );
    case 'slider': {
      if (
        !keys(v, 'type id label min max step initial unit') ||
        !validKey(v.id) ||
        !decimal(v.min) ||
        !decimal(v.max) ||
        v.min >= v.max ||
        !decimal(v.step) ||
        v.step <= 0 ||
        (ticks(v.max) - ticks(v.min)) / ticks(v.step) > 10000
      )
        return false;
      const grid = { min: v.min, max: v.max, step: v.step };
      if (!onGrid(v.initial, grid) || !onGrid(v.max, grid)) return false;
      controls.set(v.id, 'slider');
      return true;
    }
    case 'metric':
      return keys(v, 'type label value unit') && expression(v.value, controls, false);
    case 'plot':
      return (
        keys(v, 'type label value domain range') &&
        axis(v.domain) &&
        axis(v.range) &&
        expression(v.value, controls, true)
      );
    case 'intervals':
      if (!keys(v, 'type id label dataRef') || !validKey(v.dataRef)) return false;
      if (validKey(v.id)) controls.set(v.id, 'intervals');
      return true;
    case 'detail':
      return (
        keys(v, 'type selection label') &&
        validKey(v.selection) &&
        controls.get(v.selection) === 'intervals'
      );
    default:
      return false;
  }
}

export function slotsValid(slots: unknown): boolean {
  if (!Array.isArray(slots) || !slots.length || slots.length > limits.slots) return false;
  const ids = new Set<string>();
  for (const slot of slots) {
    if (
      !record(slot) ||
      !validKey(slot.id) ||
      ids.has(slot.id) ||
      !label(slot.label) ||
      !validText(slot.detail, 1024) ||
      !Number.isInteger(slot.start) ||
      !Number.isInteger(slot.end) ||
      !(Number(slot.start) >= 0 && Number(slot.end) <= 1440 && Number(slot.start) < Number(slot.end))
    )
      return false;
    ids.add(slot.id);
  }
  return true;
}

export function imageSource(src: unknown): src is string {
  if (!validText(src, 2048) || /[\\\s\u0000-\u001f]/.test(src)) return false;
  if (/^\/(?!\/)/.test(src)) return true;
  if (!src.startsWith('https://')) return false;
  try {
    const url = new URL(src);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}
