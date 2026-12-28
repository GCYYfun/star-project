<script lang="ts">
  import { InteractiveLoading, InteractiveRenderer } from '#lib';
  import { createInteractiveStream } from '#lib/interactive/index.js';

  let { paused }: { paused?: boolean } = $props();
  let custom = $state(false);
  const answer = createInteractiveStream('wave-view');
  answer.push(
    '@ui {"type":"slider","id":"f","label":"频率","min":1,"max":6,"step":1,"initial":2,"unit":"Hz"}\n'
  );
  answer.push(
    '@ui {"type":"plot","label":"振幅随时间的变化 · 秒","domain":[0,2],"range":[-1,1],"value":["sin",["*",6.283185307179586,["*","$x","$f"]]]}\n'
  );
  answer.push('@ui {"type":"metric","label":"两秒内的周期数","value":["*",2,"$f"],"unit":"个"}');
  answer.finish();

  // 同一轮内只加载一次。滑块更新不会重新发起导入。
  let chart: Promise<typeof import('./SamplePlot.svelte')> | undefined;
  const loadChart = () => (chart ??= import('./SamplePlot.svelte'));
</script>

<label>
  图表样式
  <select bind:value={custom}>
    <option value={false}>预制组件 · 曲线</option>
    <option value={true}>自定义模块 · 采样图</option>
  </select>
</label>

<InteractiveRenderer runtime={answer.runtime} {paused}>
  {#snippet renderItem(item, fallback)}
    {#if custom && item.type === 'plot'}
      {#await loadChart()}
        <div class="loading">
          <div class="space" aria-hidden="true">{@render fallback()}</div>
          <div class="status">
            <InteractiveLoading variant="inline" label="正在加载采样图" {paused} />
          </div>
        </div>
      {:then module}
        <module.default plot={item} />
      {:catch}
        <p role="status">采样图加载失败，已显示预制曲线。</p>
        {@render fallback()}
      {/await}
    {:else}
      {@render fallback()}
    {/if}
  {/snippet}
</InteractiveRenderer>

<style>
  .loading {
    display: grid;
    place-items: center stretch;
  }
  .loading > div {
    grid-area: 1 / 1;
  }
  .space {
    visibility: hidden;
  }
  .status {
    text-align: center;
  }
  label {
    display: flex;
    align-items: center;
    gap: 8px 12px;
    flex-wrap: wrap;
    margin-bottom: 16px;
    font-size: 14px;
  }
  select {
    max-width: 100%;
    color: inherit;
    font: inherit;
    background: transparent;
    padding: 7px 10px;
    border: 1px solid #8886;
    border-radius: 8px;
    cursor: pointer;
  }
</style>
