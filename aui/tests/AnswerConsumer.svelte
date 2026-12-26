<script lang="ts">
  import { onMount } from 'svelte';
  import { AnswerView } from 'aui';
  import { createAnswerStream } from 'aui/answer';

  const answer = createAnswerStream('consumer', {
    images: { bad: '//invalid.example/secret.png', missing: '/not-found.svg' }
  });
  answer.push(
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
  answer.finish();
  let changes = $state(0);
  let mounted = $state(false);
  onMount(() => {
    mounted = true;
  });
</script>

<section data-ready={mounted}>
  <AnswerView runtime={answer.runtime} onInput={() => changes++}>
    {#snippet renderItem(item, defaultView)}
      {#if item.type === 'metric'}
        <output data-custom>{item.label}是 {item.display}</output>
      {:else}
        {@render defaultView()}
      {/if}
    {/snippet}
  </AnswerView>
  <span data-changes>{changes}</span>
</section>
