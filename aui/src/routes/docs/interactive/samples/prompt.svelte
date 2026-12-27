<script lang="ts">
  import { createInteractivePrompt } from '#lib/interactive/prompt.js';

  const base = createInteractivePrompt().split('\n');
  let includeImage = $state(true);
  const instructions = $derived(
    createInteractivePrompt(includeImage ? { images: { cover: '/dunes.svg' } } : {})
  );
  const extra = $derived(instructions.split('\n').filter((line) => !base.includes(line)));
</script>

<label>
  <input type="checkbox" bind:checked={includeImage} />
  允许引用封面图片
</label>
<output>{extra.join('\n') || '本轮没有图片资源，提示中不包含图片指令。'}</output>
<details>
  <summary>查看完整提示</summary>
  <pre aria-label="生成的模型提示">{instructions}</pre>
</details>

<style>
  details {
    font-size: 14px;
  }
  summary {
    cursor: pointer;
  }
  input {
    accent-color: var(--ui-highlight, currentColor);
  }
  output {
    margin: 16px 0;
    min-height: 7em;
  }
  output,
  pre {
    font:
      13px/1.8 ui-monospace,
      monospace;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  pre {
    max-height: 18rem;
    overflow: auto;
    margin: 16px 0 0;
    padding-right: 10px;
  }
</style>
