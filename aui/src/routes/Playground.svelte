<script lang="ts">
  import StageFrame from './ui/StageFrame.svelte';
  import Choices from '#lib/internal/Choices.svelte';
  import ParameterRange from '#lib/internal/ParameterRange.svelte';
  import Mic from '@lucide/svelte/icons/mic';
  import MicOff from '@lucide/svelte/icons/mic-off';
  import { XingLingPicker } from '#lib';
  import XingLingDesign from './XingLingDesign.svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { untrack } from 'svelte';
  import type { DemoComponent } from './demos.js';
  import { usePreferences } from './preferences.svelte.js';
  import { avatarSeriesLabels, defaults, type Entry, type Settings } from './catalog.js';
  import { exampleFor, notes } from './examples.js';
  import { controls } from './controls.js';
  import { createMicrophone } from './microphone.svelte.js';

  let { entry, Demo }: { entry: Entry; Demo: DemoComponent } = $props();
  const prefs = usePreferences();
  const slug = $derived(entry.slug);
  const voice = $derived(slug === 'voice' || slug === 'voice-ring');
  function initial() {
    const settings = defaults(slug);
    const url = page.shallow?.url ?? page.url;
    if (slug === 'bot-avatars' && url.searchParams.get('series') === 'xingling')
      settings.avatarSeries = 'xingling';
    return settings;
  }
  // Keep the entry state separate from the URL we update while previewing a series.
  const entrySettings = untrack(initial);
  let settings = $state({ ...entrySettings });
  const xingLing = $derived(slug === 'bot-avatars' && settings.avatarSeries === 'xingling');
  function switchSeries(series: Settings['avatarSeries']) {
    if (settings.avatarSeries === series) return;
    edit('avatarSeries', series);
    updateSeriesUrl(series);
  }
  function updateSeriesUrl(series: Settings['avatarSeries']) {
    const url = new URL((page.shallow?.url ?? page.url).href);
    if (series === 'classic') url.searchParams.delete('series');
    else url.searchParams.set('series', series);
    void goto(url, { shallow: true, replace: true });
  }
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
    if (settings.avatarSeries !== entrySettings.avatarSeries)
      updateSeriesUrl(entrySettings.avatarSeries);
    settings = { ...entrySettings };
    resetKey++;
  }
</script>

<StageFrame
  {entry}
  {code}
  note={xingLing
    ? '用 state 传入当前任务或语音阶段。切换状态时，星灵会保留配色、配饰和光点的位置。'
    : notes[slug]}
  {reset}
  {darkExample}
  pinPreview={xingLing}
  showcase={entry.kind === 'model' && settings.showcase}
>
  {#snippet preview()}
    {#key resetKey}<Demo {slug} {settings} stream={mic.stream} paused={prefs.paused} />{/key}
  {/snippet}
  {#snippet below()}
    {#if xingLing}
      <XingLingDesign motif={settings.motif} state={settings.xingLingState} />
    {:else if voice}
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
  {/snippet}
  {#snippet tools()}
    {#if slug === 'bot-avatars'}
      <div class="series" data-key="avatarSeries" role="group" aria-label="形象系列">
        <button
          aria-pressed={settings.avatarSeries === 'classic'}
          onclick={() => switchSeries('classic')}
        >
          {avatarSeriesLabels.classic}
        </button>
        <button
          aria-pressed={settings.avatarSeries === 'xingling'}
          onclick={() => switchSeries('xingling')}
        >
          {avatarSeriesLabels.xingling}
        </button>
      </div>
    {/if}
  {/snippet}
  {#snippet panel()}
    {#each sections as field (field.key)}
      {#if field.kind === 'choice'}
        <Choices
          title={field.label}
          field={field.key}
          items={field.items}
          value={(entry.kind === 'model' && settings.showcase && field.key !== 'showcase') ||
          (slug === 'bot-avatars' && settings.avatarScene !== 'single' && field.key !== 'avatarScene')
            ? undefined
            : settings[field.key]}
          select={(value) => edit(field.key, value)}
        />
        {#if (field.key === 'showcase' && settings.showcase) || (field.key === 'avatarScene' && settings.avatarScene !== 'single')}
          <p class="note">
            {settings.avatarScene !== 'single'
              ? '调节下方参数会切换到单个头像。'
              : '调节下方参数会切换到手动模式。'}
          </p>
        {/if}
      {:else}
        <ParameterRange
          label={field.label}
          min={field.min}
          max={field.max}
          step={field.step}
          unit={field.unit}
          value={settings[field.key]}
          disabled={field.key === 'level' && mic.status === 'live'}
          select={(value) => edit(field.key, value)}
        />
      {/if}
    {/each}
    {#if xingLing}
      <div class="parameters">
        <XingLingPicker
          detailed
          bind:tone={settings.tone}
          bind:motif={settings.motif}
          bind:state={settings.xingLingState}
          bind:speed={settings.speed}
          bind:size={settings.xingLingSize}
        />
      </div>
    {/if}
  {/snippet}
</StageFrame>

<style>
  .sound,
  .series button {
    display: flex;
    align-items: center;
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
  .series {
    display: flex;
    gap: 2px;
    background: var(--well);
    border-radius: 10px;
    padding: 3px;
  }
  .series button {
    padding: 0 9px;
    color: var(--muted);
    border-radius: 7px;
    min-height: 26px;
    white-space: nowrap;
    font-size: 12px;
  }
  .series button[aria-pressed='true'] {
    color: var(--text);
    background: var(--selected);
    box-shadow: 0 1px 3px #0001;
  }
  @media (max-width: 380px) {
    .series button {
      padding: 0 6px;
    }
  }
  .parameters {
    margin-top: 21px;
  }
  .note {
    margin-top: 10px;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.6;
  }
  @media (max-width: 740px) {
    .sound {
      gap: 10px;
    }
  }
</style>
