<script lang="ts">
  import { onMount } from 'svelte';
  import Check from '@lucide/svelte/icons/check';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import X from '@lucide/svelte/icons/x';
  import { createMicrophone } from '../microphone.svelte.js';

  let {
    onSave,
    onStream,
    onActive
  }: {
    onSave: (audio: Blob) => void;
    onStream: (stream: MediaStream | null) => void;
    onActive: (active: boolean) => void;
  } = $props();

  const mic = createMicrophone();
  let recorder: MediaRecorder | undefined;
  let timer: number;
  let closed = false;
  let seconds = $state(0);
  let error = $state('');
  let finishing = $state(false);
  const time = $derived(
    String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
  );

  function release() {
    clearInterval(timer);
    if (recorder) {
      // Discard the final data and stop events when cancelling or leaving this chat.
      recorder.onstop = recorder.ondataavailable = recorder.onerror = null;
      if (recorder.state !== 'inactive') recorder.stop();
      recorder = undefined;
      onStream(null);
    }
    mic.stop();
  }

  function close() {
    closed = true;
    release();
  }

  function fail(reason: string) {
    release();
    error = reason;
  }

  async function start() {
    error = '';
    seconds = 0;
    finishing = false;
    if (typeof MediaRecorder === 'undefined') return fail('浏览器不支持录音');
    await mic.start();
    if (closed) return;
    if (!mic.stream) return fail('无法使用麦克风，请检查权限');

    try {
      const current = new MediaRecorder(mic.stream);
      recorder = current;
      const chunks: Blob[] = [];
      current.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      current.onerror = () => fail('录音失败，请重试');
      current.onstop = () => {
        if (!finishing) return fail('录音中断，请重试');
        if (!chunks.length) return fail('未录到声音，请重试');
        const audio = new Blob(chunks, { type: chunks[0].type || current.mimeType });
        close();
        onSave(audio);
        onActive(false);
      };
      current.start();
    } catch {
      return fail('无法开始录音，请重试');
    }
    onStream(mic.stream);
    const began = performance.now();
    timer = window.setInterval(() => {
      seconds = Math.floor((performance.now() - began) / 1000);
    }, 250);
  }

  function finish() {
    if (recorder?.state !== 'recording') return;
    finishing = true;
    recorder.stop();
  }

  function cancel() {
    close();
    onActive(false);
  }

  onMount(() => {
    void start();
    return close;
  });
</script>

<div class="recording">
  <button type="button" aria-label="取消录音" title="取消录音" onclick={cancel}><X size={19} /></button>
  <div class="status">
    {#if error}
      <span role="alert">{error}</span>
    {:else if finishing}
      <span role="status">正在保存录音</span>
    {:else if mic.status !== 'live'}
      <span role="status">正在请求麦克风权限</span>
    {:else}
      <span role="status"><i></i>本地录音中</span>
      <strong role="timer">{time}</strong>
    {/if}
  </div>
  {#if error}
    <button type="button" aria-label="重试录音" title="重试录音" onclick={start}>
      <RotateCcw size={18} />
    </button>
  {:else}
    <button
      type="button"
      class="done"
      aria-label="完成录音"
      title="完成录音"
      onclick={finish}
      disabled={mic.status !== 'live' || finishing}
    >
      <Check size={20} />
    </button>
  {/if}
</div>

<style>
  .recording {
    position: relative;
    z-index: 5;
    display: flex;
    justify-content: center;
    align-items: center;
    gap: clamp(8px, 3vw, 24px);
    width: 100%;
    height: 100px;
  }
  .status {
    width: 156px;
    text-align: center;
    font-size: 13px;
    color: var(--label);
  }
  i {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin: 0 6px 1px 0;
    background: #f46666;
    border-radius: 50%;
  }
  strong {
    display: block;
    font-variant-numeric: tabular-nums;
    font-size: 20px;
    font-weight: 530;
    color: var(--text);
  }
  button {
    display: grid;
    place-items: center;
    flex: none;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: var(--glass);
  }
  button:hover {
    background: var(--selected);
  }
  .done {
    background: var(--text);
    color: var(--bg);
  }
  .done:disabled {
    opacity: 0.4;
  }
</style>
