<script lang="ts">
  import {
    TaskPlan,
    ChoiceRequest,
    ActionRequest,
    CodeResult,
    type AgentTask,
    type PermissionDecision
  } from '#lib';
  import { tick } from 'svelte';
  import type { TaskIntent } from './meeting.js';
  import type { ReviewFile } from './review.js';
  import { usePreferences } from '../preferences.svelte.js';
  let {
    task,
    file,
    checking,
    act
  }: {
    task: AgentTask;
    file?: ReviewFile;
    checking?: boolean;
    act: (intent: TaskIntent) => void;
  } = $props();
  const prefs = usePreferences();
  const receipt = $derived('receipt' in task ? task.receipt : undefined);
  // Keep the user's disclosure choice during tool updates. Collapse on a new
  // interaction so that an open plan doesn't push the decision off screen.
  const phase = $derived(task.status === 'paused' ? 'running' : task.status);
  let open = $state(false);
  let decision: HTMLDivElement;
  function decide(actionId: string, decision: PermissionDecision) {
    act({ type: decision === 'allow' ? 'approve' : 'deny', actionId });
  }

  // A keyboard selection replaces the current control. Move to the new
  // question, never directly to its affirmative action.
  $effect.pre(() => {
    if (phase !== 'running') open = false;
    if (!decision?.contains(document.activeElement)) return;
    const region = decision;
    void tick().then(() => {
      if (region.isConnected && document.activeElement === document.body)
        region.focus({ preventScroll: true });
    });
  });
</script>

{#snippet diff()}
  {#if file}<CodeResult code={file.patch} label={file.name} wrap diff />{/if}
{/snippet}

<div class={['task', { still: prefs.paused }]} data-task={task.id} data-status={task.status}>
  {#if !file}
    <TaskPlan
      {task}
      bind:open
      paused={prefs.paused}
      onPause={() => act({ type: 'pause' })}
      onResume={() => act({ type: 'resume' })}
    />
  {/if}
  <div class="decision" bind:this={decision} tabindex="-1">
    {#if task.status === 'waiting_input'}
      {#key task.choice.id}
        <ChoiceRequest
          choice={task.choice}
          description="下周有 3 个共同空档，均为北京时间。"
          onChoose={(requestId, optionId) => act({ type: 'choose', requestId, optionId })}
        />
      {/key}
    {:else if task.status === 'waiting_approval' || task.status === 'submitted'}
      <ActionRequest
        state={task}
        allowLabel={file ? '应用修改' : '确认发送'}
        denyLabel={file ? '保留原文件' : '拒绝'}
        editLabel="修改时间"
        onEdit={file ? undefined : (actionId) => act({ type: 'edit', actionId })}
        onDecision={decide}
        paused={prefs.paused}
        children={file ? diff : undefined}
      />
    {:else if receipt}
      <ActionRequest
        state={{ status: 'resolved', receipt }}
        {checking}
        onCheck={(actionId) => act({ type: 'check', actionId })}
      />
    {:else if task.status === 'cancelled'}
      <p role="status">
        {file
          ? '已保留原文件。'
          : task.reason === 'denied'
            ? '你已拒绝这次操作，没有发送邀请。'
            : '任务已停止，没有发送邀请。'}
      </p>
    {:else if task.status === 'failed'}
      <p role="alert">{task.reason}</p>
    {/if}
    {#if file && (task.status === 'completed' || task.status === 'cancelled')}
      <details class="file">
        <summary>查看{task.status === 'completed' ? '修改后的文件' : '原文件'}</summary>
        <CodeResult code={file.content} label={file.name} wrap />
      </details>
    {/if}
  </div>
</div>

<style>
  .task {
    min-width: 0;
    margin: 3px 0 10px;
    font-size: 14px;
    line-height: 1.6;
    overflow-wrap: anywhere;
    container-type: inline-size;
  }
  .decision:not(:empty) {
    margin-top: 10px;
  }
  .decision:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 4px;
    border-radius: 14px;
  }
  .file summary {
    cursor: pointer;
    width: fit-content;
    color: var(--label);
    padding-block: 10px;
    font-size: 13px;
  }
  .task:not(.still) :global([data-choice-request]),
  .task:not(.still) :global([data-receipt]),
  .task:not(.still) :global([data-action]) {
    animation: arrive 210ms cubic-bezier(0.2, 0.75, 0.2, 1);
  }
  @keyframes arrive {
    from {
      opacity: 0.2;
      transform: translateY(4px);
    }
  }
</style>
