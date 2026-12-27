import { AnswerCompiler } from './compiler.js';
import {
  answerVersion,
  programAnswerVersion,
  sceneAnswerVersion,
  blockLimit,
  type ProgramItem,
  checkVersion,
  type AnswerVersion,
  freeze,
  keys,
  limits,
  record,
  validAnswerId,
  validText,
  type AnswerBlock,
  type AnswerDeclaration,
  type AnswerExpression,
  type AnswerInput,
  type AnswerItem,
  type AnswerResources,
  type AnswerSnapshot,
  type AnswerStatus
} from './protocol.js';
import { declare, label, onGrid, type Controls } from './validation.js';
import { asText, bindResources, project, type Values } from './project.js';

function status(value: unknown): value is AnswerStatus {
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
function copyExpression(expr: AnswerExpression): AnswerExpression {
  if (typeof expr !== 'object') return expr;
  if (expr.length === 2) return [expr[0], copyExpression(expr[1])];
  return [expr[0], copyExpression(expr[1]), copyExpression(expr[2])];
}

function detach(block: AnswerDeclaration): AnswerDeclaration {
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
  version: AnswerVersion
): AnswerBlock[] | null {
  const result: AnswerBlock[] = [];
  for (const b of blocks) {
    if (budget.limited || !record(b)) return null;
    if (
      typeof budget.program === 'string' &&
      b.type !== 'app' &&
      b.type !== 'stage' &&
      !(b.type === 'text' && version === sceneAnswerVersion && budget.stages > 0) &&
      b.type !== 'notice'
    )
      return null;
    if (b.type === 'building') {
      if (
        (version !== programAnswerVersion && version !== sceneAnswerVersion) ||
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
          version !== sceneAnswerVersion ||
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

type Subscriber = (snapshot: AnswerSnapshot) => void;

export class AnswerRuntime {
  readonly #version: AnswerVersion;
  readonly #resources: ReturnType<typeof bindResources>;
  readonly #values: Values = new Map();
  readonly #subscribers = new Set<Subscriber>();
  readonly #blocks: (Exclude<AnswerBlock, { type: 'stage' | 'app' }> | ProgramItem)[] = [];
  #controls: Controls = new Map();
  #budget: Budget = {
    characters: 0,
    declarations: 0,
    plots: 0,
    limited: false,
    stages: 0,
    programSize: 0
  };
  #snapshot: AnswerSnapshot;
  #summary?: string;

  constructor(
    answerId: string,
    resources: AnswerResources = {},
    version: AnswerVersion = answerVersion
  ) {
    if (!validAnswerId(answerId)) throw new TypeError('Invalid answer id');
    this.#resources = bindResources(resources);
    this.#version = checkVersion(version);
    this.#snapshot = freeze({ answerId, revision: 0, status: 'streaming', items: [], text: '' });
  }

  get snapshot() {
    return this.#snapshot;
  }

  /** Svelte readable store contract. The host owns the lifetime, not the mounted view. */
  subscribe(run: Subscriber): () => void {
    this.#subscribers.add(run);
    run(this.#snapshot);
    return () => {
      this.#subscribers.delete(run);
    };
  }

  receive(frame: unknown): boolean {
    const prev = this.#snapshot;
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
      return false;
    const controls = new Map(this.#controls);
    const budget = { ...this.#budget };
    const delta = checked(frame.blocks, controls, budget, this.#version);
    if (!delta || (frame.status !== 'streaming' && typeof budget.program === 'string')) return false;

    this.#controls = controls;
    this.#budget = budget;
    const items = [...prev.items];
    for (const block of delta) {
      if (block.type === 'slider') this.#values.set(block.id, block.initial);
      if (block.type === 'intervals' && block.id) {
        const slot = this.#resources.intervals.get(block.dataRef)?.[0];
        if (slot) this.#values.set(block.id, slot);
      }
      if (this.#blocks.at(-1)?.type === 'building') {
        this.#blocks.pop();
        items.pop();
      }
      const last = this.#blocks.at(-1);
      // Narration can grow below the same card while more stages arrive.
      const slot = this.#blocks.length - (last?.type === 'text' ? 2 : 1);
      const candidate = this.#blocks[slot];
      const prior = candidate?.type === 'app' && candidate.pending ? candidate : undefined;
      if (block.type === 'stage' || (prior && (block.type === 'app' || block.type === 'notice'))) {
        // Keep the original card, including its virtual machine and input
        // bindings. Frames contain deltas, snapshots contain replay boundaries.
        const tail = block.type === 'stage' || block.type === 'app' ? block.source : '';
        const source = (prior?.source ?? '') + tail;
        const steps = [...(prior?.steps ?? [])];
        if (tail)
          steps.push({
            end: source.length,
            ...(block.type === 'stage' && block.caption ? { caption: block.caption } : {})
          });
        const app: ProgramItem = {
          type: 'app',
          label: block.type === 'stage' ? block.label : prior!.label,
          source,
          steps,
          pending: block.type === 'stage'
        };
        const position = prior ? slot : this.#blocks.length;
        this.#blocks[position] = app;
        items[position] = this.#summary ? { ...app, summary: this.#summary } : app;
        if (block.type !== 'notice') continue;
      }
      if (last?.type === 'text' && block.type === 'text') {
        this.#blocks.pop();
        items.pop();
        block.text = last.text + block.text;
      }
      this.#blocks.push(block);
      items.push(project(block, this.#resources, this.#values, this.#version));
    }
    this.#publish(items, frame.status, prev.revision + 1);
    return true;
  }

  /** Returns a local input intent only on a valid change. Never calls a tool or grants approval. */
  input(id: string, value: number | string): AnswerInput | null {
    const { answerId, revision, status } = this.#snapshot;
    if (status === 'stopped' || status === 'error' || !this.#controls.has(id)) return null;
    const control = this.#blocks.find(
      (b) => (b.type === 'slider' || b.type === 'intervals') && b.id === id
    );
    const previous = this.#values.get(id);
    if (control?.type === 'slider' && onGrid(value, control)) {
      if (previous === value) return null;
      this.#values.set(id, value);
    } else if (control?.type === 'intervals') {
      const slot = this.#resources.intervals.get(control.dataRef)?.find((slot) => slot.id === value);
      if (!slot || previous === slot) return null;
      this.#values.set(id, slot);
    } else return null;
    this.#publish(
      this.#blocks.map((b) =>
        b.type === 'app'
          ? { ...b, summary: this.#summary }
          : project(b, this.#resources, this.#values, this.#version)
      ),
      status,
      revision
    );
    return { answerId, revision, id, value };
  }

  /** The trusted renderer supplies the plain, visible readouts, never the program state. */
  updateProgramSummary(summary: string): boolean {
    const { items, status, revision } = this.#snapshot;
    if (
      status === 'stopped' ||
      status === 'error' ||
      this.#summary === summary ||
      (summary !== '' && !validText(summary, limits.summary)) ||
      !items.some((item) => item.type === 'app')
    )
      return false;
    this.#summary = summary;
    this.#publish(
      items.map((item) => (item.type === 'app' ? { ...item, summary } : item)),
      status,
      revision
    );
    return true;
  }

  /** Local disconnect or cancellation. A late result cannot reopen this runtime. */
  interrupt(reason: 'stopped' | 'error' = 'stopped') {
    if (this.#snapshot.status === 'streaming')
      this.#publish(
        this.#snapshot.items.map((item) =>
          item.type === 'building'
            ? { type: 'notice', text: '这部分内容未接收完整' }
            : item.type === 'app' && item.pending
              ? { ...item, pending: false }
              : item
        ),
        reason,
        this.#snapshot.revision
      );
  }

  #publish(items: AnswerSnapshot['items'], status: AnswerStatus, revision: number) {
    this.#snapshot = freeze({
      answerId: this.#snapshot.answerId,
      revision,
      status,
      items,
      text: asText(items)
    });
    for (const run of this.#subscribers) run(this.#snapshot);
  }
}

/** Local path for callers that don't need to transport frames. */
export function createAnswerStream(
  answerId: string,
  resources?: AnswerResources,
  version: AnswerVersion = answerVersion
) {
  const compiler = new AnswerCompiler(answerId, version);
  const runtime = new AnswerRuntime(answerId, resources, version);
  const apply = (frame: ReturnType<AnswerCompiler['push']>) => frame !== null && runtime.receive(frame);
  return {
    runtime,
    push: (text: string) => apply(compiler.push(text)),
    finish: (end?: Exclude<AnswerStatus, 'streaming'>) => apply(compiler.finish(end))
  };
}
