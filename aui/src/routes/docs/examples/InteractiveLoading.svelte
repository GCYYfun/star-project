<script lang="ts">
  import { slide } from 'svelte/transition';
  import { prefersReducedMotion } from 'svelte/motion';
  import { InteractiveLoading, type InteractiveLoadingProps } from '#lib';

  let {
    paused,
    initial = 'region',
    rate = undefined
  }: { paused?: boolean; initial?: InteractiveLoadingProps['variant']; rate?: number } = $props();

  let step = $state(0);
  let daily = $state(30);
  const duration = $derived(
    (paused ?? prefersReducedMotion.current) || rate === 0 ? 0 : 300 / (rate ?? 1)
  );
  const days = ['一', '二', '三', '四', '五', '六', '日'];
</script>

{#if initial === 'inline'}
  <InteractiveLoading variant="inline" label="正在加载图表" {paused} speed={rate} />
{:else}
  <InteractiveLoading
    heading="本周阅读计划"
    status={step === 2 ? 'complete' : 'loading'}
    {paused}
    speed={rate}
  >
    <label>
      每天阅读 <output>{daily} 页</output>
      <input type="range" aria-label="每天阅读" min="10" max="60" step="5" bind:value={daily} />
    </label>
    {#if step > 0}
      <div class="week" in:slide={{ duration }} aria-label="本周累计阅读页数">
        {#each days as day, i}
          <div>
            {daily * (i + 1)}
            <span style:height={(daily * (i + 1)) / 5 + 'px'}></span>
            周{day}
          </div>
        {/each}
      </div>
    {/if}
  </InteractiveLoading>
  <button type="button" onclick={() => (step = (step + 1) % 3)}>
    {['补充图表', '完成绘制', '重新生成'][step]}
  </button>
{/if}

<style>
  label {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin: 16px 0 4px;
    font-size: 14px;
  }
  output {
    font-weight: 600;
    color: light-dark(#076b68, #75dad0);
  }
  input {
    width: 100%;
    margin: 0;
    accent-color: light-dark(#076b68, #75dad0);
    cursor: pointer;
  }
  .week {
    display: flex;
    justify-content: space-around;
    align-items: end;
    height: 133px;
    font-size: 11px;
    text-align: center;
  }
  .week span {
    display: block;
    margin: 6px auto;
    width: 14px;
    background: light-dark(#076b68, #75dad0);
    border-radius: 3px;
  }
  button {
    display: block;
    align-self: center;
    margin: 24px auto 0;
    color: inherit;
    background: transparent;
    padding: 8px 15px;
    border: 1px solid #8886;
    border-radius: 20px;
    font-size: 14px;
    cursor: pointer;
  }
</style>
