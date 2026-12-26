<script lang="ts">
  import { page } from '$app/state';
  import SiteHeader from './SiteHeader.svelte';
  import type { LayoutProps } from './$types';
  import { providePreferences, Preferences } from './preferences.svelte.js';
  import './base.css';

  let { children }: LayoutProps = $props();
  const prefs = providePreferences(new Preferences());
</script>

<svelte:head>
  <meta
    name="description"
    content="面向 Svelte 5 的交互动效组件库，预览边框、粒子球、语音、转场和金属材质并复制用法。"
  />
  <meta name="theme-color" content={prefs.theme === 'dark' ? '#111111' : '#f8f8f8'} />
</svelte:head>

<div class="shell" data-theme={prefs.theme} data-paused={prefs.paused}>
  {#if page.route.id === '/chat'}
    {@render children()}
  {:else}
    <SiteHeader />
    <main class="wrap">{@render children()}</main>

    <footer class="wrap">
      <span>AUI · Svelte 5</span>
      <a href="https://github.com/Jakubantalik/Libraries.dev" target="_blank" rel="noreferrer">
        Libraries.dev 源码 ↗
      </a>
    </footer>
  {/if}
</div>

<style>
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
  @media (max-width: 580px) {
    footer {
      font-size: 12px;
    }
  }
</style>
