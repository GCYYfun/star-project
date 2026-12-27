<script lang="ts">
  let { src, alt }: { src?: string; alt: string } = $props();
  let failed = $state(false);
  function observe(image: HTMLImageElement) {
    // A server-rendered image may already have failed before hydration.
    if (image.complete && !image.naturalWidth) failed = true;
  }
</script>

<figure>
  {#if src && !failed}
    <img {src} {alt} {@attach observe} onerror={() => (failed = true)} referrerpolicy="no-referrer" />
  {:else}
    <div>图片暂不可用</div>
  {/if}
  <figcaption>{alt}</figcaption>
</figure>

<style>
  figure {
    margin: 0;
    max-width: 430px;
  }
  img,
  div {
    display: block;
    border-radius: 14px;
    width: 100%;
    max-height: 380px;
    object-fit: contain;
    background: var(--interactive-panel);
  }
  div {
    font-size: 14px;
    color: var(--interactive-muted);
    padding: 24px 0;
    text-align: center;
  }
  figcaption {
    color: var(--interactive-muted);
    font-size: 13px;
    margin-top: 6px;
  }
</style>
