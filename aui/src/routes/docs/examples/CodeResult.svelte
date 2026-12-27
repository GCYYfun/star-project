<script lang="ts">
  import { CodeResult } from '#lib';
  let { initial = 'numbered' }: { initial?: 'numbered' | 'diff' | 'plain' | 'wrap' } = $props();
  const original = '<XingLingAvatar />';
  const avatar = '<XingLingAvatar tone="sky" motif="halo" state={busy ? "working" : "default"} />';
  const change = '-' + original + '\n+' + avatar;
  const source = $derived(
    [
      '<script>',
      "  import { XingLingAvatar } from 'aui';",
      '  let { busy } = $props();',
      '<' + '/script>',
      '',
      ...(initial === 'wrap'
        ? [avatar]
        : [
            '<XingLingAvatar',
            '  tone="sky" motif="halo"',
            '  state={busy ? "working" : "default"}',
            '/>'
          ])
    ].join('\n')
  );
</script>

<CodeResult
  code={initial === 'diff' ? change : source}
  label="Assistant.svelte"
  diff={initial === 'diff'}
  wrap={initial === 'wrap'}
  lineNumbers={initial === 'numbered'}
/>
