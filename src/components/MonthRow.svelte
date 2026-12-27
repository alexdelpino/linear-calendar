<script>
  import Icon from './Icon.svelte';
  import { appState, hiddenCats, styleOf, countdown,
           pad, iso, parse, daysInMonth, matchesFilters, BOARD_RANGES, addDays,
           personMeta, locationMeta, deliveryMeta, eventPeople, eventLocations, STATUS, layoutLabels } from '../lib/store.js';
  import { strings } from '../lib/i18n.js';
  const T = $derived(strings($appState.settings.lang));
  let { year, month, inst, selecting, onSometime, onOpenSometime } = $props();

  const dim = $derived(daysInMonth(year, month));
  const st = $derived($appState.settings);
  const disp = $derived(st.display || {});
  const offset = $derived(st.layout === 'stacked' ? (new Date(year, month, 1).getDay() + 6) % 7 : 0);
  const isWeekendDay = d => { const w = new Date(year, month, d).getDay(); return w === 0 || w === 6; };
  const colUnits = $derived.by(() => {
    // Offset columns are Mon..Sun before day 1: hidden weekends get 0 too.
    const u = Array.from({ length: offset }, (_, i) => !st.showWeekends && i >= 5 ? 0 : 1);
    for (let d = 1; d <= 31; d++) u.push(!st.showWeekends && d <= dim && isWeekendDay(d) ? 0 : 1);
    // Stacked: constant 37 units so weekday columns align across months.
    if (st.layout === 'stacked') while (u.length < 37) u.push(1);
    return u;
  });
  const padUnits = $derived(Math.max(0, colUnits.length - offset - 31));
  const isHiddenDay = d => !st.showWeekends && d >= 1 && d <= dim && isWeekendDay(d);
  const totalUnits = $derived(colUnits.reduce((a, b) => a + b, 0));
  const gridCols = $derived(colUnits.map(u => u ? 'minmax(0,1fr)' : 'minmax(0,0fr)').join(' '));
  /* Centre of a day cell, as % of the days area: the dot marks the exact day. */
  const centrePct = day =>
    (colUnits.slice(0, offset + day - 1).reduce((a, b) => a + b, 0) +
     (colUnits[offset + day - 1] || 0) / 2) / totalUnits * 100;

  const mStart = $derived(`${year}-${pad(month + 1)}-01`);
  const mEnd = $derived(`${year}-${pad(month + 1)}-${pad(dim)}`);
  const monthInst = $derived(inst.filter(e => e.start <= mEnd && e.end >= mStart));

  /* Every event is a dot-line: dot on the exact start day, line to the end
     dot, label above (or below). Single-day = one dot + label that may
     overflow into neighbouring cells. Lanes reserve room for the label so
     labels never wrap vertically or collide. */
  const unitCentre = day =>
    colUnits.slice(0, offset + day - 1).reduce((a, b) => a + b, 0) +
    (colUnits[offset + day - 1] || 0) / 2;
  function secondaryParts(e) {
    const parts = [];
    if (disp.daysLeft !== false && e.status !== 'done')
      parts.push(countdown(e, new Date(), st.lang, $appState).text);
    if (disp.time && e.time) parts.push(e.time);
    if (disp.people && e.people) parts.push(e.people);
    return parts.join(' · ');
  }
  const segs = $derived.by(() => {
    const list = monthInst
      .filter(e => { // hide events that fall entirely on hidden weekend days
        const a = Math.max(1, e.start <= mStart ? 1 : parse(e.start).getDate());
        const b = Math.min(dim, e.end >= mEnd ? dim : parse(e.end).getDate());
        for (let d = a; d <= b; d++) if (!isHiddenDay(d)) return true;
        return false;
      })
      .map(e => ({ e,
        s: Math.max(1, e.start <= mStart ? 1 : parse(e.start).getDate()),
        en: Math.min(dim, e.end >= mEnd ? dim : parse(e.end).getDate()),
        multi: e.start !== e.end,
        contL: e.start < mStart, contR: e.end > mEnd }))
      .map(seg => { while (seg.s < seg.en && isHiddenDay(seg.s)) seg.s++;
                    while (seg.en > seg.s && isHiddenDay(seg.en)) seg.en--; return seg; })
      .map(seg => ({ ...seg,
        x: unitCentre(seg.s), xEnd: unitCentre(seg.en),
        title: seg.e.title, showName: disp.name !== false,
        secondary: secondaryParts(seg.e),
        iconsOn: disp.icon !== false, iconCount: disp.icon === false ? 0 : 1 +
          (disp.people ? eventPeople(seg.e).length : 0) +
          eventLocations(seg.e).length + (seg.e.delivery ? 1 : 0) }));
    // Interval-packed lanes over reserved label+line intervals; crowding
    // hides secondary info, abbreviates titles, shrinks font (store.js).
    return layoutLabels(list, totalUnits).laid;
  });
  const lanes = $derived(segs.length ? Math.max(...segs.map(s => s.lane)) + 1 : 0);
  const today = iso(new Date());
  const key = $derived(`${year}-${pad(month + 1)}`);
  const sometimeEvents = $derived($appState.events.filter(v => {
    if (v.sometime !== key || $hiddenCats.has(v.category) ||
        !matchesFilters($appState, v)) return false;
    const days = BOARD_RANGES[st.filters?.range] ?? null;
    if (days === null) return true;
    const today = iso(new Date());
    return key >= today.slice(0, 7) && key <= addDays(today, days).slice(0, 7);
  }));

</script>

<div class="month-row" class:month-even={month % 2 === 1}
     class:current-month={year === new Date().getFullYear() && month === new Date().getMonth()}
     data-month-row={month} style="--lanes:{lanes}"
     id={year === new Date().getFullYear() && month === new Date().getMonth() ? 'current-month' : undefined}>
  <div class="month-label">{T.months[month]}<small>{year}</small></div>
  <div class="days" data-month={month} data-year={year} data-offset={offset}
       data-total-units={totalUnits} data-units={colUnits.join(",")} style="grid-template-columns:{gridCols};--total-units:{totalUnits}">
    {#each Array(offset) as _}<div class="cell empty"></div>{/each}
    {#each Array(31) as _, i}
      {@const d = i + 1}
      {#if d > dim}
        <div class="cell empty"></div>
      {:else}
        {@const date = `${year}-${pad(month + 1)}-${pad(d)}`}
        <div class="cell" class:weekend={isWeekendDay(d)}
             class:no-weekend={isWeekendDay(d) && !st.showWeekends}
             class:today={date === today}
             class:selecting={selecting && date >= selecting[0] && date <= selecting[1]}
             data-date={date}>
          <span class="day-num">{d}</span>
        </div>
      {/if}
    {/each}
    {#each Array(padUnits) as _}<div class="cell empty"></div>{/each}
    {#each segs as seg (seg.e.id + seg.e.start)}
      {@const sty = styleOf($appState, seg.e)}
      <div class="ev-line {seg.e.status || 'none'}" data-id={seg.e.id}
           class:flip={seg.flip} data-lane={seg.lane} data-tier={seg.tier}
           class:below={disp.labelPos === 'below'}
           style="left:{centrePct(seg.s)}%;width:{seg.multi ? Math.max(0, centrePct(seg.en) - centrePct(seg.s)) : 0}%;top:calc(var(--daynum-h,20px) + {seg.lane} * var(--lane-h,30px));--cat:{sty.color};--label-units:{seg.labelUnits};--label-font:{seg.fontScale}"
           title="{seg.e.title} · {seg.e.start}{seg.multi ? ' → ' + seg.e.end : ''}{seg.e.time ? ' · ' + seg.e.time : ''}{seg.e.status ? ' · ' + T.statusLabels[seg.e.status] : ''}{seg.e.priority ? ' · ' + T.priorityLabels[seg.e.priority] : ''}">
        <span class="handle l"></span>
        <span class="ev-label status-outline"
              style="--status:{STATUS[seg.e.status]?.color || 'transparent'}">
          {#if seg.showIcons}<Icon name={seg.e.status === 'done' ? 'check' : sty.icon} />{/if}
          <span class="ev-label-text">{seg.labelText}</span>
          {#if seg.showIcons && disp.people}
            {#each eventPeople(seg.e) as person}
              {@const pm = personMeta($appState, person)}
              <span class="ev-person" style="--cat:{pm.color}" title={person}><Icon name={pm.icon} /></span>
            {/each}
          {/if}
            {#each seg.showIcons ? eventLocations(seg.e) : [] as loc}
              {@const lm = locationMeta($appState, loc)}
              <span class="ev-person" style="--cat:{lm.color}" title={loc}><Icon name={lm.icon} /></span>
            {/each}
            {#if seg.showIcons && seg.e.delivery}
              {@const dm = deliveryMeta($appState, seg.e.delivery)}
              <span class="ev-person" style="--cat:{dm.color}" title="{T.delivery}: {seg.e.delivery}"><Icon name={dm.icon} /></span>
            {/if}
        </span>
        <span class="ev-track line-{sty.lineStyle}">
          <i class="marker shape-{sty.shape} start" class:cont={seg.contL}></i>
          {#if seg.multi}
            <i class="ev-seg"></i>
            <i class="marker shape-{sty.shape} end" class:cont={seg.contR}></i>
          {/if}
        </span>
        <span class="handle r"></span>
      </div>
    {/each}
  </div>
  <div class="sometime-col">
    {#each sometimeEvents as e (e.id)}
      {@const sty = styleOf($appState, e)}
      <button class="st-chip status-outline" style="--cat:{sty.color};--status:{STATUS[e.status]?.color || 'transparent'};{e.status === 'done' ? 'opacity:.5' : ''}"
              title="{[e.title, `${T.sometimeShort} ${T.monthsFull[month]} ${year}`,
                e.status ? T.statusLabels[e.status] : '',
                e.priority ? T.priorityLabels[e.priority] : '',
                eventPeople(e).join(', '),
                eventLocations(e).join(', '),
                e.delivery ? `${T.delivery}: ${e.delivery}` : '',
              ].filter(Boolean).join(' · ')}"
              onclick={() => onOpenSometime(e)}>
        <Icon name={sty.icon} />
        <span>{e.title}</span>
        {#each eventPeople(e) as person}
          {@const pm = personMeta($appState, person)}
          <span class="ev-person" style="--cat:{pm.color}" title={person}><Icon name={pm.icon} /></span>
        {/each}
        {#each eventLocations(e) as loc}
          {@const lm = locationMeta($appState, loc)}
          <span class="ev-person" style="--cat:{lm.color}" title={loc}><Icon name={lm.icon} /></span>
        {/each}
        {#if e.delivery}
          {@const dm = deliveryMeta($appState, e.delivery)}
          <span class="ev-person" style="--cat:{dm.color}" title="{T.delivery}: {e.delivery}"><Icon name={dm.icon} /></span>
        {/if}
      </button>
    {/each}
    <button class="sometime-btn" onclick={() => onSometime(key)}>+ {T.sometimeShort}</button>
  </div>
</div>
