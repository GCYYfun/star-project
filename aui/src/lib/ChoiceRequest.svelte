<script module lang="ts">
  import type { TaskChoice } from './task.js';
  export type ChoiceRequestProps = {
    choice: TaskChoice;
    description?: string;
    disabled?: boolean;
    onChoose: (requestId: string, optionId: string) => void;
  };
</script>

<script lang="ts">
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  let { choice, description, disabled = false, onChoose }: ChoiceRequestProps = $props();
  const id = $props.id();
  let group: HTMLDivElement;
  function move(event: KeyboardEvent & { currentTarget: HTMLButtonElement }) {
    const keys = ['ArrowDown', 'ArrowUp', 'End', 'Home'];
    if (!keys.includes(event.key) || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey)
      return;
    const options = Array.from(group.querySelectorAll<HTMLButtonElement>('button:enabled'));
    const current = options.indexOf(event.currentTarget);
    if (current < 0) return;
    event.preventDefault();
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? options.length - 1
          : (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
    options[next].focus();
  }
</script>

<div
  bind:this={group}
  role="group"
  aria-labelledby={id}
  aria-describedby={description ? id + '-hint' : undefined}
  data-choice-request={choice.id}
>
  <strong {id}>{choice.title}</strong>
  {#if description}<p id={id + '-hint'}>{description}</p>{/if}
  {#each choice.options as option (option.id)}
    <button
      type="button"
      disabled={disabled || option.disabled}
      onkeydown={move}
      onclick={() => {
        if (!disabled && !option.disabled) onChoose(choice.id, option.id);
      }}
    >
      <span>
        {option.label}{#if option.detail}<small>{option.detail}</small>{/if}
      </span>
      {#if !disabled && !option.disabled}<ArrowRight size={16} />{/if}
    </button>
  {:else}<p>暂无可选项</p>{/each}
</div>

<style>
  div {
    min-width: 0;
    font: inherit;
    font-size: 14px;
    line-height: 1.55;
    overflow-wrap: anywhere;
  }
  strong {
    font-size: 16px;
    font-weight: 560;
  }
  p,
  small {
    color: color-mix(in srgb, currentColor 71%, transparent);
    font-size: 13px;
    font-weight: 400;
  }
  p {
    margin: 5px 0 0;
  }
  button {
    width: 100%;
    font: inherit;
    display: flex;
    gap: 14px;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
    text-align: left;
    color: inherit;
    background: none;
    border: none;
    border-radius: 10px;
    padding: 10px 12px;
    cursor: pointer;
    box-sizing: border-box;
  }
  button:first-of-type {
    margin-top: 12px;
  }
  button + button {
    margin-top: 2px;
  }
  span {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 3px 14px;
    font-variant-numeric: tabular-nums;
    font-weight: 540;
  }
  button :global(svg) {
    flex: none;
    opacity: 0.6;
  }
  button:not(:disabled) {
    background: color-mix(in srgb, currentColor 5%, transparent);
  }
  button:hover:not(:disabled),
  button:focus-visible {
    background: color-mix(in srgb, currentColor 10%, transparent);
  }
  button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 1px;
  }
  button:disabled {
    cursor: default;
    color: color-mix(in srgb, currentColor 65%, transparent);
  }
  button:disabled small {
    color: inherit;
  }
  @media (prefers-reduced-motion: no-preference) {
    button :global(svg) {
      transition: transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1);
    }
    button:is(:hover, :focus-visible) :global(svg) {
      transform: translateX(2px);
      opacity: 1;
    }
  }
</style>
