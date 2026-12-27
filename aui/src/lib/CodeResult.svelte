<script module lang="ts">
  export type CodeResultProps = {
    code: string;
    label?: string;
    wrap?: boolean;
    lineNumbers?: boolean;
    /** Render unified diff lines; original text is preserved for copying. */
    diff?: boolean;
  };
  function lineKind(text: string, index: number, lines: string[]) {
    if (text.startsWith('@@')) return 'hunk';
    if (
      (text.startsWith('--- ') && lines[index + 1]?.startsWith('+++ ')) ||
      (text.startsWith('+++ ') && lines[index - 1]?.startsWith('--- '))
    )
      return 'file';
    return text.startsWith('+') ? 'added' : text.startsWith('-') ? 'removed' : 'context';
  }
</script>

<script lang="ts">
  import './internal/interaction.css';
  import Check from '@lucide/svelte/icons/check';
  import Copy from '@lucide/svelte/icons/copy';
  import WrapText from '@lucide/svelte/icons/wrap-text';
  import { onDestroy } from 'svelte';

  let {
    code,
    label = '代码',
    wrap = $bindable(false),
    lineNumbers = false,
    diff = false
  }: CodeResultProps = $props();
  const lines = $derived(
    code.split('\n').map((text, index, all) => {
      const kind = diff ? lineKind(text, index, all) : undefined;
      const mark =
        kind === 'added' || kind === 'removed' || (kind === 'context' && text.startsWith(' '));
      return { kind, sign: mark ? text[0] : '', text: mark ? text.slice(1) : text };
    })
  );
  const added = $derived(lines.filter((line) => line.kind === 'added').length);
  const removed = $derived(lines.filter((line) => line.kind === 'removed').length);
  let feedback = $state<'copied' | 'error'>();
  let timeout: ReturnType<typeof setTimeout>;
  let revision = 0;
  async function copy() {
    const ticket = ++revision;
    const source = code;
    clearTimeout(timeout);
    const outcome = await (async () => {
      try {
        await navigator.clipboard.writeText(source);
        return 'copied' as const;
      } catch {
        return 'error' as const;
      }
    })();
    if (ticket !== revision || source !== code) return;
    feedback = outcome;
    timeout = setTimeout(() => (feedback = undefined), 1900);
  }
  onDestroy(() => {
    revision++;
    clearTimeout(timeout);
  });
</script>

<div class="aui-interaction" data-code-result data-diff={diff || undefined}>
  <div class="bar">
    <span class="name">{label}</span>
    {#if diff}
      <span class="changes" role="img" aria-label={'新增 ' + added + ' 行，删除 ' + removed + ' 行'}>
        <span class="added">+{added}</span>
        <span class="removed">−{removed}</span>
      </span>
    {/if}
    <button
      type="button"
      aria-label="自动换行"
      title="自动换行"
      aria-pressed={wrap}
      onclick={() => (wrap = !wrap)}
    >
      <WrapText size={16} />
    </button>
    <button
      type="button"
      aria-label={feedback === 'copied' ? '已复制' : diff ? '复制差异' : '复制代码片段'}
      title={diff ? '复制差异' : '复制代码片段'}
      onclick={copy}
    >
      {#if feedback === 'copied'}<Check size={16} />{:else}<Copy size={15} />{/if}
    </button>
  </div>
  <pre class={{ wrapped: wrap, lines: lineNumbers }}><code
      >{#each lines as line, i}<span data-line={i + 1} data-change={line.kind}
          >{#if line.sign}<i>{line.sign}</i>{/if}{line.text}{#if i < lines.length - 1}{'\n'}{/if}</span
        >{/each}</code
    ></pre>
  {#if feedback === 'error'}<p role="alert">无法访问剪贴板，请选中文字复制。</p>{/if}
</div>

<style>
  [data-code-result] {
    container-type: inline-size;
    font: inherit;
    font-size: 13px;
    min-width: 0;
    border-radius: 13px;
    overflow: hidden;
    background: color-mix(in srgb, Canvas 93%, #999);
    border: 1px solid color-mix(in srgb, currentColor 11%, transparent);
  }
  .bar,
  .changes,
  button {
    display: flex;
    align-items: center;
  }
  .bar {
    background: color-mix(in srgb, currentColor 4%, transparent);
    padding: 6px 9px 6px 14px;
    gap: 5px;
    line-height: 1.45;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    font-weight: 510;
  }
  .changes {
    gap: 6px;
    margin: 0 3px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .added,
  [data-change='added'] {
    color: var(--aui-success);
  }
  .removed,
  [data-change='removed'] {
    color: var(--aui-danger);
  }
  [data-change='added'] {
    background: color-mix(in srgb, currentColor 9%, transparent);
  }
  [data-change='removed'] {
    background: color-mix(in srgb, currentColor 9%, transparent);
  }
  [data-change='file'],
  [data-change='hunk'] {
    color: color-mix(in srgb, currentColor 67%, transparent);
  }
  button {
    flex: none;
    justify-content: center;
    cursor: pointer;
    border: none;
    background: none;
    color: inherit;
    width: 32px;
    height: 32px;
    padding: 0;
    border-radius: 8px;
  }
  button:hover,
  button[aria-pressed='true'] {
    background: color-mix(in srgb, currentColor 10%, transparent);
  }
  button:focus-visible {
    outline: 2px solid currentColor;
  }
  pre {
    overflow: auto;
    margin: 0;
    padding: 11px 0;
    text-align: left;
    tab-size: 2;
    white-space: pre;
  }
  code {
    display: block;
    width: max-content;
    min-width: 100%;
    font:
      13px/1.75 ui-monospace,
      Menlo,
      Consolas,
      monospace;
  }
  .wrapped code {
    width: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  code span {
    display: block;
    box-sizing: border-box;
    min-height: 1.75em;
    padding: 0 14px;
  }
  i {
    display: inline-block;
    font-style: normal;
    font-weight: 600;
    width: 2ch;
  }
  .wrapped [data-change='removed'],
  .wrapped [data-change='added'],
  .wrapped [data-change='context']:has(i) {
    padding-inline-start: calc(14px + 2ch);
    text-indent: -2ch;
  }
  .wrapped i {
    text-indent: 0;
  }
  .lines code span::before {
    content: attr(data-line);
    display: inline-block;
    min-width: 2ch;
    margin-right: 1.5ch;
    text-align: right;
    opacity: 0.62;
    user-select: none;
  }
  .wrapped {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  p {
    margin: 0;
    padding: 0 14px 12px;
  }
  @container (max-width:285px) {
    [data-diff] .bar {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      gap: 1px 4px;
      padding-inline: 10px 6px;
    }
    [data-diff] .name {
      font-size: 12px;
    }
    .changes {
      grid-area: 2/1;
      margin: 0;
    }
    [data-diff] button {
      grid-row: 1/3;
    }
    code {
      font-size: 12px;
    }
    code span {
      padding-inline: 10px;
    }
  }
  @media (pointer: coarse) {
    button {
      width: 40px;
      height: 40px;
    }
  }
</style>
