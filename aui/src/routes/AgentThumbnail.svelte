<script lang="ts">
  import { XingLingAvatar, SourceList, StreamingMessage, playText } from '#lib';
  import Composer from './docs/examples/ChatComposer.svelte';
  import Plan from './docs/examples/TaskPlan.svelte';
  import Permission from './docs/examples/PermissionRequest.svelte';
  import type { AgentEntry } from './catalog.js';
  let { slug, paused }: { slug: AgentEntry['slug']; paused: boolean } = $props();

  const line = '输入框可以用 VoiceBeam，让光带随音量起伏。语音对话时，用 VoiceRing 环绕头像。';
  let prefix = $state('');
  $effect(() => {
    if (slug !== 'agent-messages' || paused) return;
    prefix = '';
    return playText(line, (text) => (prefix = text), { rate: 18 });
  });
</script>

<div class="sample">
  {#if slug === 'agent-input'}
    <Composer {paused} />
  {:else if slug === 'agent-progress'}
    <Plan {paused} />
  {:else if slug === 'agent-decisions'}
    <Permission />
  {:else}
    <div class="message">
      <XingLingAvatar size={40} motif="halo" tone="sky" interactive={false} {paused} />
      <div>
        <StreamingMessage
          {paused}
          effect="wave"
          text={paused ? line : prefix}
          status={paused || prefix === line ? 'complete' : 'streaming'}
        />
        <SourceList
          {paused}
          compact
          items={[
            { label: 'VoiceBeam', href: '/docs/voice-beam' },
            { label: 'VoiceRing', href: '/docs/voice-ring' }
          ]}
        />
      </div>
    </div>
  {/if}
</div>

<style>
  .sample {
    width: min(84%, 370px);
    text-align: left;
    min-width: 0;
    container-type: inline-size;
    flex: none;
    font-size: 15px;
  }
  .sample:has(:global([data-plan])) {
    width: min(82%, 226px);
  }
  .message {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr);
    gap: 12px;
    font-size: 15px;
    line-height: 1.82;
  }
  .message :global([data-stream]) {
    display: block;
    min-height: 3.64em;
    margin: 4px 0 12px;
  }
  @container (max-width:320px) {
    .message {
      grid-template-columns: 1fr;
      font-size: 14px;
      gap: 6px;
    }
    .message > :global(:first-child) {
      display: none;
    }
  }
</style>
