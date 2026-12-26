<script module lang="ts">
  export type VoiceRingDemoProps = { paused?: boolean; level?: number; stream?: MediaStream | null };
  const examples = [
    { label: 'Listening / Speaking', type: 'ring', state: 'listening' },
    { label: 'Processing', type: 'ring', state: 'processing' },
    { label: 'Mono: Listening / Speaking', type: 'mono', state: 'listening' },
    { label: 'Mono: Processing', type: 'mono', state: 'processing' }
  ] as const;
</script>

<script lang="ts">
  import VoiceRing from '../VoiceRing.svelte';
  import { stopped, clamp } from '../internal/motion.svelte.js';
  import { demoLevel } from './speech.js';
  import Shimmer from './Shimmer.svelte';
  let { paused, level = 1, stream = null }: VoiceRingDemoProps = $props();
  const sample = () => clamp(level) * demoLevel(performance.now() / 1000);
</script>

<div class="vr-examples">
  {#each examples as ex}
    <div class="vr-example">
      <VoiceRing
        type={ex.type}
        size={150}
        state={ex.state}
        theme="dark"
        {paused}
        level={ex.state === 'processing' || stream ? 0 : sample}
        stream={ex.state === 'listening' ? stream : null}
      />
      <Shimmer text={ex.label} paused={stopped(paused)} />
    </div>
  {/each}
</div>

<style>
  .vr-examples {
    width: 100%;
    box-sizing: border-box;
    font-family: Inter, var(--font-sans, sans-serif);
    border-radius: 16px;
    background: #171717;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 48px 40px;
    position: relative;
    min-height: 300px;
    overflow: hidden;
    gap: 8px;
    flex-wrap: wrap;
  }
  .vr-example {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    flex: 1 1 150px;
    min-width: 150px;
  }
  .vr-example :global(.t-shimmer) {
    font-size: 13px;
    line-height: 18px;
  }
</style>
