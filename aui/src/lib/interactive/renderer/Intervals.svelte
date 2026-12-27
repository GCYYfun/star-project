<script lang="ts">
  import type { UIItem } from '../protocol/wire.js';
  let {
    item,
    disabled,
    change
  }: {
    item: Extract<UIItem, { type: 'intervals' }>;
    disabled: boolean;
    change: (id: string, value: string) => void;
  } = $props();
  const group = $props.id();
  const start = $derived(Math.max(0, Math.floor(Math.min(...item.slots.map((s) => s.start)) / 60) - 1));
  const end = $derived(Math.min(24, Math.ceil(Math.max(...item.slots.map((s) => s.end)) / 60) + 1));
  const scale = $derived(100 / ((end - start) * 60));
</script>

<div role="group" aria-label={item.label} class="times">
  <div class="title">{item.label}</div>
  {#each item.slots as slot (slot.id)}
    {#snippet row()}
      <span class="caption">{slot.label}<span>{slot.time}</span></span>
      <span class="track" aria-hidden="true">
        <i
          style:left={(slot.start - start * 60) * scale + '%'}
          style:width={(slot.end - slot.start) * scale + '%'}
        ></i>
      </span>
    {/snippet}
    {#if item.id}
      <label class={{ selected: item.current === slot.id }}>
        <input
          type="radio"
          name={group}
          value={slot.id}
          checked={item.current === slot.id}
          {disabled}
          onchange={() => item.id && change(item.id, slot.id)}
        />
        <span class="slot">{@render row()}</span>
      </label>
    {:else}
      <div class="slot">{@render row()}</div>
    {/if}
  {/each}
  <div class="axis" aria-hidden="true"><span>{start}:00</span><span>{end}:00</span></div>
</div>

<style>
  .times {
    font-variant-numeric: tabular-nums;
  }
  .title {
    font-weight: 560;
    margin-bottom: 12px;
  }
  label {
    display: flex;
    align-items: center;
    gap: 12px;
    cursor: pointer;
  }
  label:has(input:disabled) {
    cursor: default;
  }
  input {
    width: 16px;
    height: 16px;
    margin: 0;
    flex: none;
    accent-color: var(--interactive-ink);
  }
  .slot {
    display: block;
    min-width: 0;
    flex: 1;
    padding-block: 8px;
  }
  .caption,
  .axis {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .caption span {
    font-size: 14px;
  }
  .track {
    display: block;
    height: 8px;
    background: color-mix(in srgb, currentColor 9%, transparent);
    border-radius: 8px;
    position: relative;
    margin-top: 7px;
  }
  i {
    position: absolute;
    inset-block: 0;
    min-width: 2px;
    max-width: 100%;
    background: var(--interactive-ink);
    border-radius: 8px;
  }
  label:not(.selected) i {
    background: var(--interactive-muted);
    opacity: 0.65;
  }
  .selected {
    color: var(--interactive-ink);
    font-weight: 600;
  }
  .axis {
    color: var(--interactive-muted);
    font-size: 12px;
  }
  label + .axis {
    margin-left: 28px;
  }
</style>
