import {
  programVersion,
  sceneVersion,
  blockLimit,
  freeze,
  keys,
  limits,
  record,
  validText,
  type UIVersion,
  type UIBlock,
  type UIDeclaration,
  type UIExpression,
  type UISnapshot,
  type UIStatus
} from './wire.js';
import { declare, label, type Controls } from './validation.js';

function status(value: unknown): value is UIStatus {
  return value === 'streaming' || value === 'complete' || value === 'stopped' || value === 'error';
}

type Budget = {
  characters: number;
  declarations: number;
  plots: number;
  limited: boolean;
  stages: number;
  programSize: number;
  program?: string | null; // undefined → pending label → null (resolved)
};

// Svelte's $state can wrap parsed JSON in proxies that structuredClone rejects.
// Copy only the bounded expression tree and axes, after validating the declaration.
function copyExpression(expr: UIExpression): UIExpression {
  if (typeof expr !== 'object') return expr;
  if (expr.length === 2) return [expr[0], copyExpression(expr[1])];
  return [expr[0], copyExpression(expr[1]), copyExpression(expr[2])];
}

function detach(block: UIDeclaration): UIDeclaration {
  if (block.type === 'bars') return { ...block, items: block.items.map((row) => ({ ...row })) };
  if (block.type === 'metric') return { ...block, value: copyExpression(block.value) };
  if (block.type === 'plot')
    return {
      ...block,
      domain: [...block.domain],
      range: [...block.range],
      value: copyExpression(block.value)
    };
  return { ...block };
}

/** A wire peer can bypass the compiler. Check the entire delta before modifying any live state. */
function checked(
  blocks: unknown[],
  controls: Controls,
  budget: Budget,
  version: UIVersion
): UIBlock[] | null {
  const result: UIBlock[] = [];
  for (const b of blocks) {
    if (budget.limited || !record(b)) return null;
    if (
      typeof budget.program === 'string' &&
      b.type !== 'app' &&
      b.type !== 'stage' &&
      !(b.type === 'text' && version === sceneVersion && budget.stages > 0) &&
      b.type !== 'notice'
    )
      return null;
    if (b.type === 'building') {
      if (
        (version !== programVersion && version !== sceneVersion) ||
        budget.program !== undefined ||
        !keys(b, 'type label') ||
        !label(b.label)
      )
        return null;
      budget.program = b.label;
      result.push({ type: 'building', label: b.label });
      continue;
    }
    if (b.type === 'text') {
      if (!keys(b, 'type text') || !validText(b.text, limits.source - budget.characters)) return null;
      budget.characters += b.text.length;
      result.push({ type: 'text', text: b.text });
      continue;
    }
    if (b.type === 'stage' || b.type === 'app') {
      const stage = b.type === 'stage';
      const closeOnly = !stage && budget.stages > 0 && b.source === '';
      if (
        typeof budget.program !== 'string' ||
        b.label !== budget.program ||
        typeof b.source !== 'string' ||
        !keys(b, stage ? 'type label index source caption' : 'type label source') ||
        (!closeOnly && (!validText(b.source, limits.program - budget.programSize) || !b.source.trim()))
      )
        return null;
      budget.programSize += b.source.length;
      if ((budget.characters += b.source.length) > limits.source) return null;
      if (stage) {
        if (
          version !== sceneVersion ||
          b.index !== budget.stages + 1 ||
          budget.stages >= limits.stages ||
          !b.source.endsWith('\n') ||
          (Object.hasOwn(b, 'caption') && !label(b.caption))
        )
          return null;
        const caption = typeof b.caption === 'string' ? b.caption : '';
        if ((budget.characters += caption.length) > limits.source) return null;
        result.push({
          type: 'stage',
          label: budget.program,
          index: ++budget.stages,
          source: b.source,
          ...(caption ? { caption } : {})
        });
        continue;
      }
      budget.program = null;
      result.push({ type: 'app', label: b.label, source: b.source });
    } else if (b.type === 'notice') {
      if (typeof budget.program === 'string') budget.program = null;
      if (
        !keys(b, 'type reason') ||
        (b.reason !== 'limit' && b.reason !== 'incomplete' && b.reason !== 'invalid')
      )
        return null;
      result.push({ type: 'notice', reason: b.reason });
      if (b.reason === 'limit') {
        budget.limited = true;
        continue;
      }
    } else {
      if (
        !declare(b, controls, version) ||
        ((b.type === 'plot' || b.type === 'bars') && ++budget.plots > limits.plots)
      )
        return null;
      result.push(freeze(detach(b)));
    }
    if (++budget.declarations > limits.declarations) return null;
  }
  return result;
}

export class FrameValidator {
  readonly #version: UIVersion;
  #controls: Controls = new Map();
  #budget: Budget = {
    characters: 0,
    declarations: 0,
    plots: 0,
    limited: false,
    stages: 0,
    programSize: 0
  };

  constructor(version: UIVersion) {
    this.#version = version;
  }

  /** Advance cumulative limits only after accepting the entire delta. */
  accept(frame: unknown, prev: UISnapshot) {
    if (
      prev.status !== 'streaming' ||
      !record(frame) ||
      !keys(frame, 'version answerId revision status blocks') ||
      frame.version !== this.#version ||
      frame.answerId !== prev.answerId ||
      frame.revision !== prev.revision + 1 ||
      !status(frame.status) ||
      !Array.isArray(frame.blocks) ||
      (!frame.blocks.length && frame.status === 'streaming') ||
      frame.blocks.length > blockLimit(this.#version)
    )
      return null;
    const controls = new Map(this.#controls);
    const budget = { ...this.#budget };
    const delta = checked(frame.blocks, controls, budget, this.#version);
    if (!delta || (frame.status !== 'streaming' && typeof budget.program === 'string')) return null;

    this.#controls = controls;
    this.#budget = budget;
    return { blocks: delta, status: frame.status, revision: prev.revision + 1 };
  }
}
