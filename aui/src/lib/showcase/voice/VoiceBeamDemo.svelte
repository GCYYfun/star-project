<script module lang="ts">
  import type { VoiceBeamProps } from '../../engines/voice-glow/types.js';
  export type VoiceBeamDemoProps = Pick<
    VoiceBeamProps,
    | 'type'
    | 'look'
    | 'colorVariant'
    | 'theme'
    | 'stream'
    | 'paused'
    | 'processing'
    | 'onLevel'
    | 'strength'
  > & {
    /** Scale the built-in demo voice from zero to one. */
    level?: number;
    /** Offset the demo voice in seconds to stagger two examples. */
    offset?: number;
  };
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import VoiceBeam from '../../VoiceBeam.svelte';
  import { appearance, suspended } from '../../internal/environment.svelte.js';
  import { clamp } from '../../internal/motion.svelte.js';
  import { demoLevel } from '../speech.js';
  import Actions from './Actions.svelte';
  import Words from './Words.svelte';
  import './voice.css';
  let {
    type = 'default',
    look = 'glow',
    colorVariant = 'colorful',
    theme = 'dark',
    stream = null,
    paused,
    processing = false,
    onLevel,
    strength,
    level = 1,
    offset = 0
  }: VoiceBeamDemoProps = $props();

  let root: HTMLDivElement;
  const mode = appearance(
    () => root,
    () => theme
  );
  const quiet = suspended(
    () => root,
    () => paused
  );
  let width = $state(371);
  let held = $state(false);
  let muted = $state(false);
  let agent = $state(true);
  let draft = $state('');
  let field = $state<HTMLInputElement>();
  const scale = $derived(
    type === 'mobile' ? 1.25 * 0.68 : type === 'pill' ? undefined : Math.min(1, (width || 371) / 371)
  );
  const sample = () => (muted ? 0 : clamp(level) * demoLevel(performance.now() / 1000 + offset));
  // The example transcript responds only to the driver's envelope. No
  // recording, speech recognition, or network request is involved.
  const words = 'Set a timer for ten minutes and remind me to water the plants'.split(' ');
  const prompt = ['How', 'can', 'I', 'help', 'you?'];
  let spoken = $state(0);
  let run = $state(0);
  let silentAt = 0,
    lastWord = 0,
    silent = true;
  function advance(volume: number) {
    onLevel?.(volume);
    if (quiet() || held || type !== 'mobile' || processing) return;
    const now = performance.now();
    if (volume < 0.05) {
      if (!silent) silentAt = now;
      silent = true;
      if (spoken && now - silentAt > 2500) spoken = 0;
    } else if (silent && volume > 0.2) {
      silent = false;
      if (now - silentAt > 1200) {
        run++;
        spoken = 0;
        if (volume > 0.22 && now - lastWord > 320) lastWord = now;
        return;
      }
    }
    if (volume > 0.22 && now - lastWord > 320 && spoken < words.length) {
      lastWord = now;
      spoken++;
    }
  }
  let seconds = $state(0);
  let elapsed = 0;
  const total = $derived(
    String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
  );
  $effect.pre(() => {
    void type;
    void stream;
    held = muted = false;
    spoken = run = seconds = elapsed = 0;
    silent = true;
    silentAt = performance.now();
    lastWord = 0;
  });
  $effect(() => {
    if (quiet() || held || processing || type !== 'pill') return;
    const base = elapsed;
    const start = performance.now();
    const id = setInterval(() => {
      elapsed = base + (performance.now() - start) / 1000;
      seconds = Math.floor(elapsed);
    }, 250);
    return () => clearInterval(id);
  });
  function toggle() {
    held = !held;
    muted = false;
    if (held) spoken = 0;
  }
</script>

<div
  class="aui-voice-sample"
  data-mode={mode()}
  data-type={type}
  data-still={quiet()}
  bind:this={root}
  bind:clientWidth={width}
>
  {#key type}
    <VoiceBeam
      {type}
      {look}
      {colorVariant}
      {scale}
      {strength}
      {processing}
      theme={mode()}
      class={type === 'mobile' ? 'mock-phone-host' : undefined}
      pixelMagnet={0}
      borderRadius={type === 'mobile' ? 66 * 0.68 : undefined}
      stream={muted ? null : stream}
      paused={quiet() || held}
      level={stream || muted ? 0 : quiet() ? level : sample}
      onLevel={(v) => untrack(() => advance(v))}
    >
      {#if type === 'default'}
        <form class="mock-vchat" aria-label="语音输入示例" onsubmit={(event) => event.preventDefault()}>
          <input
            class="mock-vchat-input"
            type="text"
            bind:this={field}
            bind:value={draft}
            placeholder={held ? 'Ask me anything..' : 'Listening...'}
            aria-label="消息"
            autocomplete="off"
            spellcheck={false}
          />
          {#if processing}<span class="busy">处理中</span>{/if}
          <div class="mock-vchat-row">
            <button
              type="button"
              class="mock-vchat-btn"
              aria-label="新建消息"
              onclick={() => {
                draft = '';
                field?.focus();
              }}
            >
              <span class="mk-ico mk-ico-plus"></span>
            </button>
            <div class="mock-vchat-actions">
              <button
                type="button"
                class="mock-vchat-btn mock-vchat-agent"
                aria-pressed={agent}
                onclick={() => (agent = !agent)}
              >
                {agent ? 'Agent' : 'Auto'}<span class="mk-ico mk-ico-chevron"></span>
              </button>
              <Actions bind:muted closed={held} paused={quiet()} {toggle} />
            </div>
          </div>
        </form>
      {:else if type === 'pill'}
        <div class="mock-pill" role="group" aria-label="语音计时">
          <span class="mock-pill-mic mk-ico mk-ico-mic"></span>
          <span class="mock-pill-time">{processing ? '处理中' : total}</span>
          <button
            type="button"
            class="mock-pill-stop"
            data-closed={held ? '' : undefined}
            aria-label={held ? '继续演示' : '暂停演示'}
            onclick={toggle}
          >
            {#if held}<svg
                width="14"
                height="14"
                viewBox="0 0 14 14"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M3 2L12 7L3 12Z" />
              </svg>{/if}
          </button>
        </div>
      {:else}
        <div class="mock-phone-scale">
          <div class="mock-phone-scale-inner">
            <div class="mock-phone" role="group" aria-label="移动端语音">
              {#if processing}<div class="mock-phone-text"><p class="mock-phone-prompt">处理中</p></div>
              {:else}
                <div class="mock-phone-text" data-hidden={spoken ? 'true' : undefined}>
                  {#key run}<Words words={prompt} prompt paused={quiet()} />{/key}
                </div>
                <div
                  class="mock-phone-text"
                  role="group"
                  aria-label="模拟文本"
                  data-hidden={spoken ? undefined : 'true'}
                >
                  <Words words={words.slice(0, spoken)} paused={quiet()} />
                </div>
              {/if}
              <div class="mock-phone-row">
                <div class="mock-phone-agent">
                  <button
                    class="aui-voice-control"
                    type="button"
                    aria-pressed={agent}
                    onclick={() => (agent = !agent)}
                  >
                    {agent ? 'Agent (auto)' : 'Agent'}<span class="mock-phone-chevron"></span>
                  </button>
                </div>
                <Actions mobile bind:muted closed={held} paused={quiet()} {toggle} />
              </div>
            </div>
          </div>
        </div>
      {/if}
    </VoiceBeam>
  {/key}
</div>
