<script>
  /* Text input with suggestions: saved values first, optional live place
     search (OpenStreetMap Nominatim, free, no key) like Google Calendar.
     Free text always allowed. Saved values can be deleted with the red
     X shown on hover/focus; deletion is undoable from the same popover. */
  import Icon from './Icon.svelte';
  import { foldKey } from '../lib/store.js';
  let { value = '', onchange, onpick = null, placeholder = '', saved = [], places = false,
        icon = '', label = '', onDeleteSaved = null, onUndoSaved = null,
        metaFor = null,
        deleteLabel = v => `Delete saved “${v}”`,
        deletedLabel = v => `Deleted “${v}”`, undoLabel = 'Undo' } = $props();
  let open = $state(false);
  let root;
  let remote = $state([]);
  let lastDeleted = $state('');
  let timer; let seq = 0; let aborter;
  const local = $derived.by(() => {
    const q = foldKey(value);
    return saved.filter(s => s && foldKey(s) !== q &&
      (!q || foldKey(s).includes(q))).slice(0, 6);
  });
  function onInput(e) {
    onchange(e.target.value);
    open = true;
    if (!places) return;
    clearTimeout(timer);
    const q = e.target.value.trim();
    if (q.length < 3) { remote = []; return; }
    const mySeq = ++seq;
    timer = setTimeout(async () => {
      aborter?.abort(); aborter = new AbortController();
      try {
        const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=' +
          encodeURIComponent(q), { headers: { Accept: 'application/json' }, signal: aborter.signal });
        if (!r.ok) throw new Error(r.status);
        const data = await r.json();
        if (mySeq === seq) remote = data.map(p => p.display_name).filter(Boolean);
      } catch { if (mySeq === seq) remote = []; }
    }, 450);
  }
  const pick = s => { if (onpick) onpick(s); else onchange(s); open = false; remote = []; };
  function removeSaved(s) {
    onDeleteSaved?.(s);
    lastDeleted = s;
    open = true;
  }
  function undoDelete() {
    if (lastDeleted) onUndoSaved?.(lastDeleted);
    lastDeleted = '';
  }
  const closeOnOutside = e => { if (open && root && !root.contains(e.target)) open = false; };
  const closeOnEsc = e => { if (open && e.key === 'Escape') { e.stopPropagation(); open = false; } };
</script>
<svelte:window onclick={closeOnOutside} onkeydown={closeOnEsc} />

<span bind:this={root} class="suggest">
  <input {value} {placeholder} aria-label={label} autocomplete="off"
    oninput={onInput} onfocus={() => open = true}
    onblur={() => setTimeout(() => { if (!lastDeleted) open = false; }, 180)}>
  {#if open && (local.length || remote.length || lastDeleted)}
    <span class="suggest-pop" role="listbox">
      {#each local as s}
        <span class="suggest-row">
          <button type="button" class="suggest-opt" onpointerdown={e => { e.preventDefault(); pick(s); }}>
            {#if metaFor}{@const m = metaFor(s)}
              <span class="person-chip" style="--cat:{m.color}" title={s}><Icon name={m.icon} /><span class="chip-text">{s}</span></span>
            {:else}{#if icon}<Icon name={icon} />{/if}<span>{s}</span>{/if}
          </button>
          {#if onDeleteSaved}
            <button type="button" class="saved-delete" data-delete-saved={s}
              title={deleteLabel(s)} aria-label={deleteLabel(s)}
              onpointerdown={e => { e.preventDefault(); e.stopPropagation(); removeSaved(s); }}>✕</button>
          {/if}
        </span>
      {/each}
      {#each remote as s}
        <button type="button" class="suggest-opt remote" onpointerdown={e => { e.preventDefault(); pick(s); }}>
          <Icon name="pin" /><span>{s}</span>
        </button>
      {/each}
      {#if lastDeleted}
        <span class="saved-undo" role="status">
          <span>{deletedLabel(lastDeleted)}</span>
          <button type="button" data-undo-saved
            onpointerdown={e => { e.preventDefault(); undoDelete(); }}>{undoLabel}</button>
        </span>
      {/if}
    </span>
  {/if}
</span>
