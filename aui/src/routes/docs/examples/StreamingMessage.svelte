<script lang="ts">
  import { StreamingMessage, type StreamStatus } from '#lib';
  import { onMount } from 'svelte';
  let { paused }: { paused?: boolean } = $props();
  const message =
    '清晨，第一艘渔船进港的时候，面包店也刚打开门。街上有两种气味，一种是潮湿的海盐，一种是刚烤好的黄油。\n\n到了傍晚，海面把落日拆成细碎的金色。';
  let text = $state(message.slice(0, 18));
  let status = $state<StreamStatus>('streaming');
  let timer: ReturnType<typeof setInterval>;
  function play() {
    status = 'streaming';
    timer = setInterval(() => {
      text = message.slice(0, text.length + 1);
      if (text === message) {
        status = 'complete';
        clearInterval(timer);
      }
    }, 80);
  }
  function toggle() {
    clearInterval(timer);
    if (status === 'streaming') status = 'stopped';
    else {
      text = '';
      play();
    }
  }
  onMount(() => {
    play();
    return () => clearInterval(timer);
  });
</script>

<StreamingMessage {text} {status} {paused} />
<div class="actions">
  <button type="button" onclick={toggle}>{status === 'streaming' ? '停止' : '重新播放'}</button>
</div>

<style>
  .actions {
    margin-top: 16px;
  }
  button {
    font: inherit;
    font-size: 13px;
    color: inherit;
    background: none;
    border: 1px solid #8886;
    border-radius: 20px;
    padding: 8px 15px;
    cursor: pointer;
  }
</style>
