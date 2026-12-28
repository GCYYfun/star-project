<script lang="ts">
  import MonitorSmartphone from '@lucide/svelte/icons/monitor-smartphone';
  import X from '@lucide/svelte/icons/x';
  import type { Session } from '@star/contacts';

  let { session }: { session: Session } = $props();
  let dialog: HTMLDialogElement;
  let issued = $state('');
  let code = $state('');
  let pending = $state<'issue' | 'pair' | null>(null);
  let expired = $state(false);
  let error = $state('');

  $effect(() => {
    if (!issued) return;
    const timer = setTimeout(() => {
      issued = '';
      expired = true;
    }, 120000);
    return () => clearTimeout(timer);
  });

  function reset() {
    code = issued = error = '';
    expired = false;
  }

  async function issue() {
    pending = 'issue';
    expired = false;
    error = '';
    const value = await session.issueCode();
    if (dialog.open) {
      issued = value;
      if (!value) error = session.error;
    }
    pending = null;
  }

  async function pair() {
    if (pending || !session.connected || !/^[0-9]{8}$/.test(code)) return;
    pending = 'pair';
    error = '';
    if (!(await session.pair(code))) {
      if (dialog.open) error = session.error;
      pending = null;
    }
  }
</script>

<button class="device-button" aria-label="连接设备" title="连接设备" onclick={() => dialog.showModal()}>
  <MonitorSmartphone size={18} /><span>连接设备</span>
</button>
<dialog bind:this={dialog} aria-labelledby="devices-title" onclose={reset}>
  <div class="top">
    <h2 id="devices-title">连接设备</h2>
    <button class="close" aria-label="关闭" onclick={() => dialog.close()}><X size={19} /></button>
  </div>
  <h3>在另一台设备上继续</h3>
  <p>只在自己的设备上使用配对码。配对码 2 分钟内有效，只能使用一次。</p>
  {#if issued}
    <output aria-label="当前身份的配对码">{issued}</output>
  {:else}
    {#if expired}<p role="status">配对码已过期，请重新生成。</p>{/if}
    <button class="issue" disabled={!session.connected || !!pending} onclick={issue}>
      {pending === 'issue' ? '正在生成…' : '生成配对码'}
    </button>
  {/if}

  <hr />
  <h3>在本机连接已有身份</h3>
  <p>连接后，此浏览器中的游戏和 Star Link 会一起切换身份。原有会话仍保存在原账号中。</p>
  <div class="pair">
    <input
      aria-label="配对码"
      placeholder="8 位配对码"
      inputmode="numeric"
      autocomplete="one-time-code"
      maxlength="8"
      bind:value={code}
      onkeydown={(e) => {
        if (e.key === 'Enter' && !e.isComposing) void pair();
      }}
    />
    <button disabled={!!pending || !session.connected || !/^[0-9]{8}$/.test(code)} onclick={pair}>
      {pending === 'pair' ? '正在连接…' : '连接此身份'}
    </button>
  </div>
  {#if error}<p role="alert">{error}</p>{/if}
</dialog>

<style>
  dialog {
    padding: 24px 28px 30px;
    border: 0;
    border-radius: 18px;
    color: var(--ink);
    background: var(--paper);
    width: min(430px, 100% - 28px);
    max-width: none;
    box-shadow: 0 12px 48px #0f35382b;
  }
  dialog::backdrop {
    background: #0e2d31a6;
  }
  .top,
  .pair {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .close {
    width: 42px;
    height: 42px;
    margin: -4px -10px -4px 0;
    justify-content: center;
    border-radius: 50%;
  }
  .close:hover,
  .issue:hover:not(:disabled) {
    background: #e8f1e9;
  }
  h2 {
    font-size: 1.24rem;
  }
  h3 {
    font-size: 0.98rem;
    margin: 24px 0 5px;
    font-weight: 600;
  }
  p {
    color: var(--muted);
    font-size: 0.88rem;
    line-height: 1.65;
  }
  p[role='alert'] {
    color: #8e3524;
    margin: 12px 0 0;
  }
  hr {
    margin: 24px 0;
    border: none;
    border-top: 1px solid var(--line);
  }
  .issue,
  .pair,
  output {
    margin-top: 14px;
  }
  .issue,
  .pair button {
    font-size: 0.88rem;
    min-height: 44px;
    padding: 8px 15px;
    border-radius: 10px;
  }
  .issue {
    color: var(--focus);
    border: 1px solid #aac6b8;
  }
  .pair button {
    flex: none;
    color: white;
    background: var(--focus);
  }
  .pair button:hover:not(:disabled) {
    background: #103f37;
  }
  output {
    display: block;
    font-size: 1.65rem;
    font-weight: 600;
    color: var(--focus);
    letter-spacing: 0.17em;
    font-variant-numeric: tabular-nums;
    user-select: all;
  }
  input {
    width: 100%;
    min-width: 0;
    font: inherit;
    color: inherit;
    caret-color: var(--focus);
    border: 1px solid #aac6b8;
    padding: 9px 12px;
    border-radius: 10px;
  }
  input::placeholder {
    color: #62746f;
  }
  @media (max-width: 380px) {
    dialog {
      padding: 18px;
    }
    .pair button {
      padding-inline: 10px;
    }
  }
</style>
