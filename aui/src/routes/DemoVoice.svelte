<script lang="ts">
  import { VoiceBeamDemo } from '#lib';
  import type { DemoProps } from './demos.js';
  let { settings: s, paused, mini = false, stream = null }: DemoProps = $props();
</script>

<div class={['voice', { mini, mobile: !mini && s.voice === 'mobile' }]}>
  <VoiceBeamDemo
    type={mini ? 'pill' : s.voice}
    look={s.look}
    level={s.level}
    colorVariant={s.color}
    theme="auto"
    {stream}
    {paused}
    processing={s.processing}
    strength={s.strength}
  />
</div>

<style>
  .voice {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    width: min(88%, 371px);
  }
  .voice.mobile {
    width: min(96%, 273px);
    padding-block: 48px 40px;
  }
  .voice.mini {
    transform: scale(1.16);
  }
</style>
