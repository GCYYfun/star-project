<script lang="ts">
  import './interaction.css';
  import FileArchive from '@lucide/svelte/icons/file-archive';
  import FileCode from '@lucide/svelte/icons/file-code';
  import FileSpreadsheet from '@lucide/svelte/icons/file-spreadsheet';
  import FileText from '@lucide/svelte/icons/file-text';
  import UploadControl from './UploadControl.svelte';
  import type { AttachmentUploads } from '../attachmentUploads.svelte.js';
  import Download from '@lucide/svelte/icons/download';
  import FilePlay from '@lucide/svelte/icons/file-play';
  import AttachmentViewer from './AttachmentViewer.svelte';
  import { downloadBlob, extension, fileSize, previewKind } from './attachment.js';

  let {
    file,
    files,
    draft = false,
    single = false,
    uploads,
    paused = false
  }: {
    file: File;
    files: readonly File[];
    draft?: boolean;
    single?: boolean;
    uploads?: AttachmentUploads;
    paused?: boolean;
  } = $props();
  const transfer = $derived(uploads?.get(file));
  const unresolved = $derived(!!transfer && transfer.status !== 'complete');
  let url = $state('');
  let unreadable = $state<File>();
  const failed = $derived(unreadable === file);
  let trigger = $state<HTMLButtonElement>();
  const format = $derived(previewKind(file));
  const image = $derived(format === 'image');
  const audio = $derived(format === 'audio');
  const suffix = $derived(extension(file));
  const kind = $derived.by(() => {
    if (format === 'video') return { icon: FilePlay, color: '#9570e2' };
    switch (suffix) {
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

  // Only the mounted preview owns its URL. Drafts and history keep File objects.
  $effect(() => {
    const media = !failed && (image || audio);
    if (draft && !media) return;
    const source = URL.createObjectURL(media ? file : downloadBlob(file));
    url = source;
    return () => URL.revokeObjectURL(source);
  });
</script>

{#snippet details()}
  <span class="symbol" style:--tint={kind.color}><kind.icon size={20} strokeWidth={1.75} /></span>
  <span class="meta">
    <bdi>{file.name}</bdi>
    <small>{suffix ?? '文件'} · {fileSize(file.size)}</small>
  </span>
{/snippet}

{#if image && !failed}
  <button
    type="button"
    class={['photo', { draft, single }]}
    title={file.name}
    aria-label={'查看图片 ' + file.name}
    aria-haspopup="dialog"
    onclick={({ currentTarget }) => (trigger = currentTarget)}
    draggable="false"
  >
    {#if url}<img src={url} alt="本地图片" draggable="false" onerror={() => (unreadable = file)} />{/if}
  </button>
{:else if audio && !failed}
  <div class={['audio', { unresolved }]} title={file.name} inert={unresolved}>
    {#if url}<audio
        controls
        preload="metadata"
        src={url}
        aria-label="语音消息"
        onerror={() => (unreadable = file)}
      ></audio>{/if}
  </div>
{:else}
  <div data-file-card class={['file aui-interaction', { draft, unresolved }]}>
    <button
      class="open"
      type="button"
      aria-haspopup="dialog"
      aria-label={'预览文件 ' + file.name}
      title={file.name}
      onclick={({ currentTarget }) => (trigger = currentTarget)}
    >
      {@render details()}
    </button>
    {#if !draft}
      <a href={url} download={file.name} aria-label={'下载 ' + file.name} title={'下载 ' + file.name}>
        <Download size={16} />
      </a>
    {/if}
  </div>
{/if}

{#if trigger}
  <AttachmentViewer initial={file} {files} {trigger} {paused} dismiss={() => (trigger = undefined)} />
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
  .photo {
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
  .file {
    text-decoration: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    height: 60px;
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
  .open {
    display: flex;
    align-items: center;
    flex: 1;
    min-width: 0;
    height: 100%;
    gap: 10px;
    text-align: left;
    font: inherit;
    border: 0;
    padding: 8px 0 8px 10px;
    border-radius: inherit;
    cursor: pointer;
    color: inherit;
    background: none;
    box-sizing: border-box;
  }
  .draft .open {
    padding-right: 16px;
  }
  .file a {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    flex: none;
    margin: 0 6px;
    border-radius: 50%;
    color: inherit;
    opacity: 0.7;
  }
  .file a:hover {
    background: #8882;
    opacity: 1;
  }
  .file:hover {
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
