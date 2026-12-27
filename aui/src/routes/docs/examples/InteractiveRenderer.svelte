<script lang="ts">
  import { InteractiveRenderer } from '#lib';
  import { createInteractiveStream } from '#lib/interactive/index.js';
  import { untrack } from 'svelte';
  let { paused, initial = 'minutes' }: { paused?: boolean; initial?: 'minutes' | 'area' } = $props();

  const minutes = [
    '每多记录一小时，就会多出 60 分钟。',
    '@ui {"type":"slider","id":"hours","label":"时长","min":1,"max":8,"step":1,"initial":2,"unit":"小时"}',
    '@ui {"type":"metric","label":"换算结果","value":["*","$hours",60],"unit":"分钟"}'
  ].join('\n');
  const area = [
    '把正方形边长加倍，面积会变成原来的几倍？',
    '@ui {"type":"slider","id":"side","label":"边长","min":1,"max":10,"step":1,"initial":3,"unit":"米"}',
    '@ui {"type":"metric","label":"面积","value":["*","$side","$side"],"unit":"平方米"}'
  ].join('\n');
  const template = untrack(() => (initial === 'area' ? area : minutes));
  let source = $state(template);

  function compile(text: string) {
    const answer = createInteractiveStream('example');
    answer.push(text);
    answer.finish();
    return answer.runtime;
  }
  let runtime = $state.raw(compile(template));
</script>

<InteractiveRenderer {runtime} {paused} />
<details class="actions">
  <summary>编辑回答内容</summary>
  <textarea aria-label="回答内容" rows="8" bind:value={source} spellcheck="false"></textarea>
  <button type="button" onclick={() => (runtime = compile(source))}>更新预览</button>
</details>

<style>
  details {
    margin-top: 16px;
    font-size: 14px;
  }
  summary,
  button {
    cursor: pointer;
  }
  textarea {
    display: block;
    width: 100%;
    box-sizing: border-box;
    resize: vertical;
    font: 13px/1.6 monospace;
    color: inherit;
    background: transparent;
    border: 1px solid #8886;
    border-radius: 10px;
    padding: 12px;
    margin-block: 12px;
  }
  button {
    font: inherit;
    background: none;
    color: inherit;
    border: 1px solid #8886;
    border-radius: 20px;
    padding: 7px 14px;
  }
</style>
