<script>
  /* Select-only chips (docs/STRUCTURE.md): the event form picks from
     library items created in Settings. Typing only filters the list;
     it never creates anything. */
  import Icon from './Icon.svelte';
  import { foldKey } from '../lib/store.js';
  let { values = [], onchange, options = [], metaFor = null, icon = '',
        label = '', placeholder = '', emptyHint = '', single = false,
        removeLabel = v => `Remove ${v}` } = $props();
  let query = $state('');
  let open = $state(false);
  let root;
  const available = $derived(options.filter(o =>
    !values.some(v => foldKey(v) === foldKey(o)) &&
    (!query || foldKey(o).includes(foldKey(query)))));
  function pick(name) {
    onchange(single ? [name] : [...values, name]);
    query = '';
    if (single) open = false;
  }
  const remove = v => onchange(values.filter(x => foldKey(x) !== foldKey(v)));
  const closeOnOutside = e => { if (open && root && !root.contains(e.target)) open = false; };
  const closeOnEsc = e => { if (open && e.key === 'Escape') { e.stopPropagation(); open = false; } };
</script>
<svelte:window onclick={closeOnOutside} onkeydown={closeOnEsc} />

<span bind:this={root} class="chips-input select-chips" data-select-chips={label}>
  {#each values as v (foldKey(v))}
    {@const m = metaFor ? metaFor(v) : null}
    <span class="person-chip form-chip" style="--cat:{m?.color || 'var(--accent)'}" title={v}>
      <Icon name={m?.icon || icon} /><span class="chip-text">{v}</span>
      <button type="button" class="chip-remove" data-remove-chip={v}
        title={removeLabel(v)} aria-label={removeLabel(v)}
        onclick={() => remove(v)}>✕</button>
    </span>
  {/each}
  <span class="suggest select-search">
    <input value={query} {placeholder} aria-label={label} autocomplete="off"
      data-select-search={label}
      oninput={e => { query = e.target.value; open = true; }}
      onfocus={() => open = true}
      onkeydown={e => { if (e.key === 'Enter') e.preventDefault(); }}>
    {#if open}
      <span class="suggest-pop" role="listbox" aria-label={label}>
        {#each available as name}
          {@const m = metaFor ? metaFor(name) : null}
          <button type="button" class="suggest-opt" data-select-option={name}
            onpointerdown={e => { e.preventDefault(); pick(name); }}>
            <span class="person-chip" style="--cat:{m?.color || 'var(--accent)'}" title={name}>
              <Icon name={m?.icon || icon} /><span class="chip-text">{name}</span></span>
          </button>
        {:else}
          <span class="muted select-empty">{emptyHint}</span>
        {/each}
      </span>
    {/if}
  </span>
</span>
