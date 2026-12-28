<script lang="ts">
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Info from '@lucide/svelte/icons/info';
  import Waves from '@lucide/svelte/icons/waves';
  import { streamEffects, streamSpeeds, type StreamEffect } from '#lib';
  import type { PageData } from './$types';
  import type { Turn } from './conversation.js';

  let {
    data,
    debug,
    trace,
    hasFiles,
    streamEffect = $bindable(),
    streamSpeed = $bindable()
  }: {
    data: PageData;
    debug: boolean;
    trace: Turn['live'];
    hasFiles: boolean;
    streamEffect: StreamEffect;
    streamSpeed: number;
  } = $props();
  const model = $derived(data.liveModel);
  const effects: Record<StreamEffect, string> = {
    typewriter: '打字机',
    fade: '淡入',
    scale: '缩放',
    rise: '上浮',
    wave: '波浪'
  };
</script>

{#if model && !debug}
  <footer class="privacy">
    <button type="button" popovertarget="chat-data">
      刷新后清空本页对话 <Info size={13} />
    </button>
    <div id="chat-data" popover="auto">
      <h2>对话与隐私</h2>
      <p>发送时，模型会收到你的问题和当前对话最近 4 轮的文字，包括图表中的当前读数和选项。</p>
      <p>刷新会清空本页记录。请勿输入密码等敏感信息。</p>
    </div>
  </footer>
{:else}
  <footer class={{ diagnostics: !!model }}>
    {#if model}
      <span class="model">Star Model · {model} · {data.liveProvider} · SWP</span>
      {#if data.textFirst}<span title="先用同一模型生成简短正文，按需用所选思考程度续写">
          文字先行 · 每轮最多两次推理
        </span>{/if}
      {#if trace}
        <span class="trace">
          {trace.receipts} 条回执{#if trace.firstContentMs !== undefined}
            · 首段 {trace.firstContentMs} ms{/if}
        </span>
      {:else}
        <span>最近 4 轮对话与控件值 · 刷新清空</span>
      {/if}
    {:else}
      <span>{hasFiles ? '本地模拟上传，文件不离开浏览器' : '本地模拟回复，刷新即清空'}</span>
    {/if}
    <div class={{ controls: !!model }}>
      <label title="流式消息动效">
        <Waves size={14} aria-hidden="true" />
        {effects[streamEffect]}
        <ChevronDown size={13} aria-hidden="true" />
        <select aria-label="文字动效" bind:value={streamEffect}>
          {#each streamEffects as key}
            <option value={key}>{effects[key]}</option>
          {/each}
        </select>
      </label>
      <label title="文字速度">
        {streamSpeed}× <ChevronDown size={13} aria-hidden="true" />
        <select aria-label="文字速度" bind:value={streamSpeed}>
          {#each streamSpeeds as speed}<option value={speed}>{speed}×</option>{/each}
        </select>
      </label>
    </div>
  </footer>
{/if}

<style>
  footer {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    flex-wrap: wrap;
    color: light-dark(var(--muted), #888);
    text-align: center;
    font-size: 12px;
    padding: 9px 8px max(13px, env(safe-area-inset-bottom));
  }
  footer label {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    position: relative;
    padding: 5px 7px;
    border-radius: 8px;
    color: var(--label);
  }
  footer label:hover {
    background: var(--hover);
    color: var(--text);
  }
  footer label:focus-within {
    outline: 2px solid var(--text);
  }
  footer select {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }
  @media (max-width: 400px) {
    footer {
      gap: 3px;
      font-size: 11px;
    }
    footer label {
      gap: 3px;
    }
  }
  @media (prefers-contrast: more) {
    footer {
      color: var(--label);
    }
  }
  .privacy {
    flex: none;
    padding: 8px 10px max(12px, env(safe-area-inset-bottom));
  }
  .privacy button {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
  }
  .privacy button:hover {
    color: var(--text);
  }
  #chat-data {
    inset: auto 0 max(54px, env(safe-area-inset-bottom)) 0;
    margin: 0 auto;
    padding: 18px;
    width: min(344px, 100% - 32px);
    max-height: calc(100dvh - 80px);
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 16px;
    text-align: left;
    box-shadow: var(--shadow);
  }
  #chat-data h2 {
    font-size: 15px;
  }
  #chat-data p {
    margin-top: 9px;
    font-size: 13px;
    color: var(--label);
    line-height: 1.7;
  }
  .trace {
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 580px) {
    footer {
      gap: 3px;
      font-size: 11px;
    }
  }
  @media (max-height: 580px) {
    footer {
      padding-block: 6px;
    }
  }
  footer > div:not([popover]) {
    display: contents;
  }
  .diagnostics {
    margin-top: 10px;
    padding: 9px 16px max(10px, env(safe-area-inset-bottom));
    border-top: 1px solid var(--line);
    background: var(--card);
    color: var(--muted);
    gap: 8px 20px;
  }
  .diagnostics .model {
    color: var(--label);
    overflow-wrap: anywhere;
  }
  footer > div.controls {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .diagnostics label {
    background: var(--glass);
    padding: 6px 10px;
  }
  .diagnostics label:hover {
    background: var(--hover);
  }
  @media (max-width: 580px) {
    .diagnostics {
      gap: 6px 12px;
      padding-inline: 8px;
    }
    .diagnostics .model {
      flex-basis: 100%;
    }
    .diagnostics label {
      padding: 5px 7px;
    }
  }
  @media (max-height: 540px) {
    .diagnostics {
      padding-block: 5px;
      gap: 4px 10px;
      margin-top: 4px;
    }
    .diagnostics .model {
      flex-basis: auto;
    }
  }
</style>
