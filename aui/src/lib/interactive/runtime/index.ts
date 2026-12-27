import { FrameValidator } from '../protocol/frames.js';
import {
  baseVersion,
  type UIInput,
  type UIResources,
  type UISnapshot,
  type UIVersion
} from '../protocol/wire.js';
import { SessionState } from '../state/session.js';
import { createStateAdapter, type InteractiveState, type StateAdapter } from '../state/index.js';

/** One answer owns a frame cursor and a local session, independent of any mounted view. */
export class InteractiveRuntime implements InteractiveState {
  readonly #frames: FrameValidator;
  readonly #session: SessionState;
  readonly state: StateAdapter<UISnapshot>;

  constructor(answerId: string, resources: UIResources = {}, version: UIVersion = baseVersion) {
    this.#session = new SessionState(answerId, resources, version);
    this.#frames = new FrameValidator(version);
    this.state = createStateAdapter(this.#session, (snapshot) => snapshot);
  }

  get snapshot(): UISnapshot {
    return this.#session.snapshot;
  }

  subscribe(run: (value: UISnapshot) => void): () => void {
    return this.state.subscribe(run);
  }

  receive(frame: unknown): boolean {
    const next = this.#frames.accept(frame, this.snapshot);
    if (!next) return false;
    this.#session.append(next.blocks, next.status, next.revision);
    return true;
  }

  input(id: string, value: number | string): UIInput | null {
    return this.#session.input(id, value);
  }

  updateProgramSummary(summary: string): boolean {
    return this.#session.updateProgramSummary(summary);
  }

  interrupt(reason: 'stopped' | 'error' = 'stopped'): void {
    this.#session.interrupt(reason);
  }
}
