<script lang="ts">
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import LayoutGrid from '@lucide/svelte/icons/layout-grid';
  import MessagesSquare from '@lucide/svelte/icons/messages-square';
  import Bot from '@lucide/svelte/icons/bot';
  import AudioLines from '@lucide/svelte/icons/audio-lines';
  import Droplets from '@lucide/svelte/icons/droplets';
  import Orbit from '@lucide/svelte/icons/orbit';
  import Images from '@lucide/svelte/icons/images';
  import Scan from '@lucide/svelte/icons/scan';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import { components, categories } from './registry.js';
  import type { LayoutProps } from './$types';
  let { children }: LayoutProps = $props();
  const icons = {
    agent: MessagesSquare,
    identity: Bot,
    voice: AudioLines,
    liquid: Droplets,
    surface: Orbit,
    image: Images,
    signals: Scan
  };
  const links = [
    { href: '/docs', title: '组件总览', icon: LayoutGrid, count: components.length },
    ...categories.map((c) => ({
      href: '/docs?group=' + c.id,
      title: c.title,
      icon: icons[c.id],
      count: c.items.length
    }))
  ];
  const current = $derived(
    components.find((c) => c.slug === page.params.component)?.group ?? page.url.searchParams.get('group')
  );
  const selected = $derived(links.find((link) => link.href === '/docs?group=' + current) ?? links[0]);
</script>

<div class="docs">
  <nav aria-label="文档分类">
    <strong>开发文档</strong>
    {#each links as link, i}
      {#if i === 1}<span>组件分类</span>{/if}
      <a href={link.href} aria-current={selected === link ? 'location' : undefined}>
        <link.icon size={16} strokeWidth={1.7} />{link.title} <small>{link.count}</small>
      </a>
    {/each}
    <label>
      <selected.icon size={16} />
      <select aria-label="组件分类" value={selected.href} onchange={(e) => goto(e.currentTarget.value)}>
        {#each links as link}<option value={link.href}>{link.title} · {link.count}</option>{/each}
      </select>
      <ChevronDown size={16} />
    </label>
  </nav>
  <div class="content">{@render children()}</div>
</div>

<style>
  .docs {
    display: grid;
    grid-template-columns: 184px minmax(0, 1fr);
    align-items: start;
    gap: clamp(32px, 4vw, 62px);
  }
  nav {
    display: grid;
    gap: 3px;
    position: sticky;
    top: 28px;
  }
  strong {
    font-size: 15px;
    font-weight: 590;
    padding: 5px 10px 15px;
  }
  span {
    font-size: 12px;
    color: var(--muted);
    padding: 22px 11px 7px;
  }
  a {
    height: 39px;
    padding-inline: 11px;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 14px;
    border-radius: 10px;
    color: var(--label);
  }
  a:hover {
    color: var(--text);
    background: var(--card);
  }
  a[aria-current] {
    color: var(--text);
    background: var(--tile);
    font-weight: 550;
  }
  small {
    margin-left: auto;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    font-size: 12px;
    font-weight: 430;
  }
  .content {
    min-width: 0;
  }
  label {
    display: none;
  }
  @media (max-width: 920px) {
    .docs {
      display: block;
    }
    nav {
      display: block;
      position: static;
      margin-bottom: 23px;
    }
    a,
    span,
    strong {
      display: none;
    }
    label {
      display: flex;
      position: relative;
      align-items: center;
      color: var(--label);
    }
    label :global(svg) {
      pointer-events: none;
      position: absolute;
      left: 13px;
    }
    label :global(svg:last-child) {
      left: auto;
      right: 12px;
    }
    select {
      appearance: none;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--card);
      font-size: 14px;
      height: 40px;
      width: 100%;
      padding-inline: 39px;
      cursor: pointer;
    }
  }
</style>
