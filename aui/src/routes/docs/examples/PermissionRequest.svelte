<script lang="ts">
  import { PermissionRequest, type PermissionStatus } from '#lib';
  const scopes = {
    calendar: { title: '允许读取日历吗？', scope: '仅查询下周的空闲时段，不读取会议内容。' },
    files: { title: '允许读取会议记录吗？', scope: '仅查看「设计评审.md」，用于整理上次讨论的待办。' },
    location: { title: '允许使用当前位置吗？', scope: '仅本次查询附近的咖啡店，结束后不保留位置。' }
  };
  let { initial = 'calendar' }: { initial?: keyof typeof scopes } = $props();
  let status = $state<PermissionStatus>('pending');
</script>

<PermissionRequest
  {...scopes[initial]}
  {status}
  onDecision={(decision) => (status = decision === 'allow' ? 'approved' : 'denied')}
/>
