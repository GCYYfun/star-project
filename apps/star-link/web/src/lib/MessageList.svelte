<script lang="ts">
  import Check from '@lucide/svelte/icons/check';
  import Waves from '@lucide/svelte/icons/waves';
  import type { Line } from '@star/contacts';
  import type { LegacyLine } from './link.svelte';
  import Avatar from './Avatar.svelte';

  let { messages }: { messages: (Line | LegacyLine)[] } = $props();
  const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  const date = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
</script>

<section class="messages">
  {#each messages as item, index (item.id)}
    {@const day = date.format(item.time)}
    {#if (!index || day !== date.format(messages[index - 1].time)) && (index || day !== date.format(Date.now()))}
      <p class="day">{day}</p>
    {/if}
    <div class="line" class:mine={item.mine}>
      {#if !item.mine}<Avatar id={item.contact} />{/if}
      <div>
        <p>{item.text}</p>
        <div class="stamp">
          {#if item.source === 'archive'}
            <span>{item.mine ? '发给' : ''}{item.contact === 'keeper' ? '守塔人' : '个人助手'}</span>
          {:else if item.source === 'game'}
            <span><Waves size={13} />来自游戏</span>
          {:else if item.source === 'system'}
            <span>系统消息</span>
          {/if}
          <time datetime={new Date(item.time).toISOString()} title={day}>{clock.format(item.time)}</time>
          {#if item.mine && item.source !== 'archive' && index === messages.length - 1}
            <span><Check size={14} />已送达</span>
          {/if}
        </div>
      </div>
    </div>
  {/each}
</section>
