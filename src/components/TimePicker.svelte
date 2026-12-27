<script>
  /* Custom time picker: hour + minute columns and quick presets.
     value: 'HH:MM' or '' (no time). No native time input. */
  import Icon from './Icon.svelte';
  import { pad } from '../lib/store.js';
  let { value = '', onchange, label = '', T } = $props();
  let open = $state(false);
  let root;
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const baseMinutes = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
  const minutes = $derived([...new Set([...baseMinutes, ...(value ? [Number(value.slice(3))] : [])])].sort((a,b)=>a-b));
  const presets = ['09:00', '12:00', '17:00', '18:00', '20:00', '23:59'];
  const curH = $derived(value ? Number(value.slice(0, 2)) : 9);
  const curM = $derived(value ? Number(value.slice(3)) : 0);
  const set = (h, m) => onchange(`${pad(h)}:${pad(m)}`);
  const closeOnOutside = e => { if (open && root && !root.contains(e.target)) open = false; };
  const closeOnEsc = e => { if (open && e.key === 'Escape') { e.stopPropagation(); open = false; } };
</script>
<svelte:window onclick={closeOnOutside} onkeydown={closeOnEsc} />

<span bind:this={root} class="picker">
  <button type="button" class="picker-trigger" aria-label={label} aria-expanded={open}
          onclick={() => open = !open}>
    <Icon name="clock" /><span>{value || T.noTime}</span>
  </button>
  {#if open}
    <span class="picker-pop time-pop" role="dialog" aria-label={label}>
      <span class="time-cols">
        <span class="time-col" aria-label={T.hour}>
          {#each hours as h}
            <button type="button" class="time-opt" class:on={value && curH === h}
              onclick={() => set(h, curM)}>{pad(h)}</button>
          {/each}
        </span>
        <span class="time-colon">:</span>
        <span class="time-col" aria-label={T.minute}>
          {#each minutes as m}
            <button type="button" class="time-opt" class:on={value && curM === m}
              onclick={() => set(curH, m)}>{pad(m)}</button>
          {/each}
        </span>
      </span>
      <span class="time-presets">
        {#each presets as p}
          <button type="button" class="time-preset" class:on={value === p}
            onclick={() => { onchange(p); open = false; }}>{p}</button>
        {/each}
      </span>
      <span class="picker-foot">
        <button type="button" onclick={() => { onchange(''); open = false; }}>{T.noTime}</button>
        <button type="button" class="primary" onclick={() => open = false}>{T.doneBtn}</button>
      </span>
    </span>
  {/if}
</span>
