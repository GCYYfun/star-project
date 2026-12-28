import type { Point } from '../world.svelte';
import type { View } from './camera';

type Actions = {
  enabled: () => boolean;
  pick: (x: number, y: number) => void;
  move: (direction: Point | null) => void;
  interact: () => void;
  panel: () => void;
};
const codes = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'];

export class Controls {
  private keys = new Set<string>();
  private pointers = new Map<number, { x: number; y: number }>();
  private events = new AbortController();
  private down?: { x: number; y: number };
  private dragged = false;
  private pad: Point = { x: 0, z: 0 };
  private moving = false;
  private at = 0;
  private repeat?: ReturnType<typeof setInterval>;
  constructor(
    private view: View,
    private actions: Actions,
    canvas: HTMLCanvasElement
  ) {
    const options = { signal: this.events.signal };
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (!actions.enabled()) return;
        canvas.setPointerCapture(e.pointerId);
        const point = { x: e.clientX, y: e.clientY };
        this.pointers.set(e.pointerId, point);
        this.down = point;
        this.dragged = this.pointers.size > 1 || e.button !== 0;
      },
      options
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        const last = this.pointers.get(e.pointerId);
        if (!last || !this.down) return;
        const x = e.clientX,
          y = e.clientY;
        if (Math.hypot(x - this.down.x, y - this.down.y) > 5) this.dragged = true;
        if (this.dragged) {
          if (this.pointers.size === 1) view.orbit(x - last.x, y - last.y);
          else {
            const other = Array.from(this.pointers.values()).find((p) => p !== last)!;
            const a = Math.hypot(other.x - last.x, other.y - last.y);
            const b = Math.hypot(other.x - x, other.y - y);
            if (a > 8 && b > 8) view.dolly(a / b);
          }
        }
        this.pointers.set(e.pointerId, { x, y });
      },
      options
    );
    canvas.addEventListener(
      'pointerup',
      (e) => {
        if (this.pointers.delete(e.pointerId) && !this.dragged && actions.enabled())
          actions.pick(e.clientX, e.clientY);
      },
      options
    );
    canvas.addEventListener('lostpointercapture', (e) => this.pointers.delete(e.pointerId), options);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), options);
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!actions.enabled()) return;
        e.preventDefault();
        view.dolly(Math.exp(e.deltaY * (e.deltaMode === 1 ? 0.055 : 0.0014)));
      },
      { ...options, passive: false }
    );
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || !actions.enabled()) return;
        if (
          e.target instanceof HTMLElement &&
          e.target.closest('input,textarea,select,[contenteditable]')
        )
          return;
        if (codes.includes(e.code)) {
          e.preventDefault();
          if (!this.keys.has(e.code)) {
            this.keys.add(e.code);
            this.tick(performance.now(), true);
          }
          return;
        }
        if (e.repeat) return;
        if (e.code === 'KeyM') view.map(!view.overview);
        if (e.code === 'KeyE') actions.interact();
        if (e.code === 'KeyJ') actions.panel();
        if (e.code === 'KeyR') view.reset();
        if (e.code === 'KeyQ') view.orbit(72, 0);
        if (e.code === 'KeyF') view.orbit(-72, 0);
      },
      options
    );
    window.addEventListener(
      'keyup',
      (e) => {
        if (this.keys.delete(e.code)) this.tick(performance.now(), true);
      },
      options
    );
    window.addEventListener('blur', () => this.halt(), options);
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.halt();
      },
      options
    );
  }
  stick(x: number, z: number) {
    this.pad = { x, z };
    this.tick(performance.now(), !this.moving || (!x && !z));
  }
  tick(now: number, change = false) {
    if (!this.actions.enabled()) {
      this.halt();
      return;
    }
    const held = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b));
    const x = this.pad.x + held('ArrowRight', 'KeyD') - held('ArrowLeft', 'KeyA');
    const z = this.pad.z + held('ArrowDown', 'KeyS') - held('ArrowUp', 'KeyW');
    const length = Math.hypot(x, z);
    if (length < 0.16) {
      this.stop();
    } else if (change || now - this.at >= 168) {
      this.at = now;
      this.moving = true;
      // Keep the 350 ms world lease alive independently of graphics cadence.
      this.repeat ??= setInterval(() => this.tick(performance.now()), 90);
      this.actions.move(this.view.direction(x / length, z / length));
    }
  }
  private stop() {
    clearInterval(this.repeat);
    this.repeat = undefined;
    if (this.moving) this.actions.move(null);
    this.moving = false;
  }
  halt() {
    this.keys.clear();
    this.pad = { x: 0, z: 0 };
    this.stop();
  }
  release() {
    this.halt();
    this.pointers.clear();
    this.events.abort();
  }
}
