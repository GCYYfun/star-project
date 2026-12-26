<script lang="ts">
  import { BorderBeam } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let active = $state(true);
</script>

<BorderBeam size="sm" look="glow" {active} {paused} theme="auto">
  <button type="button" aria-pressed={active} onclick={() => (active = !active)}>
    {active ? '停止生成' : '开始生成'}
  </button>
</BorderBeam>

<style>
  button {
    padding: 16px 32px;
    cursor: pointer;
    font: inherit;
    color: #fff;
    background: #18181a;
    border: none;
    border-radius: 42px;
  }
</style>
