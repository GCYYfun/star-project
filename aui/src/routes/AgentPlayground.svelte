<script lang="ts">
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { streamSpeeds } from '#lib';
  import { configuredExample, type Variant } from './agentOptions.js';
  import { usePreferences } from './preferences.svelte.js';
  import type { AgentEntry } from './catalog.js';
  import Choices from '#lib/internal/Choices.svelte';
  import RelatedLinks from './ui/RelatedLinks.svelte';
  import { interactiveGuides } from './docs/interactive/catalog.js';
  import StageFrame from './ui/StageFrame.svelte';
  let { entry, variants }: { entry: AgentEntry; variants: Variant[] } = $props();
  const prefs = usePreferences();
  const currentUrl = $derived(page.shallow?.url ?? page.url);
  const selected = $derived(
    variants.find((v) => v.doc.slug === currentUrl.searchParams.get('component')) ??
      variants.find((v) => v.doc.name === entry.featured) ??
      variants[0]
  );
  const choices = $derived(variants.map(({ doc }) => [doc.slug, doc.label] as const));
  const Example = $derived(selected.Example);
  const options = $derived(selected.options);
  const initial = $derived<string>(
    options.items.find(([v]) => v === currentUrl.searchParams.get('preset'))?.[0] ?? options.items[0][0]
  );
  const speed = $derived(
    streamSpeeds.find((value) => String(value) === currentUrl.searchParams.get('speed')) ?? 1
  );
  let replay = $state(0);
  const adjustable = $derived(
    selected.doc.name === 'StreamingMessage' || selected.doc.name === 'InteractiveLoading'
  );
  const sampleProps = $derived(adjustable ? { initial, rate: speed } : { initial });
  const code = $derived(configuredExample(selected.source, sampleProps));
  // These parameters only change the running example. Preserve focus and
  // the existing stream when updating the playback rate.
  function configure(component: string, preset?: string, rate?: number) {
    const url = new URL(currentUrl.href);
    url.searchParams.set('component', component);
    if (preset) url.searchParams.set('preset', preset);
    else url.searchParams.delete('preset');
    if (rate && rate !== 1) url.searchParams.set('speed', String(rate));
    else url.searchParams.delete('speed');
    void goto(url, { replace: true, shallow: true });
  }
  function select(component: string) {
    if (component !== selected.doc.slug) configure(component);
  }
  function reset() {
    configure(selected.doc.slug);
    replay++;
  }
</script>

<StageFrame {entry} {code} note={selected.doc.description} {reset}>
  {#snippet preview()}
    {#key selected.doc.name + initial + replay}
      <div class={['sample', { moving: !prefs.paused }]} data-variant={selected.doc.name}>
        <Example {...sampleProps} paused={prefs.paused} />
      </div>
    {/key}
  {/snippet}
  {#snippet below()}
    {#if selected.doc.name === 'InteractiveRenderer'}
      <RelatedLinks title="生成与扩展" links={interactiveGuides} />
    {/if}
  {/snippet}
  {#snippet panel()}
    <Choices title="交互方式" field="component" items={choices} value={selected.doc.slug} {select} />
    <Choices
      title={options.label}
      field="initial"
      items={options.items}
      value={initial}
      select={(v) => configure(selected.doc.slug, v, speed)}
    />
    {#if adjustable}
      <Choices
        title="播放速度"
        field="rate"
        items={streamSpeeds.map((v) => [v, v + '×'] as const)}
        value={speed}
        select={(v) => configure(selected.doc.slug, initial, v)}
      />
    {/if}
    <a
      class="reference"
      href={'/docs/' +
        selected.doc.slug +
        ((selected.doc.name === 'InteractiveRenderer' || selected.doc.name === 'InteractiveLoading') &&
        initial !== options.items[0][0]
          ? '?preset=' + initial
          : '')}
    >
      {selected.doc.name} <span>使用文档 ↗</span>
    </a>
  {/snippet}
</StageFrame>

<style>
  .sample {
    width: min(calc(100% - 48px), 490px);
    container-type: inline-size;
    margin: 28px 0;
    font-size: 15px;
    line-height: 1.65;
    overflow-wrap: anywhere;
  }
  .sample[data-variant='InteractiveLoading'] {
    text-align: center;
  }
  .sample[data-variant='AgentActivity'],
  .sample[data-variant='TaskPlan'],
  .sample[data-variant='ToolCall'] {
    max-width: 268px;
  }
  .moving {
    animation: appear 240ms cubic-bezier(0.18, 0.75, 0.26, 1);
  }
  @keyframes appear {
    from {
      opacity: 0;
      transform: translateY(5px);
    }
  }
  .reference {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 22px;
    padding-top: 17px;
    border-top: 1px solid var(--line);
    color: var(--label);
    font-size: 13px;
    gap: 8px;
    flex-wrap: wrap;
  }
  .reference span {
    color: var(--muted);
  }
  .reference:hover,
  .reference:hover span {
    color: var(--ui-highlight);
  }
  @media (max-width: 580px) {
    .sample {
      width: calc(100% - 24px);
      font-size: 14px;
    }
  }
</style>
