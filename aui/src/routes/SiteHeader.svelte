<script lang="ts">
  import Pause from '@lucide/svelte/icons/pause';
  import Play from '@lucide/svelte/icons/play';
  import Sun from '@lucide/svelte/icons/sun';
  import Moon from '@lucide/svelte/icons/moon';
  import Library from '@lucide/svelte/icons/library';
  import BookOpen from '@lucide/svelte/icons/book-open';
  import LayoutGrid from '@lucide/svelte/icons/layout-grid';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import { page } from '$app/state';
  import { onMount, type Snippet } from 'svelte';
  import { usePreferences } from './preferences.svelte.js';

  let { children }: { children?: Snippet } = $props();
  const prefs = usePreferences();
  let interactive = $state(false);
  onMount(() => {
    interactive = true;
  });
  const guide = $derived(page.url.pathname === '/guide');
  const playback = $derived(prefs.paused ? '播放动效' : '暂停动效');
  const themeLabel = $derived(prefs.theme === 'dark' ? '切换到浅色' : '切换到深色');
</script>

<header class={{ chat: !!children }}>
  <div class="wrap bar">
    <a href="/" aria-label="AUI 组件库" class="brand">
      <svg width="32" height="27" viewBox="0 0 32 27" aria-hidden="true">
        <path fill="currentColor" d="M0 25 11.5 1h6L6 25Zm9 0L19 4l11.7 21h-7.3l-4.3-8.7-4 8.7Z" />
      </svg>
      AUI{#if children}<span>Chat</span>{/if}
    </a>
    {#if !children}<span class="framework">Svelte 5</span>{/if}
    <nav aria-label="主导航">
      {#if children}
        {@render children()}
      {:else}
        <a href="/chat" aria-label="AUI Chat"><MessageCircle size={17} /><span>Chat</span></a>
        <a
          href="/docs"
          aria-label="开发文档"
          title="开发文档"
          aria-current={page.url.pathname.startsWith('/docs') ? 'page' : undefined}
        >
          <Library size={17} /><span>开发文档</span>
        </a>
        {#if guide}<a href="/" aria-label="组件库"><LayoutGrid size={16} /><span>组件库</span></a>
        {:else}<a href="/guide" aria-label="使用指南">
            <BookOpen size={17} /><span>使用指南</span>
          </a>{/if}
      {/if}
      <i></i>
      <button
        type="button"
        disabled={!interactive}
        class="icon-btn"
        title={playback}
        aria-label={playback}
        onclick={() => (prefs.playback = !prefs.paused)}
      >
        {#if prefs.paused}<Play size={17} fill="currentColor" strokeWidth={1} />{:else}<Pause
            size={17}
            fill="currentColor"
            strokeWidth={1.5}
          />{/if}
      </button>
      <button
        type="button"
        disabled={!interactive}
        class="icon-btn"
        title={themeLabel}
        aria-label={themeLabel}
        onclick={() => (prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark')}
      >
        {#if prefs.theme === 'dark'}<Sun size={18} />{:else}<Moon size={17} />{/if}
      </button>
    </nav>
  </div>
</header>

<style>
  header {
    border-bottom: 1px solid var(--stroke);
  }
  .bar,
  nav,
  .brand,
  nav a {
    display: flex;
    align-items: center;
  }
  .bar {
    height: 72px;
  }
  .brand {
    gap: 9px;
    letter-spacing: -1.2px;
    font-weight: 685;
    font-size: 23px;
    color: var(--text);
  }
  .framework {
    font-size: 12px;
    letter-spacing: -0.15px;
    font-weight: 500;
    margin-left: 13px;
    border: 1px solid var(--line);
    background: var(--tile);
    border-radius: 7px;
    line-height: 22px;
    padding: 0 7px;
    color: var(--muted);
  }
  nav {
    gap: 4px;
    margin-left: auto;
  }
  nav a {
    gap: 8px;
    color: var(--muted);
    font-size: 14px;
    line-height: 36px;
    white-space: nowrap;
  }
  nav i {
    width: 1px;
    height: 18px;
    background: var(--line);
    margin: 0 9px 0 16px;
  }
  nav a[aria-current],
  nav a:hover {
    color: var(--text);
  }

  .chat {
    border: none;
  }
  .chat .bar {
    width: 100%;
    padding-inline: 32px;
  }
  .brand span {
    font-weight: 480;
    letter-spacing: -0.8px;
    margin-left: -2px;
  }
  nav a + a {
    margin-left: 18px;
  }
  @media (max-width: 580px) {
    .bar {
      height: 60px;
    }
    .brand {
      font-size: 21px;
      gap: 6px;
    }
    .brand svg {
      width: 28px;
    }
    .brand span {
      margin-left: 0;
    }
    nav {
      gap: 0;
    }
    nav a {
      min-height: 36px;
      padding: 0 9px;
    }
    nav a span {
      display: none;
    }
    nav i {
      margin: 0 5px;
    }
    .framework {
      font-size: 11px;
      margin-left: 10px;
    }

    .chat .bar {
      padding-inline: 16px;
    }
    nav a + a {
      margin-left: 0;
    }
  }
  @media (max-width: 420px) {
    .framework {
      display: none;
    }
    .chat .bar {
      padding-inline: 12px;
    }
  }
  @media (max-width: 360px) {
    .chat .brand span {
      display: none;
    }
  }
</style>
