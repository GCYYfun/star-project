<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { loadDemo, type DemoComponent } from './demos.js';
  import { defaults, type Family } from './catalog.js';
  import { usePreferences } from './preferences.svelte.js';

  let {
    item,
    initial: Initial,
    agent: Agent
  }: {
    item: Family;
    initial?: DemoComponent;
    agent?: typeof import('./AgentThumbnail.svelte').default;
  } = $props();
  const prefs = usePreferences();
  const settings = $derived(item.kind === 'agent' ? undefined : defaults(item.slug));
  let marker: HTMLSpanElement;
  let nearby = $state(untrack(() => !!Initial || (item.kind === 'agent' && !!Agent)));
  // Delay the lower rows' WebGL contexts until their cards approach the
  // viewport. The caption, link and fixed-size preview slot are always SSR.
  onMount(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        nearby = entry.isIntersecting;
      },
      { rootMargin: '180px' }
    );
    observer.observe(marker);
    return () => observer.disconnect();
  });
</script>

<span bind:this={marker} style="position:absolute;inset:0;pointer-events:none"></span>
{#if nearby}
  {#if item.kind === 'agent'}
    {#if Agent}
      <Agent slug={item.slug} paused={prefs.paused} />
    {:else}
      {#await import('./AgentThumbnail.svelte') then module}
        <module.default slug={item.slug} paused={prefs.paused} />
      {:catch}<span>预览加载失败</span>{/await}
    {/if}
  {:else if settings}
    {#if Initial}
      <Initial slug={item.slug} {settings} paused={prefs.paused} mini />
    {:else}
      {#await loadDemo(item.slug) then Demo}
        <Demo slug={item.slug} {settings} paused={prefs.paused} mini />
      {:catch}<span>预览加载失败</span>{/await}
    {/if}
  {/if}
{/if}
