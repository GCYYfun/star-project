<script lang="ts" generics="Value">
  let {
    title,
    field,
    value,
    items,
    select
  }: {
    title: string;
    field: string;
    value: Value | undefined;
    items: readonly (readonly [Value, string, string?])[];
    select: (selected: Value) => void;
  } = $props();
</script>

<fieldset>
  <legend>{title}</legend>
  <div class="options" data-key={field}>
    {#each items as [key, label, tone]}
      <button type="button" aria-pressed={value === key} title={label} onclick={() => select(key)}>
        {#if tone}<i style:background={tone}></i>{/if}
        {label}
      </button>
    {/each}
  </div>
</fieldset>

<style>
  .options,
  button {
    display: flex;
    align-items: center;
  }
  fieldset {
    min-width: 0;
    display: block;
    padding: 0;
    border: 0;
    margin: var(--aui-control-gap, 21px) 0 0;
  }
  legend {
    font-size: 13px;
    color: var(--muted, color-mix(in srgb, currentColor 75%, transparent));
    margin-bottom: 9px;
    padding: 0;
    font-weight: 495;
  }
  .options {
    gap: 7px;
    flex-wrap: wrap;
  }
  .options button {
    box-sizing: border-box;
    min-width: 0;
    font: inherit;
    cursor: pointer;
    flex: 1 0 auto;
    justify-content: center;
    gap: 7px;
    background: var(--control, color-mix(in srgb, currentColor 5%, transparent));
    padding: 7px 10px;
    color: var(--muted, color-mix(in srgb, currentColor 75%, transparent));
    font-size: 13px;
    border: 1px solid var(--line, color-mix(in srgb, currentColor 16%, transparent));
    line-height: 20px;
    white-space: nowrap;
    border-radius: 9px;
  }
  .options[data-key='rate'],
  .options[data-key='pose'],
  .options[data-key='avatar'] {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .options[data-key='avatarSize'] button,
  .options[data-key='rate'] button,
  .options[data-key='pose'] button,
  .options[data-key='avatar'] button {
    font-size: 12px;
    padding-inline: 3px;
  }
  .options button[aria-pressed='true'] {
    background: var(--selected, color-mix(in srgb, currentColor 14%, transparent));
    color: var(--text, inherit);
    border-color: color-mix(in srgb, var(--subtle, currentColor) 60%, var(--line, transparent));
  }
  .options button:hover {
    color: var(--text, inherit);
    background: var(--hover, color-mix(in srgb, currentColor 9%, transparent));
  }
  .options button:focus-visible {
    outline: 2px solid var(--accent, currentColor);
    outline-offset: 2px;
  }
  .options[data-key='avatarSize'] {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .options:is([data-key='tone'], [data-key='motif']) {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
  .options:is([data-key='tone'], [data-key='motif']) button {
    grid-column: span 2;
    padding-inline: 3px;
    gap: 5px;
  }
  .options:is([data-key='tone'], [data-key='motif']) button:nth-child(n + 4) {
    grid-column: span 3;
  }
  i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex: none;
  }
</style>
