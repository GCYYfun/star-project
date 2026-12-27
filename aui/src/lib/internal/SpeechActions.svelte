<script lang="ts">
  import './interaction.css';
  import type { Snippet } from 'svelte';
  let { center = false, children }: { center?: boolean; children: Snippet } = $props();
</script>

<div class={['aui-interaction', { center }]}>{@render children()}</div>

<style>
  div {
    display: flex;
    gap: 7px;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
  }
  .center {
    justify-content: center;
  }
  div :global(button) {
    cursor: pointer;
    font: inherit;
    font-size: 13px;
    line-height: 1.4;
    background: color-mix(in srgb, currentColor 6%, transparent);
    color: inherit;
    border: 0;
    border-radius: 30px;
    min-height: 36px;
    padding: 7px 13px;
    white-space: nowrap;
  }
  div :global(button.primary) {
    background: var(--aui-ink);
    color: Canvas;
  }
  div :global(button:hover) {
    opacity: 0.8;
  }
  div :global(button:disabled) {
    opacity: 0.45;
    cursor: default;
  }
  @media (max-width: 390px) {
    div {
      gap: 4px;
    }
    div :global(button) {
      padding-inline: 8px;
      font-size: 12px;
    }
  }
</style>
