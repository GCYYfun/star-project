<script lang="ts">
  import { page } from '$app/state';
  import SiteHeader from './SiteHeader.svelte';
  import Documentation from './ui/Documentation.svelte';
  import type { LayoutProps } from './$types';
  import { providePreferences, Preferences } from './preferences.svelte.js';
  import './base.css';

  let { children }: LayoutProps = $props();
  const prefs = providePreferences(new Preferences());
  const documents = $derived(page.route.id === '/guide' || page.route.id?.startsWith('/docs'));
</script>

<svelte:head>
  <meta
    name="description"
    content="AUI 的 Svelte 5 组件、API 和可运行示例，覆盖助手交互、任务执行、语音与动效。"
  />
  <meta name="theme-color" content={prefs.theme === 'dark' ? '#111111' : '#f8f8f8'} />
</svelte:head>

<div
  class={['shell', { documents, gallery: page.route.id === '/' }]}
  data-theme={prefs.theme}
  data-paused={prefs.paused}
>
  {#if page.route.id === '/chat'}
    {@render children()}
  {:else}
    <a class="skip" href="#content">跳转到正文</a>
    <SiteHeader />
    <main class="wrap" id="content">
      {#if documents}<Documentation>{@render children()}</Documentation>{:else}{@render children()}{/if}
    </main>
    <footer class="wrap">
      <span>AUI · Svelte 5</span>
      <a href="/guide#sources">来源与许可</a>
    </footer>
  {/if}
</div>

<style>
  .skip {
    position: fixed;
    inset: 8px auto auto 8px;
    padding: 9px 16px;
    border-radius: 8px;
    z-index: 50;
    background: var(--control);
    color: var(--text);
    transform: translateY(-180%);
  }
  .skip:focus {
    transform: none;
  }
  footer a:hover {
    color: var(--text);
  }
  footer {
    display: flex;
    align-items: center;
    margin-top: auto;
    justify-content: space-between;
    border-top: 1px solid var(--stroke);
    padding: 25px 0 38px;
    color: var(--muted);
    font-size: 13px;
  }
</style>
