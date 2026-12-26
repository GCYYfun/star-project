<script module lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { OrbState } from './engines/thinking-orbs/types.js';
  import type { Theme } from './internal/environment.svelte.js';

  // This maps display states to existing artwork. Transitions belong to the host.
  const indicators = {
    thinking: 'solving',
    searching: 'searching',
    executing: 'working',
    streaming: 'composing',
    waiting: null,
    completed: null,
    failed: null,
    cancelled: null
  } as const satisfies Record<string, OrbState | null>;

  export type AgentPhase = keyof typeof indicators;
  export type AgentActivityProps = Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
    phase: AgentPhase;
    /** Short, localized status. Keep streamed output in children. */
    label: string;
    /** Measured fraction in [0, 1]. Omit for indeterminate work. */
    progress?: number;
    theme?: Theme;
    paused?: boolean;
    /** Host-owned controls, e.g. stop, confirm or retry. */
    actions?: Snippet<[AgentPhase]>;
    children?: Snippet<[AgentPhase]>;
  };
</script>

<script lang="ts">
  import ThinkingOrb from './ThinkingOrb.svelte';
  let {
    phase,
    label,
    progress,
    theme = 'auto',
    paused,
    actions,
    children,
    class: className,
    ...attrs
  }: AgentActivityProps = $props();

  const orb = $derived(indicators[phase]);
  const fraction = $derived(
    orb && typeof progress === 'number' && progress >= 0 && progress <= 1 ? progress : undefined
  );
</script>

<div {...attrs} class={['activity', className]} data-phase={phase}>
  <div class="row">
    <div class="signal">
      <span class="mark" aria-hidden="true">
        {#if orb}
          <ThinkingOrb state={orb} size={20} {paused} {theme} />
        {:else}
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <circle cx="10" cy="10" r="8" />
            {#if phase === 'completed'}
              <path d="m6.5 10 2.3 2.4 4.8-5" />
            {:else if phase === 'failed'}
              <path d="M10 6v4.5m0 3v.1" />
            {:else if phase === 'cancelled'}
              <path d="m7.4 7.4 5.2 5.2m0-5.2-5.2 5.2" />
            {:else}
              <path d="M8 7.3v5.4m4-5.4v5.4" />
            {/if}
          </svg>
        {/if}
      </span>
      <span role="status" aria-atomic="true">{label}</span>
      {#if fraction !== undefined}
        <span class="progress">
          <progress aria-label={label} max="1" value={fraction}></progress>
          <span aria-hidden="true">{Math.round(fraction * 100)}%</span>
        </span>
      {/if}
    </div>
    {#if actions}<div class="actions">{@render actions(phase)}</div>{/if}
  </div>
  {#if children}<div class="content">{@render children(phase)}</div>{/if}
</div>

<style>
  .activity {
    min-width: 0;
    overflow-wrap: anywhere;
    color: inherit;
  }
  .row,
  .signal,
  .actions,
  .progress {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }
  .row {
    justify-content: space-between;
    gap: 8px 16px;
  }
  .signal {
    flex: 1 1 6rem;
    font-size: 0.9375rem;
    font-weight: 500;
    line-height: 1.5;
  }
  .mark {
    display: grid;
    place-items: center;
    flex: none;
    width: 24px;
    height: 24px;
    pointer-events: none;
  }
  .actions {
    margin-inline-start: auto;
  }
  .progress {
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }
  progress {
    width: 72px;
    height: 5px;
    accent-color: currentColor;
  }
  .content {
    margin-block-start: 10px;
  }
</style>
