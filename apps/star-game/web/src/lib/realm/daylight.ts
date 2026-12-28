/** One astronomical cycle, anchored to the authoritative scene clock (Unix ms).
 * A sailing is much shorter and does not define the sun's position. */
export const cycle = 12 * 60_000;

function fade(from: number, to: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export type Daylight = { sun: number; twilight: number; moon: number };

export function daylight(now: number, entered = 1): Daylight {
  const elevation = -Math.cos(((now % cycle) / cycle) * Math.PI * 2);
  const transition = fade(0, 1, entered);
  const moon = transition * (1 - fade(-0.63, -0.24, elevation));
  const sun = 1 - transition * (1 - fade(-0.24, 0.16, elevation));
  return { sun, twilight: Math.max(0, 1 - sun - moon), moon };
}
