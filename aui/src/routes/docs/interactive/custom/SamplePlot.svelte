<script lang="ts">
  import type { UIItem } from '#lib/interactive/protocol/index.js';

  type Plot = Extract<UIItem, { type: 'plot' }>;
  let { plot }: { plot: Plot } = $props();
  const x = (i: number) => 2 + (476 * i) / (plot.samples.length - 1);
  const y = (value: number) => (160 * (plot.range[1] - value)) / (plot.range[1] - plot.range[0]);
  const zero = $derived(Math.min(160, Math.max(0, y(0))));
</script>

<figure>
  <figcaption>{plot.label}</figcaption>
  <svg viewBox="0 0 480 160" role="img" aria-label={plot.label + '，采样图'} preserveAspectRatio="none">
    <line x1="0" x2="480" y1={zero} y2={zero} stroke="currentColor" opacity=".25" />
    {#each plot.samples as value, i}
      {#if value !== null}
        <line x1={x(i)} x2={x(i)} y1={zero} y2={y(value)} opacity=".44" />
        <circle cx={x(i)} cy={y(value)} r="1.6" />
      {/if}
    {/each}
  </svg>
  <div><span>{plot.domain[0]}</span><span>{plot.domain[1]}</span></div>
</figure>

<style>
  figure {
    margin: 0;
    container-type: inline-size;
  }
  figcaption {
    font-weight: 550;
  }
  svg {
    display: block;
    margin: 12px 0 8px;
    width: 100%;
    height: clamp(110px, 32cqi, 150px);
    color: var(--aui-interactive-accent, light-dark(#076b68, #75dad0));
    stroke: currentColor;
    fill: currentColor;
    overflow: visible;
  }
  div {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    line-height: 1.1;
  }
</style>
