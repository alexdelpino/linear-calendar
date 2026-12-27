<script>
  /* Icon library picker: grouped minimal SVG grid. */
  import Icon from './Icon.svelte';
  import { ICON_GROUPS } from '../lib/icons.js';
  import { positionPopover, portal } from '../lib/popover.js';
  let { value = '', onchange, label = '' } = $props();
  let open = $state(false);
  let root; let trigger; let pop;
  const shown = $derived(value || 'star');
  const closeOnOutside = e => { if (open && root && !root.contains(e.target) && !(pop && pop.contains(e.target))) open = false; };
  const closeOnEsc = e => { if (open && e.key === 'Escape') { e.stopPropagation(); open = false; } };
  $effect(() => {
    if (!open) return;
    const place = () => positionPopover(trigger, pop);
    place(); requestAnimationFrame(place);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true); };
  });
</script>
<svelte:window onclick={closeOnOutside} onkeydown={closeOnEsc} />
<span bind:this={root} class="picker icon-picker">
  <button bind:this={trigger} type="button" class="picker-trigger icon-trigger" aria-label={label}
          aria-expanded={open} title={value}
          onclick={() => open = !open}>
    <Icon name={shown} /><span class="pv-caret">▾</span>
  </button>
  {#if open}
    <span bind:this={pop} use:portal class="picker-pop icon-pop" role="listbox" aria-label={label}>
      {#each ICON_GROUPS as [group, names]}
        <span class="icon-group">{group}</span>
        <span class="icon-grid">
          {#each names as name}
            <button type="button" class="icon-cell" class:on={value === name} role="option"
              aria-selected={value === name} aria-label={name} title={name}
              onclick={() => { onchange(name); open = false; }}>
              <Icon {name} />
            </button>
          {/each}
        </span>
      {/each}
    </span>
  {/if}
</span>
