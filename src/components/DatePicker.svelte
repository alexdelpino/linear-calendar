<script>
  /* Custom date / month picker in app style. value: 'YYYY-MM-DD' or
     'YYYY-MM' in month mode. No native date input. */
  import Icon from './Icon.svelte';
  import { pad, daysInMonth, parse, iso } from '../lib/store.js';
  let { value = '', onchange, label = '', T, mode = 'date' } = $props();
  let open = $state(false);
  let root;
  const today = iso(new Date());
  let view = $state(null); // {y, m}
  $effect(() => {
    if (open && !view) {
      const base = value ? parse(mode === 'month' ? value + '-01' : value) : new Date();
      view = { y: base.getFullYear(), m: base.getMonth() };
    }
    if (!open) view = null;
  });
  const display = $derived(!value ? '—' : mode === 'month'
    ? `${T.monthsFull[Number(value.slice(5)) - 1]} ${value.slice(0, 4)}`
    : (() => { const d = parse(value); return `${d.getDate()} ${T.months[d.getMonth()]} ${d.getFullYear()}`; })());
  const cells = $derived.by(() => {
    if (!view) return [];
    const first = new Date(view.y, view.m, 1);
    const offset = (first.getDay() + 6) % 7; // Monday first
    const dim = daysInMonth(view.y, view.m);
    return [...Array(offset).fill(null), ...Array.from({ length: dim }, (_, i) => i + 1)];
  });
  const nav = n => { const d = new Date(view.y, view.m + n, 1); view = { y: d.getFullYear(), m: d.getMonth() }; };
  const pickDay = d => { onchange(`${view.y}-${pad(view.m + 1)}-${pad(d)}`); open = false; };
  const pickMonth = m => { onchange(`${view.y}-${pad(m + 1)}`); open = false; };
  const closeOnOutside = e => { if (open && root && !root.contains(e.target)) open = false; };
  const closeOnEsc = e => { if (open && e.key === 'Escape') { e.stopPropagation(); open = false; } };
</script>
<svelte:window onclick={closeOnOutside} onkeydown={closeOnEsc} />

<span bind:this={root} class="picker">
  <button type="button" class="picker-trigger" aria-label={label} aria-expanded={open}
          onclick={() => open = !open}>
    <Icon name="calendar" /><span>{display}</span>
  </button>
  {#if open && view}
    <span class="picker-pop" role="dialog" aria-label={label}>
      <span class="picker-head">
        <button type="button" class="picker-nav" aria-label="‹" onclick={() => nav(mode === 'month' ? -12 : -1)}>‹</button>
        <strong>{mode === 'month' ? view.y : `${T.monthsFull[view.m]} ${view.y}`}</strong>
        <button type="button" class="picker-nav" aria-label="›" onclick={() => nav(mode === 'month' ? 12 : 1)}>›</button>
      </span>
      {#if mode === 'month'}
        <span class="picker-months">
          {#each T.months as name, m}
            <button type="button" class="picker-month"
              class:on={value === `${view.y}-${pad(m + 1)}`}
              onclick={() => pickMonth(m)}>{name}</button>
          {/each}
        </span>
      {:else}
        <span class="picker-weekdays">
          {#each T.weekdays as wd}<span>{wd}</span>{/each}
        </span>
        <span class="picker-days">
          {#each cells as d}
            {#if d === null}<span class="picker-day empty"></span>
            {:else}
              {@const date = `${view.y}-${pad(view.m + 1)}-${pad(d)}`}
              <button type="button" class="picker-day" class:on={value === date}
                class:today={date === today}
                class:weekend={[0, 6].includes(new Date(view.y, view.m, d).getDay())}
                onclick={() => pickDay(d)}>{d}</button>
            {/if}
          {/each}
        </span>
        <span class="picker-foot">
          <button type="button" onclick={() => { onchange(today); open = false; }}>{T.today}</button>
        </span>
      {/if}
    </span>
  {/if}
</span>
