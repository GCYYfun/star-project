<script lang="ts">
  import {
    XingLingPicker,
    xingLingTones,
    xingLingMotifs,
    type XingLingTone,
    type XingLingMotif
  } from '#lib';
  let tone = $state<XingLingTone>('iris');
  let motif = $state<XingLingMotif>('quantum');
</script>

<div class="picker">
  <XingLingPicker bind:tone bind:motif />
  <output>{xingLingTones[tone].label} · {xingLingMotifs[motif]}</output>
</div>

<style>
  .picker {
    margin: auto;
    width: min(100%, 350px);
  }
  output {
    display: block;
    margin-top: 18px;
    text-align: center;
    font: inherit;
    font-size: 14px;
  }
</style>
