<script lang="ts">
  import {
    XingLingAvatar,
    XingLingPicker,
    type XingLingTone,
    type XingLingMotif,
    type BotAvatarState
  } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let tone = $state<XingLingTone>('mint');
  let motif = $state<XingLingMotif>('plain');
  let pose = $state<BotAvatarState>('default');
  let size = $state(144);
  let speed = $state(1);
</script>

<div class="xingling-demo">
  <div class="composition">
    <div class="portrait"><XingLingAvatar {tone} {motif} state={pose} {size} {speed} {paused} /></div>
    <div class="parameters">
      <strong>参数设置</strong>
      <XingLingPicker detailed bind:tone bind:motif bind:state={pose} bind:size bind:speed />
    </div>
  </div>
</div>

<style>
  .xingling-demo {
    container-type: inline-size;
    width: 100%;
    min-width: 0;
  }
  .composition {
    display: grid;
    grid-template-columns: 1fr minmax(245px, 37%);
    align-items: center;
  }
  .portrait {
    display: grid;
    place-items: center;
    min-height: 252px;
  }
  .parameters {
    border-left: 1px solid #8884;
    padding: 5px 0 5px 26px;
  }
  strong {
    display: block;
    margin-bottom: 20px;
    font-size: 15px;
    font-weight: 560;
  }
  @container (max-width:550px) {
    .composition {
      grid-template-columns: 100%;
    }
    .parameters {
      padding: 20px 0 0;
      border-top: 1px solid #8884;
      border-left: 0;
    }
  }
</style>
