<script lang="ts">
  import { onMount } from 'svelte';
  import InteractiveRenderer from 'aui/interactive/renderer';
  import { StreamingCompiler, InteractiveRuntime } from 'aui/interactive';

  const runtime = new InteractiveRuntime('consumer', {
    images: { bad: '//invalid.example/secret.png', missing: '/not-found.svg' }
  });
  const frame = new StreamingCompiler('consumer').finish(
    'complete',
    [
      '<img src="https://invalid.example/literal">',
      '@ui {"type":"slider","id":"n","min":0,"max":4,"step":0.5,"initial":1,"label":"输入"}',
      '@ui {"type":"metric","label":"三倍","value":["*","$n",3]}',
      '@ui {"type":"image","dataRef":"bad","alt":"不可用的图"}',
      '@ui {"type":"image","dataRef":"missing","alt":"丢失的图"}',
      '@ui {"type":"image","src":"https://invalid.example/direct","alt":"远程加载"}',
      '@ui {"type":"approve","id":"action"}',
      '末尾'
    ].join('\n')
  );
  // Use the same decoded JSON an application would keep in its reactive message list.
  const history = $state([JSON.parse(JSON.stringify(frame))]);
  if (!runtime.receive(history[0])) throw new Error('Invalid answer');
  let changes = $state(0);
  let mounted = $state(false);
  onMount(() => {
    mounted = true;
  });
</script>

<section data-ready={mounted}>
  <InteractiveRenderer {runtime} onInput={() => changes++}>
    {#snippet renderItem(item, defaultView)}
      {#if item.type === 'metric'}
        <output data-custom>{item.label}是 {item.display}</output>
      {:else}
        {@render defaultView()}
      {/if}
    {/snippet}
  </InteractiveRenderer>
  <span data-changes>{changes}</span>
</section>
