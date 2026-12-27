<script>
  /* Multi-select chips with suggestions: pick from saved/places or type
     and press Enter (comma too for people) to add another chip. Each
     chip carries its color+icon identity and a remove X. */
  import Icon from './Icon.svelte';
  import SuggestInput from './SuggestInput.svelte';
  import { foldKey } from '../lib/store.js';
  let { values = [], onchange, placeholder = '', saved = [], places = false,
        icon = '', label = '', metaFor = null, splitOnComma = false,
        onDeleteSaved = null, onUndoSaved = null,
        deleteLabel, deletedLabel, undoLabel, removeLabel = v => `Remove ${v}` } = $props();
  let draft = $state('');
  const available = $derived(saved.filter(s =>
    !values.some(v => foldKey(v) === foldKey(s))));
  function add(raw) {
    const parts = splitOnComma ? String(raw).split(',') : [raw];
    const next = [...values];
    for (const part of parts) {
      const name = part.normalize('NFC').trim();
      if (name && !next.some(v => foldKey(v) === foldKey(name))) next.push(name);
    }
    draft = '';
    if (next.length !== values.length) onchange(next);
  }
  const remove = v => onchange(values.filter(x => foldKey(x) !== foldKey(v)));
  function onKey(e) {
    if (e.key === 'Enter' || (splitOnComma && e.key === ',')) {
      e.preventDefault(); add(draft);
    } else if (e.key === 'Backspace' && !draft && values.length) {
      remove(values[values.length - 1]);
    }
  }
</script>

<span class="chips-input" data-chips={label}>
  {#each values as v (foldKey(v))}
    {@const m = metaFor ? metaFor(v) : null}
    <span class="person-chip form-chip" style="--cat:{m?.color || 'var(--accent)'}" title={v}>
      <Icon name={m?.icon || icon} /><span class="chip-text">{v}</span>
      <button type="button" class="chip-remove" data-remove-chip={v}
        title={removeLabel(v)} aria-label={removeLabel(v)}
        onclick={() => remove(v)}>✕</button>
    </span>
  {/each}
  <span class="chips-draft" onkeydown={onKey}
        onfocusout={e => { if (!e.currentTarget.contains(e.relatedTarget)) add(draft); }}>
    <SuggestInput {label} {icon} {placeholder} {places} saved={available} {metaFor}
      value={draft} onchange={v => draft = v} onpick={add}
      {onDeleteSaved} {onUndoSaved} {deleteLabel} {deletedLabel} {undoLabel} />
  </span>
</span>
