<script lang="ts">
  import InteractiveLoading from './InteractiveLoading.svelte';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import Maximize2 from '@lucide/svelte/icons/maximize-2';
  import Minimize2 from '@lucide/svelte/icons/minimize-2';
  import { tick, untrack } from 'svelte';
  import type { InteractiveRuntime } from '../runtime/index.js';
  import type { ProgramItem, UIStatus } from '../protocol/wire.js';
  import { openProgram, localScene, resetProgram, type LiveScene } from '../runtime/controller.js';
  import type { ProgramEvent } from '../runtime/scene.js';

  let {
    runtime,
    label,
    program,
    outcome,
    still,
    intro
  }: {
    runtime: InteractiveRuntime;
    label: string;
    program: ProgramItem | undefined;
    outcome: UIStatus;
    still: boolean;
    intro: boolean;
  } = $props();

  // Retain the same loading surface from the title through worker startup.
  // A title on its own must never start a worker.
  const committed = $derived(!!program);
  let scene = $state.raw<LiveScene | null | undefined>(untrack(() => localScene(runtime)));
  // A final frame can reach the main thread before the worker has drawn
  // its last layer. Confirm the visible drawing, not just receipt of @end.
  const disabled = $derived(outcome === 'stopped' || outcome === 'error');
  const status = $derived.by(() => {
    if (outcome === 'stopped') return 'stopped';
    if (outcome === 'error' || program?.incomplete || scene === null || scene?.failed === 'stage')
      return 'error';
    if (!scene || program?.pending || scene.step < (program?.steps?.length ?? 1)) return 'loading';
    return 'complete';
  });
  const fresh = untrack(() => intro || !program || program.pending);
  let control: ReturnType<typeof openProgram> | undefined;
  let container: HTMLDivElement;
  let popup: HTMLDialogElement;
  let expanded = $state(false);
  let reveal = untrack(() => intro && !scene);
  let existingSteps = untrack(() => (intro ? 0 : (program?.steps?.length ?? 0)));
  const entries = new Set<Animation>();
  function cancelIntro() {
    for (const entry of entries) entry.cancel();
    entries.clear();
  }
  function track(entry: Animation) {
    entries.add(entry);
    entry.onfinish = entry.oncancel = () => entries.delete(entry);
  }

  // Keep existing DOM and hit targets in place. Only a newly committed
  // prefix can reveal layers; a drag, tick, or remount must not replay them.
  async function revealLayers(previous: LiveScene, next: LiveScene) {
    await tick();
    if (still || disabled || !container?.isConnected || scene?.step !== next.step) return;
    const root = (expanded ? popup : container).querySelector(':scope > [data-interactive-region]');
    if (!root) return;
    const reveal = (selector: string, offset: number, count: number) => {
      const parts = Array.from(root.querySelectorAll(selector)).slice(
        offset,
        offset + Math.min(64, count)
      );
      parts.forEach((part, i) => {
        if (!part.animate) return;
        let frames: Keyframe[] = [
          { opacity: 0.18, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'translateY(0)' }
        ];
        if (part instanceof SVGElement) {
          frames = [{ opacity: 0.12 }, { opacity: 1 }];
          if (part instanceof SVGPathElement && part.getAttribute('fill') === 'none' && i < 16) {
            const length = part.getTotalLength();
            if (length > 0)
              frames = [
                { opacity: 0.4, strokeDasharray: String(length), strokeDashoffset: String(length) },
                { opacity: 1, strokeDasharray: String(length), strokeDashoffset: '0' }
              ];
          }
        }
        track(
          part.animate(frames, {
            duration: 360,
            delay: Math.min(100, i * 22),
            fill: 'backwards',
            easing: 'cubic-bezier(.2,.76,.25,1)'
          })
        );
      });
    };
    reveal(
      ':scope > div > .stage svg > *',
      previous.shapes.length,
      next.shapes.length - previous.shapes.length
    );
    reveal(
      ':scope > div > .controls > *',
      previous.controls.length,
      next.controls.length - previous.controls.length
    );
    reveal(
      ':scope > div > dl > div',
      previous.metrics.length,
      next.metrics.length - previous.metrics.length
    );
    if (previous.caption !== next.caption) reveal(':scope > .caption', 0, 1);
  }

  async function expand() {
    expanded = true;
    await tick();
    if (popup?.isConnected) popup.showModal();
  }
  function enter(node: HTMLDivElement) {
    if (!reveal) return;
    reveal = false;
    if (still || !node.animate) return;
    // Only animate the first validated scene. Keep the stage's hit target
    // fixed and don't replay animations when controls update their values.
    node.querySelectorAll(':scope > .stage svg, :scope > .controls, :scope > dl').forEach((part, i) => {
      const graph = part.tagName.toLowerCase() === 'svg';
      const entry = part.animate(
        graph
          ? [
              { opacity: 0.26, transform: 'scale(.975)' },
              { opacity: 1, transform: 'scale(1)' }
            ]
          : [
              { opacity: 0.28, transform: 'translateY(5px)' },
              { opacity: 1, transform: 'translateY(0)' }
            ],
        {
          duration: graph ? 420 : 290,
          delay: 75 * i,
          fill: 'backwards',
          easing: 'cubic-bezier(.2,.76,.25,1)'
        }
      );
      track(entry);
    });
    return cancelIntro;
  }
  $effect(() => {
    if (still || disabled) cancelIntro();
  });
  let visible = $state(false);
  let generation = $state(0);
  const running = $derived(visible && !disabled && !still && !!scene?.animate);

  $effect(() => {
    const node = container;
    let inside = false;
    const update = () => {
      visible = inside && !document.hidden;
    };
    const observer = new IntersectionObserver(([entry]) => {
      inside = entry.isIntersecting;
      update();
    });
    observer.observe(node);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  });

  $effect(() => {
    if (disabled || !committed) return;
    // InteractiveRenderer keys this component by runtime and declaration position.
    // A new readout replaces the item object. It must not recreate this worker
    // or discard pointer events already queued behind an in-flight draw.
    void generation;
    control = untrack(() =>
      openProgram(runtime, program!, (next) => {
        const previous = scene;
        scene = next;
        if (previous && next && next.step > Math.max(previous.step, existingSteps) && !still) {
          void revealLayers(previous, next);
        }
      })
    );
    return () => {
      control?.close();
      control = undefined;
    };
  });

  $effect(() => {
    const next = program;
    if (next) untrack(() => control?.update(next));
  });

  $effect(() => {
    if (!running) return;
    let last = performance.now(),
      raf: number;
    function draw(time: number) {
      if (time - last >= 32) {
        control?.send({ type: 'tick', dt: Math.min(0.08, (time - last) / 1000) });
        last = time;
      }
      raf = requestAnimationFrame(draw);
    }
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  });

  function reset() {
    control?.close();
    pointer = undefined;
    cursor = { x: 240, y: 150 };
    existingSteps = program?.steps?.length ?? 0;
    resetProgram(runtime);
    scene = undefined;
    generation++;
  }

  let pointer: { id: number; x: number; y: number; moved: boolean } | undefined;
  function point(event: PointerEvent & { currentTarget: HTMLButtonElement }) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(480, ((event.clientX - bounds.left) * 480) / bounds.width)),
      y: Math.max(0, Math.min(300, ((event.clientY - bounds.top) * 300) / bounds.height))
    };
  }
  function down(event: PointerEvent & { currentTarget: HTMLButtonElement }) {
    if (pointer || event.button !== 0 || !event.isPrimary) return;
    const pos = point(event);
    keys = false;
    pointer = { id: event.pointerId, ...pos, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
    control?.send({ type: 'down', ...pos, dx: 0, dy: 0 });
  }
  function move(event: PointerEvent & { currentTarget: HTMLButtonElement }) {
    if (!pointer || event.pointerId !== pointer.id) return;
    const pos = point(event);
    const dx = pos.x - pointer.x,
      dy = pos.y - pointer.y;
    if (Math.hypot(dx, dy) < (pointer.moved ? 0.01 : 2)) return;
    pointer = { id: event.pointerId, ...pos, moved: true };
    control?.send({ type: 'drag', ...pos, dx, dy });
  }
  function up(event: PointerEvent & { currentTarget: HTMLButtonElement }) {
    if (!pointer || event.pointerId !== pointer.id) return;
    const pos = point(event);
    control?.send({ type: 'up', ...pos, dx: 0, dy: 0 });
    if (!pointer.moved && event.type === 'pointerup')
      control?.send({ type: 'tap', ...pos, dx: 0, dy: 0 });
    pointer = undefined;
  }

  let cursor = $state({ x: 240, y: 150 });
  let keys = $state(false);
  function keyboard(event: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    keys = true;
    const step = event.shiftKey ? 24 : 6;
    const x = Math.max(
      0,
      Math.min(
        480,
        cursor.x + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0)
      )
    );
    const y = Math.max(
      0,
      Math.min(300, cursor.y + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0))
    );
    control?.send({ type: 'drag', x, y, dx: x - cursor.x, dy: y - cursor.y });
    cursor = { x, y };
  }

  function activate(event: ProgramEvent) {
    control?.send(event);
  }
</script>

<div
  class={{ scene: true, still }}
  data-program={!committed ? undefined : scene ? 'ready' : scene === null ? 'failed' : 'loading'}
  data-scene-step={scene?.step}
  data-scene-target={program?.steps?.length}
  data-scene-pending={committed ? status === 'loading' : undefined}
  data-scene-fault={scene?.failed ? true : undefined}
  bind:this={container}
>
  {@render content(false)}
  <dialog
    bind:this={popup}
    aria-label={label}
    onclose={() => {
      expanded = false;
    }}
  >
    {#if expanded}{@render content(true)}{/if}
  </dialog>
</div>

{#snippet content(big: boolean)}
  <InteractiveLoading
    heading={label}
    {status}
    label={status === 'loading' ? (scene ? '继续绘制中' : '正在绘制') : undefined}
    paused={still || big !== expanded || (status === 'complete' && (!fresh || generation > 0))}
  >
    {#snippet actions()}
      {#if big}
        <button
          class="reset"
          type="button"
          onclick={() => popup.close()}
          aria-label="退出放大"
          title="退出放大"
        >
          <Minimize2 size={16} />
        </button>
      {:else if scene}
        <button class="reset" type="button" onclick={expand} aria-label="放大交互图" title="放大交互图">
          <Maximize2 size={16} />
        </button>
      {/if}
      {#if !disabled && scene !== undefined}
        <button
          class="reset"
          type="button"
          onclick={reset}
          aria-label={scene === null ? '重新运行' : '重置交互图'}
          title={scene === null ? '重新运行' : '重置交互图'}
        >
          <RotateCcw size={16} />
        </button>
      {/if}
    {/snippet}
    {#if scene?.failed}
      <p role="status">
        {scene.failed === 'stage' ? '未能更新交互图' : '这次操作未生效'}，保留上一次可用的画面。
      </p>
    {/if}
    {#if scene?.caption}
      <p class="caption" role="status">{scene.caption}</p>
    {/if}
    {#if scene}
      <div {@attach (node) => untrack(() => enter(node))}>
        {#if scene.shapes.length}
          <button
            type="button"
            class="stage"
            aria-label={label + '，可拖动，方向键移动，回车点选'}
            {disabled}
            onpointerdown={down}
            onpointermove={move}
            onpointerup={up}
            onpointercancel={up}
            onlostpointercapture={() => {
              pointer = undefined;
            }}
            onkeydown={keyboard}
            onblur={() => {
              keys = false;
            }}
            onclick={(e) => {
              if (!e.detail) activate({ type: 'tap', ...cursor, dx: 0, dy: 0 });
            }}
          >
            <svg viewBox="0 0 480 300" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">
              {#each scene.shapes as shape, i (i)}
                {#if shape.kind === 'path'}
                  <path d={shape.d} fill={shape.fill} stroke={shape.stroke} stroke-width={shape.width} />
                {:else if shape.kind === 'oval'}
                  <ellipse
                    cx={shape.x}
                    cy={shape.y}
                    rx={shape.rx}
                    ry={shape.ry}
                    fill={shape.fill}
                    stroke={shape.stroke}
                    stroke-width={shape.width}
                  />
                {:else if shape.kind === 'rect'}
                  <rect
                    x={shape.x}
                    y={shape.y}
                    width={shape.w}
                    height={shape.h}
                    rx={shape.radius}
                    fill={shape.fill}
                    stroke={shape.stroke}
                    stroke-width={shape.width}
                  />
                {:else}
                  <text
                    x={shape.x}
                    y={shape.y}
                    fill={shape.color}
                    font-size={shape.size}
                    dominant-baseline="central"
                    text-anchor={shape.align}
                  >
                    {shape.label}
                  </text>
                {/if}
              {/each}
              {#if keys}
                <circle
                  cx={cursor.x}
                  cy={cursor.y}
                  r="7"
                  stroke="currentColor"
                  stroke-width="1.5"
                  fill="none"
                  stroke-dasharray="3 2"
                />
              {/if}
            </svg>
          </button>
        {/if}
        {#if scene.controls.length}
          <div class="controls">
            {#each scene.controls as c (c.id)}
              {#if c.kind === 'button'}
                <button
                  type="button"
                  class="action"
                  aria-pressed={c.selected}
                  {disabled}
                  onclick={() => activate({ type: 'button', id: c.id })}
                >
                  {c.label}
                </button>
              {:else}
                <label>
                  <span>{c.label}</span>
                  <input
                    type="range"
                    aria-label={c.label}
                    min={c.min}
                    max={c.max}
                    step={c.step}
                    value={c.value}
                    {disabled}
                    oninput={(event) =>
                      activate({ type: 'slider', id: c.id, value: event.currentTarget.valueAsNumber })}
                  />
                  <span>{c.value}</span>
                </label>
              {/if}
            {/each}
          </div>
        {/if}
        {#if scene.metrics.length}
          <dl>
            {#each scene.metrics as m}
              <div class={{ meter: m.ratio !== undefined }}>
                <dt>{m.label}</dt>
                <dd>
                  {m.value}
                  {#if m.ratio !== undefined}
                    <span aria-hidden="true" class="track">
                      <span style:background={m.color} style:transform={'scaleX(' + m.ratio + ')'}
                      ></span>
                    </span>
                  {/if}
                </dd>
              </div>
            {/each}
          </dl>
        {/if}
      </div>
    {:else if scene === null}
      <p role="status">交互图无法运行。可重新运行或请助手简化图形。</p>
    {:else if disabled}
      <p>交互已停止</p>
    {:else}
      <div class="reserve" data-interactive-placeholder="" aria-hidden="true"></div>
    {/if}
  </InteractiveLoading>
{/snippet}

<style>
  .scene {
    --scene-ink: currentColor;
    --scene-muted: var(--interactive-muted);
    --scene-grid: color-mix(in srgb, currentColor 21%, transparent);
    --scene-surface: light-dark(#fafafa, #242424);
    --scene-accent: var(--interactive-ink);
    --scene-blue: light-dark(#2e62b8, #8dbaff);
    --scene-orange: light-dark(#ac4d06, #ffb767);
    --scene-purple: light-dark(#7650af, #c7a5ff);
    --scene-red: light-dark(#be3e4b, #ff8999);
    font-size: 14px;
    min-width: 0;
  }
  .caption {
    line-height: 1.55;
    margin: 2px 0 6px;
    text-wrap: pretty;
  }
  .reserve {
    width: 100%;
    max-width: var(--aui-interactive-stage-width, 536px);
    margin: 4px auto;
    aspect-ratio: 8 / 5;
    background: radial-gradient(circle, var(--scene-grid) 0.9px, transparent 1.2px) center / 16px 16px;
    mask-image: radial-gradient(ellipse, #0009 0%, transparent 75%);
  }
  /* Removing a duration alone leaves transition-property: all, which
     lets an in-flight meter keep moving after playback has been paused. */
  .still .track span,
  .still button {
    transition: none;
  }
  button,
  .controls,
  dl,
  label {
    display: flex;
    align-items: center;
  }
  dialog {
    --aui-interactive-stage-width: min(100%, 78dvh);
    padding: 14px;
    --aui-interactive-surface: transparent;
    border: 0;
    color: inherit;
    background: var(--scene-surface);
    border-radius: 18px;
    max-height: calc(100dvh - 32px);
    max-width: calc(100% - 24px);
    width: 820px;
    box-sizing: border-box;
    margin: auto;
    overflow: auto;
    overflow-wrap: anywhere;
  }
  dialog::backdrop {
    background: #0009;
  }
  button {
    font: inherit;
    color: inherit;
    justify-content: center;
    border: 0;
    background: transparent;
    cursor: pointer;
    padding: 0;
  }
  button:disabled,
  input:disabled {
    opacity: 0.66;
    cursor: default;
  }
  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--interactive-ink);
    outline-offset: 2px;
  }
  button:not(:disabled):not(.stage):hover {
    background: color-mix(in srgb, currentColor 10%, transparent);
  }
  .reset {
    height: 32px;
    width: 32px;
    border-radius: 9px;
    flex: none;
    color: var(--interactive-muted);
  }
  .stage {
    margin: 4px auto;
    width: 100%;
    max-width: var(--aui-interactive-stage-width, 536px);
    cursor: grab;
    touch-action: none;
    user-select: none;
    border-radius: 8px;
  }
  .stage:active {
    cursor: grabbing;
  }
  svg {
    transform-origin: center;
    display: block;
    width: 100%;
    pointer-events: none;
  }
  text {
    font-weight: 500;
  }
  .controls,
  dl {
    gap: 8px;
    flex-wrap: wrap;
    margin: 12px 0 2px;
  }
  .action {
    padding: 6px 13px;
    min-height: 36px;
    border: 1px solid var(--scene-grid);
    border-radius: 9px;
    line-height: 1.35;
    min-width: 38px;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .action[aria-pressed='true'] {
    background: color-mix(in srgb, var(--interactive-ink) 10%, transparent);
    border-color: var(--interactive-ink);
    color: var(--interactive-ink);
  }
  label {
    width: 100%;
    gap: 10px;
    flex-wrap: wrap;
  }
  label span:last-child {
    min-width: 4ch;
    text-align: end;
    color: var(--interactive-ink);
  }
  input {
    flex: 1;
    min-width: 64px;
    margin: 0;
    height: 32px;
    accent-color: var(--interactive-ink);
    cursor: pointer;
  }
  dl {
    gap: 10px 24px;
    padding: 12px 0 0;
    border-block-start: 1px solid color-mix(in srgb, currentColor 12%, transparent);
  }
  dl div {
    min-width: 0;
  }
  .meter {
    flex: 1 1 145px;
  }
  .meter dd {
    display: flex;
    gap: 10px;
    align-items: center;
    font-variant-numeric: tabular-nums;
  }
  .track {
    flex: 1;
    min-width: 52px;
    overflow: hidden;
    background: var(--scene-grid);
    height: 6px;
    border-radius: 999px;
  }
  .track span {
    display: block;
    height: 100%;
    border-radius: inherit;
    transform-origin: left;
  }
  .scene:not(.still) .track span {
    transition: transform 220ms cubic-bezier(0.2, 0.76, 0.25, 1);
  }
  dt,
  p {
    color: var(--interactive-muted);
    font-size: 13px;
  }
  dd {
    font-size: 16px;
    font-weight: 560;
    margin: 2px 0 0;
  }
  @media (max-width: 520px) {
    dialog {
      padding: 14px;
    }
  }
  @media (pointer: coarse) {
    .action,
    .reset {
      min-height: 44px;
      min-width: 44px;
    }
  }
</style>
