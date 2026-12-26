<script module lang="ts">
  import type { OrbState, ThinkingOrbProps } from '../engines/thinking-orbs/types.js';
  export type ThinkingOrbLabelProps = Pick<
    ThinkingOrbProps,
    'state' | 'gravity' | 'dots' | 'dotSize' | 'color' | 'speed' | 'paused'
  > & {
    label?: string;
    compact?: boolean;
  };
  const labels: Record<OrbState, string | readonly string[]> = {
    solving: 'Solving….',
    composing: 'Thinking….',
    listening: ['Agent ', 'listening', '…'],
    working: ['Working', '….'],
    searching: ['Searching', '….'],
    connecting: ['Solving', '….'],
    weaving: ['Agent ', 'planning', '…'],
    breathing: ['Agent ', 'thinking', '…'],
    shaping: ['Agent ', 'shaping', '…']
  };
</script>

<script lang="ts">
  import ThinkingOrb from '../ThinkingOrb.svelte';
  import { stopped } from '../internal/motion.svelte.js';
  import Shimmer from './Shimmer.svelte';
  let { state = 'working', paused, compact, label, ...props }: ThinkingOrbLabelProps = $props();
  const small = $derived(compact ?? ['listening', 'weaving', 'breathing', 'shaping'].includes(state));
</script>

<span class={small ? 'ex-chip' : 'ex-pill'}>
  <ThinkingOrb
    {...props}
    {state}
    {paused}
    theme="dark"
    size={small ? 20 : 64}
    style={small ? '' : 'width:56px;height:56px'}
    aria-hidden="true"
  />
  <Shimmer text={label ?? labels[state]} paused={stopped(paused)} />
</span>

<style>
  .ex-chip,
  .ex-pill {
    box-sizing: border-box;
    font-family: Inter, var(--font-sans, sans-serif);
    white-space: nowrap;
  }
  .ex-pill {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    height: 74px;
    padding: 0 32px 0 9px;
    border-radius: 50px;
    background: rgba(29, 29, 29, 0.5);
    box-shadow: inset 0 0 0 1px rgba(44, 47, 54, 0.22);
    color: #ededed;
    font-size: 18px;
    line-height: 24px;
  }
  /* Same surface as the pill above. */
  .ex-chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 36px;
    padding: 0 14px 0 8px;
    border-radius: 50px;
    background: rgba(29, 29, 29, 0.5);
    box-shadow: inset 0 0 0 1px rgba(44, 47, 54, 0.22);
    color: #cfcfcf;
    font-size: 13px;
    line-height: 14px;
  }
</style>
