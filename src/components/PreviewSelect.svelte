<script>
  /* Select with visual previews. options: [{value, label, icon?, shape?,
     line?, color?}]. */
  import Icon from './Icon.svelte';
  let { value = '', options = [], onchange, label = '' } = $props();
  let open = $state(false);
  let root;
  const current = $derived(options.find(o => o.value === value) || options[0] || { value: '', label: '' });
  const closeOnOutside = e => { if (open && root && !root.contains(e.target)) open = false; };
  const closeOnEsc = e => { if (open && e.key === 'Escape') { e.stopPropagation(); open = false; } };
</script>
<svelte:window onclick={closeOnOutside} onkeydown={closeOnEsc} />

{#snippet preview(o)}
  <span class="pv">
    {#if o.icon}<Icon name={o.icon} />{/if}
    {#if o.shape}<span class="pv-marker shape-{o.shape}" style="background:{o.color || 'var(--accent)'}"></span>{/if}
    {#if o.line}<span class="pv-line line-{o.line}" style="--cat:{o.color || 'var(--accent)'}"><span class="pv-seg"></span></span>{/if}
    {#if o.color && !o.shape && !o.line}<span class="pv-dot" style="background:{o.color}"></span>{/if}
  </span>
{/snippet}

<span bind:this={root} class="picker preview-select">
  <button type="button" class="picker-trigger" aria-label={label} aria-expanded={open}
          onclick={() => open = !open}>
    {@render preview(current)}
    <span class="pv-label">{current.label}</span>
    <span class="pv-caret">▾</span>
  </button>
  {#if open}
    <span class="picker-pop pv-pop" role="listbox" aria-label={label}>
      {#each options as o}
        <button type="button" class="pv-opt" class:on={value === o.value} role="option"
          aria-selected={value === o.value}
          onclick={() => { onchange(o.value); open = false; }}>
          {@render preview(o)}
          <span>{o.label}</span>
        </button>
      {/each}
    </span>
  {/if}
</span>
