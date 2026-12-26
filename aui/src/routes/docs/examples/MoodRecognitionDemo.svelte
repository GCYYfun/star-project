<script lang="ts">
  import { MoodRecognitionDemo } from '#lib';
  let { paused }: { paused?: boolean } = $props();
</script>

<MoodRecognitionDemo {paused} />
