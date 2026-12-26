<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  let {
    text,
    pending,
    paused,
    class: className
  }: { text: string; pending: boolean; paused: boolean; class?: string } = $props();
  const glyphs = '01·:+×#<>/';
  let shown = $state<string>();
  let settled = $state<number>();
  let previous = '';
  $effect(() => {
    const value = text;
    if (paused || prefersReducedMotion.current || previous === value) {
      previous = value;
      shown = value;
      settled = value.length;
      return;
    }
    previous = value;
    const start = performance.now();
    let raf = requestAnimationFrame(tick);
    function tick(now: number) {
      const t = now - start;
      const done = Math.min(value.length, Math.floor(Math.max(0, t - 60) / 42));
      let out = value.slice(0, done);
      for (let i = done; i < value.length; i++)
        out += value[i] === ' ' ? ' ' : glyphs[Math.floor((t / 50 + i * 7) % glyphs.length)];
      shown = out;
      settled = done;
      if (done < value.length) raf = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(raf);
  });
</script>

<span class={className} data-pending={pending}>
  {#each [...(shown ?? text)] as char, i}<span class={i < (settled ?? text.length) ? 'on' : 'scramble'}>
      {char}
    </span>{/each}
</span>
