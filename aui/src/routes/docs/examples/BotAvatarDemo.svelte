<script lang="ts">
  import { BotAvatarDemo } from '#lib';
  let { paused }: { paused?: boolean } = $props();
</script>

<BotAvatarDemo variant="team" seeds={[0.17, 0.42, 0.64, 0.9]} {paused} />
