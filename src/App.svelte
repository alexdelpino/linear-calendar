<script>
  import { onMount } from 'svelte';
  import Icon from './components/Icon.svelte';
  import Boards from './components/Boards.svelte';
  import MonthRow from './components/MonthRow.svelte';
  import Modals from './components/Modals.svelte';
  import Pomodoro from './components/Pomodoro.svelte';
  import { strings, LANGS } from './lib/i18n.js';
  import { auth, syncStatus, initSync, logout } from './lib/sync.js';
  import { parseIcs, eventsToIcs } from './lib/ics.js';
  import { appState, hiddenCats, instances, YEARS, THIS_YEAR,
           download, eventToMd, parseMdNote, normalize, diffDays, addDays,
           daysInMonth, pad, DEFAULT_CATEGORIES, accentHex, duplicateEvent, formatClock, FIRST_YEAR,
           STATUS, PRIORITY, savedPeople, savedLocations, savedDeliveryPlaces, activeFilterCount, BOARD_RANGES, iso,
           personMeta, locationMeta, deliveryMeta, BOARDS_WIDTH, clampBoardsWidth, clearFiltersState, toggleHiddenStage } from './lib/store.js';

  let modal = $state(null);
  let printYear = $state(THIS_YEAR);
  let dataMenu = $state(false);
  let stageMenu = $state(false);
  let filterMenu = $state(false);
  let sortMenu = $state(false);
  let navOpen = $state(false);
  let selecting = $state(null);
  let boardsDrawer = $state(false);
  let mobileView = $state('split'); // split | boards | calendar (mobile only)
  let isMobile = $state(typeof window !== 'undefined' && window.innerWidth <= 760);
  let boardsResize = $state(null); // { id, startX, startW, width } while dragging the edge
  let clockNow = $state(new Date());
  /* Virtualized years 2018-2050: only years near the viewport render
     their 12 month rows; the rest are placeholders with estimated
     height, so scrolling 33 years stays smooth. Once rendered, a year
     stays rendered (no height jumps while scrolling back). */
  let visibleYears = $state(new Set([THIS_YEAR - 1, THIS_YEAR, THIS_YEAR + 1]));
  let calEl, wrapEl;
  const showYear = y => { if (!visibleYears.has(y)) visibleYears = new Set([...visibleYears, y]); };
  const filters = $derived($appState.settings.filters || {});
  const inst = $derived.by(() => {
    const all = instances($appState, $hiddenCats);
    const days = BOARD_RANGES[filters.range] ?? null;
    if (days === null) return all;
    const today = iso(new Date()), until = addDays(today, days);
    return all.filter(e => e.end >= today && e.start <= until);
  });
  const setFilters = patch => appState.update(s => ({ ...s, settings: { ...s.settings,
    filters: { ...s.settings.filters, ...patch },
    boardFilters: { statuses: patch.statuses || s.settings.filters.statuses,
                    range: patch.range || s.settings.filters.range } } }));
  function toggleFilterStatus(status) {
    const set = new Set(filters.statuses || []);
    set.has(status) ? set.delete(status) : set.add(status);
    if (set.size) setFilters({ statuses: [...set] });
  }
  const clearFilters = () => appState.update(clearFiltersState);
  /* Cumulative multi-select: OR within a type, AND across types. */
  function toggleFilterValue(key, value) {
    const set = new Set(filters[key] || []);
    set.has(value) ? set.delete(value) : set.add(value);
    setFilters({ [key]: [...set] });
  }
  const instByMonth = $derived.by(() => {
    const map = new Map();
    for (const e of inst) {
      let cur = e.start.slice(0, 7); const last = e.end.slice(0, 7);
      while (cur <= last) {
        if (!map.has(cur)) map.set(cur, []);
        map.get(cur).push(e);
        const [y, m] = cur.split('-').map(Number);
        cur = m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
      }
    }
    return map;
  });
  const instCountByYear = $derived.by(() => {
    const counts = {};
    for (const e of inst)
      for (let y = Number(e.start.slice(0, 4)); y <= Number(e.end.slice(0, 4)); y++)
        counts[y] = (counts[y] || 0) + 1;
    return counts;
  });
  const zoom = $derived($appState.settings.zoom || 'comfortable');
  const yearPlaceholderH = $derived(
    ({ fit: 54, comfortable: 92, large: 136 })[zoom] * 12 + 170);
  const T = $derived(strings($appState.settings.lang));
  const syncLabel = $derived($syncStatus === 'saving' ? T.syncSaving
    : $syncStatus === 'error' ? T.syncError : T.syncSaved);
  const boardsWidth = $derived(boardsResize?.width ?? clampBoardsWidth($appState.settings.boardsWidth));

  /* Capes Nick Milo: vida / obligacions / amagades (sneaky) */
  const LAYERS = $derived([
    { id: 'life', label: T.life, icon: 'heart', kinds: ['social', 'other'] },
    { id: 'obligations', label: T.obligations, icon: 'flag', kinds: ['task'] },
    { id: 'sneaky', label: T.sneaky, icon: 'moon', kinds: ['sneaky'] },
  ]);
  const hiddenLayers = $derived(new Set($appState.settings.hiddenLayers || []));
  function toggleLayer(layer) {
    const set = new Set($appState.settings.hiddenLayers || []);
    set.has(layer.id) ? set.delete(layer.id) : set.add(layer.id);
    setSetting('hiddenLayers', [...set]);
  }

  $effect(() => {
    const st = $appState.settings;
    document.body.dataset.theme = $appState.theme || 'paper';
    document.body.dataset.density = st.density;
    document.body.dataset.zoom = zoom;
    document.body.classList.toggle('dyslexic', !!st.dyslexic);
    document.body.classList.toggle('no-weekend-shade', !st.weekendShade);
    document.body.dataset.spacing = st.spacing || 'normal';
    document.body.dataset.contrast = st.contrast || 'normal';
    let hex = accentHex(st.accent);
    if (($appState.theme || 'paper') === 'dark') {
      // Pastel accents vanish on dark: lift them toward white.
      const mix = [1,3,5].map(i => Math.round(parseInt(hex.slice(i,i+2),16) * .42 + 255 * .58));
      hex = '#' + mix.map(v => v.toString(16).padStart(2,'0')).join('');
    }
    document.body.style.setProperty('--accent', hex);
    const [r,g,b] = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255)
      .map(v => v <= .03928 ? v/12.92 : ((v+.055)/1.055)**2.4);
    document.body.style.setProperty('--on-accent',
      (.2126*r+.7152*g+.0722*b) > .32 ? '#26221a' : '#ffffff');
  });
  onMount(() => {
    /* L'alçada del header canvia quan fa wrap (responsive): segueix-la
       perquè la barra d'any sticky no quedi tapada ni desplaçada. */
    const hdr = document.querySelector('header');
    const setH = () => { if (hdr)
      document.documentElement.style.setProperty('--header-h', hdr.offsetHeight + 'px'); };
    setH();
    const ro = hdr && 'ResizeObserver' in window ? new ResizeObserver(setH) : null;
    ro?.observe(hdr);
    const mq = window.matchMedia('(max-width: 760px)');
    const onMq = () => isMobile = mq.matches; onMq();
    mq.addEventListener?.('change', onMq);
    initSync();
    const clockT = setInterval(() => clockNow = new Date(), 1000);
    const SCROLL_KEY = 'linear-calendar-scroll';
    let scrollSaveT = null;
    const saveScroll = () => { try {
      if (wrapEl) localStorage.setItem(SCROLL_KEY, String(Math.round(wrapEl.scrollTop))); } catch {} };
    const onScroll = () => { clearTimeout(scrollSaveT); scrollSaveT = setTimeout(saveScroll, 200); };
    wrapEl?.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('beforeunload', saveScroll);
    window.addEventListener('resize', setH);
    let io = null;
    if ('IntersectionObserver' in window && wrapEl) {
      io = new IntersectionObserver(entries => {
        for (const en of entries)
          if (en.isIntersecting) showYear(Number(en.target.dataset.year));
      }, { root: wrapEl, rootMargin: '1400px 0px' });
      wrapEl.querySelectorAll('.year-section').forEach(el => io.observe(el));
    }
    /* Restore where Alex left off; first visit (or no memory) lands on
       today. Never the top (2018). */
    requestAnimationFrame(() => {
      let saved = NaN;
      try { saved = Number(localStorage.getItem(SCROLL_KEY)); } catch {}
      if (wrapEl && Number.isFinite(saved) && saved > 40) {
        const approxYear = FIRST_YEAR + Math.floor(saved / Math.max(1, yearPlaceholderH));
        for (let y = approxYear - 2; y <= approxYear + 2; y++) showYear(y);
        requestAnimationFrame(() => { if (wrapEl) wrapEl.scrollTop = saved; });
      } else {
        showYear(THIS_YEAR);
        requestAnimationFrame(() => document.querySelector('.cell.today')
          ?.scrollIntoView?.({ behavior: 'auto', block: 'center', inline: 'nearest' }));
      }
    });
    return () => { ro?.disconnect(); io?.disconnect(); mq.removeEventListener?.('change', onMq); clearInterval(clockT);
      clearTimeout(scrollSaveT); saveScroll();
      wrapEl?.removeEventListener('scroll', onScroll);
      window.removeEventListener('beforeunload', saveScroll);
      window.removeEventListener('resize', setH); };
  });

  const openDetail = ev => modal = { type: 'detail', ev };
  const openForm = (ev = null, preset = {}) => modal = { type: 'form', ev, preset };
  const scrollBehavior = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  function scrollToToday() {
    showYear(THIS_YEAR);
    requestAnimationFrame(() => document.querySelector('.cell.today')
      ?.scrollIntoView?.({ behavior: scrollBehavior(), block: 'center', inline: 'nearest' }));
  }
  const setSetting = (key, value) =>
    appState.update(s => ({ ...s, settings: { ...s.settings, [key]: value } }));

  /* --- boards sidebar resize: drag its right edge (mouse + touch) --- */
  const boardsMaxW = () => Math.min(BOARDS_WIDTH.max, window.innerWidth - 360);
  function onBoardsResizeDown(e) {
    if (e.button !== undefined && e.button !== 0) return; // primary button / touch only
    e.preventDefault();
    boardsResize = { id: e.pointerId ?? 'mouse', startX: e.clientX,
                     startW: boardsWidth, width: boardsWidth };
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch {}
    document.body.classList.add('boards-resizing');
  }
  function onBoardsResizeMove(e) {
    if (!boardsResize || (e.pointerId ?? 'mouse') !== boardsResize.id) return;
    boardsResize = { ...boardsResize,
      width: clampBoardsWidth(boardsResize.startW + e.clientX - boardsResize.startX, boardsMaxW()) };
  }
  function endBoardsResize(commit) {
    if (!boardsResize) return;
    if (commit) setSetting('boardsWidth', boardsResize.width); // persisted + synced
    boardsResize = null;
    document.body.classList.remove('boards-resizing');
  }
  function onBoardsResizeKey(e) {
    const step = e.shiftKey ? 48 : 16;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setSetting('boardsWidth', clampBoardsWidth(
        boardsWidth + (e.key === 'ArrowRight' ? step : -step), boardsMaxW()));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setSetting('boardsWidth', BOARDS_WIDTH.default);
    }
  }
  function setZoom(z) {
    if (z === zoom) return;
    setSetting('zoom', z);
    /* Zoom change always lands on today (Alex): never jump to the
       top or a random year. Wait two frames for the new row heights. */
    showYear(THIS_YEAR);
    requestAnimationFrame(() => requestAnimationFrame(() => scrollToToday()));
  }

  /* --- drag: crear / moure / redimensionar --- */
  let drag = null;
  /* Mobile gestures: two-finger pinch steps zoom fit<comfortable<large;
     long-press a day creates; tap an event opens detail (drag end with
     no movement). Pinch/long-press cancel any drag so cells are never
     selected by accident and touch scroll stays native (pan-x pan-y). */
  const pointers = new Map();
  let pinch = null, longPressTimer = null, longPressFired = false;
  const ZOOM_STEPS = ['fit', 'comfortable', 'large'];
  function cancelLongPress() { clearTimeout(longPressTimer); longPressTimer = null; }
  function trackPointer(e, down) {
    if (e.pointerId === undefined) return;
    if (down) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    else if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  function dateAtPoint(x, y) {
    const el = document.elementFromPoint?.(x, y);
    const cell = el?.closest?.('.cell[data-date]');
    if (cell) return cell.dataset.date;
    const days = el?.closest?.('.days');
    if (days) {
      const r = days.getBoundingClientRect();
      const m = Number(days.dataset.month), y2 = Number(days.dataset.year);
      const units = (days.dataset.units || '').split(',').map(Number);
      const total = units.reduce((a, b) => a + b, 0) || 31;
      const off = Number(days.dataset.offset || 0);
      let pos = (x - r.left) / r.width * total, idx = 0;
      while (idx < units.length - 1 && pos >= units[idx]) { pos -= units[idx]; idx++; }
      while (idx < units.length && units[idx] === 0) idx++; // never land on hidden weekend
      const d = Math.min(daysInMonth(y2, m), Math.max(1, idx + 1 - off));
      return `${y2}-${pad(m + 1)}-${pad(d)}`;
    }
    return null;
  }
  const DRAG_THRESHOLD = 6; // px before a press becomes a drag, not a click
  function onPointerDown(e) {
    trackPointer(e, true);
    if (pointers.size === 2) { // pinch begins: kill drag/selection/long-press
      cancelLongPress(); longPressFired = false;
      if (drag) endDrag(false);
      const [a, b] = [...pointers.values()];
      pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) };
      return;
    }
    if (pinch || drag) return; // second finger must not overwrite an active drag
    if (e.button !== undefined && e.button !== 0) return;
    const bar = e.target.closest('.ev-line, .bar, .ev-item');
    const cell = e.target.closest('.cell[data-date]');
    if (bar) {
      let ev = $appState.events.find(v => v.id === bar.dataset.id);
      if (!ev) return;
      if (e.altKey) { // Alt+drag duplicates: original stays, clone follows
        appState.update(s => duplicateEvent(s, ev.id));
        ev = $appState.events[$appState.events.length - 1];
      }
      const mode = e.target.classList.contains('l') ? 'resize-l'
                 : e.target.classList.contains('r') ? 'resize-r' : 'move';
      drag = { mode, ev, origStart: ev.start, origEnd: ev.end, moved: false, duplicated: !!e.altKey,
               downX: e.clientX, downY: e.clientY, pointerId: e.pointerId,
               downDate: dateAtPoint(e.clientX, e.clientY) || ev.start };
    } else if (cell) {
      drag = { mode: 'create', start: cell.dataset.date, end: cell.dataset.date,
               downX: e.clientX, downY: e.clientY, pointerId: e.pointerId, moved: false };
      selecting = [drag.start, drag.end];
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        const date = cell.dataset.date;
        longPressFired = false;
        cancelLongPress();
        longPressTimer = setTimeout(() => {
          longPressFired = true;
          try { navigator.vibrate?.(30); } catch {}
          selecting = [date, date];
          openForm(null, { start: date, end: date });
        }, 500);
      }
    } else return;
    /* Capture so move/up outside the element (or window edge) still end
       the drag instead of leaving it stuck. */
    try { calEl?.setPointerCapture?.(e.pointerId); } catch {}
    e.preventDefault();
  }
  function onPointerMove(e) {
    trackPointer(e, false);
    if (pinch && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const ratio = pinch.dist ? dist / pinch.dist : 1;
      const i = ZOOM_STEPS.indexOf(zoom);
      if (ratio > 1.25 && i < ZOOM_STEPS.length - 1) { setZoom(ZOOM_STEPS[i + 1]); pinch.dist = dist; }
      else if (ratio < 0.8 && i > 0) { setZoom(ZOOM_STEPS[i - 1]); pinch.dist = dist; }
      return;
    }
    if (longPressTimer && drag &&
        Math.hypot(e.clientX - drag.downX, e.clientY - drag.downY) > 12) cancelLongPress();
    if (!drag || (drag.pointerId !== undefined && e.pointerId !== drag.pointerId)) return;
    if (!drag.moved &&
        Math.hypot(e.clientX - drag.downX, e.clientY - drag.downY) < DRAG_THRESHOLD) return;
    drag.moved = true;
    const date = dateAtPoint(e.clientX, e.clientY);
    if (!date) return;
    if (drag.mode === 'create') {
      drag.end = date;
      selecting = drag.start <= drag.end ? [drag.start, drag.end] : [drag.end, drag.start];
    } else if (drag.downDate) {
      const delta = diffDays(drag.downDate, date);
      appState.update(s => {
        const ev = s.events.find(v => v.id === drag.ev.id);
        if (!ev) return s;
        if (drag.mode === 'move') { ev.start = addDays(drag.origStart, delta); ev.end = addDays(drag.origEnd, delta); }
        if (drag.mode === 'resize-l') { const v = addDays(drag.origStart, delta); ev.start = v <= drag.origEnd ? v : drag.origEnd; }
        if (drag.mode === 'resize-r') { const v = addDays(drag.origEnd, delta); ev.end = v >= drag.origStart ? v : drag.origStart; }
        return s;
      });
    }
  }
  function endDrag(commit = true) {
    if (!drag) return;
    const d = drag; drag = null; selecting = null;
    if (!commit) { // Esc / pointercancel: restore original dates
      if (d.duplicated) appState.update(s => ({ ...s, events: s.events.filter(v => v.id !== d.ev.id) }));
      else if (d.ev) appState.update(s => {
        const ev = s.events.find(v => v.id === d.ev.id);
        if (ev) { ev.start = d.origStart; ev.end = d.origEnd; }
        return s;
      });
      return;
    }
    if (d.mode === 'create') {
      if (!longPressFired) { // long-press already opened the form
        const [s, en] = d.start <= d.end ? [d.start, d.end] : [d.end, d.start];
        openForm(null, { start: s, end: en });
      }
    } else if (!d.moved && !d.duplicated) openDetail(d.ev); // tap = detail
    longPressFired = false;
  }
  const releasePointer = e => {
    if (e.pointerId !== undefined) pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    cancelLongPress();
  };
  const onPointerUp = e => { const wasPinch = !!pinch; releasePointer(e);
    if (wasPinch) { if (drag) endDrag(false); return; }
    if (!drag || e.pointerId === drag.pointerId) endDrag(true); };
  const onPointerCancel = e => { releasePointer(e);
    if (!drag || e.pointerId === drag.pointerId) endDrag(false); };
  const onDragKey = e => {
    if (e.key !== 'Escape') return;
    if (drag) endDrag(false);
    else if (document.querySelector('.picker-pop,.cp-pop,.suggest-pop')) return; // picker closes itself
    else if (modal) modal = null;
    else { dataMenu = false; stageMenu = false; filterMenu = false; sortMenu = false; navOpen = false; boardsDrawer = false; }
  };
  function toggleBoards() {
    if (window.innerWidth <= 760) { mobileView = mobileView === 'boards' ? 'split' : 'boards'; return; }
    if (window.innerWidth <= 900) { boardsDrawer = !boardsDrawer; return; }
    setSetting('showBoards', !$appState.settings.showBoards);
  }

  /* --- dades --- */
  let importJsonEl, importMdEl, importIcsEl;
  const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
  async function importJson(e) {
    try {
      if (e.target.files[0].size > MAX_IMPORT_BYTES) throw new Error('too big');
      const s = JSON.parse(await e.target.files[0].text());
      if (!Array.isArray(s.events) || !Array.isArray(s.categories)) throw new Error('format');
      if (!confirm(`Replace current calendar with ${s.events.length} imported events?`)) return;
      appState.set(normalize(s));
    } catch { alert(T.invalidJson); }
    e.target.value = '';
  }
  async function importMd(e) {
    let added = 0;
    try {
      for (const file of e.target.files) {
        if (file.size > MAX_IMPORT_BYTES) continue;
        const text = await file.text();
        for (const chunk of text.split(/<!-- file: .*? -->\r?\n/).filter(c => c.trim())) {
          appState.update(s => {
            const ev = parseMdNote(s, chunk, file.name);
            const dupe = ev && s.events.some(v => v.title === ev.title &&
              v.start === ev.start && v.sometime === ev.sometime && v.category === ev.category);
            if (ev && !dupe) { s.events.push(ev); added++; }
            return s;
          });
        }
      }
      alert(added ? T.imported(added) : T.noneImported);
    } finally { e.target.value = ''; }
  }
  function addIcsEvents(text) {
    const incoming = parseIcs(text);
    let added = 0;
    appState.update(s => {
      const byUid = new Map(s.events.filter(e => e.icsUid).map(e => [e.icsUid, e]));
      for (const ev of incoming) {
        if (ev.icsUid && byUid.has(ev.icsUid)) {
          Object.assign(byUid.get(ev.icsUid), { ...ev, id: byUid.get(ev.icsUid).id });
          continue;
        }
        if (!s.categories.find(c => c.name === 'Google'))
          s.categories.push({ name: 'Google', color: '#a8c8ec', icon: 'calendar', kind: 'other' });
        s.events.push(ev); added++;
        if (ev.icsUid) byUid.set(ev.icsUid, ev);
      }
      return s;
    });
    alert(T.icsImported(added));
  }
  async function importIcsFile(e) {
    if (e.target.files[0].size > MAX_IMPORT_BYTES) { alert(T.icsFailed); e.target.value = ''; return; }
    addIcsEvents(await e.target.files[0].text());
    e.target.value = '';
  }
  async function importIcsUrl() {
    const url = prompt(T.icsUrlPrompt);
    if (!url) return;
    try {
      if (!/^https:\/\//i.test(url.trim())) throw new Error('https only');
      const r = await fetch(url.trim());
      if (!r.ok) throw new Error(r.status);
      const text = await r.text();
      if (text.length > MAX_IMPORT_BYTES) throw new Error('too big');
      addIcsEvents(text);
    } catch { alert(T.icsFailed); }
  }
  function resetData() {
    if (confirm(T.resetConfirm)) {
      appState.update(s => normalize({ events: undefined, categories: JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
        settings: s.settings, theme: s.theme,
        intentions: s.intentions }));
    }
  }
</script>

<svelte:window onpointermove={onPointerMove} onpointerup={onPointerUp} onpointercancel={onPointerCancel} onkeydown={onDragKey}
  onclick={e => { if (!e.target.closest('.menu-wrap')) dataMenu = false;
                  if (!e.target.closest('.stage-menu-wrap')) stageMenu = false;
                  if (!e.target.closest('.filter-menu-wrap')) filterMenu = false;
                  if (!e.target.closest('.sort-menu-wrap')) sortMenu = false; }} />

<a class="skip-link" href="#calendar">{T.skipToCalendar}</a>
<header class:nav-open={navOpen}>
  <div class="brand-cluster">
    <div class="brand"><span class="brand-icon"><Icon name="calendar" /></span>{T.brand}
      <span class="clock" aria-label={formatClock(clockNow, $appState.settings.clockFormat)}>{formatClock(clockNow, $appState.settings.clockFormat)}</span></div>
    {#if $auth.available && $auth.email}
      <span class="sync-status sync-{$syncStatus}" data-sync-status={$syncStatus}
            role="status" aria-live="polite" aria-label={syncLabel}
            title="{syncLabel} · {$auth.email}">
        <span class="sync-dot" aria-hidden="true"></span>
        <Icon name={$syncStatus === 'saving' ? 'timer' : $syncStatus === 'error' ? 'spark' : 'check'} />
        <span class="sync-label">{syncLabel}</span>
      </span>
    {/if}
  </div>
  <button class="hamburger" aria-label="Menu" aria-expanded={navOpen} onclick={() => navOpen = !navOpen}><Icon name="menu" /></button>
  <div class="hdr-group view-group" role="group" aria-label="Zoom">
  <div class="zoom-ctl" onclick={() => navOpen = false}>
    <button class:active={zoom === 'fit'} aria-pressed={zoom === 'fit'} onclick={() => setZoom('fit')}
      title={T.wholeYearTitle}>{T.wholeYear}</button>
    <button class:active={zoom === 'comfortable'} aria-pressed={zoom === 'comfortable'} onclick={() => setZoom('comfortable')}>{T.comfortable}</button>
    <button class:active={zoom === 'large'} aria-pressed={zoom === 'large'} onclick={() => setZoom('large')}>{T.large}</button>
  </div>
  </div>
  <div class="hdr-group filter-group" role="group" aria-label={T.filters}>
  <div class="layer-seg" role="group" aria-label={T.layers}>
    {#each LAYERS as layer}
      <button class="layer-seg-btn" data-layer={layer.id} class:off={hiddenLayers.has(layer.id)}
              aria-pressed={!hiddenLayers.has(layer.id)}
              title={T.layerTitle(layer.label)}
              onclick={() => toggleLayer(layer)}>
        <Icon name={layer.icon} />{layer.label}<Icon name={hiddenLayers.has(layer.id) ? 'eye-off' : 'eye'} /></button>
    {/each}
  </div>
  <div class="menu-wrap stage-menu-wrap">
    <button class="stage-menu-btn" aria-haspopup="true" aria-expanded={stageMenu}
            onclick={() => stageMenu = !stageMenu}>
      <Icon name="layers" />{T.stages}
      {#if $hiddenCats.size}<span class="hidden-count">{$hiddenCats.size}</span>{/if}
      <span aria-hidden="true">▾</span></button>
    {#if stageMenu}
      <div class="menu stage-menu">
        {#each $appState.categories as c}
          <button class="stage-menu-item" class:off={$hiddenCats.has(c.name)}
                  aria-pressed={!$hiddenCats.has(c.name)} style="--cat:{c.color}"
                  title={$hiddenCats.has(c.name) ? T.show : T.hide}
                  onclick={() => appState.update(s => toggleHiddenStage(s, c.name))}>
            <span class="stage-dot"></span><Icon name={c.icon} />{c.name}
            <span class="spacer"></span>
            <Icon name={$hiddenCats.has(c.name) ? 'eye-off' : 'eye'} /></button>
        {/each}
      </div>
    {/if}
  </div>
  <div class="menu-wrap filter-menu-wrap">
    <button class="stage-menu-btn" data-filter-menu aria-haspopup="true" aria-expanded={filterMenu}
            onclick={() => { filterMenu = !filterMenu; sortMenu = false; }}>
      <Icon name="flag" />{T.filters}
      {#if activeFilterCount(filters)}<span class="hidden-count">{activeFilterCount(filters)}</span>{/if}
      <span aria-hidden="true">▾</span></button>
    {#if filterMenu}
      <div class="menu filter-menu">
        <p class="filter-hint">{T.multiFilterHint}</p>
        <div class="set-col">{T.filterPerson}
          <span class="filter-chip-row">
            {#each savedPeople($appState) as person}
              {@const pm = personMeta($appState, person)}
              <button type="button" class="bf-chip person-chip" data-filter-person={person}
                class:on={(filters.people || []).includes(person)}
                aria-pressed={(filters.people || []).includes(person)} style="--cat:{pm.color}"
                onclick={() => toggleFilterValue('people', person)}>
                <Icon name={pm.icon} />{person}</button>
            {/each}
          </span></div>
        <div class="set-col">{T.filterLocation}
          <span class="filter-chip-row">
            {#each savedLocations($appState) as loc}
              {@const lm = locationMeta($appState, loc)}
              <button type="button" class="bf-chip location-chip" data-filter-location={loc}
                class:on={(filters.locations || []).includes(loc)}
                aria-pressed={(filters.locations || []).includes(loc)} style="--cat:{lm.color}"
                onclick={() => toggleFilterValue('locations', loc)}>
                <Icon name={lm.icon} />{loc}</button>
            {/each}
          </span></div>
        <div class="set-col">{T.delivery}
          <span class="filter-chip-row">
            {#each savedDeliveryPlaces($appState) as place}
              {@const dm = deliveryMeta($appState, place)}
              <button type="button" class="bf-chip location-chip" data-filter-delivery={place}
                class:on={(filters.delivery || []).includes(place)}
                aria-pressed={(filters.delivery || []).includes(place)} style="--cat:{dm.color}"
                onclick={() => toggleFilterValue('delivery', place)}>
                <Icon name={dm.icon} />{place}</button>
            {/each}
          </span></div>
        <div class="set-col">{T.filterStage}
          <span class="filter-chip-row">
            {#each $appState.categories as c}
              <button type="button" class="bf-chip stage-chip" data-filter-stage={c.name}
                class:on={(filters.stages || []).includes(c.name)}
                aria-pressed={(filters.stages || []).includes(c.name)} style="--cat:{c.color}"
                onclick={() => toggleFilterValue('stages', c.name)}>
                <Icon name={c.icon} />{c.name}</button>
            {/each}
          </span></div>
        <div class="set-col">{T.status}
          <span class="filter-status-row">
            <button type="button" class="bf-chip status-chip none-chip"
              class:on={(filters.statuses || []).includes('none')}
              aria-pressed={(filters.statuses || []).includes('none')} data-filter-status="none"
              onclick={() => toggleFilterStatus('none')}>✕ {T.noneLabel}</button>
            {#each Object.entries(STATUS) as [status, v]}
              <button type="button" class="bf-chip status-chip status-{status}" class:on={(filters.statuses || []).includes(status)}
                aria-pressed={(filters.statuses || []).includes(status)} data-filter-status={status}
                style="--status:{v.color}"
                onclick={() => toggleFilterStatus(status)}>
                <Icon name={v.ic} />{T.statusLabels[status]}</button>
            {/each}
          </span></div>
        <div class="set-col">{T.priority}
          <span class="filter-status-row">
            <button type="button" class="bf-chip priority-chip none-chip"
              class:on={(filters.priorities || []).includes('none')}
              aria-pressed={(filters.priorities || []).includes('none')} data-filter-priority="none"
              onclick={() => toggleFilterValue('priorities', 'none')}>✕ {T.noneLabel}</button>
            {#each Object.entries(PRIORITY) as [priority, v]}
              <button type="button" class="bf-chip priority-chip priority-{priority}" class:on={(filters.priorities || []).includes(priority)}
                aria-pressed={(filters.priorities || []).includes(priority)} data-filter-priority={priority}
                style="--prio:{v.color}"
                onclick={() => toggleFilterValue('priorities', priority)}>
                <Icon name={v.ic} />{T.priorityLabels[priority]}</button>
            {/each}
          </span></div>
        <div class="set-col">{T.boardFilters}
          <span class="filter-status-row" role="radiogroup" aria-label={T.boardFilters}>
            {#each [['week', T.rangeWeek], ['month', T.rangeMonth],
                     ['quarter', T.rangeQuarter], ['all', T.rangeAll]] as [range, label]}
              <button type="button" class="bf-chip range-chip" class:on={(filters.range || 'all') === range}
                role="radio" aria-checked={(filters.range || 'all') === range}
                data-filter-range={range}
                onclick={() => setFilters({ range })}>{label}</button>
            {/each}
          </span></div>
        <button type="button" class="clear-filters" onclick={clearFilters}>{T.clearFilters}</button>
      </div>
    {/if}
  </div>
  <div class="menu-wrap sort-menu-wrap">
    <button class="stage-menu-btn" data-sort-menu aria-haspopup="true" aria-expanded={sortMenu}
            onclick={() => { sortMenu = !sortMenu; filterMenu = false; }}>
      <Icon name="layers" />{T.sort}<span aria-hidden="true">▾</span></button>
    {#if sortMenu}
      <div class="menu sort-menu" role="radiogroup" aria-label={T.sort}>
        {#each [['date', T.sortDate], ['priority', T.sortPriority], ['countdown', T.sortCountdown], ['title', T.sortTitle]] as [value, label]}
          <button type="button" class="stage-menu-item" role="radio" data-sort={value}
                  aria-checked={(filters.sort || 'date') === value}
                  onclick={() => { setFilters({ sort: value }); sortMenu = false; }}>
            <span class="sort-check">{(filters.sort || 'date') === value ? '✓' : ''}</span>{label}</button>
        {/each}
      </div>
    {/if}
  </div>
  </div>
  <div class="hdr-group pref-group">
  <button class="theme-toggle" title={$appState.theme === 'dark' ? T.lightMode : T.darkMode}
    aria-label={$appState.theme === 'dark' ? T.lightMode : T.darkMode}
    onclick={() => appState.update(s => ({ ...s, theme: s.theme === 'dark' ? 'paper' : 'dark' }))}>
    <Icon name={$appState.theme === 'dark' ? 'sun' : 'moon'} /></button>
  <div class="lang-ctl" role="group" aria-label={T.language}>
    {#each LANGS as l}
      <button class:active={($appState.settings.lang || 'en') === l} aria-pressed={($appState.settings.lang || 'en') === l}
        onclick={() => setSetting('lang', l)}>{l.toUpperCase()}</button>
    {/each}
  </div>
  </div>
  <div class="actions hdr-group action-group" onclick={e => { if (e.target.closest("button") && !e.target.closest(".menu-wrap")) navOpen = false; }}>
    <button class="today-btn" onclick={scrollToToday}><span class="today-dot"></span>{T.today}</button>
    <Pomodoro />
    <button class="primary" onclick={() => openForm()}>{T.newEvent}</button>
    <button class:active={$appState.settings.showBoards} aria-pressed={$appState.settings.showBoards}
      title={T.boards} onclick={toggleBoards}><Icon name="note" /> {T.boards}</button>
    <button onclick={() => modal = { type: 'settings' }}>{T.settings}</button>
    {#if $auth.available}
      {#if $auth.email}
        <button onclick={logout}>{T.logout}</button>
      {:else}
        <button class="primary login-btn" data-login onclick={() => modal = { type: 'auth' }}><Icon name="users" />{T.login}</button>
      {/if}
    {/if}
    <div class="menu-wrap">
      <button aria-haspopup="true" aria-expanded={dataMenu} onclick={() => dataMenu = !dataMenu}>{T.more}</button>
      {#if dataMenu}
        <div class="menu">
          <button onclick={() => { modal = { type: 'stages' }; dataMenu = false; }}>{T.categories}</button>
          <button onclick={() => { modal = { type: 'print' }; dataMenu = false; }}>{T.print}</button>
          <button onclick={() => { dataMenu = false; download('linear-calendar.json', JSON.stringify($appState, null, 2), 'application/json' ) }}>{T.exportJson}</button>
          <button onclick={() => { dataMenu = false; importJsonEl.click( ) }}>{T.importJson}</button>
          <button onclick={() => { dataMenu = false; download('linear-calendar-notes.md', $appState.events.map(e => eventToMd($appState, e)).join('\n'), 'text/markdown' ) }}>{T.exportMd}</button>
          <button onclick={() => { dataMenu = false; importMdEl.click( ) }}>{T.importMd}</button>
          <button onclick={() => { dataMenu = false; importIcsEl.click( ) }}>{T.importIcs}</button>
          <button onclick={() => { dataMenu = false; importIcsUrl(); }}>{T.importIcsUrl}</button>
          <button onclick={() => { dataMenu = false; download('linear-calendar.ics', eventsToIcs($appState.events, $appState), 'text/calendar' ) }}>{T.exportIcs}</button>
          <button class="danger" onclick={() => { dataMenu = false; resetData(); }}>{T.resetData}</button>
        </div>
      {/if}
    </div>
    <input type="file" bind:this={importJsonEl} accept=".json,application/json" hidden onchange={importJson}>
    <input type="file" bind:this={importMdEl} accept=".md,text/markdown" multiple hidden onchange={importMd}>
    <input type="file" bind:this={importIcsEl} accept=".ics,text/calendar" hidden onchange={importIcsFile}>
  </div>
  {#if $auth.available && !$auth.email}
    <div class="sync-banner" data-sync-banner role="status">
      <span class="sync-banner-icon"><Icon name="users" /></span>
      <span class="sync-banner-copy"><strong>{T.syncBanner}</strong><small>{T.syncBannerHint}</small></span>
      <button class="primary login-btn" data-sync-login onclick={() => modal = { type: 'auth' }}>{T.login}</button>
    </div>
  {/if}
</header>

<div class="layout" class:boards-collapsed={$appState.settings.boardsCollapsed}
     class:boards-hidden={!$appState.settings.showBoards} class:drawer-open={boardsDrawer} class:mobile-boards={mobileView === 'boards'} class:mobile-calendar={mobileView === 'calendar'}
     style="--boards-w:{boardsWidth}px">
  {#if boardsDrawer}
    <button class="drawer-backdrop" aria-label={T.closeBoards}
      onclick={() => boardsDrawer = false}></button>
  {/if}
  {#if $appState.settings.showBoards || boardsDrawer || isMobile}
    <aside id="boards-sidebar" aria-label={T.boards}>
      <div class="sidebar-head">
        <span class="sidebar-title"><Icon name="note" />{T.boards}</span>
        <button class="sidebar-collapse" aria-label={$appState.settings.boardsCollapsed ? T.expandBoards : T.collapseBoards}
          title={$appState.settings.boardsCollapsed ? T.expandBoards : T.collapseBoards}
          aria-expanded={!$appState.settings.boardsCollapsed}
          onclick={() => { if (window.innerWidth <= 900) boardsDrawer = false;
                           else setSetting('boardsCollapsed', !$appState.settings.boardsCollapsed); }}>
          <Icon name={$appState.settings.boardsCollapsed ? 'chevron-right' : 'chevron-left'} /></button>
      </div>
      {#if !$appState.settings.boardsCollapsed || boardsDrawer || isMobile}
        <Boards onOpen={ev => { boardsDrawer = false; openDetail(ev); }} />
        <p class="sidebar-credit">@aldepix</p>
      {/if}
    </aside>
  {/if}
  {#if $appState.settings.showBoards && !$appState.settings.boardsCollapsed}
    <div class="sidebar-resize" class:active={!!boardsResize} role="separator" tabindex="0"
      aria-orientation="vertical" aria-label={T.resizeBoards} title={T.resizeBoards}
      aria-valuemin={BOARDS_WIDTH.min} aria-valuemax={BOARDS_WIDTH.max} aria-valuenow={boardsWidth}
      onpointerdown={onBoardsResizeDown} onpointermove={onBoardsResizeMove}
      onpointerup={() => endBoardsResize(true)} onpointercancel={() => endBoardsResize(false)}
      ondblclick={() => setSetting('boardsWidth', BOARDS_WIDTH.default)}
      onkeydown={onBoardsResizeKey}></div>
  {/if}
  <div class="cal-wrap" bind:this={wrapEl}>


<main id="calendar" bind:this={calEl} onpointerdown={onPointerDown}>
  {#each YEARS as year}
    <section class="year-section" class:print-selected={printYear === year}
      class:year-placeholder={!visibleYears.has(year)} id="year-{year}" data-year={year}
      style={visibleYears.has(year) ? '' : `min-height:${yearPlaceholderH}px`}>
      <div class="year-bar"><span>{year}</span><small>{T.chosenEvents(instCountByYear[year] || 0)}</small></div>
      {#if visibleYears.has(year)}
      <div class="intentions">
        <label><Icon name="target" /> {T.intentions(year)}
          <input placeholder={T.intentionsPh}
            value={$appState.intentions?.[year]?.intentions || ''}
            onchange={e => appState.update(s => ({ ...s, intentions: { ...(s.intentions || {}),
              [year]: { ...(s.intentions?.[year] || {}), intentions: e.target.value } } }))}></label>
        <label><Icon name="note" /> {T.reflection}
          <input placeholder={T.reflectionPh}
            value={$appState.intentions?.[year]?.reflection || ''}
            onchange={e => appState.update(s => ({ ...s, intentions: { ...(s.intentions || {}),
              [year]: { ...(s.intentions?.[year] || {}), reflection: e.target.value } } }))}></label>
      </div>
      {#each Array(12) as _, m}
        <MonthRow {year} month={m} inst={instByMonth.get(`${year}-${pad(m + 1)}`) || []} {selecting}
          onSometime={key => openForm(null, { sometime: true, month: key })}
          onOpenSometime={openDetail} />
      {/each}
      {/if}
    </section>
  {/each}
</main>
<p class="hint">{T.hint}</p>
  </div>
</div>

<nav class="mobile-nav" aria-label={T.boards}>
  <button class:on={mobileView === 'boards'} aria-pressed={mobileView === 'boards'}
    data-mobile-view="boards" onclick={() => mobileView = 'boards'}>
    <Icon name="note" /><span>{T.boards}</span></button>
  <button class:on={mobileView === 'split'} aria-pressed={mobileView === 'split'}
    data-mobile-view="split" onclick={() => mobileView = 'split'}>
    <Icon name="layers" /><span>{T.mobileSplit}</span></button>
  <button class:on={mobileView === 'calendar'} aria-pressed={mobileView === 'calendar'}
    data-mobile-view="calendar" onclick={() => { mobileView = 'calendar'; scrollToToday(); }}>
    <Icon name="calendar" /><span>{T.mobileCalendar}</span></button>
  <button data-mobile-focus
      onclick={() => window.dispatchEvent(new CustomEvent('open-pomodoro'))}>
    <Icon name="timer" /><span>{T.focus}</span></button>
  <button class="mobile-nav-add" onclick={() => openForm()}>
    <span aria-hidden="true">+</span><span>{T.newEvent.replace('+ ','')}</span></button>
</nav>

{#if !$appState.settings.onboarded}
  <div class="overlay onboarding-overlay" role="dialog" aria-modal="true" tabindex="-1" aria-label={T.welcomeTitle}>
    <div class="sheet onboarding">
      <span class="brand-icon big"><Icon name="calendar" /></span>
      <h2>{T.welcomeTitle}</h2>
      <ol class="welcome-steps">
        <li>{T.welcome1}</li><li>{T.welcome2}</li><li>{T.welcome3}</li>
      </ol>
      <div class="form-actions">
        <button onclick={() => setSetting('onboarded', true)}>{T.welcomeSkip}</button>
        <span class="spacer"></span>
        <button class="primary" data-onboarding-start
          onclick={() => { setSetting('onboarded', true); scrollToToday(); }}>{T.welcomeStart}</button>
      </div>
    </div>
  </div>
{/if}

<Modals {modal} close={() => modal = null} {openForm} {printYear}
  onPrint={y => { printYear = y; showYear(y); modal = null;
    requestAnimationFrame(() => setTimeout(() => window.print(), 50)); }} />
