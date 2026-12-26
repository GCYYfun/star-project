<script lang="ts">
  import { ThinkingOrb, ThinkingOrbLabel } from '#lib';
  import type { DemoProps } from './demos.js';
  let { settings: s, paused, mini = false }: DemoProps = $props();
</script>

{#if mini}
  <div class="signals">
    <div><ThinkingOrbLabel state="listening" {paused} /></div>
    <div><ThinkingOrbLabel state="solving" {paused} /></div>
    <div><ThinkingOrbLabel state="breathing" {paused} /></div>
  </div>
{:else if s.orbLabel}
  <ThinkingOrbLabel gravity={s.gravity} state={s.orb} dots={s.dots} speed={s.speed} {paused} />
{:else}
  {#key s.orb + s.orbSize}
    <ThinkingOrb
      gravity={s.gravity}
      state={s.orb}
      size={s.orbSize}
      dots={s.dots}
      speed={s.speed}
      {paused}
    />
  {/key}
{/if}

<style>
  .signals {
    display: flex;
    flex-direction: column;
    gap: 9px;
    width: min(84%, 252px);
  }
  .signals div {
    display: flex;
    justify-content: center;
  }
  .signals div:first-child {
    align-self: flex-start;
  }
  .signals div:last-child {
    align-self: flex-end;
  }
</style>
