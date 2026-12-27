<script lang="ts">
  import type { Snippet } from 'svelte';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import Preview from './Preview.svelte';
  import { loadExample } from './examples.js';
  import type { Doc } from './registry.js';

  let {
    entry,
    Example,
    heading,
    extra
  }: {
    entry: Doc;
    Example?: Awaited<ReturnType<typeof loadExample>>;
    heading?: Snippet;
    extra?: Snippet;
  } = $props();
  let revision = $state(0);
</script>

<section aria-label="交互演示" id="preview">
  <div class="tools">
    {#if heading}{@render heading()}{:else}<h2>交互演示</h2>{/if}
    <button
      class="icon-btn"
      type="button"
      title="重置演示"
      aria-label="重置演示"
      onclick={() => revision++}
    >
      <RotateCcw size={16} />
    </button>
    {@render extra?.()}
  </div>
  {#key entry.name + revision}
    {#if Example}
      <Preview {entry} {Example} />
    {:else}
      {#await loadExample(entry.name)}
        <div class="loading" aria-busy="true"></div>
      {:then Example}
        <Preview {entry} {Example} />
      {:catch}
        <div class="loading" role="alert">预览加载失败，请重置演示后重试。</div>
      {/await}
    {/if}
  {/key}
</section>

<style>
  .tools {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px 10px 21px;
    border-bottom: 1px solid var(--line);
  }
  h2 {
    font-size: 14px;
    letter-spacing: 0;
    font-weight: 550;
  }
  button {
    margin-left: auto;
  }
  section {
    border-radius: var(--panel-radius);
    border: 1px solid var(--line);
    overflow: hidden;
  }
  .loading {
    display: grid;
    place-items: center;
    min-height: 340px;
    background: var(--card);
    color: var(--muted);
  }
  @media (max-width: 540px) {
    .tools {
      padding: 8px;
      gap: 5px;
    }
    h2 {
      padding-left: 6px;
    }
  }
</style>
