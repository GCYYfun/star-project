import { appearance, type Theme } from '../internal/environment.svelte.js';
import './controls.css';
export interface LiquidControlProps {
  paused?: boolean;
  theme?: Theme;
  blur?: number;
  contrast?: number;
}
// Match the two public examples.css surfaces. The SVG supplies all shadows,
// including the inset highlights on the thumb and the three menu actions.
const darkShadow =
  '0 0 0 1px rgba(255, 255, 255, 0.04) inset, 0 1px 0 0 rgba(255, 255, 255, 0.03) inset, 0 0 0 1px rgba(0, 0, 0, 0.06), 0 2px 6px 0 rgba(0, 0, 0, 0.05), 0 4px 42px 0 rgba(0, 0, 0, 0.24)';
const lightShadow =
  '0 0 0 1px rgba(0, 0, 0, 0.06), 0 2px 6px rgba(0, 0, 0, 0.05), 0 4px 42px rgba(0, 0, 0, 0.06)';
export function surface(root: () => HTMLDivElement | undefined, theme: () => Theme, thumb = false) {
  const current = appearance(root, theme);
  return () =>
    current() === 'light'
      ? { fill: '#ffffff', shadow: lightShadow, style: '--gd-ink:#17181c' }
      : { fill: thumb ? '#525252' : '#202020', shadow: darkShadow, style: '--gd-ink:#fbfbfb' };
}
