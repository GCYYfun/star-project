<script lang="ts">
  import './interaction.css';
  import FileArchive from '@lucide/svelte/icons/file-archive';
  import FileCode from '@lucide/svelte/icons/file-code';
  import FileSpreadsheet from '@lucide/svelte/icons/file-spreadsheet';
  import FileText from '@lucide/svelte/icons/file-text';
  import UploadControl from './UploadControl.svelte';
  import type { AttachmentUploads } from '../attachmentUploads.svelte.js';
  import X from '@lucide/svelte/icons/x';

  let {
    file,
    draft = false,
    single = false,
    uploads,
    paused = false
  }: {
    file: File;
    draft?: boolean;
    single?: boolean;
    uploads?: AttachmentUploads;
    paused?: boolean;
  } = $props();
  const transfer = $derived(uploads?.get(file));
  const unresolved = $derived(!!transfer && transfer.status !== 'complete');
  let url = $state('');
  let failed = $state(false);
  let open = $state(false);
  let viewer = $state<HTMLDialogElement>();
  const image = $derived(file.type.startsWith('image/'));
  const audio = $derived(file.type.startsWith('audio/'));
  const extension = $derived(file.name.match(/\.([\da-z]{1,8})$/i)?.[1].toUpperCase());
  const kind = $derived.by(() => {
    switch (extension) {
      case 'XLS':
      case 'XLSX':
      case 'CSV':
      case 'TSV':
        return { icon: FileSpreadsheet, color: '#1ca574' };
      case 'PDF':
        return { icon: FileText, color: '#e45750' };
      case 'JS':
      case 'TS':
      case 'JSON':
      case 'HTML':
      case 'PY':
      case 'SVELTE':
        return { icon: FileCode, color: '#9570e2' };
      case 'ZIP':
      case 'GZ':
      case 'RAR':
      case '7Z':
        return { icon: FileArchive, color: '#d89539' };
      default:
        return { icon: FileText, color: '#518fda' };
    }
  });

  function size(bytes: number) {
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    while (bytes >= 1024 && i < units.length - 1) {
      bytes /= 1024;
      i++;
    }
    return Number(bytes.toFixed(i === 0 || bytes >= 10 ? 0 : 1)) + ' ' + units[i];
  }

  // Only the mounted preview owns its URL. Drafts and history keep File objects.
  $effect(() => {
    if (draft && !image && !audio) return;
    const source = URL.createObjectURL(file);
    url = source;
    failed = false;
    return () => URL.revokeObjectURL(source);
  });
</script>

{#snippet details()}
  <span class="symbol" style:--tint={kind.color}><kind.icon size={20} strokeWidth={1.75} /></span>
  <span class="meta">
    <bdi>{file.name}</bdi>
    <small>{extension ?? '文件'} · {size(file.size)}</small>
  </span>
{/snippet}

{#if image && !failed}
  <button
    type="button"
    class={['photo', { draft, single }]}
    title={file.name}
    aria-label={'查看图片 ' + file.name}
    onclick={() => {
      open = true;
      viewer?.showModal();
    }}
    draggable="false"
  >
    {#if url}<img src={url} alt="本地图片" draggable="false" onerror={() => (failed = true)} />{/if}
  </button>
  <dialog
    bind:this={viewer}
    onclose={() => (open = false)}
    class="viewer aui-interaction"
    aria-label={file.name}
  >
    <button type="button" aria-label="关闭预览" onclick={() => viewer?.close()}>
      {#if open && url}<img src={url} alt={file.name} draggable="false" />{/if}
      <span><X size={18} /></span>
    </button>
  </dialog>
{:else if audio && !failed}
  <div class={['audio', { unresolved }]} title={file.name} inert={unresolved}>
    {#if url}<audio
        controls
        preload="metadata"
        src={url}
        aria-label="语音消息"
        onerror={() => (failed = true)}
      ></audio>{/if}
  </div>
{:else if draft}
  <div class={['file draft aui-interaction', { unresolved }]} title={file.name}>{@render details()}</div>
{:else}
  <a class="file aui-interaction" href={url} download={file.name} title={'下载 ' + file.name}>
    {@render details()}
  </a>
{/if}

{#if transfer && uploads}
  <UploadControl
    {uploads}
    {file}
    {transfer}
    {paused}
    mode={failed ? 'document' : image ? 'image' : audio ? 'audio' : 'document'}
  />
{/if}

<style>
  .unresolved .symbol,
  .unresolved small,
  .unresolved audio {
    visibility: hidden;
  }
  .photo,
  .viewer button {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    border: 0;
    padding: 0;
    cursor: zoom-in;
    border-radius: 13px;
    overflow: hidden;
    background: #8882;
    max-width: 100%;
  }
  .photo:not(.single, .draft) {
    width: 128px;
    max-width: calc(50% - 4px);
    aspect-ratio: 1;
  }
  .photo.draft {
    width: 60px;
    height: 60px;
    border-radius: 12px;
  }
  .photo img {
    display: block;
    width: 100%;
    height: 100%;
    min-height: 0;
    object-fit: cover;
  }
  .photo.single img {
    width: auto;
    max-width: 100%;
    height: auto;
    max-height: 240px;
  }
  .viewer {
    margin: auto;
    padding: 0;
    border: 0;
    background: transparent;
    overflow: visible;
    color: var(--aui-ink);
  }
  .viewer::backdrop {
    background: rgb(0 0 0 / 65%);
  }
  .viewer button {
    cursor: zoom-out;
    color: inherit;
  }
  .viewer span {
    display: grid;
    place-items: center;
    position: absolute;
    top: 10px;
    right: 10px;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: var(--aui-panel);
  }
  .viewer img {
    display: block;
    max-width: 90vw;
    max-height: 85dvh;
  }
  .file {
    text-decoration: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    height: 60px;
    padding: 8px 16px 8px 10px;
    color: var(--aui-ink);
    border: 1px solid color-mix(in srgb, currentColor 10%, transparent);
    background: color-mix(in srgb, CanvasText 5%, var(--aui-panel));
    border-radius: 13px;
    line-height: 1.35;
  }
  .file.draft .meta {
    min-width: min(56px, 100%);
  }
  .file.draft {
    width: auto;
    max-width: 212px;
  }
  a.file:hover {
    border-color: color-mix(in srgb, currentColor 30%, transparent);
  }
  .symbol {
    display: grid;
    place-items: center;
    flex: none;
    width: 34px;
    height: 38px;
    border-radius: 9px;
    color: color-mix(in srgb, var(--tint) 84%, CanvasText);
    background: color-mix(in srgb, var(--tint) 15%, transparent);
  }
  .meta {
    display: grid;
    gap: 3px;
    min-width: 0;
  }
  bdi,
  small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  bdi {
    font-size: 13px;
    font-weight: 550;
  }
  small {
    font-size: 11px;
    opacity: 0.7;
    font-variant-numeric: tabular-nums;
  }
  .audio {
    display: grid;
    align-items: center;
    width: 260px;
    max-width: 100%;
    min-width: 0;
    min-height: 54px;
  }
  audio {
    display: block;
    width: 100%;
    min-width: 0;
    height: 42px;
  }
</style>
