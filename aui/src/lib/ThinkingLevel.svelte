<script module lang="ts">
  export const thinkingLevels = { quick: '快速', standard: '标准', deep: '深入' } as const;
  export type ReasoningLevel = keyof typeof thinkingLevels;
  export type ThinkingLevelProps = { value?: ReasoningLevel; disabled?: boolean };
</script>

<script lang="ts">
  import './internal/interaction.css';
  let { value = $bindable<ReasoningLevel>('standard'), disabled = false }: ThinkingLevelProps = $props();
  const levels = Object.keys(thinkingLevels) as ReasoningLevel[];
  const descriptions = {
    quick: '简短问答，优先响应速度',
    standard: '日常任务，兼顾速度和细节',
    deep: '复杂问题，留出更多分析时间'
  };
  const id = $props.id();
  let trigger: HTMLButtonElement;
  let menu: HTMLDivElement;
  let open = $state(false);

  function position() {
    const box = trigger.getBoundingClientRect();
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    menu.style.left = Math.max(8, Math.min(box.left, innerWidth - width - 8)) + 'px';
    const below = innerHeight - box.bottom;
    const above = below < height + 16 && box.top > below;
    const y = above ? box.top - height - 8 : box.bottom + 8;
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

{#snippet gauge(level: ReasoningLevel)}
  <svg
    width="19"
    height="19"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-linecap="round"
    stroke-width="1.7"
    aria-hidden="true"
  >
    <path d="M4.65 18.1A9.5 9.5 0 1 1 19.35 18.1" opacity=".42" />
    <path
      d="M4.65 18.1A9.5 9.5 0 1 1 19.35 18.1"
      pathLength="100"
      stroke-dasharray={(level === 'quick' ? 28 : level === 'standard' ? 55 : 84) + ' 100'}
    />
    <path
      d={level === 'quick'
        ? 'M12 12 7.6 9.4'
        : level === 'standard'
          ? 'M12 12 13 6.6'
          : 'M12 12 17.3 10.9'}
    />
    <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
  </svg>
{/snippet}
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
  {@render gauge(value)}{thinkingLevels[value]}
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="m4 6 4 4 4-4" stroke="currentColor" stroke-linecap="round" stroke-width="1.6" />
  </svg>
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
      {@render gauge(level)}
      <span>{thinkingLevels[level]}<small id={id + '-' + level}>{descriptions[level]}</small></span>
      {#if value === level}
        <svg width="17" height="17" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="m3 9 4 4 8-8"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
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
    height: 38px;
    border-radius: 22px;
    padding: 0 10px;
    gap: 6px;
    transition: background-color 0.16s;
  }
  .trigger svg:last-child {
    opacity: 0.65;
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
  .trigger[data-thinking='deep'] svg:first-child {
    color: color-mix(in srgb, #4496ff 66%, CanvasText);
  }
  [popover] {
    inset: auto;
    position: fixed;
    box-sizing: border-box;
    margin: 0;
    width: min(264px, calc(100vw - 16px));
    padding: 6px;
    max-height: calc(100dvh - 16px);
    overflow: auto;
    background: var(--surface, var(--aui-panel));
    color: inherit;
    border: 1px solid color-mix(in srgb, currentColor 10%, transparent);
    box-shadow:
      0 8px 30px #0002,
      0 2px 4px #0001;
    border-radius: 18px;
  }
  .caption {
    font: inherit;
    font-size: 12px;
    margin: 7px 12px 5px;
    opacity: 0.7;
  }
  [role='menuitemradio'] {
    border-radius: 12px;
    padding: 10px;
    width: 100%;
    text-align: left;
    gap: 11px;
  }
  [role='menuitemradio'] span {
    flex: 1;
  }
  [role='menuitemradio']:focus-visible {
    outline-offset: -2px;
  }
  small {
    display: block;
    font-size: 12px;
    opacity: 0.7;
    font-weight: 400;
    margin-top: 2px;
  }
  @media (max-width: 390px) {
    .trigger {
      font-size: 13px;
      padding: 0 6px;
    }
  }
</style>
