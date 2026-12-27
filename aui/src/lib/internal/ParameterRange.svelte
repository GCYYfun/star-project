<script lang="ts">
  let {
    label,
    min,
    max,
    step,
    unit,
    value,
    disabled = false,
    select
  }: {
    label: string;
    min: number;
    max: number;
    step: number;
    unit: string;
    value: number;
    disabled?: boolean;
    select: (value: number) => void;
  } = $props();
</script>

<label>
  <span>{label}<b>{value}{unit ? ' ' + unit : ''}</b></span>
  <input
    type="range"
    {min}
    {max}
    {step}
    {value}
    {disabled}
    aria-label={label}
    style:--progress={((value - min) / (max - min)) * 100 + '%'}
    oninput={(e) => select(e.currentTarget.valueAsNumber)}
  />
</label>

<style>
  label > span {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  label {
    min-width: 0;
    display: block;
    padding: 0;
    border: 0;
    margin: var(--aui-control-gap, 21px) 0 0;
  }
  label > span {
    font-size: 13px;
    color: var(--muted, color-mix(in srgb, currentColor 75%, transparent));
    margin-bottom: 9px;
    padding: 0;
    font-weight: 495;
  }
  b {
    font-size: 12px;
    color: var(--label, currentColor);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  input[type='range'] {
    box-sizing: border-box;
    color: inherit;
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
    background: linear-gradient(
      to right,
      var(--label, currentColor) var(--progress),
      var(--line, color-mix(in srgb, currentColor 18%, transparent)) var(--progress)
    );
  }
  input[type='range']::-webkit-slider-thumb {
    appearance: none;
    margin-top: -5px;
    border-radius: 50%;
    width: 14px;
    height: 14px;
    background: var(--text, currentColor);
    box-shadow: 0 1px 5px #0004;
  }
  input[type='range']::-moz-range-track {
    height: 4px;
    background: var(--line, color-mix(in srgb, currentColor 18%, transparent));
  }
  input[type='range']::-moz-range-progress {
    height: 4px;
    background: var(--label, currentColor);
  }
  input[type='range']::-moz-range-thumb {
    border: 0;
    background: var(--text, currentColor);
  }
  input:disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
