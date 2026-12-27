<script lang="ts">
  import SearchField from './SearchField.svelte';
  let {
    title,
    label,
    count,
    query = $bindable()
  }: { title: string; label: string; count: string; query: string } = $props();
</script>

<div class="heading">
  <div>
    <h1>{title}</h1>
    <p role="status">{query.trim() ? '匹配到 ' : ''}{count}</p>
  </div>
  <SearchField {label} bind:value={query} />
</div>

<style>
  .heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    flex-wrap: wrap;
    margin-bottom: 32px;
  }
  p {
    font-size: 14px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    margin-top: 9px;
  }
  @media (max-width: 640px) {
    .heading {
      margin-bottom: 24px;
    }
  }
</style>
