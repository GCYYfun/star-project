<script lang="ts">
  import { SourceList } from '#lib';
  let { paused, initial = 'compact' }: { paused?: boolean; initial?: 'compact' | 'short' | 'full' } =
    $props();
  // Replace local documentation links with sources approved by your application.
  const items = [
    { label: 'VoiceBeam', href: '/docs/voice-beam', description: '跟随音量的光带' },
    { label: 'VoiceRing', href: '/docs/voice-ring', description: '响应人声的声环' },
    { label: 'VoiceOrb', href: '/docs/voice-orb', description: '语音状态粒子' }
  ];
</script>

<p>输入框适合用 VoiceBeam 沿边缘显示音量。语音模式下，可以用 VoiceRing 环绕助手头像。</p>
<SourceList {items} limit={2} compact={initial === 'compact'} expanded={initial === 'full'} {paused} />

<style>
  p {
    margin: 0 0 12px;
    line-height: 1.75;
  }
</style>
