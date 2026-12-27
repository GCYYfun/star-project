<script lang="ts">
  import { untrack } from 'svelte';
  import { ActionRequest, CodeResult, type ActionState, type PermissionDecision } from '#lib';
  let { paused, initial = 'diff' }: { paused?: boolean; initial?: 'diff' | 'invite' | 'delayed' } =
    $props();
  const patch = '-<XingLingAvatar />\n+<XingLingAvatar state={busy ? "working" : "default"} />';
  function request(): ActionState {
    if (initial === 'delayed')
      return {
        status: 'resolved',
        receipt: { actionId: 'invite', status: 'unknown', detail: '邀请已提交，尚未收到发送结果。' }
      };
    const action =
      initial === 'diff'
        ? {
            id: 'edit',
            title: '应用这处修改？',
            description: '回复时切换头像状态。仅修改示例文件。',
            fields: []
          }
        : {
            id: 'invite',
            title: '发送日历邀请？',
            description: '仅向下列参会人发送一次邀请。',
            fields: [
              { label: '主题', value: '设计评审' },
              { label: '收件人', value: 'Alex Chen' },
              { label: '时间', value: '下周三 10:00 – 10:30' }
            ]
          };
    return { status: 'waiting_approval', action };
  }
  let state = $state<ActionState>(untrack(request));

  function decide(actionId: string, decision: PermissionDecision) {
    if (state.status !== 'waiting_approval' || state.action.id !== actionId) return;
    const approved = decision === 'allow';
    const detail =
      actionId === 'edit'
        ? approved
          ? '已更新示例文件。'
          : '已保留原文件。'
        : approved
          ? '已发送邀请。'
          : '没有发送邀请。';
    state = {
      status: 'resolved',
      receipt: { actionId, status: approved ? 'success' : 'rejected', detail }
    };
  }
  function check(actionId: string) {
    if (
      state.status !== 'resolved' ||
      state.receipt.status !== 'unknown' ||
      state.receipt.actionId !== actionId
    )
      return;
    // In a real application, look up the existing operation by ID.
    state = { status: 'resolved', receipt: { actionId, status: 'success', detail: '已确认邀请送达。' } };
  }
</script>

{#snippet diff()}
  <CodeResult label="src/Assistant.svelte" code={patch} diff wrap />
{/snippet}
<ActionRequest
  {state}
  {paused}
  onDecision={decide}
  onCheck={check}
  allowLabel={initial === 'diff' ? '应用修改' : '确认发送'}
  denyLabel={initial === 'diff' ? '保留原文件' : '拒绝'}
  children={initial === 'diff' ? diff : undefined}
/>
