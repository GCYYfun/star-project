<script module lang="ts">
  import type { XingLingTone, XingLingMotif } from './XingLingAvatar.svelte';
  const labels = {
    ready: '语音对话',
    listening: '正在聆听',
    thinking: '正在思考',
    speaking: '正在回复',
    error: '语音不可用'
  };
  export type VoiceModeStatus = keyof typeof labels;
  export type VoiceModeProps = {
    status?: VoiceModeStatus;
    text?: string;
    reply?: string;
    message?: string;
    simulated?: boolean;
    tone?: XingLingTone;
    motif?: XingLingMotif;
    paused?: boolean;
    onListen?: () => void;
    onSample?: () => void;
    onInterrupt: () => void;
    onEnd: () => void;
  };
</script>

<script lang="ts">
  import XingLingAvatar from './XingLingAvatar.svelte';
  import SpeechActions from './internal/SpeechActions.svelte';
  let {
    status = 'ready',
    text = '',
    reply = '',
    message,
    simulated = false,
    tone,
    motif,
    paused,
    onListen,
    onSample,
    onInterrupt,
    onEnd
  }: VoiceModeProps = $props();
  const active = $derived(status !== 'ready' && status !== 'error');
</script>

<section data-voice-mode={status} aria-label="语音对话">
  <div class="portrait">
    <XingLingAvatar
      {tone}
      {motif}
      {paused}
      size={108}
      state={status === 'ready' || status === 'error' ? 'default' : status}
      label="语音助手"
    />
  </div>
  <strong role="status">{simulated ? '示例 · ' : ''}{labels[status]}</strong>
  <p>
    {reply || text || (active ? '我在听…' : message ? '' : '每次说完，我会单独回复。文字草稿会保留。')}
  </p>
  {#if message}<small>{message}</small>{/if}
  <SpeechActions center>
    <button type="button" onclick={onEnd}>结束对话</button>
    {#if active}
      <button type="button" class="primary" onclick={onInterrupt}>打断</button>
    {:else}
      {#if onSample}<button type="button" class={{ primary: !onListen }} onclick={onSample}>
          语音示例
        </button>{/if}
      {#if onListen}<button type="button" class="primary" onclick={onListen}>开始说话</button>{/if}
    {/if}
  </SpeechActions>
</section>

<style>
  section {
    text-align: center;
    font: inherit;
    color: inherit;
    min-width: 0;
    padding: 2px;
  }
  .portrait {
    display: grid;
    place-items: center;
    height: 136px;
  }
  strong {
    font-size: 17px;
    font-weight: 580;
  }
  p,
  small {
    display: block;
    line-height: 1.55;
    max-width: 38em;
    margin: 8px auto 18px;
    overflow-wrap: anywhere;
    max-height: 16dvh;
    overflow: auto;
  }
  p {
    font-size: 14px;
  }
  p:empty {
    display: none;
  }
  small {
    font-size: 13px;
    opacity: 0.78;
  }
</style>
