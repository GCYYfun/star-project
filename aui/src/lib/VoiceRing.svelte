<script module lang="ts">
  import type { VoiceOrbProps } from './engines/voice-ring/types.js';
  export type VoiceRingType = 'ring' | 'mono';
  export type VoiceRingProps = Omit<VoiceOrbProps, 'type' | 'frame'> & { type?: VoiceRingType };
</script>

<script lang="ts">
  import VoiceOrb from './VoiceOrb.svelte';
  let { type = 'ring', ...props }: VoiceRingProps = $props();
</script>

<VoiceOrb {...props} type={type === 'mono' ? 'aura-mono' : 'aura'} />
