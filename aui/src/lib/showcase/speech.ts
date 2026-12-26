// The public site's simulated level. All voice examples share its phrase clock.
export function demoLevel(t: number): number {
  const phrase = t % 9;
  if (phrase > 6.6) return 0;
  const syllable = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 3.1);
  const word = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 0.55 + 1);
  const rough = 0.86 + 0.14 * Math.sin(t * 23.7);
  const v = Math.pow(syllable, 1.6) * (0.5 + 0.5 * word) * rough;
  return Math.min(1, v * 1.05);
}

export const demoGetter = () => demoLevel(performance.now() / 1000);
