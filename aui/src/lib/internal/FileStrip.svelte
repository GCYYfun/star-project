<script lang="ts">
  import { flip } from 'svelte/animate';
  import { cubicOut } from 'svelte/easing';
  import { scale } from 'svelte/transition';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import X from '@lucide/svelte/icons/x';
  import type { AttachmentUploads } from '../attachmentUploads.svelte.js';
  import FilePreview from './FilePreview.svelte';

  let {
    files,
    uploads,
    paused,
    remove
  }: {
    files: readonly File[];
    uploads?: AttachmentUploads;
    paused: boolean;
    remove: (file: File) => void;
  } = $props();

  let viewport: HTMLDivElement;
  let left = $state(0);
  let width = $state(0);
  let content = $state(0);
  let previous: File | undefined;
  const duration = $derived(paused ? 0 : 200);

  // Reveal the newest item once. Removing a file or resizing must not pull
  // someone who is reviewing earlier attachments back to the end.
  $effect(() => {
    const last = files.at(-1);
    const added = last && last !== previous && previous && files.includes(previous);
    previous = last;
    if (added)
      viewport.scrollTo({ left: viewport.scrollWidth, behavior: paused ? 'instant' : 'smooth' });
  });

  export function showIssue() {
    const retry = viewport.querySelector<HTMLButtonElement>('li:not([inert]) button[data-retry]');
    retry?.focus({ preventScroll: true });
    retry?.scrollIntoView({
      block: 'nearest',
      inline: 'center',
      behavior: paused ? 'instant' : 'smooth'
    });
  }

  function browse(direction: number) {
    viewport.scrollBy({ left: direction * width * 0.78, behavior: paused ? 'instant' : 'smooth' });
  }
</script>

<div class={['strip', { paused }]}>
  <div
    class="viewport"
    bind:this={viewport}
    bind:clientWidth={width}
    onscroll={({ currentTarget }) => (left = currentTarget.scrollLeft)}
  >
    <ul aria-label="已添加的附件" bind:offsetWidth={content}>
      {#each files as file, index (file)}
        <li
          data-file={file.name}
          data-upload={uploads?.get(file)?.status}
          animate:flip={{ duration, easing: cubicOut }}
          in:scale={{ start: 0.87, duration, easing: cubicOut }}
          out:scale={{ start: 0.9, duration: paused ? 0 : 145, easing: cubicOut }}
        >
          <FilePreview {file} {files} draft {uploads} {paused} />
          <button
            type="button"
            class="remove"
            aria-label={files.length === 1 ? '移除附件' : '移除附件 ' + (index + 1) + ' ' + file.name}
            title={'移除 ' + file.name}
            onclick={() => remove(file)}
          >
            <X size={13} strokeWidth={2.3} />
          </button>
        </li>
      {/each}
    </ul>
  </div>
  {#if left > 1}
    <div class="edge start">
      <button type="button" aria-label="向前浏览附件" onclick={() => browse(-1)}>
        <ChevronLeft size={16} />
      </button>
    </div>
  {/if}
  {#if width && left + width < content - 1}
    <div class="edge end">
      <button type="button" aria-label="向后浏览附件" onclick={() => browse(1)}>
        <ChevronRight size={16} />
      </button>
    </div>
  {/if}
</div>

<style>
  .strip {
    position: relative;
    container-type: inline-size;
  }
  .viewport {
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    scroll-padding-inline: 36px;
    overscroll-behavior-x: contain;
  }
  .viewport::-webkit-scrollbar {
    display: none;
  }
  ul {
    margin: 0;
    display: flex;
    position: relative;
    align-items: center;
    list-style: none;
    gap: 12px;
    width: max-content;
    padding: 9px 12px 5px 10px;
  }
  li {
    position: relative;
    flex: none;
    max-width: calc(100cqw - 48px);
    grid-template-columns: minmax(0, 1fr);
    height: 60px;
    display: grid;
    align-items: center;
    transform-origin: center;
  }
  li[data-upload='failed'] {
    outline: 1px solid color-mix(in srgb, var(--aui-danger) 60%, transparent);
    border-radius: 13px;
  }
  button {
    box-sizing: border-box;
    display: grid;
    place-items: center;
    cursor: pointer;
    border-radius: 50%;
    padding: 0;
    border: 0;
    font: inherit;
    color: var(--aui-ink);
    background: var(--aui-panel);
  }
  .paused button {
    transition: none;
  }
  button:focus-visible {
    outline: 2px solid var(--aui-ink);
    outline-offset: 1px;
  }
  .remove {
    position: absolute;
    top: -8px;
    right: -8px;
    width: 24px;
    height: 24px;
    background: var(--aui-ink);
    color: Canvas;
    border: 2px solid var(--aui-panel);
  }
  .remove:hover {
    background: var(--aui-active);
  }
  .edge {
    position: absolute;
    inset-block: 0;
    display: grid;
    place-items: center;
    width: 40px;
    pointer-events: none;
  }
  .start {
    left: 0;
    background: linear-gradient(to right, var(--aui-panel), transparent);
  }
  .end {
    right: 0;
    background: linear-gradient(to left, var(--aui-panel), transparent);
  }
  .edge button {
    width: 28px;
    height: 28px;
    box-shadow: 0 1px 6px #0003;
    border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
    pointer-events: auto;
  }
</style>
