<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Download from '@lucide/svelte/icons/download';
  import FileText from '@lucide/svelte/icons/file-text';
  import X from '@lucide/svelte/icons/x';
  import DocumentContent from './DocumentContent.svelte';
  import ImageCanvas from './ImageCanvas.svelte';
  import { downloadBlob, extension, fileSize, previewKind } from './attachment.js';

  let {
    files,
    initial,
    trigger,
    paused,
    dismiss
  }: {
    files: readonly File[];
    initial: File;
    trigger: HTMLButtonElement;
    paused: boolean;
    dismiss: () => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let exit: HTMLButtonElement;
  let surface: HTMLDivElement;
  let canvas = $state<ReturnType<typeof ImageCanvas>>();
  let file = $state(untrack(() => initial));
  const kind = $derived(previewKind(file));
  const images = $derived(files.filter((candidate) => previewKind(candidate) === 'image'));
  const image = $derived(kind === 'image');
  const multiple = $derived(image && images.length > 1);
  let failed = $state(false);
  let src = $state('');
  let download = $state('');
  let direction = $state(0);
  let closing = false;
  let animations: Animation[] = [];

  $effect.pre(() => {
    const source = image || kind === 'video' ? URL.createObjectURL(file) : '';
    const link = URL.createObjectURL(downloadBlob(file));
    src = source;
    download = link;
    failed = false;
    return () => {
      if (source) URL.revokeObjectURL(source);
      URL.revokeObjectURL(link);
    };
  });

  function move(step: number) {
    if (!multiple || closing) return;
    // The keyed canvas takes its zoom buttons with it when the photo changes.
    if (surface.contains(document.activeElement)) exit.focus({ preventScroll: true });
    direction = step;
    file = images[(images.indexOf(file) + images.length + step) % images.length];
  }

  function keyboard(event: KeyboardEvent) {
    if (closing || !image || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'ArrowLeft') move(-1);
    else if (event.key === 'ArrowRight') move(1);
    else if (!canvas?.shortcut(event.key)) return;
    event.preventDefault();
  }

  onMount(() => {
    dialog.showModal();
    exit.focus({ preventScroll: true });
    if (!paused) {
      const origin = trigger.getBoundingClientRect();
      const panel = surface.getBoundingClientRect();
      const dx = origin.x + origin.width / 2 - panel.x - panel.width / 2;
      const dy = origin.y + origin.height / 2 - panel.y - panel.height / 2;
      const ratio = Math.max(origin.width / panel.width, origin.height / panel.height);
      // Keep the zoom transform independent. Reversing the entrance also
      // handles a close requested halfway through the opening animation.
      animations = [
        dialog.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 220,
          easing: 'ease-out',
          fill: 'backwards'
        }),
        surface.animate(
          [
            { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + ratio + ')', opacity: 0.45 },
            { transform: 'none', opacity: 1 }
          ],
          { duration: 260, easing: 'cubic-bezier(.2,.78,.23,1)' }
        )
      ];
    }
    return () => {
      for (const animation of animations) animation.cancel();
    };
  });

  async function close() {
    if (closing) return;
    closing = true;
    if (!paused && animations.length) {
      for (const animation of animations) {
        if (animation.playState === 'finished')
          animation.effect?.updateTiming({ easing: 'ease-in-out' });
        animation.playbackRate = -1.3;
        animation.play();
      }
      await Promise.allSettled(animations.map((animation) => animation.finished));
    }
    if (!dialog?.isConnected) return;
    dialog.close();
    trigger.focus({ preventScroll: true });
    dismiss();
  }
</script>

<dialog
  bind:this={dialog}
  class={['viewer', 'aui-interaction', { paused }]}
  aria-label={file.name}
  onkeydown={keyboard}
  oncancel={(event) => {
    event.preventDefault();
    void close();
  }}
>
  <button type="button" class="backdrop" aria-label="退出预览" tabindex="-1" onclick={close}></button>
  <div class="bar">
    <div class="info" aria-live="polite" aria-atomic="true">
      <bdi title={file.name}>{file.name}</bdi>
      <span>{multiple ? images.indexOf(file) + 1 + ' / ' + images.length : fileSize(file.size)}</span>
    </div>
    <a href={download} download={file.name} aria-label={'下载 ' + file.name} title="下载原文件">
      <Download size={18} />
    </a>
    <button bind:this={exit} type="button" aria-label="关闭预览" title="关闭预览 (Esc)" onclick={close}>
      <X size={20} />
    </button>
  </div>

  <div class={['surface', { image }]} bind:this={surface}>
    {#key file}
      {#if failed || kind === 'unknown' || kind === 'audio'}
        <div class="fallback" role="status">
          <FileText size={40} strokeWidth={1.4} />
          <bdi>{file.name}</bdi>
          <small>{extension(file) ?? '文件'} · {fileSize(file.size)}</small>
          <p>{failed || kind === 'audio' ? '无法预览此文件' : '暂不支持预览此格式'}</p>
          <a href={download} download={file.name}><Download size={16} />下载文件</a>
        </div>
      {:else if image}
        {#if src}
          <ImageCanvas
            bind:this={canvas}
            {src}
            name={file.name}
            {paused}
            {direction}
            move={multiple ? move : undefined}
            fail={() => (failed = true)}
            {close}
          />
        {/if}
      {:else if kind === 'video'}
        <!-- svelte-ignore a11y_media_has_caption (Local attachments may not include caption tracks.) -->
        <video
          controls
          playsinline
          preload="metadata"
          {src}
          aria-label={file.name}
          onerror={() => (failed = true)}
        ></video>
      {:else}
        <DocumentContent {file} fail={() => (failed = true)} />
      {/if}
    {/key}
  </div>
  {#if multiple}
    <button
      type="button"
      class="previous"
      aria-label="上一张"
      title="上一张 (←)"
      onclick={() => move(-1)}
    >
      <ChevronLeft size={22} />
    </button>
    <button type="button" class="next" aria-label="下一张" title="下一张 (→)" onclick={() => move(1)}>
      <ChevronRight size={22} />
    </button>
  {/if}
</dialog>

<style>
  .viewer {
    --top: max(16px, env(safe-area-inset-top));
    --bottom: max(16px, env(safe-area-inset-bottom));
    position: fixed;
    margin: 0;
    inset: 0;
    width: 100%;
    height: 100dvh;
    box-sizing: border-box;
    max-width: none;
    max-height: none;
    padding: 0;
    border: 0;
    overflow: hidden;
    overscroll-behavior: contain;
    background: rgb(12 13 15 / 91%);
    backdrop-filter: blur(12px);
    color: #f8f8f8;
    font: inherit;
    line-height: 1.45;
    text-align: left;
    isolation: isolate;
  }
  .viewer::backdrop {
    background: transparent;
  }
  .bar,
  .info {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .bar {
    position: absolute;
    top: var(--top);
    inset-inline: clamp(12px, 2.4vw, 32px);
  }
  .info {
    margin-right: auto;
    font-size: 14px;
    font-weight: 550;
  }
  bdi {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .info span,
  small {
    font-size: 13px;
    font-weight: 450;
    color: #c2c2c5;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  button,
  a {
    display: grid;
    place-items: center;
    cursor: pointer;
    color: inherit;
    font: inherit;
    text-decoration: none;
    padding: 0;
    border: 0;
    background: transparent;
    touch-action: manipulation;
  }
  .paused :is(button, a) {
    transition: none;
  }
  .bar :is(button, a),
  .previous,
  .next {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    flex: none;
    background: #ffffff12;
  }
  .bar :is(button, a):hover,
  .previous:hover,
  .next:hover {
    background: #ffffff28;
  }
  .backdrop {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    cursor: zoom-out;
    outline: none;
  }
  .surface {
    position: absolute;
    inset: calc(var(--top) + 54px) 20px calc(var(--bottom) + 14px);
    margin-inline: auto;
    max-width: 880px;
    pointer-events: none;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    place-items: center;
  }
  /* The empty space around a small table or video belongs to the backdrop. */
  .surface > :global(*) {
    pointer-events: auto;
  }
  .surface.image {
    max-width: none;
    bottom: calc(var(--bottom) + 56px);
    inset-inline: 76px;
  }
  .previous,
  .next {
    position: absolute;
    top: calc(50% - 20px);
  }
  .previous {
    left: 18px;
  }
  .next {
    right: 18px;
  }
  video {
    max-width: 100%;
    max-height: 100%;
    border-radius: 12px;
    background: black;
  }
  .fallback {
    display: grid;
    justify-items: center;
    gap: 6px;
    width: min(100%, 360px);
    overflow: auto;
    max-height: 100%;
    text-align: center;
  }
  .fallback bdi {
    margin-top: 12px;
    max-width: 100%;
    font-weight: 550;
  }
  .fallback p {
    margin: 14px 0;
    font-size: 14px;
    color: #ddd;
  }
  .fallback a {
    display: flex;
    gap: 8px;
    align-items: center;
    background: #fafafa;
    color: #1b1b1c;
    border-radius: 99px;
    font-size: 14px;
    font-weight: 550;
    padding: 10px 18px;
  }
  @media (max-width: 660px) {
    .surface.image {
      inset-inline: 0;
    }
    .surface {
      inset-inline: 10px;
    }
    .previous,
    .next {
      top: auto;
      bottom: calc(var(--bottom) + 2px);
    }
    .bar {
      gap: 6px;
    }
  }
</style>
