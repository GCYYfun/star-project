<script lang="ts">
  import { readDocument } from './attachment.js';

  let { file, fail }: { file: File; fail: () => void } = $props();
  // The viewer keys this component by file. Late reads cannot replace another preview.
  const content = $derived(
    readDocument(file).then(
      (result) => {
        if (!result) fail();
        return result;
      },
      () => {
        fail();
        return undefined;
      }
    )
  );

  function embed(node: HTMLObjectElement, blob: Blob) {
    const url = URL.createObjectURL(blob);
    node.data = url;
    return () => URL.revokeObjectURL(url);
  }
</script>

{#await content}
  <div role="status">正在读取文件…</div>
{:then doc}
  {#if doc?.kind === 'pdf' && doc.pdf}
    <object type="application/pdf" aria-label={file.name} {@attach (node) => embed(node, doc.pdf)}>
      浏览器无法显示此 PDF，请下载后查看。
    </object>
  {:else if doc}
    <div class={['paper aui-interaction', { compact: !!doc.rows || !file.size }]}>
      {#if doc.clipped}
        <div class="note">仅预览部分内容，下载后可查看完整文件。</div>
      {/if}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users must be able to scroll long documents.) -->
      <div class="scroll" role="region" aria-label={file.name} tabindex="0">
        {#if file.size === 0}
          <p class="empty">文件为空</p>
        {:else if doc.rows}
          <table aria-label={file.name}>
            <thead>
              <tr>
                {#each doc.rows[0] ?? [] as cell}<th scope="col">{cell}</th>{/each}
              </tr>
            </thead>
            <tbody>
              {#each doc.rows.slice(1) as row}
                <tr>
                  {#each row as cell}<td>{cell}</td>{/each}
                </tr>
              {/each}
            </tbody>
          </table>
        {:else if doc.blocks}
          <article>
            {#each doc.blocks as block}
              {#if block.kind === 'title'}<h2>{block.lines[0]}</h2>
              {:else if block.kind === 'heading'}<h3>{block.lines[0]}</h3>
              {:else if block.kind === 'list'}
                <ul>
                  {#each block.lines as item}<li>{item}</li>{/each}
                </ul>
              {:else if block.kind === 'code'}<pre>{block.lines.join('\n')}</pre>
              {:else}<p>{block.lines.join('\n')}</p>{/if}
            {/each}
          </article>
        {:else}
          <pre>{doc.text}</pre>
        {/if}
      </div>
    </div>
  {/if}
{/await}

<style>
  object,
  .paper {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    background: var(--aui-panel);
    color: var(--aui-ink);
    border: 1px solid #8883;
    border-radius: 16px;
    overflow: hidden;
    box-shadow: 0 12px 60px #0002;
    box-sizing: border-box;
  }
  .compact {
    height: fit-content;
    max-height: 100%;
  }
  .scroll {
    overflow: auto;
    overscroll-behavior: contain;
    min-height: 0;
    flex: auto;
  }
  .scroll:focus-visible {
    outline-offset: -3px;
  }
  .empty,
  .note {
    font-size: 13px;
    text-align: center;
    margin: 0;
    padding: 12px;
    background: #8881;
  }
  pre,
  article {
    padding: clamp(20px, 5vw, 52px);
    margin: 0;
    overflow-wrap: anywhere;
  }
  pre {
    white-space: pre-wrap;
    tab-size: 2;
    font:
      14px/1.75 ui-monospace,
      monospace;
  }
  article {
    margin: auto;
    max-width: 38em;
    font-size: 16px;
    line-height: 1.85;
  }
  article pre {
    padding: 16px;
    background: #8881;
    border-radius: 9px;
  }
  article p,
  ul {
    margin: 0 0 0.75em;
    white-space: pre-wrap;
  }
  article :is(h2, h3):not(:first-child) {
    margin-top: 1.4em;
  }
  h2,
  h3 {
    letter-spacing: -0.015em;
    line-height: 1.45;
    margin: 0 0 0.55em;
    color: inherit;
  }
  h2 {
    font-size: 1.7em;
  }
  h3 {
    font-size: 1.2em;
  }
  ul {
    padding-left: 1.25em;
    list-style: disc;
  }
  li::marker {
    color: var(--aui-active);
  }
  table {
    width: 100%;
    border-spacing: 0;
    text-align: left;
    font-size: 14px;
    line-height: 1.6;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    text-align: left;
    padding: 13px 20px;
    vertical-align: top;
    white-space: pre;
    border-bottom: 1px solid #8883;
  }
  th {
    position: sticky;
    top: 0;
    background: color-mix(in srgb, var(--aui-panel) 95%, var(--aui-ink));
    font-weight: 600;
  }
  tbody tr:hover {
    background: #8881;
  }
</style>
