import { MediaQuery } from 'svelte/reactivity';
import { untrack } from 'svelte';
import { stopped } from './motion.svelte.js';

export type Theme = 'dark' | 'light' | 'auto';

/** Resolve each instance against its own ancestors, including locally themed examples. */
export function appearance(target: () => HTMLElement | undefined, theme: () => Theme) {
  const system = new MediaQuery('prefers-color-scheme: light');
  let local = $state<'dark' | 'light'>();
  $effect(() => {
    const node = target();
    if (!node || theme() !== 'auto') return;
    const read = () => {
      let el: HTMLElement | null = node;
      while (el) {
        const attr = el.dataset.theme;
        if (attr === 'light' || attr === 'dark') {
          local = attr;
          return;
        }
        if (el.matches('.light,.dark')) {
          local = el.classList.contains('light') ? 'light' : 'dark';
          return;
        }
        const scheme = el === document.documentElement ? el.style.colorScheme : null;
        if (scheme === 'light' || scheme === 'dark') {
          local = scheme;
          return;
        }
        el = el.parentElement;
      }
      local = undefined;
    };
    const observer = new MutationObserver(read);
    for (let el: Element | null = node; el; el = el.parentElement) {
      const filter = ['data-theme', 'class'];
      if (el === document.documentElement) filter.push('style');
      observer.observe(el, { attributeFilter: filter });
    }
    read();
    return () => observer.disconnect();
  });
  return () =>
    'auto' === theme() ? (local ?? (system.current ? 'light' : 'dark')) : (theme() as 'dark' | 'light');
}

export function suspended(target: () => HTMLElement | undefined, paused: () => boolean | undefined) {
  let hidden = $state(false);
  let outside = $state(false);
  $effect(() => {
    const node = target();
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => (outside = !entry.isIntersecting));
    observer.observe(node);
    const update = () => (hidden = document.hidden);
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      observer.disconnect();
    };
  });
  return () => hidden || outside || stopped(paused());
}

/** Only the first child is the host. Later siblings are effect layers. */
export function measureChild(target: () => HTMLElement | undefined) {
  let size = $state({ width: 0, height: 0, radius: 0, declaredRadius: 0 });
  $effect(() => {
    const node = target();
    if (!node) return;
    let child: Element | null = null;
    const measure = () => {
      if (!child) return;
      const { width, height } = child.getBoundingClientRect();
      const value = getComputedStyle(child).borderTopLeftRadius;
      // Beams use the CSS value before normalisation. A 20px radius on a
      // 36px square, for example, still feeds 20 into its glow masks.
      const declaredRadius = parseFloat(value) || 0;
      const radius = declaredRadius * (value.endsWith('%') ? Math.min(width, height) / 100 : 1);
      const next = Math.min(width / 2, height / 2, radius || 0);
      if (
        size.width !== width ||
        size.height !== height ||
        size.radius !== next ||
        size.declaredRadius !== declaredRadius
      )
        size = { width, height, radius: next, declaredRadius };
    };
    const resize = new ResizeObserver(measure);
    const styles = new MutationObserver(measure);
    const observe = () => {
      child = node.firstElementChild;
      resize.disconnect();
      styles.disconnect();
      if (child) {
        resize.observe(child);
        styles.observe(child, { attributeFilter: ['class', 'style'] });
        measure();
      } else size = { width: 0, height: 0, radius: 0, declaredRadius: 0 };
    };
    const content = new MutationObserver(observe);
    untrack(observe);
    content.observe(node, { childList: true });
    return () => {
      content.disconnect();
      resize.disconnect();
      styles.disconnect();
    };
  });
  return () => size;
}

const beamSheets = new WeakMap<Element, HTMLStyleElement>();

/** The engine generates instance-scoped @property rules that depend on the host size. */
export function stylesheet(target: () => HTMLElement | undefined, css: () => string) {
  $effect(() => {
    const node = target();
    if (!node) return;
    const sheet = document.createElement('style');
    const root = node.getRootNode();
    const scope = root instanceof ShadowRoot ? root : node.ownerDocument.head;
    // Parent effects can run after their children. Match DOM order for
    // nested beams so the inner bloom keeps its own gradient but still
    // receives the outer pulse's filter and transform.
    const child = node.querySelector('[data-beam], [data-voice-beam]');
    const before = child && beamSheets.get(child);
    scope.insertBefore(sheet, before?.parentNode === scope ? before : null);
    beamSheets.set(node, sheet);
    $effect(() => {
      sheet.textContent = css();
    });
    return () => {
      beamSheets.delete(node);
      sheet.remove();
    };
  });
}
