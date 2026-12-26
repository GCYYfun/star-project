<script lang="ts">
  import { onMount } from 'svelte';
  import { loadDemo, type DemoComponent } from './demos.js';
  import { defaults, type Slug } from './catalog.js';
  import { usePreferences } from './preferences.svelte.js';

  let { slug, initial: Initial }: { slug: Slug; initial?: DemoComponent } = $props();
  const prefs = usePreferences();
  const settings = $derived(defaults(slug));
  let marker: HTMLSpanElement;
  let nearby = $state(false);
  // Delay the lower rows' WebGL contexts until their cards approach the
  // viewport. The caption, link and fixed-size preview slot are always SSR.
  onMount(() => {
    if (Initial) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          nearby = true;
          observer.disconnect();
        }
      },
      { rootMargin: '180px' }
    );
    observer.observe(marker);
    return () => observer.disconnect();
  });
</script>

<span bind:this={marker} style="position:absolute;inset:0;pointer-events:none"></span>
{#if Initial}
  <Initial {slug} {settings} paused={prefs.paused} mini />
{:else if nearby}
  {#await loadDemo(slug) then Demo}
    <Demo {slug} {settings} paused={prefs.paused} mini />
  {:catch}
    <span>预览加载失败</span>
  {/await}
{/if}
