<script lang="ts">
  import { ThinkingLevel, thinkingLevels, type ReasoningLevel } from '#lib';
  import { untrack } from 'svelte';
  let { initial = 'standard' }: { initial?: ReasoningLevel } = $props();
  let level = $state<ReasoningLevel>(untrack(() => initial));
</script>

<div class="level">
  <ThinkingLevel bind:value={level} />
  <output>下一轮将使用{thinkingLevels[level]}思考</output>
</div>

<style>
  .level {
    display: grid;
    justify-items: center;
    gap: 14px;
  }
  output {
    font: inherit;
    font-size: 14px;
  }
</style>
