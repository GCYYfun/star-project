<script lang="ts">
  import type { Session } from './session.svelte';

  let {
    session,
    resident,
    disabled = false
  }: { session: Session; resident: string; disabled?: boolean } = $props();
  let changing = $state(false);
  const enabled = $derived(session.invitations.includes(resident));

  async function change(event: Event & { currentTarget: HTMLInputElement }) {
    const next = event.currentTarget.checked;
    event.currentTarget.checked = enabled;
    changing = true;
    try {
      await session.suggestions(resident, next);
    } finally {
      changing = false;
    }
  }
</script>

<label title="每位居民每天至多提议一次，开工前仍要你同意。关闭会撤回未开工的提议。">
  <input
    type="checkbox"
    checked={enabled}
    disabled={disabled || changing || !session.connected}
    onchange={change}
  />
  接收共建邀请
</label>

<style>
  label {
    display: inline-flex;
    align-items: center;
    font: inherit;
    min-height: 30px;
    gap: 6px;
    cursor: pointer;
  }
  input {
    width: 15px;
    height: 15px;
    margin: 0;
    accent-color: var(--gold, #196457);
  }
</style>
