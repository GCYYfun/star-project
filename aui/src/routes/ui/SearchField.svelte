<script lang="ts">
  import Search from '@lucide/svelte/icons/search';
  import X from '@lucide/svelte/icons/x';
  let { value = $bindable(), label }: { value: string; label: string } = $props();
  let input: HTMLInputElement;
  function shortcut(event: KeyboardEvent) {
    if (
      event.key !== '/' ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.defaultPrevented
    )
      return;
    if (
      event.target instanceof Element &&
      event.target.closest('input,textarea,select,[contenteditable]')
    )
      return;
    event.preventDefault();
    input.focus();
  }
  function clear() {
    value = '';
    input.focus();
  }
</script>

<svelte:window onkeydown={shortcut} />
<div class="search">
  <Search size={16} />
  <input
    type="search"
    aria-label={label}
    placeholder={label}
    bind:this={input}
    bind:value
    onkeydown={(e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        clear();
      }
    }}
  />
  {#if value}
    <button type="button" aria-label="清空搜索" onclick={clear}><X size={15} /></button>
  {:else}
    <kbd aria-hidden="true">/</kbd>
  {/if}
</div>

<style>
  .search {
    display: flex;
    align-items: center;
    gap: 10px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--ui-radius);
    width: min(100%, 260px);
    padding-inline: 13px 10px;
    min-height: 40px;
    color: var(--muted);
  }
  .search:focus-within {
    border-color: var(--ui-highlight);
    outline: 2px solid color-mix(in srgb, var(--ui-highlight) 18%, transparent);
  }
  input {
    min-width: 0;
    flex: 1;
    color: var(--text);
    font-size: 14px;
    background: none;
    border: none;
    outline: none;
    padding: 0;
  }
  input::placeholder {
    color: var(--muted);
  }
  input::-webkit-search-cancel-button {
    display: none;
  }
  kbd,
  button {
    display: grid;
    place-items: center;
  }
  kbd {
    border: 1px solid var(--line);
    border-radius: 5px;
    width: 21px;
    height: 21px;
    font-size: 12px;
  }
  button {
    width: 32px;
    height: 36px;
    margin-inline: -5px;
  }
  button:hover {
    color: var(--text);
  }
  @media (max-width: 640px) {
    .search {
      width: 100%;
    }
    input {
      font-size: 16px;
    }
    kbd {
      display: none;
    }
  }
</style>
