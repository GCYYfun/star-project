<script lang="ts">
  import { ChoiceRequest, type TaskChoice } from '#lib';
  let { initial = 'all' }: { initial?: 'all' | 'conflict' } = $props();
  const choice = $derived<TaskChoice>({
    id: 'times',
    title: '哪个时间合适？',
    options: [
      { id: 'mon', label: '周一', detail: '09:00 – 09:30' },
      {
        id: 'tue',
        label: '周二',
        detail: initial === 'conflict' ? '与现有日程冲突' : '14:00 – 14:30',
        disabled: initial === 'conflict'
      },
      { id: 'wed', label: '周三', detail: '10:00 – 10:30' }
    ]
  });
  let selected = $state('');
  const slot = $derived(choice.options.find((option) => option.id === selected));
</script>

{#if slot}
  <div>
    <output>已选择{slot.label} {slot.detail}</output>
    <button type="button" onclick={() => (selected = '')}>改选</button>
  </div>
{:else}
  <ChoiceRequest
    {choice}
    description="你和 Alex 下周的空闲时段，均为北京时间。"
    onChoose={(requestId, id) => {
      if (requestId === choice.id) selected = id;
    }}
  />
{/if}

<style>
  div {
    display: flex;
    align-items: center;
    gap: 12px;
    justify-content: space-between;
    flex-wrap: wrap;
  }
  button {
    font: inherit;
    font-size: 14px;
    cursor: pointer;
    color: inherit;
    background: none;
    padding: 6px 12px;
    border-radius: 20px;
    border: 1px solid #8886;
  }
</style>
