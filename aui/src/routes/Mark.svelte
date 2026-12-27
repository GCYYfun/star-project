<script lang="ts">
  import Bot from '@lucide/svelte/icons/bot';
  import Magnet from '@lucide/svelte/icons/magnet';
  import Mic from '@lucide/svelte/icons/mic';
  import MousePointer2 from '@lucide/svelte/icons/mouse-pointer-2';
  import Scan from '@lucide/svelte/icons/scan';
  import AudioLines from '@lucide/svelte/icons/audio-lines';
  import TextCursorInput from '@lucide/svelte/icons/text-cursor-input';
  import TextAlignStart from '@lucide/svelte/icons/align-left';
  import ListChecks from '@lucide/svelte/icons/list-checks';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import type { FamilySlug } from './catalog.js';
  let { slug }: { slug: FamilySlug } = $props();
</script>

<div class="mark" aria-hidden="true">
  {#if slug === 'border-beam'}<i class="beam"></i>
  {:else if slug === 'thinking-orbs'}
    <svg width="29" height="29" viewBox="0 0 30 30">
      <circle
        cx="15"
        cy="15"
        r="11.5"
        stroke="currentColor"
        stroke-width="2.6"
        stroke-linecap="round"
        stroke-dasharray=".12 7.1"
        fill="none"
      />
    </svg>
  {:else if slug === 'gooey'}
    <svg width="30" height="28" viewBox="0 0 30 30" fill="currentColor">
      <path
        d="M12 11.8C15.7 13 16 7.8 21.7 7.8a7.2 7.2 0 1 1 0 14.4C16 22.2 15.7 17 12 18.2A6 6 0 1 1 12 11.8"
      />
    </svg>
  {:else if slug === 'voice'}<Mic size={23} strokeWidth={2.4} />
  {:else if slug === 'voice-ring'}<i class="ring"></i>
  {:else if slug === 'distortion-waves'}<i class="wave"></i>
  {:else if slug === 'bot-avatars'}<Bot size={25} strokeWidth={2.3} />
  {:else if slug === 'liquid-metal'}<i class="metal"></i>
  {:else if slug === 'image-generation'}
    <div class="pixels">
      {#each [3, 5, 9, 8, 4, 3, 6, 10, 8] as a, i}<i style:opacity={a / 10}></i>{/each}
    </div>
  {:else if slug === 'magnetic-ui'}<Magnet size={24} strokeWidth={2.6} />
  {:else if slug === 'voice-position'}<AudioLines size={24} strokeWidth={2.3} />
  {:else if slug === 'agent-input'}<TextCursorInput size={23} />
  {:else if slug === 'agent-messages'}<TextAlignStart size={23} />
  {:else if slug === 'agent-progress'}<ListChecks size={23} />
  {:else if slug === 'agent-decisions'}<ShieldCheck size={24} />
  {:else}<Scan size={25} strokeWidth={2.2} /><MousePointer2
      class="cursor"
      size={12}
      fill="currentColor"
    />{/if}
</div>

<style>
  .mark {
    position: relative;
    display: grid;
    place-items: center;
    flex: none;
    width: 43px;
    height: 43px;
    border-radius: 12px;
    color: var(--muted);
    border: 1px solid var(--line);
    background: linear-gradient(155deg, var(--tile), var(--control));
    box-shadow: inset 0 1px 0 #ffffff05;
  }
  .mark :global(.cursor) {
    position: absolute;
  }
  .mark > i {
    width: 24px;
    aspect-ratio: 1;
    border-radius: 50%;
    border: 4px solid currentColor;
  }
  .mark > .beam {
    border-radius: 7px;
    border: 1px solid #899fe8;
    box-shadow:
      inset 0 0 7px #5b8aff,
      inset 0 -2px 4px #b689f9,
      0 0 6px #5277c788;
  }
  .mark > .ring {
    border: 3px solid transparent;
    background:
      linear-gradient(var(--control), var(--control)) padding-box,
      conic-gradient(#f9dac7, #bf82de 30%, #b58dfe, #68b0f4, #ffbcb3) border-box;
    box-shadow: 0 0 9px #aa76ff50;
  }
  .mark > .wave {
    border-width: 3px;
    border-bottom-color: transparent;
  }
  .mark > .metal {
    border: 2px solid transparent;
    background:
      linear-gradient(var(--tile), var(--tile)) padding-box,
      conic-gradient(#9da5b2, #f3f8fe, #515868, #eee, #566078, #f6f7ff, #9da5b2) border-box;
    box-shadow: 0 1px 5px #879bb855;
  }
  .pixels {
    display: grid;
    grid-template-columns: repeat(3, 6px);
    gap: 2px;
  }
  .pixels i {
    height: 6px;
    background: currentColor;
    border-radius: 1.5px;
  }
</style>
