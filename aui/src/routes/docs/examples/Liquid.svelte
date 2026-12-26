<script lang="ts">
  import { Liquid, LiquidItem } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let apart = $state(false);
</script>

<Liquid fill="#accaff" {paused} style="display:flex;gap:4px">
  <LiquidItem>
    <button type="button" onclick={() => (apart = !apart)} aria-pressed={apart}>文件</button>
  </LiquidItem>
  <LiquidItem x={apart ? 26 : 0}>
    <button type="button" onclick={() => (apart = !apart)} aria-pressed={apart}>图片</button>
  </LiquidItem>
</Liquid>

<style>
  button {
    font: inherit;
    background: none;
    border: 0;
    cursor: pointer;
    border-radius: 32px;
    padding: 16px 24px;
    color: #14294c;
  }
</style>
