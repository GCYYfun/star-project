<script lang="ts">
  import { createInteractivePrompt } from '#lib/interactive/prompt.js';
  import {
    baseVersion,
    chatVersion,
    programVersion,
    sceneVersion,
    type UIVersion
  } from '#lib/interactive/protocol/index.js';

  let version = $state<UIVersion>(sceneVersion);
  let includeImage = $state(true);
  const base = $derived(createInteractivePrompt({}, version).split('\n'));
  const instructions = $derived(
    createInteractivePrompt(includeImage ? { images: { cover: '/dunes.svg' } } : {}, version)
  );
  const extra = $derived(instructions.split('\n').filter((line) => !base.includes(line)));
</script>

<label>
  协议版本
  <select bind:value={version}>
    <option value={baseVersion}>aui/1 · 预制组件</option>
    <option value={chatVersion}>aui/2 · 增加条形比较</option>
    <option value={programVersion}>aui/3 · 增加交互程序</option>
    <option value={sceneVersion}>aui/4 · 增加分段绘制</option>
  </select>
</label>
<p>
  可输出文字和 <code>@ui</code>
  声明。{#if version === programVersion || version === sceneVersion}也可以用
    <code>@app</code> 编写程序。{/if}{#if version === sceneVersion}用
    <code>@show</code> 提前交付可操作的画面。{/if}
</p>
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
  label {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 12px;
    font-size: 14px;
  }
  select {
    font: inherit;
    color: inherit;
    background: transparent;
    border: 1px solid #8886;
    border-radius: 8px;
    padding: 7px 10px;
    max-width: 100%;
  }
  p {
    margin: 12px 0 20px;
    font-size: 14px;
    line-height: 1.7;
  }
  details {
    font-size: 14px;
  }
  summary,
  select {
    cursor: pointer;
  }
  input {
    accent-color: var(--ui-highlight, currentColor);
  }
  output {
    margin: 10px 0 18px;
    color: var(--label, currentColor);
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
