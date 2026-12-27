<script module lang="ts">
  export type DictationStatus = 'ready' | 'listening' | 'review' | 'error';
  export type DictationProps = {
    status?: DictationStatus;
    text?: string;
    message?: string;
    simulated?: boolean;
    paused?: boolean;
    onListen?: () => void;
    onSample?: () => void;
    onFinish: () => void;
    onConfirm: (text: string) => void;
    onCancel: () => void;
  };
</script>

<script lang="ts">
  import './internal/interaction.css';
  import { stopped } from './internal/motion.svelte.js';
  import SpeechActions from './internal/SpeechActions.svelte';
  let {
    status = 'ready',
    text = '',
    message,
    simulated = false,
    paused,
    onListen,
    onSample,
    onFinish,
    onConfirm,
    onCancel
  }: DictationProps = $props();
  const active = $derived(status === 'listening');
</script>

<section class="aui-interaction" data-dictation={status} aria-label="听写">
  <header>
    <div class={['bars', { moving: active && !stopped(paused) }]} aria-hidden="true">
      {#each [7, 13, 17, 11, 20, 10, 6] as h, i}<i
          style:height={h + 'px'}
          style:animation-delay={i * -0.17 + 's'}
        ></i>{/each}
    </div>
    <strong role="status">
      {simulated ? '示例 · ' : ''}{active ? '正在听写' : status === 'review' ? '确认文字' : '听写'}
    </strong>
  </header>
  <p>{message || text || (active ? '请开始说话…' : '将说话内容转成文字，插入草稿后可以继续编辑。')}</p>
  <SpeechActions>
    <button type="button" onclick={onCancel}>取消听写</button>
    {#if active}
      <button type="button" class="primary" onclick={onFinish}>完成听写</button>
    {:else if status === 'review'}
      <button
        type="button"
        class="primary"
        disabled={!text.trim()}
        onclick={() => onConfirm(text.trim())}
      >
        插入草稿
      </button>
    {:else}
      {#if onSample}<button type="button" class={{ primary: !onListen }} onclick={onSample}>
          听写示例
        </button>{/if}
      {#if onListen}<button type="button" class="primary" onclick={onListen}>开始听写</button>{/if}
    {/if}
  </SpeechActions>
</section>

<style>
  section {
    font: inherit;
    color: inherit;
    padding: 4px;
    min-width: 0;
  }
  header,
  .bars {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  strong {
    font-size: 14px;
    font-weight: 580;
  }
  p {
    font-size: 15px;
    line-height: 1.65;
    margin: 12px 0 16px;
    overflow-wrap: anywhere;
    max-height: 22dvh;
    overflow: auto;
  }
  .bars {
    height: 22px;
    gap: 2px;
    color: var(--aui-active);
  }
  i {
    width: 2.5px;
    border-radius: 8px;
    background: currentColor;
  }
  .moving i {
    animation: sound 0.68s ease-in-out infinite alternate;
  }
  @keyframes sound {
    from {
      transform: scaleY(0.3);
    }
    to {
      transform: scaleY(1.15);
    }
  }
</style>
