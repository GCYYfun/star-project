import { on } from 'svelte/events';

export type Point = { x: number; y: number };
export type Drag = {
  position: () => Point;
  move: (pos: Point) => void;
  end?: () => void;
};

// Pointer capture preserves the original grab offset when the pointer
// leaves the thumb, crosses another image, or moves outside the stage.
export function drag(action: Drag) {
  return (node: HTMLElement) => {
    let pressed: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
    let moved = false;
    function down(event: PointerEvent) {
      if (pressed || event.button !== 0 || !event.isPrimary) return;
      const pos = action.position();
      node.setPointerCapture(event.pointerId);
      moved = false;
      pressed = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        dx: event.clientX - pos.x,
        dy: event.clientY - pos.y
      };
    }
    function move(event: PointerEvent) {
      if (!pressed || pressed.id !== event.pointerId) return;
      moved ||= Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 2;
      action.move({ x: event.clientX - pressed.dx, y: event.clientY - pressed.dy });
    }
    function end(event: Event) {
      if (!pressed || (event instanceof PointerEvent && event.pointerId !== pressed.id)) return;
      const id = pressed.id;
      pressed = null;
      if (node.hasPointerCapture(id)) node.releasePointerCapture(id);
      action.end?.();
    }
    const cleanup = [
      on(node, 'pointerdown', down),
      on(node, 'pointermove', move),
      on(node, 'pointerup', end),
      on(node, 'pointercancel', end),
      on(node, 'lostpointercapture', end),
      on(window, 'blur', end),
      on(
        node,
        'click',
        (e) => {
          // A completed drag also dispatches a click. Keep keyboard activation.
          if (moved && e.detail) {
            e.preventDefault();
            e.stopImmediatePropagation();
          }
          moved = false;
        },
        { capture: true }
      )
    ];
    return () => {
      for (const remove of cleanup) remove();
    };
  };
}
