<script lang="ts">
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  let { title, links }: { title: string; links: { label: string; href: string }[] } = $props();
</script>

{#if links.length}
  <nav aria-label={title}>
    <h2>{title}</h2>
    {#each links as link}
      <a href={link.href}>{link.label} <ArrowRight size={14} /></a>
    {/each}
  </nav>
{/if}

<style>
  nav {
    margin-block: 30px;
    display: flex;
    align-items: baseline;
    column-gap: 23px;
    row-gap: 6px;
    flex-wrap: wrap;
  }
  h2 {
    font-size: 13px;
    color: var(--muted);
    font-weight: 500;
    letter-spacing: 0;
  }
  a {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 14px;
    line-height: 32px;
    font-weight: 490;
  }
  a :global(svg) {
    color: var(--muted);
  }
  a:hover,
  a:hover :global(svg) {
    color: var(--ui-highlight);
  }
  @media (max-width: 620px) {
    h2 {
      width: 100%;
    }
    nav {
      column-gap: 16px;
    }
  }
</style>
