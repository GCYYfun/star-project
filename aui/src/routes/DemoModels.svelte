<script lang="ts">
  import {
    MagneticUI,
    VoicePosition,
    MoodRecognition,
    MagneticUIDemo,
    VoicePositionDemo,
    MoodRecognitionDemo
  } from '#lib';
  import { usePreferences } from './preferences.svelte.js';
  import type { DemoProps } from './demos.js';
  let { settings: s, paused, mini = false, slug }: DemoProps = $props();
  const prefs = usePreferences();
  function onPlayback(value: boolean) {
    prefs.playback = value;
  }
  const model = $derived({
    paused,
    style: mini ? 'width:100%;height:100%' : 'width:min(98%,455px);max-height:355px'
  });
</script>

{#if s.showcase && !mini}
  {#if slug === 'magnetic-ui'}
    <MagneticUIDemo {paused} {onPlayback} />
  {:else if slug === 'voice-position'}
    <VoicePositionDemo {paused} {onPlayback} />
  {:else}
    <MoodRecognitionDemo {paused} {onPlayback} />
  {/if}
{:else if slug === 'magnetic-ui'}
  <MagneticUI {...model} x={s.x} y={s.y} angle={s.angle} polarity={s.polarity} strength={s.strength} />
{:else if slug === 'voice-position'}
  <VoicePosition {...model} angle={s.angle} distance={s.distance} level={s.level} />
{:else}
  <MoodRecognition {...model} x={s.x} y={s.y} mood={s.mood} score={s.score} />
{/if}
