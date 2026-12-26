<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { DistortionWave, DistortionWaveDemo } from '#lib';
  import Check from '@lucide/svelte/icons/check';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import AudioLines from '@lucide/svelte/icons/audio-lines';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import { diagonalSource, diagonalStyle, type Settings } from './catalog.js';
  let {
    settings: s,
    paused,
    mini = false
  }: { settings: Settings; paused: boolean; mini?: boolean } = $props();
  let sent = $state(untrack(() => mini));
  let root = $state<HTMLDivElement>();
  let visible = $state(false);
  onMount(() => {
    if (!mini || !root) return;
    const observer = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    observer.observe(root);
    return () => observer.disconnect();
  });
  $effect(() => {
    if (!visible || paused) return;
    const id = setTimeout(() => (sent = !sent), sent ? 2700 : 1500);
    return () => clearTimeout(id);
  });
</script>

{#if !mini && s.waveScene === 'showcase'}
  <div class="wave-stage">
    <DistortionWaveDemo
      type={s.wave}
      palette={s.palette}
      scale={s.scale}
      {paused}
      autoPlay={s.loopWave || s.wave === 'horizontal'}
    />
    <span class="simulation">{s.wave === 'diagonal' ? '文档改写演示' : '模拟交易，不会产生付款'}</span>
  </div>
{:else}
  <div bind:this={root} class={['wrap-wave', { mini }]}>
    <DistortionWave
      type={s.wave === 'diagonal' ? 'center' : s.wave}
      source={s.wave === 'diagonal' ? diagonalSource : undefined}
      waveStyle={s.wave === 'diagonal' ? diagonalStyle : undefined}
      revealed={sent}
      palette={s.palette}
      scale={s.scale}
      cornerRadius={mini ? 18 : 26}
      reducedMotion={paused ? 'always' : 'never'}
      live={false}
      capture={!mini}
      style="border-radius:inherit;overflow:hidden"
    >
      <div class="panel">
        <div class="circle"><AudioLines size={mini ? 18 : 26} /></div>
        <span>{mini ? 'Audio message' : '语音消息'}</span>
        <strong>Voice 01.wav</strong>
        <button onclick={() => (sent = true)}>
          {mini ? 'Send' : '确认发送'}<ArrowUp size={mini ? 14 : 16} strokeWidth={2.4} />
        </button>
      </div>
      {#snippet revealedContent()}
        <div class="panel success">
          <div class="circle"><Check size={mini ? 17 : 24} strokeWidth={2.7} /></div>
          <span>{mini ? 'Sent' : '已发送'}</span>
          <strong>Voice 01.wav</strong>
          {#if mini}<small>00:12 · 1.06 MB</small>
          {:else}<button onclick={() => (sent = false)}><RotateCcw size={15} />再发一次</button>{/if}
        </div>
      {/snippet}
    </DistortionWave>
  </div>
{/if}

<style>
  .wave-stage {
    display: grid;
    grid-template-columns: 100%;
    align-content: center;
    width: 100%;
    padding: 32px 12px;
    min-height: 512px;
    position: relative;
  }
  .simulation {
    position: absolute;
    left: 0;
    right: 0;
    text-align: center;
    bottom: 10px;
    font-size: 11px;
    pointer-events: none;
  }
  .wrap-wave {
    width: min(310px, 86%);
    border-radius: 26px;
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .panel {
    background: var(--surface);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 268px;
    border-radius: 26px;
    box-shadow: inset 0 0 0 1px var(--glass);
    gap: 4px;
  }
  .circle {
    width: 46px;
    height: 46px;
    display: grid;
    place-items: center;
    border-radius: 99px;
    background: var(--glass);
    margin-bottom: 14px;
  }
  span,
  small {
    font-size: 14px;
    color: var(--muted);
  }
  strong {
    font-weight: 550;
    font-size: 26px;
    letter-spacing: -1px;
  }
  button {
    margin-top: 21px;
    font-size: 14px;
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: center;
    border-radius: 50px;
    padding: 11px 27px;
    background: var(--text);
    color: var(--bg);
  }
  button:hover {
    opacity: 0.8;
  }
  .success .circle {
    color: white;
    background: #60b242;
  }
  .success button {
    background: var(--glass);
    color: var(--text);
  }
  .mini {
    width: min(72%, 235px);
    border-radius: 18px;
  }
  .mini .panel {
    height: 180px;
    gap: 1px;
    border-radius: 18px;
    background: radial-gradient(ellipse at 50% 90%, #23880b40, transparent 70%), var(--well);
  }
  .mini .success {
    box-shadow:
      inset 0 0 26px #80f54040,
      inset 0 -5px 14px #7fff7438,
      inset 0 0 0 1px #bcfc8440;
  }
  .mini strong {
    font-size: 20px;
    letter-spacing: -0.6px;
  }
  .mini .circle {
    width: 32px;
    height: 32px;
    margin-bottom: 9px;
  }
  .mini button {
    margin-top: 12px;
    font-size: 12px;
    padding: 6px 19px;
  }
  .mini small,
  .mini span {
    font-size: 11px;
  }
</style>
