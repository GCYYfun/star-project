<script>
  import * as ports from '../../src/lib/index.ts';
  let { kind, initial } = $props();
  let config = $state.raw();
  let instance;
  const Component = $derived(ports[kind]);
  const props = $derived(config ?? initial);
  const { items, ...pool } = $derived(props);
  export function patch(next) {
    config = next;
  }
  export function handle() {
    return instance;
  }
</script>

{#if kind === 'Liquid'}
  <ports.Liquid {...pool} class="pool">
    {#each items as item}
      <ports.LiquidItem {...item.params}>
        {#if item.image}
          <img src={item.image} class="blob" alt="" style:transform={item.transform} />
        {:else}
          <button class="blob" style:transform={item.transform} aria-label="blob"></button>
        {/if}
      </ports.LiquidItem>
    {/each}
  </ports.Liquid>
{:else if kind === 'DistortionWave'}
  <ports.DistortionWave {...props} bind:this={instance}>
    <button class="host">From</button>
    {#snippet revealedContent()}<button class="host blue">To</button>{/snippet}
  </ports.DistortionWave>
{:else if ['BorderBeam', 'VoiceBeam', 'ImageGeneration', 'MetalFx'].includes(kind)}
  <Component {...props} bind:this={instance}>
    {#if kind === 'ImageGeneration'}
      <div class="host transparent"></div>
    {:else}
      <button class={['host', { transparent: kind === 'MetalFx' }]}>Sample</button>
    {/if}
  </Component>
{:else if ['MetalText', 'MetalBadge'].includes(kind)}
  <Component {...props}>Metal</Component>
{:else}
  <Component {...props} />
{/if}
