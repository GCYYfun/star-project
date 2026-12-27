<script lang="ts">
  import { untrack } from 'svelte';

  let { text, still }: { text: string; still: boolean } = $props();
  type Fragment = { offset: number; content: string; delay: number };
  let tail = $state.raw<Fragment[]>([]);
  let before = untrack(() => text);
  let segmenter: Intl.Segmenter | undefined;

  // Animate a short tail of inline runs. Neither layout nor the accessible text
  // waits for a timer. Keep the last grapheme intact across provider chunks.
  $effect.pre(() => {
    const next = text;
    const previous = before;
    before = next;
    const old = untrack(() => tail);
    if (still || !next.startsWith(previous)) {
      if (old.length) tail = [];
      return;
    }
    if (next.length > previous.length) {
      segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      const last = old.at(-1);
      const offset = last?.offset ?? Math.max(0, previous.length - 64);
      const parts = Array.from(segmenter.segment(next.slice(offset)));
      // Group small runs so a large final frame cannot create thousands of nodes.
      const arrivals = parts.filter((p) => offset + p.index >= previous.length);
      const group = Math.max(3, Math.ceil(arrivals.length / 12));
      const split = offset + (arrivals[0]?.index ?? next.length - offset);
      const fragments = last ? old.slice(0, -1) : [];
      if (last) fragments.push({ ...last, content: next.slice(last.offset, split) });
      for (let i = 0; i < arrivals.length; i += group) {
        const start = offset + arrivals[i].index;
        const end = arrivals[i + group]?.index;
        fragments.push({
          offset: start,
          content: next.slice(start, end === undefined ? next.length : offset + end),
          delay: (12 * i) / group
        });
      }
      tail = fragments.slice(-40);
    }
    const timer = setTimeout(() => (tail = []), 390);
    return () => clearTimeout(timer);
  });
</script>

{text.slice(0, tail[0]?.offset ?? text.length)}{#each tail as part (part.offset)}<span
    style:animation-delay={part.delay + 'ms'}
  >
    {part.content}
  </span>{/each}

<style>
  span {
    animation: ink 220ms cubic-bezier(0.18, 0.7, 0.24, 1) backwards;
  }
  @keyframes ink {
    from {
      opacity: 0.12;
      filter: blur(1.6px);
    }
    to {
      opacity: 1;
      filter: blur(0);
    }
  }
</style>
