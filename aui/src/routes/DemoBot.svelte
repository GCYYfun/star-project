<script lang="ts">
  import { BotAvatar, BotAvatarDemo, XingLingAvatar } from '#lib';
  import type { DemoProps } from './demos.js';
  let { settings: s, paused, mini = false }: DemoProps = $props();
  const avatars = ['clover', 'flower', 'star'] as const;
</script>

{#if mini}
  <div class="bots">
    {#each avatars as type, i}
      <BotAvatar {type} size={64} seed={0.2 + 0.27 * i} shading="plastic" interactive={false} {paused} />
    {/each}
  </div>
{:else if s.avatarSeries === 'xingling'}
  <XingLingAvatar
    {paused}
    tone={s.tone}
    motif={s.motif}
    size={s.xingLingSize}
    state={s.xingLingState}
    speed={s.speed}
  />
{:else if s.avatarScene !== 'single'}
  <div class="sample">
    <BotAvatarDemo variant={s.avatarScene} {paused} />
  </div>
{:else}
  <BotAvatar
    {paused}
    type={s.avatar}
    state={s.pose}
    size={s.avatarSize}
    speed={s.speed}
    shading={s.shading}
    face={s.face}
    hat={s.hat}
    glasses={s.glasses}
    headphones={s.headphones}
    bowTie={s.bowTie}
    style="cursor:pointer"
  />
{/if}

<style>
  .sample {
    min-width: 0;
    width: 100%;
    padding: 24px 12px;
  }
  .bots {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: min(86%, 266px);
  }
</style>
