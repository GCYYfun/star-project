import type { AnswerRuntime } from '../runtime.js';
import { readings, type ProgramEvent, type Scene } from './scene.js';

// One local drawing per answer. A hidden tab can discard the worker without
// losing the last frame; remount never repeats an init or a user's action.
const frames = new WeakMap<AnswerRuntime, Scene>();

export function localScene(runtime: AnswerRuntime) {
  return frames.get(runtime);
}

export function openProgram(
  runtime: AnswerRuntime,
  source: string,
  render: (next: Scene | null) => void
) {
  let worker: Worker | undefined;
  let busy = false,
    closed = false;
  let deadline: ReturnType<typeof setTimeout>;
  let idle: ReturnType<typeof setTimeout>;
  const queue: ProgramEvent[] = [];

  function terminate() {
    clearTimeout(deadline);
    clearTimeout(idle);
    worker?.terminate();
    worker = undefined;
    busy = false;
  }

  function close() {
    closed = true;
    queue.length = 0;
    terminate();
  }

  function fail() {
    close();
    frames.delete(runtime);
    runtime.updateProgramSummary('交互图无法运行');
    render(null);
  }

  function stopped() {
    return closed || runtime.snapshot.status === 'stopped' || runtime.snapshot.status === 'error';
  }

  function dispatch() {
    if (busy || stopped() || !queue.length) return;
    const event = queue.shift()!;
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
          clearTimeout(deadline);
          busy = false;
          frames.set(runtime, data);
          runtime.updateProgramSummary(readings(data));
          render(data);
          idle = setTimeout(terminate, 15000);
          dispatch();
        };
      }
      busy = true;
      // Independent outer watchdog covers loading and non-interruptible native work.
      deadline = setTimeout(fail, cold ? 8000 : 1000);
      worker.postMessage({ source, state: frames.get(runtime)?.state ?? '{}', event });
    } catch {
      fail();
    }
  }

  function send(event: ProgramEvent) {
    if (stopped() || (event.type === 'tick' && busy)) return;
    const last = queue.at(-1);
    if (event.type === 'drag' && last?.type === 'drag') {
      queue[queue.length - 1] = { ...event, dx: last.dx + event.dx, dy: last.dy + event.dy };
    } else if (event.type === 'slider' && last?.type === 'slider' && event.id === last.id) {
      queue[queue.length - 1] = event;
    } else if (queue.length < 64) {
      queue.push(event);
    }
    dispatch();
  }

  if (!frames.has(runtime)) send({ type: 'init' });
  return { close, send };
}

export function resetProgram(runtime: AnswerRuntime) {
  frames.delete(runtime);
  runtime.updateProgramSummary('');
}
