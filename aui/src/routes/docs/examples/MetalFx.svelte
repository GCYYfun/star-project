<script lang="ts">
  import { MetalFx } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let active = $state(false);
</script>

<MetalFx variant="button" preset="chromatic" bend innerShadow {paused}>
  <button type="button" aria-pressed={active} onclick={() => (active = !active)}>
    {active ? 'Selected' : 'Generate'}
  </button>
</MetalFx>

<style>
  button {
    width: 178px;
    height: 58px;
    border-radius: 44px;
    cursor: pointer;
    border: 0;
    font: 600 16px sans-serif;
    background: light-dark(#eee, #151515);
    color: light-dark(#141414, white);
  }
</style>
