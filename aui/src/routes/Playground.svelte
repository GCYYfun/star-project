<script lang="ts">
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import Mic from '@lucide/svelte/icons/mic';
  import MicOff from '@lucide/svelte/icons/mic-off';
  import { untrack } from 'svelte';
  import CodeBlock from './CodeBlock.svelte';
  import type { DemoComponent } from './demos.js';
  import { usePreferences } from './preferences.svelte.js';
  import Mark from './Mark.svelte';
  import { defaults, type Entry, type Settings } from './catalog.js';
  import { exampleFor, notes } from './examples.js';
  import { controls } from './controls.js';
  import { createMicrophone } from './microphone.svelte.js';

  let { entry, Demo }: { entry: Entry; Demo: DemoComponent } = $props();
  const prefs = usePreferences();
  const slug = $derived(entry.slug);
  const voice = $derived(slug === 'voice' || slug === 'voice-ring');
  let settings = $state(defaults(untrack(() => entry.slug)));
  // These examples compose translucent chrome, white shimmer or reflected
  // light over the original dark panel. Other variants follow the app theme.
  const darkExample = $derived(
    (slug === 'border-beam' && settings.beamScene !== 'input') ||
      (slug === 'thinking-orbs' && settings.orbLabel) ||
      (slug === 'bot-avatars' && settings.avatarScene !== 'single') ||
      (slug === 'liquid-metal' && settings.metal !== 'button')
  );
  let resetKey = $state(0);
  const mic = createMicrophone();
  const sections = $derived(controls(slug, settings));
  const code = $derived(exampleFor(slug, settings));
  function edit(key: keyof Settings, value: Settings[keyof Settings]) {
    settings = {
      ...settings,
      ...(entry.kind === 'model' && key !== 'showcase' ? { showcase: false } : {}),
      ...(slug === 'bot-avatars' && key !== 'avatarScene' ? { avatarScene: 'single' as const } : {}),
      ...(key === 'size'
        ? { duration: value === 'line' ? 3.1 : String(value).startsWith('pulse-') ? 2.3 : 1.96 }
        : {}),
      ...(key === 'wave'
        ? {
            palette:
              value === 'center' || (value === 'horizontal' && settings.waveScene === 'showcase')
                ? 'green'
                : value === 'diagonal'
                  ? 'mono'
                  : 'colorful'
          }
        : {}),
      ...(key === 'waveScene' && settings.wave === 'horizontal'
        ? { palette: value === 'showcase' ? 'green' : 'colorful' }
        : {}),
      ...(key === 'metal'
        ? { glow: value !== 'text', strength: value === 'circle' || value === 'composer' ? 0.81 : 0.9 }
        : {}),
      [key]: value
    };
  }
  function reset() {
    mic.stop();
    settings = defaults(slug);
    resetKey++;
  }
</script>

<div class="crumbs">
  <a href="/" aria-label="返回组件库"><ArrowLeft size={16} />返回组件库</a>
  <a href={'https://libraries.dev/' + entry.ref} rel="noreferrer" target="_blank">
    官网示例<ArrowUpRight size={15} />
  </a>
</div>
<div class="lead">
  <Mark {slug} />
  <div>
    <h1>{entry.name}</h1>
    <p>{entry.hint}</p>
  </div>
</div>

<div class="layout">
  <div class="demo">
    <div
      class={['stage', { showcase: entry.kind === 'model' && settings.showcase, darkExample }]}
      data-stage=""
    >
      {#key resetKey}<Demo {slug} {settings} stream={mic.stream} paused={prefs.paused} />{/key}
      {#if entry.kind === 'model'}<span class="sim">模拟输入</span>{/if}
    </div>
    {#if voice}
      <div class="sound">
        {#if mic.status === 'live'}
          <button class="small-btn" onclick={mic.stop}><MicOff size={15} />关闭麦克风</button>
          <span>正在使用本机音量，音频仅在浏览器中处理。</span>
        {:else if mic.status === 'waiting'}
          <button class="small-btn" onclick={mic.stop}>取消请求</button>
          <span>正在等待麦克风权限</span>
        {:else}
          <button
            class="small-btn"
            onclick={() => {
              prefs.playback = false;
              void mic.start();
            }}
          >
            <Mic size={15} />启用麦克风
          </button>
          {#if mic.status === 'failed'}
            <span role="alert">无法使用麦克风，已保留模拟音量。请检查浏览器权限。</span>
          {:else}<span>当前为模拟音量</span>{/if}
        {/if}
      </div>
      {#if slug === 'voice' && settings.voice === 'mobile'}<p class="note">
          屏幕上的文本为预设示例，显示节奏随音量变化。
        </p>{/if}
    {/if}
  </div>

  <aside data-controls="" aria-label="参数设置">
    <div class="head">
      <h2>参数设置</h2>
      <button aria-label="重置参数" onclick={reset}><RotateCcw size={14} />重置</button>
    </div>
    {#each sections as field (field.key)}
      {#if field.kind === 'choice'}
        <fieldset>
          <legend>{field.label}</legend>
          <div class="options" data-key={field.key}>
            {#each field.items as [value, label, tone]}
              <button
                aria-pressed={settings[field.key] === value &&
                  !(entry.kind === 'model' && settings.showcase && field.key !== 'showcase') &&
                  !(
                    slug === 'bot-avatars' &&
                    settings.avatarScene !== 'single' &&
                    field.key !== 'avatarScene'
                  )}
                title={label}
                onclick={() => edit(field.key, value)}
              >
                {#if tone}<i style:background={tone}></i>{/if}
                {label}
              </button>
            {/each}
          </div>
        </fieldset>
        {#if (field.key === 'showcase' && settings.showcase) || (field.key === 'avatarScene' && settings.avatarScene !== 'single')}
          <p class="note">
            {settings.avatarScene !== 'single'
              ? '调节下方参数会切换到单个头像。'
              : '调节下方参数会切换到手动模式。'}
          </p>
        {/if}
      {:else}
        <label>
          <span>{field.label}<b>{settings[field.key]}{field.unit ? ' ' + field.unit : ''}</b></span>
          <input
            type="range"
            min={field.min}
            max={field.max}
            step={field.step}
            value={settings[field.key]}
            disabled={field.key === 'level' && mic.status === 'live'}
            aria-label={field.label}
            style:--progress={((settings[field.key] - field.min) / (field.max - field.min)) * 100 + '%'}
            oninput={(e) => edit(field.key, e.currentTarget.valueAsNumber)}
          />
        </label>
      {/if}
    {/each}
  </aside>

  <div class="example">
    <h2>使用示例</h2>
    <p>{notes[slug]}</p>
    <CodeBlock {code} />
  </div>
</div>

<style>
  .crumbs,
  .crumbs a,
  .lead,
  .head,
  .head button,
  .sound,
  button,
  .options,
  label span {
    display: flex;
    align-items: center;
  }
  .crumbs,
  .head,
  label span {
    justify-content: space-between;
  }
  .crumbs {
    margin-top: -10px;
  }
  .crumbs a,
  .head button {
    font-size: 13px;
    color: var(--muted);
    gap: 7px;
    min-height: 32px;
  }
  .crumbs a:hover,
  .head button:hover {
    color: var(--text);
  }
  .lead {
    gap: 15px;
    margin: 23px 0 30px;
  }
  .lead h1 {
    font-size: 30px;
    letter-spacing: -1px;
  }
  .lead p,
  .example p {
    margin-top: 5px;
    color: var(--muted);
    font-size: 14px;
  }
  .lead :global(.mark) {
    width: 56px;
    height: 56px;
    border-radius: 16px;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(310px, 33%);
    gap: 30px;
    align-items: start;
  }
  .demo {
    min-width: 0;
  }
  .stage {
    display: flex;
    justify-content: center;
    align-items: center;
    position: relative;
    isolation: isolate;
    min-height: 402px;
    overflow: hidden;
    border-radius: 21px;
    border: 1px solid var(--line);
    background: var(--stage);
    box-shadow: inset 0 1px 0 #ffffff02;
  }
  .darkExample {
    color-scheme: dark;
    color: #eee;
    background: #111;
  }
  .showcase {
    background: #171717;
    min-height: 0;
  }
  .showcase .sim {
    pointer-events: none;
    color: #aaa;
    left: 14px;
    top: 10px;
    font-size: 11px;
  }
  .sim {
    position: absolute;
    top: 17px;
    left: 20px;
    font-size: 12px;
    color: var(--muted);
  }
  .sound {
    margin-top: 14px;
    gap: 14px;
    color: var(--muted);
    font-size: 13px;
  }
  .sound [role='alert'] {
    color: light-dark(#b32f22, #ffb281);
  }
  aside {
    grid-column: 2;
    grid-row: 1 / span 2;
    min-width: 0;
    padding: 19px 22px 24px;
    background: var(--card);
    border: 1px solid var(--stroke);
    border-radius: 20px;
  }
  .head {
    border-bottom: 1px solid var(--line);
    padding-bottom: 12px;
  }
  .note {
    margin-top: 10px;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.6;
  }
  .head h2 {
    font-size: 16px;
    font-weight: 560;
  }
  fieldset,
  label {
    min-width: 0;
    display: block;
    padding: 0;
    border: 0;
    margin: 21px 0 0;
  }
  legend,
  label > span {
    font-size: 13px;
    color: var(--muted);
    margin-bottom: 9px;
    padding: 0;
    font-weight: 495;
  }
  .options {
    gap: 7px;
    flex-wrap: wrap;
  }
  .options button {
    flex: 1 0 auto;
    justify-content: center;
    gap: 7px;
    background: var(--control);
    padding: 7px 10px;
    color: var(--muted);
    font-size: 13px;
    border: 1px solid var(--line);
    line-height: 20px;
    white-space: nowrap;
    border-radius: 9px;
  }
  .options[data-key='avatar'] {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .options[data-key='avatar'] button {
    font-size: 12px;
    padding-inline: 3px;
  }
  .options button[aria-pressed='true'] {
    background: var(--selected);
    color: var(--text);
    border-color: color-mix(in srgb, var(--subtle) 60%, var(--line));
  }
  .options button:hover {
    color: var(--text);
    background: var(--hover);
  }
  i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex: none;
  }
  b {
    font-size: 12px;
    color: var(--label);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  input[type='range'] {
    cursor: pointer;
    display: block;
    appearance: none;
    width: 100%;
    height: 20px;
    margin: 0;
    background: transparent;
  }
  input[type='range']::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 10px;
    background: linear-gradient(to right, var(--label) var(--progress), var(--line) var(--progress));
  }
  input[type='range']::-webkit-slider-thumb {
    appearance: none;
    margin-top: -5px;
    border-radius: 50%;
    width: 14px;
    height: 14px;
    background: var(--text);
    box-shadow: 0 1px 5px #0004;
  }
  input[type='range']::-moz-range-track {
    height: 4px;
    background: var(--line);
  }
  input[type='range']::-moz-range-progress {
    height: 4px;
    background: var(--label);
  }
  input[type='range']::-moz-range-thumb {
    border: 0;
    background: var(--text);
  }
  input:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .example {
    min-width: 0;
  }
  .example p {
    margin: 9px 0 18px;
    line-height: 1.8;
  }
  @media (max-width: 860px) {
    .layout {
      gap: 18px;
      grid-template-columns: minmax(0, 1fr) 295px;
    }
    aside {
      padding: 15px;
    }
  }
  @media (max-width: 740px) {
    .layout {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 20px;
    }
    .lead {
      margin: 17px 0 22px;
      gap: 12px;
    }
    .lead h1 {
      font-size: 24px;
    }
    .lead p {
      font-size: 13px;
    }
    .lead :global(.mark) {
      width: 48px;
      height: 48px;
      border-radius: 14px;
    }
    .stage:not(.showcase) {
      min-height: 328px;
    }
    aside {
      padding: 14px 17px 21px;
    }
    .sound {
      gap: 10px;
    }
    .example {
      padding-top: 6px;
    }
  }
</style>
