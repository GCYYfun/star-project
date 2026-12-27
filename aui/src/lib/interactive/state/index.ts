import type { UISnapshot } from '../protocol/wire.js';

/** Read-only subscription. Subscribers receive the current snapshot synchronously. */
export interface InteractiveState {
  readonly snapshot: UISnapshot;
  subscribe(run: (value: UISnapshot) => void): () => void;
}

export interface StateAdapter<T> {
  readonly snapshot: T;
  getSnapshot(): T;
  subscribe(run: (value: T) => void): () => void;
}

/** Select a slice for a readable store or a getSnapshot/subscribe consumer. */
export function createStateAdapter<T>(
  state: InteractiveState,
  select: (snapshot: UISnapshot) => T,
  equals: (previous: T, next: T) => boolean = Object.is
): StateAdapter<T> {
  let last: UISnapshot | undefined;
  let cached: T;
  function getSnapshot(): T {
    const snapshot = state.snapshot;
    if (snapshot !== last) {
      const next = select(snapshot);
      if (!last || !equals(cached, next)) cached = next;
      last = snapshot;
    }
    return cached;
  }

  return Object.freeze({
    get snapshot() {
      return getSnapshot();
    },
    getSnapshot,
    subscribe(run: (value: T) => void) {
      let first = true;
      let previous: T;
      return state.subscribe(() => {
        const value = getSnapshot();
        if (!first && equals(previous, value)) return;
        first = false;
        previous = value;
        run(value);
      });
    }
  });
}
