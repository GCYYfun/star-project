<script lang="ts">
  import type { Game } from './game.svelte';
  import ChevronUp from '@lucide/svelte/icons/chevron-up';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  let { game }: { game: Game } = $props();
  let x = $state(0),
    y = $state(0);
  let id: number | undefined;
  function move(event: PointerEvent & { currentTarget: HTMLButtonElement }) {
    if (id !== event.pointerId) return;
    const b = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - b.x - b.width / 2,
      dy = event.clientY - b.y - b.height / 2;
    const r = Math.max(36, Math.hypot(dx, dy));
    x = dx / r;
    y = dy / r;
    game.realm?.controls.stick(x, y);
  }
</script>

<button
  aria-label="移动摇杆"
  class="pad"
  onpointerdown={(e) => {
    id = e.pointerId;
    e.currentTarget.setPointerCapture(id);
    move(e);
  }}
  onpointermove={move}
  onlostpointercapture={(e) => {
    if (e.pointerId === id) {
      id = undefined;
      x = 0;
      y = 0;
      game.realm?.controls.stick(0, 0);
    }
  }}
>
  <ChevronUp size={15} /><ChevronLeft size={15} /><ChevronRight size={15} /><ChevronDown size={15} />
  <span style:transform={'translate(' + x * 32 + 'px,' + y * 32 + 'px)'}></span>
</button>

<style>
  .pad {
    display: none;
    touch-action: none;
    position: absolute;
    bottom: calc(16px + env(safe-area-inset-bottom));
    left: calc(21px + env(safe-area-inset-left));
    width: 108px;
    height: 108px;
    background: #17333c58;
    border: 1px solid #fff6df99;
    border-radius: 50%;
    pointer-events: auto;
  }
  .pad span {
    width: 43px;
    height: 43px;
    border-radius: 50%;
    background: #fff6dacc;
    box-shadow: 0 2px 9px #20323d62;
  }
  .pad :global(svg) {
    position: absolute;
  }
  .pad :global(svg:first-child) {
    top: 5px;
  }
  .pad :global(svg:nth-child(2)) {
    left: 5px;
  }
  .pad :global(svg:nth-child(3)) {
    right: 5px;
  }
  .pad :global(svg:nth-child(4)) {
    bottom: 5px;
  }
  @media (max-width: 730px), (pointer: coarse) {
    .pad {
      display: flex;
    }
  }
</style>
