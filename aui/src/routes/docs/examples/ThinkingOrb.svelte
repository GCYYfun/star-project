<script lang="ts">
  import { ThinkingOrb, type OrbState } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let state = $state<OrbState>('solving');
</script>

<ThinkingOrb size={64} {state} {paused} gravity />
<label>
  任务 <select bind:value={state}>
    <option value="working">工作</option><option value="solving">求解</option><option value="composing">
      撰写
    </option>
  </select>
</label>

<style>
  label {
    margin-top: 20px;
  }
  select {
    font: inherit;
    padding: 6px 12px;
    border: 1px solid #8886;
    border-radius: 10px;
    color: inherit;
    background: transparent;
  }
</style>
