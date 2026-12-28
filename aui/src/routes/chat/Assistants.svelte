<script lang="ts">
  import { XingLingAvatar, XingLingPicker, type XingLingTone, type XingLingMotif } from '#lib';
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
  import { usePreferences } from '../preferences.svelte.js';
  let {
    tone = $bindable(),
    motif = $bindable(),
    compact = false,
    editable = true
  }: { tone: XingLingTone; motif: XingLingMotif; compact?: boolean; editable?: boolean } = $props();
  const prefs = usePreferences();
  let picker = $state<HTMLDivElement>();
  let open = $state(false);
  let trigger = $state<HTMLButtonElement>();
  function position() {
    if (!trigger || !picker?.matches(':popover-open')) return;
    const { bottom } = trigger.getBoundingClientRect();
    picker.style.top = Math.max(8, Math.min(innerHeight - picker.offsetHeight - 8, bottom + 10)) + 'px';
    picker.style.visibility = '';
  }
  $effect(() => {
    if (!open || !picker) return;
    position();
    const observer = new ResizeObserver(position);
    observer.observe(picker);
    window.addEventListener('resize', position);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', position);
    };
  });
</script>

<div class={['portrait', { compact }]}>
  <XingLingAvatar {tone} {motif} size={compact ? 100 : 136} paused={prefs.paused} label="个人助手" />
  {#if editable}
    <button
      type="button"
      class="edit"
      title="自定义形象"
      aria-label="自定义形象"
      popovertarget="appearance-picker"
      bind:this={trigger}
    >
      <SlidersHorizontal size={15} />
    </button>
    <div
      id="appearance-picker"
      popover="auto"
      bind:this={picker}
      onbeforetoggle={(event) => {
        if (event.newState === 'open') event.currentTarget.style.visibility = 'hidden';
      }}
      ontoggle={() => (open = !!picker?.matches(':popover-open'))}
    >
      <div class="heading">
        星灵系列<a href="/bot-avatars?series=xingling" target="_blank" rel="noreferrer">更多参数 ↗</a>
      </div>
      {#if open}<XingLingPicker bind:tone bind:motif />{/if}
    </div>
  {/if}
</div>

<style>
  .portrait {
    position: relative;
    display: grid;
    place-items: center;
    width: 210px;
    height: 168px;
    flex: none;
  }
  .edit {
    position: absolute;
    right: 3px;
    bottom: 12px;
    width: 30px;
    height: 30px;
    border: 1px solid var(--line);
    color: var(--muted);
    background: var(--card);
    border-radius: 50%;
    display: grid;
    place-items: center;
  }
  .edit:hover,
  .edit:focus-visible {
    color: var(--text);
    background: var(--selected);
  }
  [popover] {
    position: fixed;
    inset: auto;
    margin: 0;
    left: 50%;
    translate: -50% 0;
    width: min(320px, calc(100% - 24px));
    padding: 18px;
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--text);
    border-radius: 20px;
    box-shadow: var(--shadow);
    max-height: calc(100dvh - 16px);
    overflow: auto;
  }
  .heading {
    margin: 2px 0 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 14px;
    font-weight: 550;
  }
  a {
    color: var(--muted);
    font-size: 12px;
    font-weight: 400;
  }
  @media (max-width: 580px), (max-height: 700px) {
    .portrait {
      height: 123px;
    }
    .portrait > :global(.xingling) {
      scale: 0.76;
    }
    .edit {
      right: 14px;
      bottom: 0;
    }
  }
  @media (max-height: 580px) {
    .portrait {
      height: 80px;
    }
    .portrait > :global(.xingling) {
      scale: 0.52;
      translate: 0 -27px;
    }
    .edit {
      right: 30px;
    }
  }
  .portrait.compact {
    height: 120px;
  }
  .compact .edit {
    right: 5px;
    bottom: 5px;
  }
  @media (max-width: 580px), (max-height: 700px) {
    .portrait.compact {
      height: 96px;
    }
    .compact .edit {
      right: 20px;
    }
  }
  @media (max-height: 580px) {
    .portrait.compact {
      height: 62px;
    }
    .compact > :global(.xingling) {
      translate: 0 -18px;
    }
    .compact .edit {
      right: 32px;
      bottom: 0;
    }
  }
</style>
