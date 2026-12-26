<script lang="ts">
  import { BotAvatar } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let sleeping = $state(false);
</script>

<BotAvatar
  type="clover"
  shading="plastic"
  color="#46bfff"
  size={104}
  {paused}
  state={sleeping ? 'sleeping' : 'default'}
/>
<button type="button" onclick={() => (sleeping = !sleeping)}>{sleeping ? '唤醒' : '休息'}</button>

<style>
  button {
    margin-top: 18px;
    border: 1px solid #8886;
    border-radius: 22px;
    cursor: pointer;
    font: inherit;
    color: inherit;
    padding: 7px 16px;
    background: none;
  }
</style>
