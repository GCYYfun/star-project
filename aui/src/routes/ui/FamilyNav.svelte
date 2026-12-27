<script lang="ts">
  import { families, familyKinds, type FamilySlug } from '../catalog.js';
  import Mark from '../Mark.svelte';
  let { current }: { current: FamilySlug } = $props();
  let menu: HTMLElement;
  $effect(() => {
    void current;
    const active = menu.querySelector<HTMLElement>('[aria-current]');
    if (!active) return;
    if (
      active.offsetTop < menu.scrollTop ||
      active.offsetTop + active.clientHeight > menu.scrollTop + menu.clientHeight
    ) {
      menu.scrollTop = active.offsetTop - menu.clientHeight / 2;
    }
  });
</script>

<nav bind:this={menu} aria-label="组件库分类">
  {#each familyKinds as [kind, label]}
    <h2>{label}</h2>
    {#each families.filter((f) => f.kind === kind) as family}
      <a href={'/' + family.slug} aria-current={current === family.slug ? 'page' : undefined}>
        <div><Mark slug={family.slug} /></div>
        {family.name}
      </a>
    {/each}
  {/each}
</nav>

<style>
  nav {
    position: sticky;
    top: 22px;
    max-height: calc(100svh - 44px);
    overflow-y: auto;
    scrollbar-width: thin;
    align-self: start;
    padding: 0 6px 12px;
    scrollbar-color: var(--line) transparent;
  }
  h2 {
    margin: 22px 8px 8px;
    color: var(--muted);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0;
  }
  h2:first-child {
    margin-top: 0;
  }
  a {
    display: flex;
    align-items: center;
    gap: 9px;
    height: 39px;
    border-radius: 12px;
    font-size: 13px;
    color: var(--label);
    padding: 0 8px;
    white-space: nowrap;
  }
  a:hover {
    background: var(--card);
  }
  a[aria-current] {
    background: var(--tile);
    color: var(--text);
  }
  a div {
    width: 24px;
    height: 24px;
    flex: none;
  }
  a :global(.mark) {
    transform-origin: top left;
    transform: scale(0.56);
    background: var(--hover);
  }
  @media (max-width: 1199px) {
    nav {
      display: none;
    }
  }
</style>
