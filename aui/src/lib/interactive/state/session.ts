import {
  baseVersion,
  checkVersion,
  freeze,
  limits,
  validAnswerId,
  validText,
  type ProgramItem,
  type UIVersion,
  type UIBlock,
  type UIInput,
  type UIItem,
  type UIResources,
  type UISnapshot,
  type UIStatus
} from '../protocol/wire.js';
import { bindResources } from '../resources.js';
import { onGrid } from '../protocol/validation.js';
import { asText, project, type Values } from './project.js';

type Subscriber = (snapshot: UISnapshot) => void;

export class SessionState {
  readonly #version: UIVersion;
  readonly #resources: ReturnType<typeof bindResources>;
  readonly #values: Values = new Map();
  readonly #subscribers = new Set<Subscriber>();
  readonly #blocks: (Exclude<UIBlock, { type: 'stage' | 'app' }> | ProgramItem)[] = [];
  #snapshot: UISnapshot;
  #summary?: string;

  constructor(answerId: string, resources: UIResources = {}, version: UIVersion = baseVersion) {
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

  append(delta: UIBlock[], status: UIStatus, revision: number): void {
    const prev = this.#snapshot;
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
          pending: block.type === 'stage',
          ...(block.type === 'notice' ? { incomplete: true } : {})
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
    this.#publish(items, status, revision);
  }

  /** Returns a local input intent only on a valid change. Never calls a tool or grants approval. */
  input(id: string, value: number | string): UIInput | null {
    const { answerId, revision, status } = this.#snapshot;
    if (status === 'stopped' || status === 'error' || !this.#values.has(id)) return null;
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

  #publish(items: UISnapshot['items'], status: UIStatus, revision: number) {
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
