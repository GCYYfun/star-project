<script lang="ts">
  import { BotAvatar } from '#lib';
  import { usePreferences } from '../preferences.svelte.js';
  import { assistants, type Assistant } from './conversation.js';

  let { selected = $bindable() }: { selected: Assistant } = $props();
  const prefs = usePreferences();
  const order = ['star', 'clover', 'ghost'] as const;
</script>

<div class="team" role="group" aria-label="聊天助手">
  <svg viewBox="0 0 360 150" aria-hidden="true">
    <path fill="#ffda79" d="M38 48Q39 59 48 60Q39 61 38 72Q37 61 28 60Q37 59 38 48Z" />
    <path fill="#c8b6ff" d="M306 31Q307 42 315 43Q307 44 306 55Q305 44 297 43Q305 42 306 31Z" />
    <path fill="#79ceff" d="M335 79Q336 86 341 87Q336 88 335 95Q334 88 329 87Q334 86 335 79Z" />
    <circle cx="64" cy="32" r="2.5" fill="#a9cfff" />
    <circle cx="25" cy="94" r="2" fill="#c8b6ff" />
  </svg>
  {#each order as type, index}
    <button
      type="button"
      aria-label={assistants[type].name}
      aria-pressed={selected === type}
      title={assistants[type].name}
      data-seat={selected === type ? 1 : type === 'clover' ? order.indexOf(selected) : index}
      onclick={() => (selected = type)}
    >
      <BotAvatar
        {type}
        size={128}
        turn={0.46}
        shadow={0.87}
        color={assistants[type].color}
        seed={0.14 + index * 0.31}
        shading="fabric"
        paused={prefs.paused}
        aria-hidden="true"
      />
    </button>
  {/each}
</div>

<style>
  .team {
    position: relative;
    width: min(360px, 100%);
    height: 150px;
    isolation: isolate;
    flex: none;
  }
  svg {
    position: absolute;
    left: calc(50% - 180px);
    width: 360px;
    pointer-events: none;
  }
  button {
    position: absolute;
    left: calc(50% - 64px);
    top: 9px;
    width: 128px;
    height: 128px;
    border-radius: 50%;
    transition:
      transform 0.45s cubic-bezier(0.22, 1, 0.36, 1),
      translate 0.22s;
  }
  button[data-seat='0'] {
    transform: translate(-84px, 17px) rotate(-16deg) scale(0.78);
  }
  button[data-seat='2'] {
    transform: translate(86px, 12px) rotate(14deg) scale(0.82);
  }
  button[data-seat='1'] {
    z-index: 1;
  }
  button:is(:hover, :focus-visible) {
    translate: 0 -5px;
  }
  button :global(canvas) {
    clip-path: inset(9% 14% 0 round 45%);
  }
  :global([data-paused='true']) button {
    transition: none;
    translate: none;
  }
  @media (max-width: 580px), (max-height: 700px) {
    .team {
      transform: scale(0.78);
      margin-block: -16px;
    }
  }
</style>
