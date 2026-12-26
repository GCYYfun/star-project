<script lang="ts">
  let {
    words,
    prompt = false,
    paused
  }: { words: readonly string[]; prompt?: boolean; paused: boolean } = $props();
  let line: HTMLParagraphElement;
  let positions: DOMRect[] = [];
  $effect(() => {
    void words;
    const next: DOMRect[] = [];
    Array.from(line.children).forEach((child, i) => {
      const word = child as HTMLElement;
      const box = word.getBoundingClientRect();
      next.push(box);
      const last = positions[i];
      if (!last || paused) return;
      // The crop scales the phone. Undo that scale before moving a word
      // from the previous line position to its new centred position.
      const scale = word.offsetWidth ? box.width / word.offsetWidth : 1;
      if (!scale) return;
      const dx = (last.left - box.left) / scale,
        dy = (last.top - box.top) / scale;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      word.style.transition = 'none';
      word.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      void word.offsetWidth;
      word.style.transition = 'transform 0.4s cubic-bezier(0.22, 1, 0.36, 1)';
      word.style.transform = '';
    });
    positions = next;
  });
</script>

<p bind:this={line} class={['mock-phone-prompt', !prompt && 'mock-phone-prompt--live']}>
  {#each words as word, i}<span class="mock-word" style:--i={prompt ? i : null}>{word}</span>{i + 1 <
    words.length
      ? ' '
      : ''}{/each}
</p>
