<script lang="ts">
  import { DistortionWave } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let revealed = $state(false);
</script>

<DistortionWave
  type="vertical"
  palette="colorful"
  {revealed}
  reducedMotion={paused ? 'always' : 'system'}
  cornerRadius={24}
  style="width:min(280px,100%);border-radius:24px"
>
  <button type="button" onclick={() => (revealed = true)}>确认发送</button>
  {#snippet revealedContent()}
    <button type="button" class="sent" onclick={() => (revealed = false)}>已发送，点此重置</button>
  {/snippet}
</DistortionWave>

<style>
  button {
    font: inherit;
    cursor: pointer;
    width: 100%;
    height: 150px;
    border: 0;
    border-radius: 24px;
    background: #ccdcff;
    color: #133054;
  }
  .sent {
    background: #c6ead6;
    color: #17352b;
  }
</style>
