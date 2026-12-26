<script module lang="ts">
  import type { PaletteName } from '../../engines/distortion-waves/model.js';
  import type { Scene } from './views.js';
  export type DistortionWaveDemoProps = {
    type?: Scene;
    palette?: PaletteName;
    scale?: number;
    /** Loop the gallery scenario. The toast loops by default. */
    autoPlay?: boolean;
    paused?: boolean;
    lean?: boolean;
    onView?: () => void;
  };
</script>

<script lang="ts">
  import Example from './Example.svelte';
  import { suspended } from '../../internal/environment.svelte.js';
  import './wave.css';
  let { type = 'vertical', paused, ...props }: DistortionWaveDemoProps = $props();
  let root: HTMLDivElement;
  const still = suspended(
    () => root,
    () => paused
  );
</script>

<div class="aui-wave-demo" data-paused={still()} bind:this={root}>
  <div class="aui-wc-stage">
    {#key type}<Example {type} {...props} paused={still()} />{/key}
  </div>
</div>
