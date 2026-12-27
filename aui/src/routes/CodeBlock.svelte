<script lang="ts">
  import Copy from '@lucide/svelte/icons/copy';
  import Check from '@lucide/svelte/icons/check';
  import CodeXml from '@lucide/svelte/icons/code-xml';
  import { onDestroy } from 'svelte';

  let { code, title = 'Svelte' }: { code: string; title?: string } = $props();
  let block: HTMLElement;
  let status = $state<'idle' | 'copied' | 'selected'>('idle');
  let timeout: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    void code;
    status = 'idle';
    clearTimeout(timeout);
  });
  const parts = $derived(
    code.split(
      /("[^"\n]*"|'[^'\n]*'|<\/?[\w-]+|\b(?:import|from|let|true|false)\b|\$state|[\w-]+(?==)|\b[\d.]+\b)/g
    )
  );
  function color(str: string) {
    if (str[0] === '"' || str[0] === "'") return 'string';
    if (str.startsWith('<')) return 'tag';
    if (/^\d/.test(str)) return 'number';
    if (['import', 'from', 'let', '$state', 'true', 'false'].includes(str)) return 'key';
    return 'prop';
  }
  async function copy() {
    clearTimeout(timeout);
    try {
      await navigator.clipboard.writeText(code);
      status = 'copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(block);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      status = 'selected';
    }
    timeout = setTimeout(() => (status = 'idle'), 2500);
  }
  onDestroy(() => clearTimeout(timeout));
</script>

<div class="code-panel">
  <div class="head">
    <CodeXml size={17} />{title}
    <button aria-label="复制代码" onclick={copy}>
      {#if status === 'copied'}<Check size={14} />{:else}<Copy size={14} />{/if}
      <span aria-live="polite">
        {status === 'copied' ? '已复制' : status === 'selected' ? '已选中，请手动复制' : '复制代码'}
      </span>
    </button>
  </div>
  <pre><code bind:this={block}
      >{#each parts as part, i}<span class={i % 2 ? color(part) : undefined}>{part}</span>{/each}</code
    ></pre>
</div>

<style>
  .code-panel {
    border: 1px solid var(--line);
    border-radius: var(--panel-radius);
    overflow: hidden;
    background: var(--well);
  }
  .head,
  button {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    color: var(--muted);
  }
  .head {
    overflow-wrap: anywhere;
    padding: 8px 12px 8px 20px;
    background: var(--card);
    border-bottom: 1px solid var(--stroke);
    font-weight: 510;
    color: var(--label);
  }
  button {
    margin-left: auto;
    flex: none;
    line-height: 20px;
    gap: 6px;
    padding: 7px 9px;
    border-radius: 7px;
  }
  button:hover {
    color: var(--text);
    background: var(--hover);
  }
  pre {
    padding: 21px 22px 23px;
    max-width: 100%;
    overflow: auto;
    max-height: min(32rem, 65svh);
    tab-size: 2;
    white-space: pre;
    font-size: 13px;
    line-height: 1.8;
    color: var(--label);
  }
  .tag {
    color: light-dark(#194c8f, #9abdf3);
  }
  .number,
  .key {
    color: light-dark(#923780, #daa7f3);
  }
  .prop {
    color: light-dark(#94521c, #e1bf93);
  }
  .string {
    color: light-dark(#286344, #a4d5b4);
  }
  @media (max-width: 620px) {
    pre {
      font-size: 12px;
      padding: 16px;
    }
  }
</style>
