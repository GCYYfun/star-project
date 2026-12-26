<script lang="ts">
  import { VoiceOrb, VoiceRing, VoiceRingDemo, voiceDemoLevel } from '#lib';
  import type { DemoProps } from './demos.js';
  let { settings: s, paused, mini = false, stream = null }: DemoProps = $props();
  const sample = () => s.level * voiceDemoLevel(performance.now() / 1000);
  const voice = $derived({
    paused,
    stream,
    level: stream ? 0 : paused ? s.level : sample,
    state: s.status,
    emotion: s.emotion,
    size: mini ? 187 : 240,
    hoverBend: s.hoverRing && !mini,
    ...(s.angle ? { direction: s.angle / 90 } : {})
  });
</script>

{#if !mini && s.ringGroup}
  <VoiceRingDemo {paused} {stream} level={s.level} />
{:else if s.ring === 'ring' || s.ring === 'mono'}
  <VoiceRing {...voice} type={s.ring} />
{:else}
  <VoiceOrb {...voice} type={s.ring} />
{/if}
