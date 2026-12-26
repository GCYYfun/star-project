<script lang="ts">
  import { BorderBeam, ThinkingOrb, VoiceBeam, VoiceRing } from 'aui';
  let level = $state(0);
  let active = $state(true);
  let second = $state(false);
  let trace = $state<string[]>([]);
  const input = $derived({ level });
  const listen = () => level;
  function record(event: string) {
    trace.push(event);
  }
</script>

<section aria-label="Playback">
  <button onclick={() => (second = true)}>Mount another orb</button>
  <button onclick={() => (level = level === 0 ? 0.94 : 0)}>Input</button>
  <button onclick={() => (active = !active)}>Toggle beams</button>
  <div class="pair">
    <ThinkingOrb state="weaving" />
    {#if second}<ThinkingOrb state="weaving" />{/if}
  </div>
  <div class="pair">
    <VoiceRing size={116} {...input} />
    <VoiceRing size={116} level={listen} />
  </div>
  <div class="pair">
    <VoiceBeam
      {...input}
      {active}
      onActivate={() => record('voice-in')}
      onDeactivate={() => record('voice-out')}
    >
      <button class="host">Talk</button>
    </VoiceBeam>
    <VoiceBeam level={listen} {active}>
      <button class="host">Reference</button>
    </VoiceBeam>
  </div>
  <BorderBeam {active} onActivate={() => record('border-in')} onDeactivate={() => record('border-out')}>
    <button class="host" onclick={() => record('host')}>Inside</button>
  </BorderBeam>
  <output aria-label="Log">{trace.join(',')}</output>
</section>

<style>
  .pair {
    display: flex;
    gap: 20px;
    margin-bottom: 12px;
  }
  .host {
    width: 180px;
    height: 50px;
    border-radius: 25px;
  }
</style>
