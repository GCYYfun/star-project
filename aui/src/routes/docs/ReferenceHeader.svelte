<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  let {
    title,
    label,
    parent,
    description,
    sections
  }: {
    title: string;
    label: string;
    parent?: { href: string; label: string };
    description: string;
    sections: [string, string][];
  } = $props();
</script>

<nav aria-label="面包屑">
  <a href="/docs">组件总览</a><ChevronRight size={14} />
  {#if parent}
    <a href={parent.href}>{parent.label}</a><ChevronRight size={14} />
  {/if}
  <span aria-current="page">{label}</span>
</nav>
<h1>{title}</h1>
<p>{description}</p>
<nav class="sections" aria-label="本页目录">
  {#each sections as [id, text]}
    <a href={'#' + id}>{text}</a>
  {/each}
</nav>

<style>
  nav {
    display: flex;
    align-items: center;
    gap: 7px;
    flex-wrap: wrap;
    font-size: 13px;
    color: var(--muted);
  }
  a:hover,
  .sections a:hover {
    color: var(--ui-highlight);
  }
  h1 {
    margin: 19px 0 10px;
    overflow-wrap: anywhere;
  }
  p {
    color: var(--label);
    line-height: 1.8;
    max-width: 70ch;
  }
  .sections {
    gap: 6px 25px;
    margin: 13px 0 20px;
  }
  .sections a {
    font-size: 14px;
    color: var(--text);
    line-height: 32px;
    text-decoration: underline;
    text-underline-offset: 5px;
    text-decoration-color: var(--subtle);
  }
</style>
