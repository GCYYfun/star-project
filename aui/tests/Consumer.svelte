<script lang="ts">
  import { SourceList, CodeResult } from 'aui';
  import { BorderBeam, VoiceBeam, VoiceRing, ImageGeneration, Liquid, LiquidItem, MetalFx } from 'aui';
  import { AgentActivity, type AgentPhase } from 'aui';
  import {
    ToolCall,
    PermissionRequest,
    StreamingMessage,
    type StreamEffect,
    streamEffects,
    type ToolCallStatus,
    type PermissionStatus,
    type PermissionDecision,
    type StreamStatus
  } from 'aui';
  let decision = $state<PermissionDecision>();
  let permission = $state<PermissionStatus>('pending');
  let tool = $state<ToolCallStatus>('error');
  let streamState = $state<StreamStatus>('streaming');
  let prefix = $state('<em>raw</em>\n  text');
  let expanded = $state(false);
  let style = $state<StreamEffect>('fade');
  let testText = $state('abc');
  let state = $state<StreamStatus>('streaming');
  let freeze = $state(false);
  import TaskConsumer from './TaskConsumer.svelte';
  import Playback from './Playback.svelte';
  let playback = $state(false);

  let clicks = $state(0);
  let phase = $state<AgentPhase>('streaming');
  let output = $state('Draft');
  let fraction = $state<number>();
  let pause = $state(false);
  const liquid = $derived({ fill: clicks % 2 ? '#38bdf8' : '#dbeafe', blur: 4 + clicks });
  let image = $state('');
  let revealed = $state(true);
  let level = $state(0);
  let failure = $state('');
  let gold = $state(true);
  let metals = $state(false);
  let stream = $state.raw<MediaStream>();
  let connected = $state(false);
  let trackState = $state<MediaStreamTrackState>();
  function connect() {
    const ctx = new AudioContext();
    const sink = ctx.createMediaStreamDestination();
    const tone = ctx.createOscillator();
    tone.connect(sink);
    tone.start();
    stream = sink.stream;
    connected = true;
  }
</script>

{#if playback}
  <Playback />
{:else}
  <button onclick={() => (playback = true)}>Test playback</button>
  <section aria-label="Assistant">
    <AgentActivity
      {phase}
      paused={pause}
      label={phase === 'streaming' ? 'Writing' : 'Stopped'}
      progress={fraction}
    >
      {#snippet actions(current)}
        {#if current === 'streaming'}
          <button onclick={() => (phase = 'cancelled')}>Stop writing</button>
        {:else}
          <button onclick={() => (phase = 'streaming')}>Resume writing</button>
        {/if}
      {/snippet}
      <p>{output}</p>
    </AgentActivity>
    <button onclick={() => (output += ' text')}>Receive text</button>
    <button onclick={() => (fraction = 0.5)}>Half done</button>
    <button onclick={() => (fraction = Number.NaN)}>Unknown progress</button>
    <button onclick={() => (pause = !pause)}>Toggle motion</button>
    <AgentActivity phase="waiting" label="Review required" progress={1} />
  </section>
  <BorderBeam paused><button onclick={() => clicks++}>Count {clicks}</button></BorderBeam>
  <BorderBeam size="line" paused><input aria-label="Message" /></BorderBeam>
  <Liquid><LiquidItem><button onclick={() => clicks++}>Add</button></LiquidItem></Liquid>
  <Liquid {...liquid} data-liquid-probe="">
    <LiquidItem x={clicks * 11}><span>Independent</span></LiquidItem>
  </Liquid>
  <VoiceBeam {level} stream={connected ? stream : null} paused>
    <div style="width:250px; height:80px">Volume</div>
  </VoiceBeam>
  <VoiceRing {level} stream={connected ? stream : null} paused />
  <button onclick={() => (level = 1)}>Loud</button>
  <button onclick={connect}>Connect</button>
  <button onclick={() => (connected = false)}>Disconnect</button>
  <button onclick={() => (trackState = stream?.getAudioTracks()[0].readyState)}>Check</button>
  <output>{trackState}</output>
  <input aria-label="Source" bind:value={image} />
  {#if image}
    <button onclick={() => (revealed = !revealed)}>Toggle target</button>
    <ImageGeneration
      images={[image]}
      {revealed}
      alt="Target"
      onImageError={(src) => (failure = src)}
      onCycle={(e) => {
        if (e.phase === 'visible') failure = '';
      }}
    />
  {/if}
  {#if failure}<p role="alert">Failed {failure}</p>{/if}
  <button onclick={() => (metals = true)}>Show metals</button>
  {#if metals}
    <div>
      <MetalFx paused preset="silver">
        <button style="width:135px;height:52px;border-radius:40px">First</button>
      </MetalFx>
      <MetalFx paused preset={gold ? 'gold' : 'chromatic'}>
        <button style="width:135px;height:52px;border-radius:40px" onclick={() => (gold = !gold)}>
          Second
        </button>
      </MetalFx>
    </div>
  {/if}
  <section aria-label="Tools">
    <PermissionRequest
      title="Read sample"
      scope="One day"
      status={permission}
      disabled={!!decision}
      onDecision={(value) => (decision = value)}
    />
    <p data-choice>{decision}</p>
    <button onclick={() => (permission = decision === 'allow' ? 'approved' : 'denied')}>
      Acknowledge
    </button>
    <button
      onclick={() => {
        decision = undefined;
        permission = 'pending';
      }}
    >
      Ask again
    </button>
    <ToolCall
      paused
      name="Lookup"
      error="Timed out"
      input="A & B"
      output="Matches"
      status={tool}
      bind:open={expanded}
      onRetry={() => (tool = 'running')}
    >
      <span>Rendered result</span>
    </ToolCall>
    <button onclick={() => (tool = 'success')}>Resolve</button>
    <button onclick={() => (tool = 'cancelled')}>Cancel lookup</button>
    <span data-open>{expanded}</span>
    <StreamingMessage paused status={streamState} text={prefix} />
    <button onclick={() => (prefix += '!')}>Append</button>
    <button onclick={() => (streamState = 'error')}>Interrupt stream</button>
  </section>
  <TaskConsumer />
  <section aria-label="Results">
    <SourceList
      limit={1}
      items={[
        { label: 'Guide', href: '/guide' },
        { label: 'Website', href: 'https://example.org/' },
        { label: 'Invalid', href: 'javascript:void(0)' },
        { label: 'Empty', href: ' ' }
      ]}
    />
    <CodeResult code={'<b>Hello</b>\nSecond line'} lineNumbers />
  </section>
  <section aria-label="Arrivals">
    <select aria-label="Effect" bind:value={style}>
      {#each streamEffects as key}<option value={key}>{key}</option>{/each}
    </select>
    <textarea aria-label="Text prefix" bind:value={testText}></textarea>
    <button onclick={() => (freeze = !freeze)}>Freeze text motion</button>
    <button onclick={() => (state = 'complete')}>Finish text</button>
    <button onclick={() => (state = 'stopped')}>Stop text</button>
    <button onclick={() => (state = 'error')}>Fail text</button>
    <button onclick={() => (state = 'streaming')}>Write text</button>
    <StreamingMessage text={testText} effect={style} status={state} paused={freeze || undefined} />
  </section>
{/if}
