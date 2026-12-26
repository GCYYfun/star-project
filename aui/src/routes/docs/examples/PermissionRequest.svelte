<script lang="ts">
  import { PermissionRequest, type PermissionStatus } from '#lib';
  let status = $state<PermissionStatus>('pending');
</script>

<PermissionRequest
  title="允许读取示例日历吗？"
  scope="仅读取周五下午的空忙时段，用于查找会议时间。"
  {status}
  onDecision={(choice) => (status = choice === 'allow' ? 'approved' : 'denied')}
/>
{#if status !== 'pending'}
  <button type="button" onclick={() => (status = 'pending')}>再次请求</button>
{/if}

<style>
  button {
    display: block;
    margin: 16px auto 0;
    font: inherit;
    font-size: 13px;
    color: inherit;
    background: none;
    border: 1px solid #8886;
    border-radius: 20px;
    padding: 8px 15px;
    cursor: pointer;
  }
</style>
