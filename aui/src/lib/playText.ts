export const streamSpeeds = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export const streamRate = (speed: number) =>
  Number.isFinite(speed) ? Math.max(0.5, Math.min(2, speed)) : 1;

export type TextPlaybackOptions = {
  /** Read each frame to support live controls. */
  speed?: number | (() => number);
  /** Graphemes per second at 1x. */
  rate?: number;
};

/** Play a local sample. An actual transport should deliver received prefixes directly. */
export function playText(
  text: string,
  receive: (prefix: string, complete: boolean) => void,
  { speed = 1, rate = 30 }: TextPlaybackOptions = {}
): () => void {
  const segments = Array.from(
    new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text),
    (s) => s.index
  );
  const perSecond = Number.isFinite(rate) && rate > 0 ? rate : 30;
  let last = performance.now();
  let position = 0;
  let previous = -1;
  let active = true;
  let frame = requestAnimationFrame(tick);
  function tick() {
    if (!active) return;
    const now = performance.now();
    // Preserve the fractional position and avoid a burst when a hidden tab wakes.
    const dt = Math.max(0, Math.min(now - last, 80));
    last = now;
    position += (dt * perSecond * streamRate(typeof speed === 'function' ? speed() : speed)) / 1000;
    const end = Math.min(segments.length, Math.floor(position));
    if (end > previous) {
      previous = end;
      if (end === segments.length) active = false;
      if (end || !active) receive(text.slice(0, segments[end]), !active);
    }
    if (active) frame = requestAnimationFrame(tick);
  }
  return () => {
    active = false;
    cancelAnimationFrame(frame);
  };
}
