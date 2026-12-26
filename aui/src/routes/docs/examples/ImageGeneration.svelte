<script lang="ts">
  import { ImageGeneration } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let revealed = $state(true);
</script>

<ImageGeneration
  preset="pixels-organic"
  {paused}
  {revealed}
  theme="dark"
  images="/images/gen-1.jpg"
  alt="示例图片"
  borderRadius={20}
>
  <div style="width:230px;height:230px"></div>
</ImageGeneration>
<button type="button" onclick={() => (revealed = !revealed)}>
  {revealed ? '隐藏图片' : '生成图片'}
</button>

<style>
  button {
    margin-top: 16px;
    cursor: pointer;
    border: 1px solid #8886;
    color: inherit;
    font: inherit;
    border-radius: 28px;
    background: none;
    padding: 8px 18px;
  }
</style>
