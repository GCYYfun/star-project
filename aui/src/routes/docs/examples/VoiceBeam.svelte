<script lang="ts">
  import { VoiceBeam } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let level = $state(0.65);
</script>

<VoiceBeam {level} {paused} theme="auto">
  <input type="text" aria-label="消息" placeholder="说点什么…" />
</VoiceBeam>
<label>音量 <input type="range" min="0" max="1" step="0.01" bind:value={level} /></label>

<style>
  input[type='text'] {
    font: inherit;
    color: inherit;
    background: #8881;
    border: 1px solid #8884;
    padding: 22px;
    border-radius: 20px;
    box-sizing: border-box;
    width: 100%;
  }
  label {
    display: flex;
    gap: 12px;
    align-items: center;
    margin-top: 22px;
  }
</style>
