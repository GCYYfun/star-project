<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { createRunner } from '../chat/runner.js';
  import { scenes, type SceneId } from '../chat/scenes.js';
  import { newAnswer, type Turn } from '../chat/conversation.js';
  import Exchange from '../chat/Exchange.svelte';
  let { scene, delayedDelivery = false }: { scene: SceneId; delayedDelivery?: boolean } = $props();
  let turn = $state<Turn>({
    files: [],
    delayedDelivery: untrack(() => delayedDelivery),
    text: untrack(() => scenes[scene].prompt),
    reasoning: 'standard',
    answer: newAnswer('example', 'standard')
  });
  // Reuse the Chat host. Keying this component by scene disposes timers and
  // outstanding local work before the next scenario begins.
  const runner = createRunner(() => {});
  onMount(() => {
    runner.respond(turn);
    return runner.destroy;
  });
</script>

<Exchange
  {turn}
  streamEffect="fade"
  streamSpeed={1}
  tone="mint"
  motif="plain"
  interact={runner.interact}
  current
  onRetry={() => runner.respond(turn, true)}
  decide={runner.decide}
/>
