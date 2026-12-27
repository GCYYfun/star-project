<script module lang="ts">
  export const thinkingLevels = { quick: '快速', standard: '标准', deep: '深入' } as const;
  export type ReasoningLevel = keyof typeof thinkingLevels;
  export type ThinkingLevelProps = { value?: ReasoningLevel; disabled?: boolean };
</script>

<script lang="ts">
  import './internal/interaction.css';
  import Check from '@lucide/svelte/icons/check';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  let { value = $bindable<ReasoningLevel>('standard'), disabled = false }: ThinkingLevelProps = $props();
  const levels = Object.keys(thinkingLevels) as ReasoningLevel[];
  const descriptions = {
    quick: '简短问答',
    standard: '日常任务',
    deep: '复杂分析'
  };
  const id = $props.id();
  let trigger: HTMLButtonElement;
  let menu: HTMLDivElement;
  let open = $state(false);

  function position() {
    const box = trigger.getBoundingClientRect();
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    menu.style.left = Math.max(8, Math.min(box.right - width, innerWidth - width - 8)) + 'px';
    const gap = 14;
    const below = innerHeight - box.bottom;
    const above = box.top >= height + gap + 8 || box.top > below;
    const y = above ? box.top - height - gap : box.bottom + gap;
    menu.style.top = Math.max(8, Math.min(y, innerHeight - height - 8)) + 'px';
    menu.style.visibility = '';
  }
  function focusChoice(n: number) {
    const items = menu.querySelectorAll('button');
    items[(n + items.length) % items.length].focus({ preventScroll: true });
  }
  function sync() {
    open = menu.matches(':popover-open');
    if (open) {
      position();
      focusChoice(levels.indexOf(value));
    }
  }
  function move(event: KeyboardEvent, index: number) {
    switch (event.key) {
      case 'ArrowUp':
        focusChoice(index - 1);
        break;
      case 'ArrowDown':
        focusChoice(index + 1);
        break;
      case 'Home':
        focusChoice(0);
        break;
      case 'End':
        focusChoice(levels.length - 1);
        break;
      case 'Escape':
        menu.hidePopover();
        trigger.focus();
        break;
      case 'Tab':
        menu.hidePopover();
        trigger.focus();
        return;
      default:
        return;
    }
    event.preventDefault();
  }
  function choose(level: ReasoningLevel) {
    if (!disabled) value = level;
    menu.hidePopover();
    trigger.focus();
  }
  $effect(() => {
    if (disabled && open) menu.hidePopover();
    if (!open) return;
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  });
</script>

<button
  class="trigger aui-interaction"
  type="button"
  data-thinking={value}
  bind:this={trigger}
  {disabled}
  popovertarget={id}
  aria-haspopup="menu"
  aria-expanded={open}
  aria-label={'思考程度，' + thinkingLevels[value]}
  title="思考程度"
  onkeydown={(e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      menu.showPopover();
    }
  }}
>
  {thinkingLevels[value]}
  <ChevronDown size={14} aria-hidden="true" />
</button>
<div
  class="aui-interaction"
  popover="auto"
  {id}
  bind:this={menu}
  role="menu"
  aria-label="思考程度"
  onbeforetoggle={(event) => {
    // The native toggle event can arrive after a paint at the top-layer origin.
    if (event.newState === 'open') menu.style.visibility = 'hidden';
  }}
  ontoggle={sync}
>
  <div class="caption">思考程度</div>
  {#each levels as level, i}
    <button
      type="button"
      role="menuitemradio"
      tabindex="-1"
      aria-checked={level === value}
      aria-label={thinkingLevels[level]}
      aria-describedby={id + '-' + level}
      onkeydown={(event) => move(event, i)}
      onclick={() => choose(level)}
    >
      {thinkingLevels[level]}
      <small id={id + '-' + level}>{descriptions[level]}</small>
      {#if value === level}
        <Check size={16} strokeWidth={2} aria-hidden="true" />
      {/if}
    </button>
  {/each}
</div>

<style>
  button {
    background: none;
    border: 0;
    color: inherit;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 8px;
    font: inherit;
    font-size: 14px;
    font-weight: 510;
    line-height: 1.5;
    white-space: nowrap;
  }
  .trigger {
    height: 34px;
    border-radius: 18px;
    color: color-mix(in srgb, currentColor 72%, transparent);
    padding: 0 8px;
    gap: 3px;
    transition: background-color 0.16s;
  }
  .trigger:focus-visible {
    outline: 2px solid var(--aui-ink);
    outline-offset: 2px;
  }
  .trigger :global(svg) {
    opacity: 0.75;
  }
  .trigger:not(:disabled):hover,
  .trigger[aria-expanded='true'],
  button[role]:hover,
  button[role]:focus-visible {
    background: color-mix(in srgb, currentColor 7%, transparent);
  }
  .trigger:disabled {
    cursor: default;
    opacity: 0.5;
  }
  [popover] {
    inset: auto;
    position: fixed;
    box-sizing: border-box;
    margin: 0;
    width: min(214px, calc(100vw - 16px));
    padding: 6px;
    max-height: calc(100dvh - 16px);
    overflow: auto;
    background: var(--surface, var(--aui-panel));
    color: inherit;
    border: 1px solid color-mix(in srgb, currentColor 10%, transparent);
    box-shadow:
      0 8px 30px #0002,
      0 2px 4px #0001;
    border-radius: 16px;
  }
  .caption {
    font: inherit;
    font-size: 12px;
    margin: 6px 10px;
    opacity: 0.7;
  }
  [role='menuitemradio'] {
    border-radius: 10px;
    padding: 9px 10px;
    width: 100%;
    text-align: left;
    gap: 10px;
  }
  [role='menuitemradio']:focus-visible {
    outline-offset: -2px;
  }
  small {
    flex: 1;
    font-size: 12px;
    opacity: 0.7;
    font-weight: 400;
  }
  @media (max-width: 390px) {
    .trigger {
      font-size: 13px;
      padding: 0 6px;
    }
  }
</style>
