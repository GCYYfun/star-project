<script lang="ts">
  import type { UIItem } from '../protocol/wire.js';
  import { describe, formatValue } from '../state/project.js';

  let { plot }: { plot: Extract<UIItem, { type: 'plot' }> } = $props();
  const zero = $derived((160 * plot.range[1]) / (plot.range[1] - plot.range[0]));
  const path = $derived.by(() => {
    const {
      samples,
      range: [min, max]
    } = plot;
    let d = '';
    let move = true;
    for (const [i, y] of samples.entries()) {
      if (y === null) {
        move = true;
        continue;
      }
      const x = ((480 * i) / (samples.length - 1)).toFixed(2);
      const height = ((160 * (max - y)) / (max - min)).toFixed(2);
      d += (move ? 'M' : 'L') + x + ' ' + height;
      move = false;
    }
    return d;
  });
</script>

<figure aria-label={describe(plot)}>
  <figcaption>{plot.label}</figcaption>
  {#if path}
    <div class="chart" aria-hidden="true">
      <div class="vertical">
        {#each [plot.range[1], (plot.range[0] + plot.range[1]) / 2, plot.range[0]] as y}
          <span>{formatValue(y)}</span>
        {/each}
      </div>
      <svg viewBox="0 0 480 160" preserveAspectRatio="none">
        <path
          class="grid"
          d="M0 0H480M0 40H480M0 80H480M0 120H480M0 160H480M0 0V160M120 0V160M240 0V160M360 0V160M480 0V160"
        />
        {#if plot.range[0] < 0 && plot.range[1] > 0}
          <path class="zero" d={'M0 ' + zero + 'H480'} />
        {/if}
        <path class="curve" d={path} />
      </svg>
      <div class="horizontal">
        {#each [0, 0.25, 0.5, 0.75, 1] as t}
          <span>{formatValue(plot.domain[0] + (plot.domain[1] - plot.domain[0]) * t)}</span>
        {/each}
      </div>
    </div>
  {:else}
    <div class="empty">当前范围内没有可显示的采样点</div>
  {/if}
</figure>

<style>
  figure {
    margin: 0;
    container-type: inline-size;
  }
  figcaption {
    font-weight: 550;
    margin-bottom: 12px;
  }
  .chart {
    display: grid;
    grid-template-columns: fit-content(18%) minmax(0, 1fr);
    gap: 8px 12px;
    font-size: 12px;
    color: var(--interactive-muted);
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
    padding-right: 8px;
  }
  svg {
    width: 100%;
    height: clamp(110px, 32cqi, 150px);
    overflow: visible;
  }
  path {
    fill: none;
    vector-effect: non-scaling-stroke;
  }
  .grid,
  .zero {
    stroke: currentColor;
    opacity: 0.19;
  }
  .zero {
    opacity: 0.6;
  }
  .curve {
    stroke: var(--interactive-ink);
    stroke-linejoin: round;
    stroke-linecap: round;
    stroke-width: 2.5;
  }
  .vertical,
  .horizontal {
    display: flex;
    justify-content: space-between;
  }
  .vertical {
    flex-direction: column;
    text-align: right;
    margin-block: -6px;
  }
  .horizontal {
    grid-column: 2;
  }
  .horizontal span {
    max-width: 19%;
    text-align: center;
  }
  .horizontal span:first-child {
    text-align: left;
  }
  .horizontal span:last-child {
    text-align: right;
  }
  .empty {
    color: var(--interactive-muted);
  }
  @container (max-width:300px) {
    .horizontal span:nth-child(even) {
      display: none;
    }
    .horizontal span {
      max-width: 30%;
    }
  }
</style>
