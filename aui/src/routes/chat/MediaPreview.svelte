<script lang="ts">
  let { blob, small = false }: { blob: Blob; small?: boolean } = $props();
  let url = $state('');
  let failed = $state(false);
  $effect(() => {
    const src = URL.createObjectURL(blob);
    url = src;
    failed = false;
    return () => URL.revokeObjectURL(src);
  });
</script>

{#if failed}
  <span role="alert">无法预览附件</span>
{:else if url && blob.type.startsWith('image/')}
  <img src={url} alt="本地图片" class={{ small }} onerror={() => (failed = true)} />
{:else if url}
  <audio controls src={url} aria-label="语音消息" onerror={() => (failed = true)}></audio>
{/if}

<style>
  img,
  audio {
    display: block;
    max-width: 100%;
  }
  img {
    max-height: 240px;
    border-radius: 14px;
  }
  .small {
    width: 60px;
    height: 60px;
    object-fit: cover;
    border-radius: 10px;
  }
  audio {
    width: min(265px, 58vw);
    height: 40px;
  }
  span {
    color: var(--muted);
    font-size: 13px;
  }
</style>
