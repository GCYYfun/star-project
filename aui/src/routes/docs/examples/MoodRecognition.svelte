<script lang="ts">
  import { MoodRecognition } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  const options = ['neutral', 'lost', 'confused', 'away', 'frustrated'] as const;
  let mood = $state<(typeof options)[number]>('confused');
</script>

<MoodRecognition {mood} {paused} score={0.86} />
<label>
  情绪 <select bind:value={mood}>
    {#each options as option}<option value={option}>{option}</option>{/each}
  </select>
</label>
