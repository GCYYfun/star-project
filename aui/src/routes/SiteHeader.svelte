<script lang="ts">
  import Pause from '@lucide/svelte/icons/pause';
  import Play from '@lucide/svelte/icons/play';
  import Sun from '@lucide/svelte/icons/sun';
  import Moon from '@lucide/svelte/icons/moon';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import { page } from '$app/state';
  import { onMount, type Snippet } from 'svelte';
  import { usePreferences } from './preferences.svelte.js';
  import { version } from '../../package.json';

  let { children }: { children?: Snippet } = $props();
  const prefs = usePreferences();
  let interactive = $state(false);
  onMount(() => {
    interactive = true;
  });
  const playback = $derived(prefs.paused ? '播放动效' : '暂停动效');
  const themeLabel = $derived(prefs.theme === 'dark' ? '切换到浅色' : '切换到深色');
  const links = [
    { href: '/', label: '组件库' },
    { href: '/docs', label: '使用文档' },
    { href: '/guide', label: '使用指南' },
    { href: '/examples', label: '交互示例' }
  ];
  const active = $derived(
    page.route.id === '/guide' || page.route.id === '/docs/lifecycle'
      ? '/guide'
      : page.route.id === '/examples'
        ? '/examples'
        : page.route.id?.startsWith('/docs')
          ? '/docs'
          : '/'
  );
</script>

<header class={{ chat: !!children }}>
  <div class="wrap bar">
    <a href="/" aria-label="AUI 组件库" class="brand">
      <svg width="32" height="27" viewBox="0 0 32 27" aria-hidden="true">
        <path fill="currentColor" d="M0 25 11.5 1h6L6 25Zm9 0L19 4l11.7 21h-7.3l-4.3-8.7-4 8.7Z" />
      </svg>
      AUI{#if children}<span>Chat</span>{:else}<small>v{version}</small>{/if}
    </a>
    {#if !children}
      <nav aria-label="主导航">
        {#each links as link}
          <a href={link.href} aria-current={active === link.href ? 'location' : undefined}>
            {link.label}
          </a>
        {/each}
        <a href="/chat" aria-label="AUI Chat"><MessageCircle size={15} />Chat</a>
      </nav>
    {/if}
    <div class="tools" role="group" aria-label={children ? '对话与显示' : '显示设置'}>
      {#if children}{@render children()}<i></i>{/if}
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
    </div>
  </div>
</header>

<style>
  header {
    border-bottom: 1px solid var(--line);
  }
  .bar,
  nav,
  .brand,
  nav a,
  .tools {
    display: flex;
    align-items: center;
  }
  .bar {
    height: 72px;
  }
  .brand {
    gap: 9px;
    font-weight: 680;
    font-size: 23px;
    letter-spacing: -1px;
  }
  small {
    margin-left: 1px;
    font-size: 12px;
    font-weight: 480;
    color: var(--muted);
    letter-spacing: 0;
    font-variant-numeric: tabular-nums;
  }
  nav {
    gap: 30px;
    align-self: stretch;
    margin-left: clamp(42px, 9vw, 132px);
  }
  nav a {
    position: relative;
    height: 100%;
    gap: 7px;
    color: var(--muted);
    font-size: 14px;
    font-weight: 510;
    white-space: nowrap;
  }
  nav a[aria-current],
  nav a:hover {
    color: var(--text);
  }
  nav a[aria-current]::after {
    content: '';
    position: absolute;
    inset: auto 0 -1px;
    height: 2px;
    background: var(--text);
  }
  .tools {
    margin-left: auto;
    gap: 4px;
  }
  .tools i {
    width: 1px;
    height: 18px;
    background: var(--line);
    margin: 0 9px 0 16px;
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
  @media (max-width: 740px) {
    .bar {
      height: auto;
      min-height: 60px;
      flex-wrap: wrap;
    }
    .brand {
      height: 58px;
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
      order: 1;
      width: 100%;
      margin-left: 0;
      justify-content: space-between;
      height: 42px;
      gap: 8px;
    }
    nav a {
      font-size: 13px;
      gap: 4px;
    }
    .tools {
      gap: 0;
    }
    .tools i {
      margin: 0 5px;
    }
    .chat .bar {
      padding-inline: 16px;
      flex-wrap: nowrap;
    }
  }
  @media (max-width: 420px) {
    .chat .bar {
      padding-inline: 12px;
    }
  }
  @media (max-width: 360px) {
    nav a {
      font-size: 12px;
    }
    nav a :global(svg) {
      display: none;
    }
    .chat .brand span {
      display: none;
    }
  }
</style>
