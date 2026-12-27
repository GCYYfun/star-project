<script lang="ts">
  import RelatedLinks from '../../ui/RelatedLinks.svelte';
  import CodeBlock from '../../CodeBlock.svelte';
  import { usePreferences } from '../../preferences.svelte.js';
  import { components } from '../registry.js';
  import LifecycleExample from '../LifecycleExample.svelte';
  import source from '../LifecycleExample.svelte?raw';
  const prefs = usePreferences();
  const code = source.replace("from '#lib'", "from 'aui'").trim();
  const states = [
    [
      'queued → running',
      'start 启动任务。tool_start 可并行发起多项查询，分别用 tool_result 或 tool_error 更新。所有活动调用结束后才可 advance 到下一步。'
    ],
    [
      'running ⇄ paused',
      'pause 暂停执行，resume 继续。宿主负责暂停时钟或暂存结果。组件的 paused 属性仅控制视觉动效。'
    ],
    [
      'waiting_input',
      'ask 提供一组有唯一标识的选项，choose 必须匹配当前请求和一个可用选项。选择后回到 running。'
    ],
    [
      'waiting_approval',
      'review 固定操作内容。改选通过新 ask 作废旧操作。deny 结束任务。用户确认并通过宿主校验后，才能用 submit 记录提交。'
    ],
    [
      'submitted → unknown',
      '已提交的操作不能重发或直接标为取消。连接中断时用 receipt 记录 unknown，保留原动作 ID。'
    ],
    [
      'completed / failed',
      '最后一步的 success 回执完成任务，中间步骤的成功回执推进到下一步。rejected、expired 和 failed 以失败结束并保留原因。无外部提交的流程使用 complete 或 fail。'
    ],
    ['cancelled', '提交前用 cancel 停止。终态忽略后续事件。重新尝试应重新核验输入和权限。']
  ];
  const types = [
    [
      'AgentMessage · MessagePart',
      '消息以 id、conversationId、role 和时间标记归属。parts 按呈现顺序排列，可包含 text、code、image、activity、tool、permission、choice、action、receipt 和 task。'
    ],
    [
      'AgentTask · TaskStep',
      'createTask 接收 TaskSpec。任务有独立身份，步骤按数组顺序展示。stepIndex 从零开始，完成进度只计入已完成的步骤。'
    ],
    [
      'TaskEvent · TaskChange',
      '用 applyTaskEvent(task, event) 得到下一版。每条事件都有 taskId、revision、at（毫秒）和可公开的 label。按 revision 递增 1 投递，时间不回退。'
    ],
    [
      'TaskTool · TaskChoice',
      '每次工具调用单独更新。每次选择使用新的请求 ID，回传 requestId 与 optionId。'
    ],
    [
      'TaskAction · TaskReceipt',
      '动作只携带可展示的字段。回执通过 actionId 关联原操作，可附 reference。真实参数、幂等性、业务权限和恢复由宿主管理。'
    ]
  ];
</script>

<svelte:head><title>任务生命周期 · AUI 开发文档</title></svelte:head>
<h1>任务生命周期</h1>
<p>每次任务都有独立的标识和修订号。通过事件回放，查看一次会议邀请如何从计划、授权推进到回执核对。</p>
<h2 id="events">事件回放</h2>
<div class="demo"><div><LifecycleExample paused={prefs.paused} /></div></div>
<RelatedLinks
  title="相关示例"
  links={[
    { label: '体验安排会议', href: '/chat?demo=meeting' },
    { label: '核对延迟送达的邀请', href: '/examples?demo=meeting&delivery=delayed' }
  ]}
/>
<h2>消息与任务类型</h2>
<dl>
  {#each types as [name, description]}<dt><code>{name}</code></dt>
    <dd>{description}</dd>{/each}
</dl>
<h2>状态与允许的操作</h2>
<dl>
  {#each states as [name, description]}<dt><code>{name}</code></dt>
    <dd>{description}</dd>{/each}
</dl>
<p class="note">
  如果函数返回原对象，事件没有生效。检查任务标识、阶段、操作编号和修订号。遇到缺失版本，先向宿主恢复记录，再继续应用。已提交但结果未知时，只核对原操作。
</p>
<RelatedLinks
  title="组件文档"
  links={components
    .filter((c) => c.group === 'tasks' || c.group === 'requests')
    .map((c) => ({ label: c.name, href: '/docs/' + c.slug }))}
/>
<h2>回放示例源码</h2>
<CodeBlock {code} title="LifecycleExample.svelte" />

<style>
  h1 {
    margin: 0 0 12px;
  }
  p,
  dd {
    color: var(--label);
    line-height: 1.8;
    max-width: 50em;
  }
  h2 {
    margin: 34px 0 15px;
  }
  .demo {
    background: var(--card);
    padding: clamp(16px, 4vw, 42px);
    border-radius: var(--panel-radius);
  }
  .demo > div {
    max-width: 485px;
    margin: auto;
  }
  dl {
    display: grid;
    grid-template-columns: 32% minmax(0, 1fr);
    margin: 0;
    font-size: 14px;
  }
  dd,
  dt {
    margin: 0;
    padding: 14px 0;
    border-top: 1px solid var(--line);
  }
  dt {
    padding-right: 16px;
    overflow-wrap: anywhere;
    font-size: 13px;
    line-height: 1.8;
  }
  .note {
    padding-left: 16px;
    border-left: 2px solid var(--subtle);
    margin-top: 14px;
    font-size: 14px;
  }

  @media (max-width: 690px) {
    dl {
      display: block;
    }
    dt {
      padding-bottom: 6px;
    }
    dd {
      border: none;
      padding-top: 0;
    }
  }
</style>
