<script>
  /* Custom color picker in app style: pastel swatches + HSL sliders + hex.
     No native <input type=color> (ugly, and stretched broken in some rows). */
  import { PASTEL_COLORS } from '../lib/store.js';
  import { positionPopover, portal } from '../lib/popover.js';
  let { value = '', onchange, label = '', colors = PASTEL_COLORS, compact = false } = $props();
  let open = $state(false);
  let root; let trigger; let pop;
  let hexText = $state('');

  const hexToHsl = hex => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return { h: 215, s: 55, l: 72 };
    const n = parseInt(m[1], 16);
    let r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = Math.round(h * 60); if (h < 0) h += 360;
    const l = (mx + mn) / 2;
    return { h, s: Math.round(d ? d / (1 - Math.abs(2 * l - 1)) * 100 : 0), l: Math.round(l * 100) };
  };
  const hslToHex = ({ h, s, l }) => {
    s /= 100; l /= 100;
    const k = n => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
    return '#' + [f(0), f(8), f(4)].map(v => v.toString(16).padStart(2, '0')).join('');
  };
  let hsl = $state(hexToHsl(value));
  $effect(() => { if (!open) { hsl = hexToHsl(value); hexText = value || ''; } });
  const pick = hex => { onchange(hex); hexText = hex; hsl = hexToHsl(hex); };
  const fromSliders = () => pick(hslToHex(hsl));
  function fromHex() {
    let v = hexText.trim(); if (v && !v.startsWith('#')) v = '#' + v;
    if (/^#[0-9a-f]{6}$/i.test(v)) pick(v.toLowerCase());
    else hexText = value || '';
  }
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

<span bind:this={root} class="cp" class:compact>
  <button bind:this={trigger} type="button" class="cp-trigger" aria-label={label} title={label}
          aria-expanded={open} onclick={() => open = !open}>
    <span class="cp-dot" class:empty={!value} style={value ? `background:${value}` : ''}></span>
    {#if !compact}<span class="cp-hex">{value}</span>{/if}
  </button>
  {#if open}
    <span bind:this={pop} use:portal class="cp-pop" role="dialog" aria-label={label}>
      <span class="cp-swatches">
        {#each colors as hex}
          <button type="button" class="pastel-swatch" class:on={value === hex}
            style="background:{hex}" title={hex} aria-label={hex}
            onclick={() => { pick(hex); open = false; }}></button>
        {/each}
      </span>
      <span class="cp-preview" style="background:{hslToHex(hsl)}"></span>
      <label class="cp-slider"><span>H</span>
        <input type="range" min="0" max="360" bind:value={hsl.h} oninput={fromSliders}
          style="background:linear-gradient(90deg,#f66,#ff6,#6f6,#6ff,#66f,#f6f,#f66)"></label>
      <label class="cp-slider"><span>S</span>
        <input type="range" min="0" max="100" bind:value={hsl.s} oninput={fromSliders}
          style="background:linear-gradient(90deg,hsl({hsl.h},0%,{hsl.l}%),hsl({hsl.h},100%,{hsl.l}%))"></label>
      <label class="cp-slider"><span>L</span>
        <input type="range" min="5" max="95" bind:value={hsl.l} oninput={fromSliders}
          style="background:linear-gradient(90deg,#111,hsl({hsl.h},{hsl.s}%,50%),#fff)"></label>
      <span class="cp-hexrow">
        <input class="cp-hexinput" bind:value={hexText} placeholder="#8fb3e8"
          aria-label="Hex" onchange={fromHex}
          onkeydown={e => e.key === 'Enter' && (e.preventDefault(), fromHex())}>
        <button type="button" class="cp-done" onclick={() => open = false}>OK</button>
      </span>
    </span>
  {/if}
</span>
