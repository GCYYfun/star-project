<script lang="ts">
  import {
    TaskPlan,
    ChatComposer,
    createAttachmentUploads,
    ActionRequest,
    ChoiceRequest,
    type ReasoningLevel,
    createTask,
    applyTaskEvent
  } from 'aui';

  const initial = createTask({
    id: 'task',
    agentId: 'assistant',
    conversationId: 'local',
    createdAt: 0,
    title: 'Meeting plan',
    steps: [{ id: 'slot', title: 'Find a time' }]
  });
  const task = applyTaskEvent(initial, {
    taskId: initial.id,
    revision: 1,
    at: 1000,
    type: 'start',
    label: 'Plan started'
  });
  // The browser test owns the transport and can report after abort.
  let files = $state<File[]>();
  const uploads = createAttachmentUploads(
    () => files ?? [],
    (file, context) =>
      new Promise((resolve, reject) => {
        window.dispatchEvent(
          new CustomEvent('test-upload', { detail: { file, ...context, resolve, reject } })
        );
      })
  );
  let value = $state('');
  let reasoning = $state<ReasoningLevel>('standard');
  let intent = $state('');
</script>

<section aria-label="Task host">
  <TaskPlan
    task={{ ...task, tools: [{ id: 'slots', name: 'Slots', status: 'success', output: 'Two options' }] }}
    paused
    onPause={() => (intent = 'pause')}
  />
  <details data-host-events>
    <summary>Event history</summary>
    {#each task.events as event}<p>{event.label}</p>{/each}
  </details>
  <ChoiceRequest
    choice={{
      id: 'day',
      title: 'Which day?',
      options: [
        { id: 'a', label: 'Busy', disabled: true },
        { id: 'b', label: 'Free' }
      ]
    }}
    onChoose={(request, option) => (intent = request + '/' + option)}
  />
  <ActionRequest
    state={{
      status: 'waiting_approval',
      action: { id: 'invite', title: 'Draft', fields: [{ label: 'To', value: 'Alex' }] }
    }}
    editLabel="Revise"
    onEdit={(id) => (intent = 'edit/' + id)}
    onDecision={(id, decision) => (intent = decision + '/' + id)}
  />
  <ActionRequest
    state={{
      status: 'resolved',
      receipt: { actionId: 'previous', status: 'unknown', detail: 'Awaiting receipt' }
    }}
    onCheck={(id) => (intent = 'check/' + id)}
  />
  <p data-intent>{intent}</p>
</section>
<button onclick={() => (files = [])}>Test uploads</button>
<section aria-label="Composer host">
  <ChatComposer
    bind:value
    bind:files
    uploads={files ? uploads : undefined}
    bind:reasoning
    onSend={(message, level) => {
      intent = level + '/' + message;
      value = '';
    }}
    onVoice={() => (intent = 'voice')}
    onDictate={() => (intent = 'dictate')}
    paused
  />
</section>
