<script lang="ts">
  import type { fieldsFor } from './reference.js';
  import SearchField from '../ui/SearchField.svelte';
  let { fields }: { fields: ReturnType<typeof fieldsFor> } = $props();
  let query = $state('');
  const matched = $derived(
    fields.filter((row) =>
      [row.field, row.type, row.description].some((value) =>
        value.toLowerCase().includes(query.trim().toLowerCase())
      )
    )
  );
</script>

<section id="api">
  <div class="bar">
    <h2>API <small>{fields.length}</small></h2>
    {#if fields.length > 12}<SearchField bind:value={query} label="筛选属性" />{/if}
  </div>
  <table aria-label="组件属性">
    <thead><tr><th scope="col">属性</th><th scope="col">类型</th><th scope="col">说明</th></tr></thead>
    <tbody>
      {#each matched as row (row.field)}
        <tr data-field={row.field}>
          <th scope="row">
            <code>{row.field}</code>{#if row.required}<span>必填</span>{/if}
          </th>
          <td><code>{row.type}</code></td>
          <td>{row.description}</td>
        </tr>
      {:else}
        <tr><td colspan="3"><span role="status">没有匹配的属性</span></td></tr>
      {/each}
    </tbody>
  </table>
</section>

<style>
  section {
    margin-top: 40px;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 12px;
    justify-content: space-between;
    flex-wrap: wrap;
    margin-bottom: 15px;
  }
  small {
    font-weight: 440;
    font-size: 13px;
    color: var(--muted);
    margin-left: 4px;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    text-align: left;
    table-layout: fixed;
    color: var(--label);
    font-size: 14px;
    line-height: 1.7;
  }
  tr {
    border-bottom: 1px solid var(--line);
  }
  thead {
    color: var(--muted);
    font-size: 13px;
  }
  th,
  td {
    vertical-align: top;
    padding: 13px 15px 13px 0;
    overflow-wrap: anywhere;
  }
  th {
    font-weight: 520;
  }
  th:first-child {
    width: 24%;
  }
  th:nth-child(2) {
    width: 35%;
  }
  th[scope='row'] {
    color: var(--text);
  }
  td:last-child {
    padding-right: 0;
  }
  span {
    font-size: 11px;
    color: var(--ui-highlight);
    font-weight: 460;
    display: inline-block;
    margin-left: 8px;
  }
  code {
    font-size: 13px;
  }
  @media (max-width: 640px) {
    table,
    tbody {
      display: block;
    }
    thead {
      position: absolute;
      clip-path: inset(50%);
      width: 1px;
      height: 1px;
      overflow: hidden;
    }
    tr {
      display: flex;
      flex-wrap: wrap;
      gap: 5px 12px;
      padding: 12px 0;
    }
    th:first-child {
      width: auto;
    }
    th,
    td {
      padding: 0;
      min-width: 0;
    }
    td:nth-child(2) {
      color: var(--muted);
    }
    td:last-child {
      flex-basis: 100%;
    }
  }
</style>
