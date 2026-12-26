<script lang="ts">
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import AtSign from '@lucide/svelte/icons/at-sign';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Search from '@lucide/svelte/icons/search';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import Plus from '@lucide/svelte/icons/plus';
  import Square from '@lucide/svelte/icons/square';
  import { BorderBeam, BorderBeamDemo } from '#lib';
  import { pulseStyle, type Settings } from './catalog.js';
  let {
    settings: s,
    paused,
    mini = false
  }: { settings: Settings; paused: boolean; mini?: boolean } = $props();
  let active = $state(true);
  let cardActive = $state(false);
  $effect.pre(() => {
    if (s.beamScene !== 'card') cardActive = false;
  });
  let text = $state('');
  let person = $state(false);
  const beam = $derived({
    size: s.size,
    colorVariant: s.color,
    look: s.look,
    strength: s.strength,
    duration: s.duration,
    paused
  });
</script>

{#if !mini && s.beamScene !== 'input'}
  <div class="beam-preview">
    <BorderBeamDemo
      {...beam}
      card={s.beamScene === 'card'}
      style={s.size === 'pulse-outside' ? pulseStyle : ''}
      active={s.beamScene === 'examples' || cardActive}
    />
    {#if s.beamScene === 'card'}
      <button
        class="small-btn play"
        aria-pressed={cardActive}
        onclick={() => (cardActive = !cardActive)}
      >
        {cardActive ? '关闭边光' : '开启边光'}
      </button>
    {/if}
  </div>
{:else}
  <div class={['beams', { mini }]}>
    <BorderBeam
      {...beam}
      {active}
      style={'width:100%;' + (s.size === 'pulse-outside' ? pulseStyle : '')}
      borderRadius={s.size === 'sm' || s.size === 'line' ? 46 : mini ? 15 : 22}
    >
      {#if s.size === 'sm'}
        <button class="generate" onclick={() => (active = !active)}>
          <Sparkles size={18} />{active ? '停止生成' : '开始生成'}
        </button>
      {:else if s.size === 'line'}
        <label class="search">
          <Search size={18} /><input type="search" aria-label="搜索" placeholder="Search" />
        </label>
      {:else}
        <form
          onsubmit={(e) => {
            e.preventDefault();
            active = !active;
          }}
        >
          {#if mini}<AtSign size={12} />{/if}
          <input
            aria-label="任务描述"
            placeholder={person ? 'Ask anything…' : 'Build anything…'}
            bind:value={text}
          />
          <div class="actions">
            {#if !mini}<button
                class="plus"
                type="button"
                aria-label="清空并新建"
                onclick={() => (text = '')}
              >
                <Plus size={16} />
              </button>{/if}
            <button type="button" onclick={() => (person = !person)}>
              {person ? 'Chat' : 'Agent'}
              <ChevronDown size={mini ? 10 : 14} />
            </button>
            {#if mini}<span>Auto <ChevronDown size={10} /></span>{/if}
            <button class="send" aria-label={active ? '关闭边光' : '开启边光'}>
              {#if active && !mini}<Square size={11} fill="currentColor" />{:else}<ArrowUp
                  size={mini ? 13 : 18}
                  strokeWidth={2.4}
                />{/if}
            </button>
          </div>
        </form>
      {/if}
    </BorderBeam>
    {#if mini}
      <div class="lower">
        <BorderBeam {paused} size="sm" borderRadius={19}>
          <div class="spark"><Sparkles size={16} /></div>
        </BorderBeam>
        <BorderBeam {paused} size="line" borderRadius={22} duration={3.1} style="width:100%">
          <div class="search"><Search size={14} /> Search</div>
        </BorderBeam>
      </div>
    {/if}
  </div>
{/if}

<style>
  .beam-preview {
    width: calc(100% - 40px);
    min-width: 0;
    display: flex;
    justify-content: center;
    align-items: center;
  }
  .beam-preview .play {
    position: absolute;
    bottom: 28px;
    inset-inline: 0;
    margin: auto;
    width: max-content;
  }
  .beams {
    width: min(88%, 380px);
    font-size: 15px;
  }
  .beams:has(.generate) {
    width: max-content;
  }
  form,
  .generate,
  .search {
    background: var(--surface);
    border-radius: 22px;
    color: var(--muted);
    box-shadow: inset 0 0 0 1px var(--glass);
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 21px;
    padding: 19px 14px 13px;
  }
  form > input {
    padding: 0 6px;
  }
  input {
    flex: auto;
    width: 100%;
    border: none;
    background: none;
    outline: none;
    color: var(--text);
    min-width: 0;
  }
  input::placeholder {
    color: var(--muted);
  }
  form:focus-within,
  .search:focus-within {
    box-shadow: inset 0 0 0 1px var(--subtle);
  }
  .actions,
  .generate,
  .search,
  button,
  span {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  button,
  span {
    border-radius: 30px;
    padding: 0 12px;
    height: 31px;
    background: var(--glass);
    font-size: 13px;
    color: var(--label);
  }
  .actions button:hover {
    background: var(--selected);
  }
  button.send,
  .actions .plus {
    width: 31px;
    align-items: center;
    justify-content: center;
    padding: 0;
  }
  button.send {
    margin-left: auto;
    background: var(--text);
    color: var(--bg);
  }
  button.send:hover {
    background: var(--muted);
  }
  .generate,
  .search {
    height: 50px;
    padding: 0 20px;
    border-radius: 44px;
    font-size: 15px;
    color: var(--label);
  }
  .generate {
    min-width: 144px;
    justify-content: center;
  }
  .mini {
    width: min(78%, 256px);
    font-size: 11px;
  }
  .mini form {
    padding: 10px;
    gap: 10px;
    border-radius: 15px;
  }
  .mini form > input {
    padding: 0;
  }
  .mini .actions,
  .mini button,
  span {
    gap: 4px;
  }
  .mini button,
  .mini span {
    height: 21px;
    padding: 0 7px;
    font-size: 10px;
  }
  .mini .send {
    width: 21px;
    padding: 0;
  }
  .lower {
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr);
    gap: 13px;
    align-items: center;
    width: 94%;
    margin: 17px auto 0;
  }
  .spark {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 19px;
    background: var(--surface);
    color: var(--label);
    box-shadow: inset 0 0 0 1px var(--glass);
  }
  .mini .search {
    height: 32px;
    font-size: 11px;
    color: var(--muted);
    padding: 0 12px;
  }
</style>
