<script lang="ts">
  import type { UIBars as Comparison } from '../protocol/wire.js';
  import { formatValue } from '../state/project.js';
  let { chart }: { chart: Comparison } = $props();
  const low = $derived(Math.min(0, ...chart.items.map((row) => row.value)));
  const high = $derived(Math.max(0, ...chart.items.map((row) => row.value)));
  const extent = $derived(high - low || 1);
  const origin = $derived((-low / extent) * 100);
</script>

<figure aria-label={chart.label}>
  <figcaption>{chart.label}</figcaption>
  <dl>
    {#each chart.items as row}
      <dt>{row.label}</dt>
      <dd>
        <span class="track" aria-hidden="true" style:--origin={origin + '%'}>
          <i
            data-answer-bar
            class={{ negative: row.value < 0 }}
            style:left={Math.min(origin, ((row.value - low) / extent) * 100) + '%'}
            style:width={(Math.abs(row.value) / extent) * 100 + '%'}
          ></i>
        </span>
        <span>{formatValue(row.value, chart.unit)}</span>
      </dd>
    {/each}
  </dl>
</figure>

<style>
  figure {
    margin: 0;
    container-type: inline-size;
  }
  figcaption {
    font-weight: 550;
    margin-bottom: 14px;
  }
  dl {
    margin: 0;
    display: grid;
    grid-template-columns: fit-content(30%) minmax(0, 1fr) fit-content(32%);
    gap: 10px 14px;
    font-size: 14px;
    align-items: center;
  }
  dd {
    margin: 0;
    display: contents;
  }
  dd span:last-child {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .track {
    position: relative;
    height: 12px;
    border-radius: 3px;
    background: color-mix(in srgb, currentColor 5%, transparent);
  }
  .track::before {
    position: absolute;
    content: '';
    width: 1px;
    left: var(--origin);
    inset-block: -3px;
    background: color-mix(in srgb, currentColor 34%, transparent);
  }
  i {
    position: absolute;
    display: block;
    inset-block: 0;
    border-radius: 3px;
    background: var(--interactive-ink);
    transform-origin: left;
  }
  i.negative {
    background: light-dark(#b65330, #ed957b);
    transform-origin: right;
  }
  @media (forced-colors: active) {
    i,
    .negative {
      background: Highlight;
      forced-color-adjust: none;
    }
  }
  @container (max-width:300px) {
    dl {
      font-size: 13px;
      gap: 10px 8px;
    }
  }
</style>
