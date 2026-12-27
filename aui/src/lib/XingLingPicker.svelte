<script module lang="ts">
  import {
    xingLingMotifs,
    xingLingTones,
    type XingLingTone,
    type XingLingMotif
  } from './XingLingAvatar.svelte';
  import {
    avatarSizes,
    xingLingStates,
    avatarSpeed,
    type XingLingState
  } from './internal/avatarControls.js';

  const tones = (Object.keys(xingLingTones) as XingLingTone[]).map(
    (key) => [key, xingLingTones[key].label, xingLingTones[key].color] as const
  );
  const motifs = (Object.keys(xingLingMotifs) as XingLingMotif[]).map(
    (key) => [key, xingLingMotifs[key]] as const
  );

  export type XingLingPickerProps = {
    tone?: XingLingTone;
    motif?: XingLingMotif;
    detailed?: boolean;
    state?: XingLingState;
    size?: number;
    speed?: number;
  };
</script>

<script lang="ts">
  import Choices from './internal/Choices.svelte';
  import ParameterRange from './internal/ParameterRange.svelte';

  let {
    tone = $bindable<XingLingTone>('mint'),
    motif = $bindable<XingLingMotif>('plain'),
    detailed = false,
    state = $bindable<XingLingState>('default'),
    size = $bindable(144),
    speed = $bindable(1)
  }: XingLingPickerProps = $props();
</script>

<div class="params" role="group" aria-label="形象参数">
  {#if detailed}
    <Choices
      title="头像尺寸"
      field="avatarSize"
      items={avatarSizes}
      value={size}
      select={(v) => (size = v)}
    />
    <Choices
      title="状态"
      field="pose"
      items={xingLingStates}
      value={state}
      select={(v) => (state = v)}
    />
  {/if}
  <Choices title="配色" field="tone" items={tones} value={tone} select={(v) => (tone = v)} />
  <Choices title="配饰" field="motif" items={motifs} value={motif} select={(v) => (motif = v)} />
  {#if detailed}
    <ParameterRange {...avatarSpeed} value={speed} select={(v) => (speed = v)} />
  {/if}
</div>

<style>
  .params {
    --aui-control-gap: 0px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 21px;
    min-width: 0;
    font: inherit;
  }
</style>
