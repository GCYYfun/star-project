<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    Dictation,
    VoiceMode,
    type VoiceModeStatus,
    type XingLingTone,
    type XingLingMotif,
    type ReasoningLevel
  } from '#lib';
  import { preparationMs } from './conversation.js';
  import { usePreferences } from '../preferences.svelte.js';

  let {
    kind,
    tone,
    motif,
    reasoning,
    onInsert,
    onClose,
    onVoiceTurn
  }: {
    kind: 'dictation' | 'voice';
    tone: XingLingTone;
    motif: XingLingMotif;
    reasoning: ReasoningLevel;
    onInsert: (text: string) => void;
    onClose: () => void;
    onVoiceTurn: (spoken: string) => string;
  } = $props();
  const prefs = usePreferences();

  // Only accept the explicitly local subset of browser speech recognition.
  interface Recognizer {
    processLocally?: boolean;
    lang: string;
    interimResults: boolean;
    continuous: boolean;
    onresult: (event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
    onerror: (event: { error: string }) => void;
    onend: () => void;
    start: () => void;
    stop: () => void;
    abort: () => void;
  }
  type SpeechWindow = Window & {
    SpeechRecognition?: new () => Recognizer;
    webkitSpeechRecognition?: new () => Recognizer;
  };
  let recognition: Recognizer | undefined;
  let speaking: SpeechSynthesisUtterance | undefined;
  let timer: number | undefined;
  let status = $state<VoiceModeStatus>('ready');
  let text = $state('');
  let reply = $state('');
  let message = $state('');
  let simulated = $state(false);
  const sample = $derived(
    kind === 'dictation' ? '帮我安排下周的设计评审。' : '帮我的生活播客想三个名字。'
  );
  const unavailable = '本机语音识别不可用。可检查中文语言包，或试试示例。';

  function stop() {
    clearTimeout(timer);
    const prior = recognition;
    recognition = undefined;
    prior?.abort();
    if (speaking) {
      speaking = undefined;
      window.speechSynthesis.cancel();
    }
  }
  function reset() {
    stop();
    text = reply = message = '';
    simulated = false;
    status = 'ready';
  }
  onDestroy(stop);
  function close() {
    stop();
    onClose();
  }
  function fail(reason: string) {
    reset();
    status = 'error';
    message = reason;
  }
  function displayOnly() {
    speaking = undefined;
    if (!simulated) message = '当前无法使用本机中文朗读，已保留文字回复。';
    timer = window.setTimeout(() => (status = 'ready'), simulated ? 3200 : 1800);
  }
  function respond() {
    reply = onVoiceTurn(text);
    status = 'speaking';
    if (simulated || !window.speechSynthesis) return displayOnly();
    const voice = window.speechSynthesis
      .getVoices()
      .find((v) => v.localService && /^zh(-|$)/i.test(v.lang));
    if (!voice) return displayOnly();
    const utterance = new SpeechSynthesisUtterance(reply);
    speaking = utterance;
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.onend = () => {
      if (speaking === utterance) {
        speaking = undefined;
        status = 'ready';
      }
    };
    utterance.onerror = () => {
      if (speaking === utterance) displayOnly();
    };
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      displayOnly();
    }
  }
  function receive() {
    text = text.trim();
    if (!text) return fail('没有听清，请再说一次。');
    if (kind === 'dictation') status = 'ready';
    else {
      status = 'thinking';
      timer = window.setTimeout(respond, preparationMs[reasoning]);
    }
  }
  function listen() {
    reset();
    const browser = window as SpeechWindow;
    const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognition) return fail(unavailable);
    try {
      const current = new Recognition();
      if (!('processLocally' in current)) return fail(unavailable);
      current.processLocally = true;
      if (current.processLocally !== true) return fail(unavailable);
      current.lang = 'zh-CN';
      current.interimResults = true;
      current.continuous = false;
      current.onresult = (event) => {
        if (recognition === current)
          text = Array.from(event.results, (result) => result[0].transcript).join('');
      };
      current.onend = () => {
        if (recognition !== current) return;
        recognition = undefined;
        receive();
      };
      current.onerror = (event) => {
        if (recognition === current)
          fail(
            event.error === 'not-allowed'
              ? '没有麦克风权限。可在浏览器中允许访问，或试试示例。'
              : event.error === 'no-speech'
                ? '没有听清，请再说一次。'
                : unavailable
          );
      };
      recognition = current;
      status = 'listening';
      current.start();
    } catch {
      fail(unavailable);
    }
  }
  function startSample() {
    reset();
    simulated = true;
    status = 'listening';
    let at = 0;
    function next() {
      text = sample.slice(0, ++at);
      if (at === sample.length) receive();
      else timer = window.setTimeout(next, 90);
    }
    next();
  }
  function finish() {
    if (simulated) {
      clearTimeout(timer);
      text = sample;
      receive();
    } else recognition?.stop();
  }
</script>

{#if kind === 'dictation'}
  <Dictation
    status={status === 'ready' && text
      ? 'review'
      : status === 'error'
        ? 'error'
        : status === 'listening'
          ? 'listening'
          : 'ready'}
    {text}
    {simulated}
    paused={prefs.paused}
    message={message || (!text && status === 'ready' ? '用本机语音识别转为文字，确认后插入草稿。' : '')}
    onListen={listen}
    onSample={startSample}
    onFinish={finish}
    onCancel={close}
    onConfirm={(value) => {
      onInsert(value);
      close();
    }}
  />
{:else}
  <VoiceMode
    {status}
    {text}
    {reply}
    {tone}
    {motif}
    {simulated}
    paused={prefs.paused}
    message={message ||
      (status === 'ready' && !reply ? '使用本机识别和朗读。每次说完我都会回复，你可以随时打断。' : '')}
    onListen={listen}
    onSample={startSample}
    onInterrupt={reset}
    onEnd={close}
  />
{/if}
