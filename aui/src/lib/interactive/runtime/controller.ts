import type { ProgramItem, SceneStep } from '../protocol/wire.js';
import type { InteractiveRuntime } from './index.js';
import { readings, type ProgramEvent, type Scene } from './scene.js';

export type LiveScene = Scene & { step: number; caption?: string; failed?: 'stage' | 'event' };
type Job = { step: number } | ProgramEvent;

// Only validated frames survive unmount. Do not replay a click, init or a failed
// upgrade when the user returns to an answer.
const frames = new WeakMap<InteractiveRuntime, LiveScene>();

export function localScene(runtime: InteractiveRuntime) {
  return frames.get(runtime);
}

export function openProgram(
  runtime: InteractiveRuntime,
  program: ProgramItem,
  render: (next: LiveScene | null) => void
) {
  let worker: Worker | undefined;
  let active: Job | undefined;
  let closed = false;
  let deadline: ReturnType<typeof setTimeout>;
  let idle: ReturnType<typeof setTimeout>;
  const queue: Job[] = [];
  let steps: readonly SceneStep[] = [];
  let scheduled = frames.get(runtime)?.step ?? 0;

  function terminate() {
    clearTimeout(deadline);
    clearTimeout(idle);
    worker?.terminate();
    worker = undefined;
    active = undefined;
  }

  function close() {
    closed = true;
    queue.length = 0;
    terminate();
  }

  function fail() {
    const previous = frames.get(runtime);
    if (previous && program.steps) {
      // Only a failed upgrade invalidates later prefixes. A rejected gesture
      // rolls back that event alone. Don't spin up new workers on a bad tick.
      const failedStage = previous.failed === 'stage' || (active && 'step' in active);
      terminate();
      if (failedStage) {
        for (let i = queue.length - 1; i >= 0; i--) {
          if ('step' in queue[i]) queue.splice(i, 1);
        }
      }
      const saved: LiveScene = { ...previous, animate: false, failed: failedStage ? 'stage' : 'event' };
      frames.set(runtime, saved);
      render(saved);
      dispatch();
      return;
    }
    close();
    frames.delete(runtime);
    runtime.updateProgramSummary('交互图无法运行');
    render(null);
  }

  function stopped() {
    return closed || runtime.snapshot.status === 'stopped' || runtime.snapshot.status === 'error';
  }

  function commit(data: Scene) {
    if (!active) return;
    clearTimeout(deadline);
    const previous = frames.get(runtime);
    const step = 'step' in active ? active.step : previous!.step;
    const caption = steps[step - 1].caption ?? previous?.caption;
    const next: LiveScene = {
      ...data,
      step,
      caption,
      failed: previous?.failed === 'stage' ? 'stage' : undefined
    };
    active = undefined;
    frames.set(runtime, next);
    runtime.updateProgramSummary(readings(next, caption));
    render(next);
    idle = setTimeout(terminate, 15000);
    dispatch();
  }

  function dispatch() {
    if (active || stopped() || !queue.length) return;
    active = queue.shift()!;
    const previous = frames.get(runtime);
    const step = 'step' in active ? active.step : previous!.step;
    const event: ProgramEvent = 'step' in active ? { type: previous ? 'render' : 'init' } : active;
    clearTimeout(idle);
    const cold = !worker;
    try {
      if (!worker) {
        const current = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        worker = current;
        current.onerror = (error) => {
          error.preventDefault();
          if (worker === current && !stopped()) fail();
        };
        current.onmessageerror = () => {
          if (worker === current && !stopped()) fail();
        };
        current.onmessage = ({ data }: MessageEvent<Scene | null>) => {
          if (current !== worker || stopped()) return;
          if (!data) return fail();
          commit(data);
        };
      }
      deadline = setTimeout(fail, cold ? 8000 : 1000);
      worker.postMessage({
        source: program.source.slice(0, steps[step - 1].end),
        state: previous?.state ?? '{}',
        event,
        progressive: !!program.steps
      });
    } catch {
      fail();
    }
  }

  function send(event: ProgramEvent) {
    const frame = frames.get(runtime);
    if (stopped() || !frame || (event.type === 'tick' && (active || !frame.animate))) return;
    const last = queue.at(-1);
    if (event.type === 'drag' && last && 'type' in last && last.type === 'drag') {
      queue[queue.length - 1] = { ...event, dx: last.dx + event.dx, dy: last.dy + event.dy };
    } else if (
      event.type === 'slider' &&
      last &&
      'type' in last &&
      last.type === 'slider' &&
      event.id === last.id
    ) {
      queue[queue.length - 1] = event;
    } else if (queue.length < 64) {
      queue.push(event);
    }
    dispatch();
  }

  function update(next: ProgramItem) {
    if (stopped() || frames.get(runtime)?.failed === 'stage') return;
    program = next;
    steps = next.steps ?? [{ end: next.source.length }];
    // The compiler caps the number of stages independently of the input queue.
    while (scheduled < steps.length) queue.push({ step: ++scheduled });
    dispatch();
  }

  update(program);
  return { close, send, update };
}

export function resetProgram(runtime: InteractiveRuntime) {
  frames.delete(runtime);
  runtime.updateProgramSummary('');
}
