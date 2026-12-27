<script lang="ts">
  import { onMount } from 'svelte';
  import { usePreferences } from '../preferences.svelte.js';
  import { loadExample } from './examples.js';
  import type { Doc } from './registry.js';

  let {
    entry,
    Example,
    initial
  }: { entry: Doc; initial?: string; Example?: Awaited<ReturnType<typeof loadExample>> } = $props();
  const compact = $derived(!Example);
  const prefs = usePreferences();
  let host: HTMLDivElement;
  let visible = $state(false);
  let width = $state(0);
  let height = $state(0);
  const dark = $derived(entry.dark);
  const wide = $derived(entry.wide);
  const interactive = $derived(
    entry.group === 'input' ||
      entry.group === 'requests' ||
      entry.group === 'results' ||
      entry.group === 'tasks' ||
      entry.group === 'personal'
  );
  const naturalWidth = $derived(interactive ? 390 : wide ? 800 : entry.group === 'showcase' ? 520 : 330);
  // Liquid controls measure their own DOM positions. Leave their coordinate system intact.
  const scaled = $derived(compact && entry.group !== 'liquid');
  const scale = $derived(
    Math.min(1, (width - 32) / naturalWidth, (interactive ? 158 : 150) / Math.max(1, height))
  );
  // Release offscreen canvases, shaders and timers instead of keeping a whole gallery running.
  onMount(() => {
    if (!compact) return;
    const observer = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting), {
      rootMargin: '128px'
    });
    observer.observe(host);
    return () => observer.disconnect();
  });
</script>

<div
  bind:this={host}
  bind:clientWidth={width}
  class={['stage', { compact, dark, agent: interactive, wide }]}
  inert={compact}
  aria-hidden={compact ? true : undefined}
  data-preview={entry.name}
>
  <div
    class="frame"
    bind:offsetHeight={height}
    style:width={scaled ? naturalWidth + 'px' : undefined}
    style:transform={scaled ? 'scale(' + Math.max(0, scale) + ')' : undefined}
  >
    {#if Example}
      <Example {initial} paused={prefs.paused} />
    {:else if visible}
      {#await loadExample(entry.name) then Sample}
        <Sample paused={prefs.paused} />
      {:catch}
        <span>打开完整示例</span>
      {/await}
    {/if}
  </div>
</div>

<style>
  .stage {
    display: grid;
    place-items: center;
    isolation: isolate;
    overflow: hidden;
    min-width: 0;
    background: var(--card);
    padding: 48px 24px;
    min-height: 340px;
  }
  .stage.dark {
    background: #171717;
    color: #f5f5f5;
    color-scheme: dark;
  }
  .frame {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    min-width: 0;
    width: 100%;
    max-width: 560px;
    gap: 12px;
  }
  .wide .frame {
    max-width: 850px;
  }
  .agent .frame {
    align-items: stretch;
    max-width: 490px;
    container-type: inline-size;
    gap: 0;
  }
  [data-preview='AgentActivity'] .frame,
  [data-preview='TaskPlan'] .frame,
  [data-preview='ToolCall'] .frame {
    max-width: 268px;
  }
  [data-preview='XingLingAvatar'] .frame {
    max-width: 820px;
  }
  .compact[data-preview='XingLingAvatar'] :global(.parameters) {
    display: none;
  }
  .compact {
    height: 182px;
    min-height: 0;
    padding: 0;
    position: relative;
    border-radius: 0;
  }
  .compact .frame {
    position: absolute;
  }
  .compact .frame > :global(.sample) {
    min-height: 0;
  }
  .compact .frame > :global(.actions),
  .compact .frame > :global(label),
  .compact .frame > :global(output) {
    display: none;
  }
  .frame > :global(label) {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    color: var(--label);
    font-size: 14px;
  }
  .frame > :global(output) {
    font-size: 13px;
    overflow-wrap: anywhere;
    max-width: 100%;
  }
  .frame :global(select) {
    background: var(--tile);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 7px 12px;
  }
  .frame :global(input[type='range']) {
    accent-color: var(--text);
  }
  @media (max-width: 560px) {
    .stage:not(.compact) {
      padding: 34px 14px;
      min-height: 270px;
    }
  }
</style>
