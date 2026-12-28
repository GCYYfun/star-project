<script lang="ts">
  import PanelLeft from '@lucide/svelte/icons/panel-left';
  import SquarePen from '@lucide/svelte/icons/square-pen';
  import Settings from '@lucide/svelte/icons/settings';
  import Sun from '@lucide/svelte/icons/sun';
  import Moon from '@lucide/svelte/icons/moon';
  import Play from '@lucide/svelte/icons/play';
  import Pause from '@lucide/svelte/icons/pause';
  import Terminal from '@lucide/svelte/icons/terminal';
  import BookOpen from '@lucide/svelte/icons/book-open';
  import { usePreferences } from '../preferences.svelte.js';

  let {
    debug,
    changeMode,
    newChat
  }: {
    debug: boolean;
    changeMode: (debug: boolean) => void;
    newChat: () => void;
  } = $props();

  const prefs = usePreferences();
  const theme = $derived(prefs.theme === 'dark' ? '切换到浅色' : '切换到深色');
  const playback = $derived(prefs.paused ? '播放动效' : '暂停动效');
  let menu: HTMLDivElement;
  let settings: HTMLButtonElement;

  function choose(next: boolean) {
    menu.hidePopover();
    changeMode(next);
    settings.focus();
  }
</script>

<header>
  <button type="button" class="icon-btn" title="历史对话" aria-label="历史对话" popovertarget="history">
    <PanelLeft size={20} />
  </button>
  <div class="brand">
    <svg width="26" height="23" viewBox="0 0 32 27" aria-hidden="true">
      <path fill="currentColor" d="M0 25 11.5 1h6L6 25Zm9 0L19 4l11.7 21h-7.3l-4.3-8.7-4 8.7Z" />
    </svg>
    AUI <span>Chat</span>
  </div>
  {#if debug}
    <button
      class="debug"
      type="button"
      title="返回 Release"
      aria-label="返回 Release"
      onclick={() => choose(false)}
    >
      <Terminal size={14} />Debug
    </button>
  {/if}
  <div class="actions">
    {#if debug}
      <a href="/docs" class="icon-btn" title="开发文档" aria-label="开发文档"><BookOpen size={18} /></a>
      <button
        type="button"
        class="icon-btn"
        title={playback}
        aria-label={playback}
        onclick={() => (prefs.playback = !prefs.paused)}
      >
        {#if prefs.paused}<Play size={17} />{:else}<Pause size={17} />{/if}
      </button>
    {/if}
    <button type="button" class="new" title="新对话" aria-label="新对话" onclick={newChat}>
      <SquarePen size={17} /><span>新对话</span>
    </button>
    <button
      type="button"
      class="icon-btn"
      bind:this={settings}
      aria-label="对话设置"
      title="对话设置"
      popovertarget="chat-settings"
    >
      <Settings size={19} />
    </button>
  </div>
  <div popover="auto" id="chat-settings" aria-label="对话设置" bind:this={menu}>
    <button
      class="option"
      type="button"
      aria-label={theme}
      onclick={() => (prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark')}
    >
      {#if prefs.theme === 'dark'}<Sun size={17} />{:else}<Moon size={17} />{/if}
      {theme}
    </button>
    {#if !debug}
      <button
        class="option"
        type="button"
        aria-label={playback}
        onclick={() => (prefs.playback = !prefs.paused)}
      >
        {#if prefs.paused}<Play size={17} />{:else}<Pause size={17} />{/if}
        {playback}
      </button>
    {/if}
    <div class="modes">
      <span>界面模式</span>
      <div class="switch" role="group" aria-label="界面模式">
        <button type="button" aria-pressed={!debug} onclick={() => choose(false)}>Release</button>
        <button type="button" aria-pressed={debug} onclick={() => choose(true)}>Debug</button>
      </div>
    </div>
  </div>
</header>

<style>
  header,
  .actions,
  .option,
  .new,
  .brand,
  .debug {
    display: flex;
    align-items: center;
  }
  header {
    --inset: clamp(12px, 2.1vw, 32px);
    padding: 0 var(--inset);
    height: 72px;
    flex: none;
    gap: 14px;
  }
  header :global(svg) {
    stroke-width: 1.8;
  }
  .brand {
    font-weight: 650;
    letter-spacing: -0.7px;
    font-size: 20px;
    gap: 5px;
    white-space: nowrap;
  }
  .brand svg {
    margin-right: 3px;
  }
  .brand span {
    font-weight: 450;
  }
  .actions {
    margin-left: auto;
    gap: 6px;
  }
  .new,
  .debug {
    padding: 0 12px;
    height: 36px;
    border-radius: 10px;
    gap: 8px;
    font-size: 14px;
    color: var(--label);
  }
  .new {
    background: var(--glass);
  }
  .debug {
    font-size: 12px;
    height: 28px;
    padding: 0 8px;
    color: var(--ui-highlight);
    background: color-mix(in srgb, currentColor 9%, transparent);
    border-radius: 7px;
    font-weight: 520;
    gap: 5px;
  }
  .new:hover,
  .debug:hover,
  .option:hover,
  header:has(:popover-open) [popovertarget='chat-settings'] {
    background: var(--hover);
    color: var(--text);
  }
  #chat-settings {
    position: fixed;
    inset: 60px var(--inset) auto auto;
    margin: 0;
    width: min(242px, 100vw - 24px);
    max-height: calc(100dvh - 70px);
    overflow: auto;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--line);
    box-shadow: var(--shadow);
    border-radius: 16px;
    padding: 7px;
    font-size: 14px;
  }
  .option {
    padding: 10px;
    gap: 12px;
    width: 100%;
    border-radius: 9px;
  }
  .option :global(svg) {
    color: var(--label);
  }
  .modes {
    margin: 6px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
    font-size: 12px;
    color: var(--muted);
  }
  .switch {
    display: flex;
    background: var(--stage);
    margin-top: 9px;
    padding: 3px;
    border-radius: 10px;
  }
  .switch button {
    flex: 1;
    height: 32px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 510;
  }
  .switch button:hover {
    color: var(--text);
  }
  .switch [aria-pressed='true'] {
    background: light-dark(white, var(--selected));
    color: var(--text);
    box-shadow: 0 1px 4px #0001;
  }
  @media (max-width: 600px) {
    header {
      height: 60px;
      gap: 8px;
    }
    .brand {
      font-size: 18px;
    }
    .brand svg {
      width: 22px;
    }
    .actions {
      gap: 2px;
    }
    .new {
      width: 36px;
      padding: 0;
      justify-content: center;
      background: transparent;
    }
    .new span,
    header:has(.debug) .brand span {
      display: none;
    }
    #chat-settings {
      top: 52px;
    }
  }
  @media (max-width: 400px) {
    header:has(.debug) .brand {
      display: none;
    }
  }
  @media (max-height: 500px) {
    header {
      height: 52px;
    }
  }
</style>
