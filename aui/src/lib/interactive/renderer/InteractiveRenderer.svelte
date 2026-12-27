<script module lang="ts">
  import type { Snippet } from 'svelte';
  import type { StreamingMessageProps } from '../../StreamingMessage.svelte';
  import type { UIInput, UIItem } from '../protocol/wire.js';
  import type { InteractiveRuntime } from '../runtime/index.js';

  export type InteractiveRendererProps = {
    runtime: InteractiveRuntime;
    paused?: boolean;
    textOptions?: Omit<StreamingMessageProps, 'text' | 'status' | 'paused'>;
    onInput?: (event: UIInput) => void;
    /** A host may replace one or more visual primitives and call the default snippet for the rest. */
    renderItem?: Snippet<[Readonly<UIItem>, Snippet]>;
  };
</script>

<script lang="ts">
  import StreamingMessage from '../../StreamingMessage.svelte';
  import { untrack } from 'svelte';
  import ProgramView from './ProgramView.svelte';
  import ImageView from './Image.svelte';
  import PlotView from './Plot.svelte';
  import BarsView from './Bars.svelte';
  import { stopped } from '../../internal/motion.svelte.js';
  import IntervalsView from './Intervals.svelte';
  import { formatValue } from '../state/project.js';

  let { runtime, paused, onInput, renderItem, textOptions }: InteractiveRendererProps = $props();
  const disabled = $derived($runtime.status === 'stopped' || $runtime.status === 'error');
  const last = $derived($runtime.items.length - 1);
  // The instance changes on replacement only. Hydration and returning to a
  // conversation start at the current snapshot, with no replay.
  const instance = $derived({ runtime, existing: runtime.snapshot.items.length });
  const still = $derived(stopped(paused) || disabled);
  const animations = new Set<Animation>();
  $effect(() => {
    if (still) for (const animation of animations) animation.cancel();
  });
  function enter(node: HTMLDivElement, index: number) {
    if (still || index < instance.existing || !node.animate) return;
    const active: Animation[] = [];
    function play(element: Element, frames: Keyframe[], duration: number, delay = 0) {
      const animation = element.animate(frames, {
        duration,
        delay,
        fill: 'backwards',
        easing: 'cubic-bezier(.2,.76,.25,1)'
      });
      animations.add(animation);
      active.push(animation);
      animation.onfinish = animation.oncancel = () => animations.delete(animation);
    }
    const prose = node.dataset.block === 'text';
    play(
      node,
      [
        { opacity: 0.2, transform: 'translateY(' + (prose ? 3 : 8) + 'px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ],
      prose ? 180 : 330
    );
    if (!renderItem)
      node.querySelectorAll('[data-answer-bar]').forEach((bar, i) => {
        play(bar, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], 410, Math.min(i * 26, 180));
      });
    const curve = !renderItem && node.querySelector('path.curve');
    if (curve)
      play(
        curve,
        [{ clipPath: 'inset(-10% 100% -10% -10%)' }, { clipPath: 'inset(-10% -10% -10% -10%)' }],
        480
      );
    return () => {
      for (const animation of active) animation.cancel();
    };
  }
  function change(id: string, value: string | number) {
    const event = runtime.input(id, value);
    if (event) onInput?.(event);
  }
</script>

<div class="interactive-renderer" data-aui-interactive={$runtime.status}>
  {#key instance}
    {#each $runtime.items as item, i (i)}
      {#snippet content()}
        {#if item.type === 'text'}
          <StreamingMessage
            effect="fade"
            {...textOptions}
            text={item.text}
            paused={still}
            status={last === i ? $runtime.status : 'complete'}
          />
        {:else if item.type === 'building'}
          <div class={{ building: true, still }} role="status">
            <strong>{item.label}</strong>
            <span>正在生成交互图…</span>
          </div>
        {:else if item.type === 'app'}
          <ProgramView
            {runtime}
            label={item.label}
            program={item}
            {disabled}
            {still}
            intro={i >= instance.existing}
          />
        {:else if item.type === 'slider'}
          <label class="slider">
            <span class="pair">{item.label}<strong>{formatValue(item.current, item.unit)}</strong></span>
            <input
              type="range"
              aria-label={item.label}
              aria-valuetext={formatValue(item.current, item.unit)}
              min={item.min}
              max={item.max}
              step={item.step}
              style:--position={(100 * (item.current - item.min)) / (item.max - item.min) + '%'}
              value={item.current}
              {disabled}
              oninput={(event) => change(item.id, event.currentTarget.valueAsNumber)}
            />
            <span class="ends" aria-hidden="true"><span>{item.min}</span><span>{item.max}</span></span>
          </label>
        {:else if item.type === 'metric'}
          <div class="pair result">{item.label}<output>{item.display}</output></div>
        {:else if item.type === 'plot'}
          <PlotView plot={item} />
        {:else if item.type === 'bars'}
          <BarsView chart={item} />
        {:else if item.type === 'image'}
          <ImageView src={item.src} alt={item.alt} />
        {:else if item.type === 'intervals'}
          <IntervalsView {item} {disabled} {change} />
        {:else if item.type === 'detail'}
          <div class="detail">
            <strong>{item.label}</strong>
            <div>{item.text}</div>
          </div>
        {:else if item.type === 'notice'}
          <span class="notice">{item.text}</span>
        {/if}
      {/snippet}
      <div
        {@attach (node) => untrack(() => enter(node, i))}
        data-block={item.type}
        class={{ panel: item.type !== 'text' && item.type !== 'image' && item.type !== 'notice' }}
      >
        {#if renderItem}
          {@render renderItem(item, content)}
        {:else}
          {@render content()}
        {/if}
      </div>
    {/each}
    {#if $runtime.items[last]?.type !== 'text' && $runtime.status !== 'complete'}
      <StreamingMessage {...textOptions} text="" status={$runtime.status} {paused} />
    {/if}
  {/key}
</div>

<style>
  .interactive-renderer {
    --interactive-panel: var(
      --aui-interactive-surface,
      color-mix(in srgb, currentColor 4%, transparent)
    );
    --interactive-muted: color-mix(in srgb, currentColor 72%, transparent);
    --interactive-ink: var(--aui-interactive-accent, light-dark(#076b68, #75dad0));
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
    gap: 0;
  }
  [data-block] {
    min-width: 0;
  }
  [data-block] + [data-block] {
    margin-top: 12px;
  }
  .panel {
    background: var(--interactive-panel);
    border-radius: 16px;
    padding: 14px 20px;
    font-size: 15px;
    line-height: 1.55;
    font-variant-numeric: tabular-nums;
  }
  .panel:has(+ .panel) {
    border-end-start-radius: 0;
    border-end-end-radius: 0;
  }
  .panel + .panel {
    margin-top: 0;
    padding-top: 2px;
    border-start-start-radius: 0;
    border-start-end-radius: 0;
  }
  .building {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
    padding-block: 4px 12px;
    overflow: hidden;
  }
  .building span {
    color: var(--interactive-muted);
    font-size: 14px;
  }
  .building:not(.still)::after {
    content: '';
    position: absolute;
    bottom: 0;
    width: 50%;
    height: 2px;
    background: linear-gradient(90deg, transparent, var(--interactive-ink), transparent);
    animation: sketch 1.65s ease-in-out infinite;
  }
  @keyframes sketch {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(200%);
    }
  }
  .slider {
    display: block;
  }
  .pair,
  .ends {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
  }
  strong {
    font-weight: 600;
  }
  .slider strong,
  output {
    color: var(--interactive-ink);
    font-size: 18px;
    font-weight: 600;
  }
  .ends {
    font-size: 12px;
    color: var(--interactive-muted);
  }
  input[type='range'] {
    display: block;
    margin: 0;
    accent-color: var(--interactive-ink);
    width: 100%;
    height: 28px;
    cursor: pointer;
  }
  @media (forced-colors: none) {
    input[type='range'] {
      appearance: none;
      background: linear-gradient(
          to right,
          var(--interactive-ink) var(--position),
          color-mix(in srgb, currentColor 14%, transparent) var(--position)
        )
        center / 100% 5px no-repeat;
      border: none;
      border-radius: 8px;
    }
    input::-webkit-slider-thumb {
      appearance: none;
      background: var(--interactive-ink);
      width: 16px;
      height: 16px;
      border-radius: 50%;
    }
    input::-moz-range-thumb {
      background: var(--interactive-ink);
      width: 16px;
      height: 16px;
      border: none;
      border-radius: 50%;
    }
    input:focus-visible {
      outline: 2px solid var(--interactive-ink);
      outline-offset: 1px;
    }
  }
  input:disabled {
    opacity: 0.65;
    cursor: default;
  }
  .detail,
  .panel + [data-block='metric'] .result {
    border-top: 1px solid color-mix(in srgb, currentColor 12%, transparent);
    padding-top: 12px;
  }
  .detail div {
    white-space: pre-wrap;
    line-height: 1.7;
    margin-top: 6px;
  }
  .notice {
    font-size: 14px;
    color: var(--interactive-muted);
  }
  @media (max-width: 520px) {
    .panel {
      padding: 14px;
    }
  }
</style>
