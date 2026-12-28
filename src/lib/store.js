import { writable, derived, get } from 'svelte/store';
import { ICONS } from './icons.js';
import { strings } from './i18n.js';

export const MONTHS = strings('en').months;
export const MONTHS_FULL = strings('en').monthsFull;
export const STATUS = {
  todo:  { label: 'To do', ic: 'clock', color: '#e0655a' },
  doing: { label: 'Doing', ic: 'spark', color: '#e9b949' },
  done:  { label: 'Done',  ic: 'check', color: '#57b47e' },
};
export const PRIORITY = {
  high:   { label: 'High',   ic: 'flag',  color: '#efa8c8' },
  medium: { label: 'Medium', ic: 'flag',  color: '#c9b6e8' },
  low:    { label: 'Low',    ic: 'flag',  color: '#8fb3e8' },
};
export const THIS_YEAR = new Date().getFullYear();
export const FIRST_YEAR = 2018, LAST_YEAR = 2050;
export const YEARS = Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);

const LS_KEY = 'linear-calendar-v2';
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
export const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
export const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
/* Names keep their accents exactly as typed (Núria stays Núria, stored
   NFC); comparisons fold case + diacritics so 'nuria' still finds her. */
export const nfc = v => String(v ?? '').normalize('NFC');
export const foldKey = v => nfc(v).trim().toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/* Pastel presets shown first in every color picker; the native color
   wheel next to them allows any exact custom color. */
export const PASTEL_COLORS = ['#8fb3e8','#a8c8ec','#9fd4c0','#b5dfa7','#f2d492',
  '#f6c39a','#f2a9a2','#efa8c8','#c9b6e8','#a9b7e4','#93cfd4','#cbb9a0'];
/* Accent presets: many pastel-but-noticeable colors. Settings may also
   hold a custom '#rrggbb' accent from the color picker. */
export const ACCENT_COLORS = [
  ['blue','#4a7fd4'],['sky','#5aa9d6'],['teal','#3aa08c'],['mint','#4caf7d'],
  ['green','#6aa84f'],['lime','#9ab54a'],['amber','#d9a441'],['orange','#e07b4a'],
  ['coral','#e0655a'],['rose','#d95f7e'],['pink','#d96bb0'],['purple','#8a6fd1'],
  ['violet','#6f6fd1'],['indigo','#5a67c4'],['slate','#6b7f9e'],['cocoa','#a97c5f'],
];
export const accentHex = a => /^#[0-9a-f]{6}$/i.test(a || '') ? a
  : (ACCENT_COLORS.find(([n]) => n === a) || ACCENT_COLORS[0])[1];
/* Libraries: reusable people / locations / delivery places, created
   ONLY in Settings (docs/STRUCTURE.md). Events select from them.
   Location (where it happens) and delivery place (where it is handed
   in) are separate libraries and never mix. Deleting an item removes
   it from the library only (events keep their text) and tombstones it
   so normalize does not re-add it from those events; undo restores. */
const autoColor = name => {
  let h = 0; for (const ch of String(name).toLowerCase()) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return ACCENT_COLORS[h % ACCENT_COLORS.length][1];
};
export const LIBRARY_KINDS = ['people', 'locations', 'delivery'];
const LIBRARY_ICON = { people: 'users', locations: 'pin', delivery: 'pin' };
const tombstoned = (s, kind) => new Set(
  (s.settings?.deletedSaved?.[kind] || []).map(v => foldKey(v)));
const uniqueNames = values => {
  const seen = new Map();
  for (const v of values) { const name = nfc(v).trim();
    if (name && !seen.has(foldKey(name))) seen.set(foldKey(name), name); }
  return [...seen.values()];
};
export const libraryItems = (s, kind) =>
  [...(s.libraries?.[kind] || [])].sort((a, b) => a.name.localeCompare(b.name));
export const savedPeople = s => libraryItems(s, 'people').map(i => i.name);
export const savedLocations = s => libraryItems(s, 'locations').map(i => i.name);
export const savedDeliveryPlaces = s => libraryItems(s, 'delivery').map(i => i.name);
export function addLibraryItem(s, kind, name, opts = {}) {
  const clean = nfc(name).trim();
  if (!clean || !LIBRARY_KINDS.includes(kind)) return s;
  const cur = s.settings?.deletedSaved || {};
  const settings = { ...s.settings, deletedSaved: { ...cur,
    [kind]: (cur[kind] || []).filter(v => foldKey(v) !== foldKey(clean)) } };
  if ((s.libraries?.[kind] || []).some(i => foldKey(i.name) === foldKey(clean)))
    return { ...s, settings };
  const item = { name: clean,
    color: /^#[0-9a-f]{6}$/i.test(opts.color || '') ? opts.color : autoColor(clean),
    icon: ICONS[opts.icon] ? opts.icon : LIBRARY_ICON[kind] };
  return { ...s, settings,
    libraries: { ...s.libraries, [kind]: [...(s.libraries?.[kind] || []), item] } };
}
export function deleteSavedValue(s, kind, value) {
  const cur = s.settings?.deletedSaved || { people: [], locations: [], delivery: [] };
  return { ...s,
    libraries: { ...s.libraries,
      [kind]: (s.libraries?.[kind] || []).filter(i => foldKey(i.name) !== foldKey(value)) },
    settings: { ...s.settings, deletedSaved: { ...cur,
      [kind]: cur[kind]?.some(v => foldKey(v) === foldKey(value))
        ? cur[kind] : [...(cur[kind] || []), value] } } };
}
export function restoreSavedValue(s, kind, value) {
  const cur = s.settings?.deletedSaved || { people: [], locations: [], delivery: [] };
  const cleared = { ...s, settings: { ...s.settings, deletedSaved: { ...cur,
    [kind]: (cur[kind] || []).filter(v => foldKey(v) !== foldKey(value)) } } };
  const meta = (kind === 'people' ? s.peopleMeta
    : kind === 'delivery' ? s.deliveryMeta : s.locationMeta)?.[foldKey(value)] || {};
  return addLibraryItem(cleared, kind, value, meta);
}
/* Per-person / per-location identity: color + icon from the library,
   shown wherever they appear (filters, boards, detail, calendar).
   Stored top-level keyed by lowercase name; unset values get a stable
   auto color (hash of the name) and the default icon, so everyone is
   distinguishable before Alex customizes anything. */
export const eventPeople = ev => uniqueNames(
  Array.isArray(ev.peopleList) ? ev.peopleList : (ev.people || '').split(','));
/* Several locations per event: `locations` array is the model, legacy
   single `location` stays as the first one for sync/import/ICS compat. */
export const eventLocations = ev => uniqueNames(
  Array.isArray(ev.locations) && ev.locations.length ? ev.locations
    : (ev.location ? [ev.location] : []));
const META_KEY = { people: 'peopleMeta', locations: 'locationMeta', delivery: 'deliveryMeta' };
const metaOf = (s, kind, name) => {
  const item = (s.libraries?.[kind] || []).find(i => foldKey(i.name) === foldKey(name));
  const m = item || s[META_KEY[kind]]?.[foldKey(name)] || {};
  return { name: nfc(name).trim(),
           color: /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : autoColor(name),
           icon: ICONS[m.icon] ? m.icon : LIBRARY_ICON[kind],
           custom: !!(m.color || m.icon) };
};
export const personMeta = (s, name) => metaOf(s, 'people', name);
export const locationMeta = (s, name) => metaOf(s, 'locations', name);
export const deliveryMeta = (s, name) => metaOf(s, 'delivery', name);
export function setSavedMeta(s, kind, name, patch) {
  const key = META_KEY[kind];
  const id = foldKey(name);
  if (!id) return s;
  const cur = { ...(s[key]?.[id] || {}) };
  if (patch.color !== undefined)
    /^#[0-9a-f]{6}$/i.test(patch.color || '') ? cur.color = patch.color : delete cur.color;
  if (patch.icon !== undefined)
    ICONS[patch.icon] ? cur.icon = patch.icon : delete cur.icon;
  const next = { ...(s[key] || {}) };
  if (cur.color || cur.icon) next[id] = cur; else delete next[id];
  const libraries = { ...s.libraries, [kind]: (s.libraries?.[kind] || []).map(i =>
    foldKey(i.name) === id
      ? { ...i, ...(cur.color ? { color: cur.color } : {}),
                 ...(cur.icon ? { icon: cur.icon } : {}) } : i) };
  return { ...s, [key]: next, libraries };
}
/* Rename a saved person/location everywhere it is used: every event
   (people list, locations list and delivery place), its color/icon
   meta, active filters and deletion tombstones. Renaming onto an
   existing name merges them (duplicates inside an event collapse).
   Accent/case-only changes just update the displayed spelling. */
export function renameSavedValue(s, kind, oldName, newName) {
  const next = nfc(newName).trim(), oldKey = foldKey(oldName);
  if (!next || !oldKey || !LIBRARY_KINDS.includes(kind)) return s;
  const swap = v => foldKey(v) === oldKey ? next : v;
  const events = s.events.map(e => {
    if (kind === 'people') {
      const people = uniqueNames(eventPeople(e).map(swap));
      return people.join(', ') === (e.people || '') ? e
        : { ...e, people: people.join(', ') };
    }
    if (kind === 'delivery')
      return e.delivery && foldKey(e.delivery) === oldKey
        ? { ...e, delivery: next } : e;
    const locations = uniqueNames(eventLocations(e).map(swap));
    return locations.join('|') === eventLocations(e).join('|') ? e
      : { ...e, locations, location: locations[0] || '' };
  });
  const metaKey = META_KEY[kind];
  const meta = { ...(s[metaKey] || {}) };
  if (meta[oldKey] && foldKey(next) !== oldKey) {
    if (!meta[foldKey(next)]) meta[foldKey(next)] = meta[oldKey];
    delete meta[oldKey];
  }
  const seenLib = new Set(), library = [];
  for (const i of (s.libraries?.[kind] || [])) {
    const item = foldKey(i.name) === oldKey ? { ...i, name: next } : i;
    if (!seenLib.has(foldKey(item.name))) { seenLib.add(foldKey(item.name)); library.push(item); }
  }
  const filters = { ...(s.settings?.filters || {}) };
  if (Array.isArray(filters[kind]))
    filters[kind] = uniqueNames(filters[kind].map(swap));
  const deletedSaved = { ...(s.settings?.deletedSaved || {}) };
  if (Array.isArray(deletedSaved[kind]))
    deletedSaved[kind] = deletedSaved[kind]
      .filter(v => foldKey(v) !== oldKey && foldKey(v) !== foldKey(next));
  return { ...s, events, [metaKey]: meta,
    libraries: { ...s.libraries, [kind]: library },
    settings: { ...s.settings, filters, deletedSaved } };
}
export const SHAPES = ['dot','diamond','square','ring'];
export const LINE_STYLES = ['solid','dashed','gradient'];
export const DEFAULT_CATEGORIES = [
  { name: 'Uni',      color: '#8fb3e8', icon: 'book',      kind: 'task' },
  { name: 'Work',    color: '#f2a9a2', icon: 'briefcase', kind: 'task' },
  { name: 'Meetups', color: '#9fd4c0', icon: 'users',     kind: 'social' },
  { name: 'Personal', color: '#c9b6e8', icon: 'star',      kind: 'other' },
  { name: 'Health',   color: '#efa8c8', icon: 'heart',     kind: 'other' },
];
/* Boards sidebar width (px): dragged by its right edge, persisted. */
export const BOARDS_WIDTH = { default: 330, min: 240, max: 600 };
export const clampBoardsWidth = (v, max = BOARDS_WIDTH.max) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n)
    ? Math.min(Math.max(BOARDS_WIDTH.min, max), Math.max(BOARDS_WIDTH.min, n))
    : BOARDS_WIDTH.default;
};
export const DEFAULT_SETTINGS = {
  showBoards: true, boardsCollapsed: false, boardsWidth: BOARDS_WIDTH.default,
  showWeekends: true, weekendShade: true,
  boardFilters: { statuses: ['todo', 'doing', 'none'], range: 'all' },
  filters: { people: [], locations: [], delivery: [], stages: [], statuses: ['todo', 'doing', 'none'], priorities: [],
             range: 'all', sort: 'date' },
  deletedSaved: { people: [], locations: [], delivery: [] },
  defaultStatus: 'todo', defaultPriority: 'medium',
  onboarded: true, clockFormat: '24', pomodoro: { focus: 25, break: 5, longBreak: 15, cycles: 4, sound: true },
  layout: 'linear', density: 'normal', dyslexic: true, zoom: 'comfortable', hiddenLayers: [], hiddenStages: [], lang: 'en', spacing: 'normal', contrast: 'normal', accent: 'blue',
  /* Event display: what the dot-line label shows and how it looks. */
  display: { name: true, daysLeft: true, icon: true, time: false, people: false, labelPos: 'above' },
};

function seedEvents() {
  const at = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
  return [
    { id: uid(), title: 'Example: deadline', start: at(6), end: at(6), time: '23:59',
      category: 'Uni', status: 'todo', priority: 'high', repeat: '', sometime: '', people: '', location: '',
      description: 'Generic example: delete or edit it.' },
    { id: uid(), title: 'Example: meetup', start: at(3), end: at(3), time: '18:00',
      category: 'Meetups', status: null, priority: null, repeat: '', sometime: '', people: 'Friends',
      location: 'Main Square', description: 'Generic meetup example.' },
    { id: uid(), title: 'Example: trip', start: at(10), end: at(14), time: '',
      category: 'Personal', status: null, priority: null, repeat: '', sometime: '', people: '',
      location: '', description: 'Multi-day example: dot, line, dot.' },
  ];
}

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const str = v => nfc(typeof v === 'string' ? v : v == null ? '' : String(v));
export const validDate = v => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v || '')) return false;
  const d = parse(v); return iso(d) === v;
};
export const validMonth = v => /^\d{4}-(0[1-9]|1[0-2])$/.test(v || '');
export const validTime = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '');
export const LAYER_KINDS = { life: ['social', 'other'], obligations: ['task'], sneaky: ['sneaky'] };

export function normalize(s) {
  if (!isObj(s)) s = {};
  const dedupe = (list, fallback) => {
    const seen = new Set(), out = [];
    for (const item of (Array.isArray(list) ? list : fallback)) {
      if (!isObj(item)) continue;
      const name = str(item.name).trim();
      if (!name || seen.has(foldKey(name))) continue;
      seen.add(foldKey(name)); out.push({ ...item, name });
    }
    return out.length ? out : JSON.parse(JSON.stringify(fallback));
  };
  /* Stages only (Alex simplification): old labels/tags become stages so
     nothing is lost, but events keep their one stage and tag data is
     dropped from the model. Import stays compatible silently. */
  const cleanStage = c => {
    const kind = ['task', 'social', 'other', 'sneaky'].includes(c.kind) ? c.kind : 'other';
    return {
      name: c.name, color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : '#888888',
      icon: ICONS[c.icon] ? c.icon : 'star', kind,
    };
  };
  s.categories = dedupe(s.categories, DEFAULT_CATEGORIES).map(cleanStage);
  for (const t of dedupe(s.tags, []))
    if (!s.categories.some(c => foldKey(c.name) === foldKey(t.name)))
      s.categories.push(cleanStage({ ...t, kind: 'other' }));
  delete s.tags;
  const seenIds = new Set();
  s.events = (Array.isArray(s.events) ? s.events : []).filter(isObj).map(e => {
    let id = str(e.id) || uid();
    if (seenIds.has(id)) id = uid();
    seenIds.add(id);
    const sometime = validMonth(e.sometime) ? e.sometime : '';
    let start = validDate(e.start) ? e.start : '';
    let end = validDate(e.end) ? e.end : start;
    if (start && end < start) end = start;
    if (!sometime && !start) { start = iso(new Date()); end = start; }
    const category = str(e.category).trim() || s.categories[0].name;
    if (!s.categories.find(c => c.name === category))
      s.categories.push({ name: category, color: '#a9b7e4', icon: 'star', kind: 'other' });
    /* Old event tags: keep them available as stages, drop from event. */
    for (const tn of [...new Set((Array.isArray(e.tags) ? e.tags : []).map(t => str(t).trim()).filter(Boolean))])
      if (!s.categories.some(c => foldKey(c.name) === foldKey(tn)))
        s.categories.push({ name: tn, color: '#a9b7e4', icon: 'flag', kind: 'other' });
    return {
      id, title: str(e.title).trim() || 'Event',
      start: sometime ? '' : start, end: sometime ? '' : end,
      time: !sometime && validTime(e.time) ? e.time : '',
      category, status: STATUS[e.status] ? e.status : null,
      priority: PRIORITY[e.priority] ? e.priority : null,
      repeat: !sometime && ['weekly', 'monthly', 'yearly'].includes(e.repeat) ? e.repeat : '',
      sometime,
      people: eventPeople(e).join(', '),
      locations: eventLocations(e),
      location: eventLocations(e)[0] || '',
      delivery: str(e.delivery).trim(),
      description: str(e.description), icsUid: str(e.icsUid),
    };
  });
  s.settings = { ...DEFAULT_SETTINGS, ...(isObj(s.settings) ? s.settings : {}) };
  s.settings.display = { ...DEFAULT_SETTINGS.display,
    ...(isObj(s.settings.display) ? s.settings.display : {}) };
  const st = s.settings, d = st.display;
  for (const k of ['showBoards','boardsCollapsed','showWeekends','weekendShade','dyslexic','onboarded']) st[k] = !!st[k];
  st.boardsWidth = clampBoardsWidth(st.boardsWidth);
  st.boardFilters = { ...DEFAULT_SETTINGS.boardFilters,
    ...(isObj(st.boardFilters) ? st.boardFilters : {}) };
  /* Global filters (boards + calendar). Legacy boardFilters migrate in. */
  st.filters = { ...DEFAULT_SETTINGS.filters,
    statuses: st.boardFilters.statuses, range: st.boardFilters.range,
    ...(isObj(st.filters) ? st.filters : {}) };
  /* Cumulative multi-select filters; legacy single values migrate in. */
  const multi = (list, legacy) => [...new Set(
    [...(Array.isArray(list) ? list : []), ...(legacy ? [legacy] : [])]
      .map(v => str(v).trim()).filter(Boolean))];
  st.filters.people = multi(st.filters.people, st.filters.person);
  st.filters.locations = multi(st.filters.locations, st.filters.location);
  st.filters.delivery = multi(st.filters.delivery, null);
  st.filters.stages = multi(st.filters.stages, st.filters.stage)
    .filter(n => s.categories.some(c => c.name === n));
  delete st.filters.person; delete st.filters.location; delete st.filters.stage;
  const cleanMeta = m => Object.fromEntries(Object.entries(isObj(m) ? m : {})
    .map(([k, v]) => [foldKey(k), isObj(v) ? {
      ...(/^#[0-9a-f]{6}$/i.test(v.color || '') ? { color: v.color } : {}),
      ...(ICONS[v.icon] ? { icon: v.icon } : {}) } : {}])
    .filter(([k, v]) => k && (v.color || v.icon)));
  s.peopleMeta = cleanMeta(s.peopleMeta);
  s.locationMeta = cleanMeta(s.locationMeta);
  s.deliveryMeta = cleanMeta(s.deliveryMeta);
  st.filters.statuses = [...new Set((Array.isArray(st.filters.statuses)
    ? st.filters.statuses : []).filter(v => STATUS[v] || v === 'none'))];
  if (!st.filters.statuses.length) st.filters.statuses = ['todo', 'doing', 'none'];
  if (st.filters.statuses.join() === 'todo,doing') st.filters.statuses.push('none');
  st.filters.priorities = [...new Set((Array.isArray(st.filters.priorities)
    ? st.filters.priorities : []).filter(v => PRIORITY[v] || v === 'none'))];
  if (!(st.defaultStatus === null || STATUS[st.defaultStatus])) st.defaultStatus = 'todo';
  if (!(st.defaultPriority === null || PRIORITY[st.defaultPriority])) st.defaultPriority = 'medium';
  if (!['week','month','quarter','all'].includes(st.filters.range))
    st.filters.range = 'all';
  if (!['date','countdown','title','priority'].includes(st.filters.sort))
    st.filters.sort = 'date';
  st.boardFilters = { statuses: st.filters.statuses, range: st.filters.range };
  st.deletedSaved = { people: [], locations: [], delivery: [],
    ...(isObj(st.deletedSaved) ? st.deletedSaved : {}) };
  for (const k of LIBRARY_KINDS)
    st.deletedSaved[k] = [...new Set((Array.isArray(st.deletedSaved[k])
      ? st.deletedSaved[k] : []).map(v => str(v).trim()).filter(Boolean))];
  if (!Array.isArray(st.hiddenLayers)) st.hiddenLayers = [];
  st.hiddenLayers = st.hiddenLayers.filter(l => LAYER_KINDS[l]);
  /* Hidden stages (eye toggles) live in settings so they persist and
     sync like everything else; only existing stages can be hidden. */
  st.hiddenStages = [...new Set((Array.isArray(st.hiddenStages)
    ? st.hiddenStages : []).map(v => str(v).trim()).filter(Boolean))]
    .filter(n => s.categories.some(c => c.name === n));
  if (!['linear','stacked'].includes(st.layout)) st.layout = 'linear';
  if (!['fit','comfortable','large'].includes(st.zoom)) st.zoom = 'comfortable';
  if (!['compact','normal','ample'].includes(st.density)) st.density = 'normal';
  if (!['compact','normal','roomy'].includes(st.spacing)) st.spacing = 'normal';
  if (!['normal','high'].includes(st.contrast)) st.contrast = 'normal';
  if (!['ca','en','es'].includes(st.lang)) st.lang = 'en';
  if (!['12','24'].includes(st.clockFormat)) st.clockFormat = '24';
  st.pomodoro = { ...DEFAULT_SETTINGS.pomodoro, ...(isObj(st.pomodoro) ? st.pomodoro : {}) };
  st.pomodoro.focus = Math.min(180, Math.max(1, Math.round(+st.pomodoro.focus) || 25));
  st.pomodoro.break = Math.min(60, Math.max(1, Math.round(+st.pomodoro.break) || 5));
  st.pomodoro.longBreak = Math.min(120, Math.max(1, Math.round(+st.pomodoro.longBreak) || 15));
  st.pomodoro.cycles = Math.min(12, Math.max(1, Math.round(+st.pomodoro.cycles) || 4));
  st.pomodoro.sound = !!st.pomodoro.sound;
  for (const k of ['name','daysLeft','icon','time','people']) d[k] = !!d[k];
  if (!SHAPES.includes(d.shape)) d.shape = 'dot';
  if (!LINE_STYLES.includes(d.lineStyle)) d.lineStyle = 'solid';
  if (!['above','below'].includes(d.labelPos)) d.labelPos = 'above';
  /* Libraries: stored items + values already used by events (migration),
     minus tombstones. Location and delivery stay separate. */
  const cleanLibrary = (kind, fromEvents) => {
    const meta = s[META_KEY[kind]] || {}, seen = new Set(), out = [];
    const push = (name, color, icon) => {
      const clean = str(name).trim(), key = foldKey(clean);
      if (!clean || seen.has(key) || tombstoned(s, kind).has(key)) return;
      seen.add(key);
      out.push({ name: clean,
        color: /^#[0-9a-f]{6}$/i.test(color || '') ? color
          : /^#[0-9a-f]{6}$/i.test(meta[key]?.color || '') ? meta[key].color : autoColor(clean),
        icon: ICONS[icon] ? icon : ICONS[meta[key]?.icon] ? meta[key].icon : LIBRARY_ICON[kind] });
    };
    for (const i of (Array.isArray(s.libraries?.[kind]) ? s.libraries[kind] : []))
      if (isObj(i)) push(i.name, i.color, i.icon);
    for (const name of fromEvents) push(name);
    return out;
  };
  s.libraries = {
    people: cleanLibrary('people', s.events.flatMap(e => eventPeople(e))),
    locations: cleanLibrary('locations', s.events.flatMap(e => eventLocations(e))),
    delivery: cleanLibrary('delivery',
      s.events.map(e => e.delivery).filter(Boolean)),
  };
  if (!['paper','dark'].includes(s.theme)) s.theme = 'paper';
  s.intentions = isObj(s.intentions) ? s.intentions : {};
  return s;
}

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(LS_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) {
    // Never destroy recoverable data: keep a rescue copy.
    try { if (raw) localStorage.setItem(LS_KEY + '-rescue', raw); } catch {}
  }
  return normalize({ events: seedEvents(), settings: { onboarded: false } });
}

export const appState = writable(load());
/* Derived from synced settings.hiddenStages: hiding a stage on one
   browser/PC hides it everywhere the account syncs. */
export const hiddenCats = derived(appState,
  s => new Set(s.settings?.hiddenStages || []));
export const toggleHiddenStage = (s, name) => {
  const set = new Set(s.settings?.hiddenStages || []);
  set.has(name) ? set.delete(name) : set.add(name);
  return { ...s, settings: { ...s.settings, hiddenStages: [...set] } };
};
appState.subscribe(s => { try { localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch (e) {} });

export const catOf = (s, name) =>
  s.categories.find(c => c.name === name) ||
  { color: '#a9b7e4', icon: 'star', kind: 'other' };
/* Event look = its stage (color+icon) + global display settings
   (shape/line). No per-event overrides, no inherit. */
export function styleOf(s, ev) {
  const c = catOf(s, ev.category), d = s.settings.display || DEFAULT_SETTINGS.display;
  return { color: c.color, icon: c.icon,
           shape: d.shape || 'dot', lineStyle: d.lineStyle || 'solid' };
}
export const mapsUrl = location =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((location || '').trim())}`;

/* Global filter match: cumulative multi-select — OR within a type
   (several people / locations / stages), AND across types. Legacy
   single person/location/stage values are still accepted. Every
   event has every field; empty values simply stay empty. Range is
   applied by upcoming()
   and the calendar view. */
const asList = (list, legacy) => [...(Array.isArray(list) ? list : []),
  ...(legacy ? [legacy] : [])].map(v => foldKey(v)).filter(Boolean);
export function matchesFilters(s, ev, f = s.settings.filters || {}) {
  const stages = asList(f.stages, f.stage);
  if (stages.length && !stages.includes(foldKey(ev.category))) return false;
  const people = asList(f.people, f.person);
  if (people.length &&
      !eventPeople(ev).some(p => people.includes(foldKey(p))))
    return false;
  const locations = asList(f.locations, f.location);
  if (locations.length &&
      !eventLocations(ev).some(l => locations.includes(foldKey(l))))
    return false;
  const delivery = asList(f.delivery, null);
  if (delivery.length &&
      !(ev.delivery && delivery.includes(foldKey(ev.delivery))))
    return false;
  if (Array.isArray(f.statuses) && f.statuses.length &&
      !f.statuses.includes(STATUS[ev.status] ? ev.status : 'none'))
    return false;
  if (Array.isArray(f.priorities) && f.priorities.length &&
      !f.priorities.includes(PRIORITY[ev.priority] ? ev.priority : 'none'))
    return false;
  return true;
}
/* The neutral filter state: everything empty, all ranges, and the
   default statuses (todo/doing/none — done hidden until asked for).
   activeFilterCount must treat exactly this as zero, or the badge
   and the boards summary never disappear after Clear filters. */
export const DEFAULT_FILTERS = DEFAULT_SETTINGS.filters;
const sameSet = (a, b) => Array.isArray(a) && a.length === b.length &&
  b.every(v => a.includes(v));
export const activeFilterCount = (f = {}) =>
  asList(f.people, f.person).length + asList(f.locations, f.location).length +
  asList(f.delivery, null).length +
  asList(f.stages, f.stage).length +
  (f.range && f.range !== 'all' ? 1 : 0) +
  (sameSet(f.statuses, DEFAULT_FILTERS.statuses) ? 0 : 1) +
  (Array.isArray(f.priorities) ? f.priorities.length : 0);
/* Clear filters, one place for header + boards: reset every filter
   group to neutral and unhide all layers (sort is not a filter and
   is kept). Hidden stages/layers are unhidden too. */
export const clearFiltersState = s => ({ ...s, settings: { ...s.settings,
  hiddenLayers: [], hiddenStages: [],
  filters: { ...DEFAULT_FILTERS, sort: s.settings.filters?.sort || 'date',
             people: [], locations: [], delivery: [], stages: [],
             statuses: [...DEFAULT_FILTERS.statuses], priorities: [] },
  boardFilters: { statuses: [...DEFAULT_FILTERS.statuses], range: 'all' } } });
export const sortEvents = (list, sort = 'date', s = null) => {
  const byDate = (a, b) =>
    (a.start + (a.time || '00:00')).localeCompare(b.start + (b.time || '00:00'));
  if (sort === 'priority') {
    const rank = e =>
      ({ high: 0, medium: 1, low: 2 })[e.priority] ?? 3;
    return list.sort((a, b) => rank(a) - rank(b) || byDate(a, b));
  }
  if (sort === 'title')
    return list.sort((a, b) => a.title.localeCompare(b.title) || byDate(a, b));
  if (sort === 'countdown') {
    const now = Date.now();
    const target = e => { const d = parse(e.start);
      if (validTime(e.time)) { const [h, m] = e.time.split(':').map(Number); d.setHours(h, m, 0, 0); }
      else d.setHours(23, 59, 0, 0);
      return d.getTime(); };
    const key = e => { const diff = target(e) - now;
      return diff >= 0 ? diff : Number.MAX_SAFE_INTEGER + Math.abs(diff); };
    return list.sort((a, b) => key(a) - key(b) || byDate(a, b));
  }
  return list.sort(byDate);
};


/* Calendar label layout: labels must never overlap. Each label gets a
   reserved interval (in visible day-units) that also covers its event
   line, and lanes are interval-packed by that reserved interval.
   Crowding degrades gracefully, in this order: hide secondary info
   (days-left / time / people), then abbreviate titles to the width
   actually available, then shrink the label font and drop meta icons.
   Full title always stays in the tooltip / detail. */
export function abbreviateTitle(title, maxChars) {
  const t = String(title ?? '').trim().replace(/\s+/g, ' ');
  if (t.length <= maxChars) return t;
  if (maxChars <= 1) return '…';
  const words = t.split(' ');
  // Very tight: initials carry more identity than a chopped first word
  // ("VFX III Flips render" -> "VIFR…"), unless it is a single word.
  if (maxChars <= 7 && words.length > 1) {
    const initials = words.map(w => [...w][0]).join('').toUpperCase();
    return initials.length <= maxChars ? initials + '…' : initials.slice(0, maxChars - 1) + '…';
  }
  // Keep whole words while they fit, then mark the cut.
  let out = '';
  for (const w of words) {
    const next = out ? out + ' ' + w : w;
    if (next.length > maxChars - 1) break;
    out = next;
  }
  if (out && out.length >= (maxChars - 1) * 0.5) return out + '…';
  return t.slice(0, maxChars - 1).trimEnd() + '…';
}
const LABEL_TIERS = [
  { secondary: true,  icons: true,  font: 1,    cap: 8,   maxChars: 42 },
  { secondary: false, icons: true,  font: 0.92, cap: 6.5, maxChars: 30 },
  { secondary: false, icons: false, font: 0.85, cap: 4.8, maxChars: 18 },
  { secondary: false, icons: false, font: 0.78, cap: 3.4, maxChars: 10 },
];
export function layoutLabels(items, totalUnits) {
  const total = Math.max(1, totalUnits || 31);
  const pack = tierIdx => {
    const tier = LABEL_TIERS[tierIdx];
    const laid = items.map(it => {
      const flip = !it.multi && it.x > total * 0.72;
      const room = Math.max(0.9, flip ? it.x + 0.5 : total - it.x + 0.5);
      const cap = Math.min(tier.cap, room);
      const charW = 0.17 * tier.font;
      const iconCount = tier.icons ? (it.iconCount || 0) : 0;
      const chrome = 0.55 + iconCount * 0.42;
      const charsFit = Math.max(3, Math.floor((cap - chrome) / charW));
      const title = it.showName === false ? ''
        : abbreviateTitle(it.title, Math.min(tier.maxChars, charsFit));
      const secondary = tier.secondary && it.secondary ? it.secondary : '';
      const text = [title, secondary].filter(Boolean).join(' · ');
      const width = Math.min(cap, Math.max(0.9,
        chrome + [...text].length * charW));
      const labelStart = flip ? it.x - width : it.x;
      const labelEnd = flip ? it.x : it.x + width;
      return { ...it, flip, tier: tierIdx, fontScale: tier.font,
        showSecondary: !!secondary, showIcons: tier.icons && it.iconsOn !== false,
        labelText: text, labelUnits: width,
        occStart: Math.min(labelStart, it.x),
        occEnd: Math.max(labelEnd, it.xEnd ?? it.x) };
    });
    const laneEnds = [];
    for (const seg of [...laid].sort((a, b) =>
        a.occStart - b.occStart || b.occEnd - a.occEnd)) {
      let lane = laneEnds.findIndex(end => end <= seg.occStart - 0.12);
      if (lane < 0) { lane = laneEnds.length; laneEnds.push(seg.occEnd); }
      else laneEnds[lane] = seg.occEnd;
      seg.lane = lane;
    }
    return { laid, lanes: laneEnds.length, tier: tierIdx };
  };
  // Degrade only as far as crowding forces: a month that packs into a
  // few lanes keeps full labels; a packed month sheds secondary info
  // first, then title length, then font size.
  let result = pack(items.length > 16 ? 1 : 0);
  while (result.lanes > 5 && result.tier < LABEL_TIERS.length - 1)
    result = pack(result.tier + 1);
  return result;
}

export function instances(s, hCats) {
  const out = [], yStart = `${YEARS[0]}-01-01`, yEnd = `${YEARS[YEARS.length - 1]}-12-31`;
  const hiddenKinds = new Set((s.settings.hiddenLayers || []).flatMap(l => LAYER_KINDS[l] || []));
  for (const ev of s.events) {
    if (ev.sometime || !validDate(ev.start) || hCats.has(ev.category) ||
        hiddenKinds.has(catOf(s, ev.category).kind) ||
        !matchesFilters(s, ev)) continue;
    const repeat = ev.repeat;
    const len = Math.max(0, diffDays(ev.start, ev.end) || 0);
    let cur = ev.start, guard = 0;
    // Fast-forward old series into the visible window.
    if (repeat === 'weekly' && cur < yStart)
      cur = addDays(cur, Math.ceil(diffDays(cur, yStart) / 7) * 7);
    if (repeat === 'yearly' && cur < yStart) {
      const a = parse(cur), b = parse(yStart);
      const t = new Date(b.getFullYear() - 1, a.getMonth(), 1);
      t.setDate(Math.min(a.getDate(), daysInMonth(t.getFullYear(), t.getMonth())));
      cur = iso(t);
    }
    if (repeat === 'monthly' && cur < yStart) {
      const a = parse(cur), b = parse(yStart);
      const months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
      const day = a.getDate();
      const t = new Date(a.getFullYear(), a.getMonth() + Math.max(0, months - 1), 1);
      t.setDate(Math.min(day, daysInMonth(t.getFullYear(), t.getMonth())));
      cur = iso(t);
    }
    while (cur <= yEnd && guard++ < 3000) {
      const end = addDays(cur, len);
      if (end >= yStart) out.push({ ...ev, start: cur, end });
      if (repeat === 'weekly') cur = addDays(cur, 7);
      else if (repeat === 'yearly') {
        const a = parse(cur), o = parse(ev.start);
        const t = new Date(a.getFullYear() + 1, o.getMonth(), 1);
        t.setDate(Math.min(o.getDate(), daysInMonth(t.getFullYear(), t.getMonth())));
        cur = iso(t);
      } else if (repeat === 'monthly') {
        const a = parse(cur), day = parse(ev.start).getDate();
        const t = new Date(a.getFullYear(), a.getMonth() + 1, 1);
        t.setDate(Math.min(day, daysInMonth(t.getFullYear(), t.getMonth())));
        cur = iso(t);
      } else break;
    }
  }
  return out;
}

/* Quick change from boards/detail: status/priority always exist. */
export const STATUS_ORDER = [null, 'todo', 'doing', 'done'];
export const PRIORITY_ORDER = [null, 'high', 'medium', 'low'];
export function patchEvent(s, id, patch) {
  return { ...s, events: s.events.map(e => e.id === id ? { ...e, ...patch } : e) };
}
export function cycleStatus(s, id) {
  const ev = s.events.find(e => e.id === id);
  if (!ev) return s;
  const cur = STATUS[ev.status] ? ev.status : null;
  const next = STATUS_ORDER[(STATUS_ORDER.indexOf(cur) + 1) % STATUS_ORDER.length];
  return patchEvent(s, id, { status: next });
}
export function cyclePriority(s, id) {
  const ev = s.events.find(e => e.id === id);
  if (!ev) return s;
  const cur = PRIORITY[ev.priority] ? ev.priority : null;
  const next = PRIORITY_ORDER[(PRIORITY_ORDER.indexOf(cur) + 1) % PRIORITY_ORDER.length];
  return patchEvent(s, id, { priority: next });
}
export function countdown(ev, now = new Date(), lang = 'en', s = null) {
  const T = strings(lang);
  if (ev.status === 'done') return { text: T.cdDone, cls: '' };
  if (!validDate(ev.start)) return { text: T.cdToday, cls: '' };
  const today = iso(now);
  if (ev.start <= today && (ev.end || ev.start) >= today)
    return { text: T.cdToday, cls: 'urgent' };
  const target = parse(ev.start);
  if (validTime(ev.time)) { const [h, m] = ev.time.split(':').map(Number); target.setHours(h, m, 0, 0); }
  else target.setHours(23, 59, 0, 0);
  const ms = target - now;
  if (ms < 0) return { text: T.cdAgo(diffDays(ev.start, today)), cls: 'urgent' };
  const d = diffDays(today, ev.start), hours = ms / 3600000;
  if (d === 0) return { text: hours < 1 ? T.cdNow : T.cdHours(Math.ceil(hours)), cls: 'urgent' };
  if (d === 1) return { text: T.cdTomorrow, cls: 'soon' };
  if (hours < 48) return { text: T.cdHours(Math.round(hours)), cls: 'soon' };
  return { text: T.cdDays(d), cls: d <= 3 ? 'soon' : '' };
}

export const BOARD_RANGES = { week: 7, month: 31, quarter: 92, all: null };
export function upcoming(s, kind, opts = {}) {
  const base = s.settings.filters || {};
  const { statuses = base.statuses || ['todo', 'doing', 'none'], priorities = base.priorities || [],
          range = base.range || 'all', sort = base.sort || 'date', limit = 50 } =
    typeof opts === 'number' ? { limit: opts } : opts;
  const today = iso(new Date());
  const days = BOARD_RANGES[range] ?? null;
  const until = days === null ? null : addDays(today, days);
  const since = days === null ? addDays(today, -92) : addDays(today, -days);
  const scoped = { ...s, settings: { ...s.settings, hiddenLayers: [],
    filters: { ...base, statuses, priorities, range, sort } } };
  const kinds = Array.isArray(kind) ? kind : [kind];
  const inst = instances(scoped, new Set())
    .filter(e => kinds.includes(catOf(s, e.category).kind) &&
      (e.end >= today ? (until === null || e.start <= until)
                      : e.status === 'done' && e.end >= since));
  const seen = new Set(), future = [], past = [];
  sortEvents(inst, 'date'); // dedupe keeps the nearest occurrence
  for (const e of inst) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    (e.end >= today ? future : past).push(e);
  }
  const ordered = sort === 'date'
    ? [...future, ...past.reverse()]
    : sortEvents([...future, ...past], sort, s);
  return ordered.slice(0, limit);
}

/* --- import / export --- */
export function download(name, text, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function eventToMd(s, ev) {
  const c = catOf(s, ev.category);
  const lines = ['---'];
  if (ev.sometime) lines.push(`month: ${ev.sometime}`);
  else {
    lines.push(`start: ${ev.start}${ev.time ? 'T' + ev.time : ''}`);
    if (ev.end !== ev.start) lines.push(`end: ${ev.end}`);
  }
  lines.push(`category: [${ev.category}]`);
  if (STATUS[ev.status]) lines.push(`status: ${ev.status}`);
  if (PRIORITY[ev.priority]) lines.push(`priority: ${ev.priority}`);
  lines.push(`icon: ${c.icon}`, `kind: ${c.kind}`, `color: "${c.color}"`);
  if (ev.repeat) lines.push(`repeat: ${ev.repeat}`);
  if (ev.people) lines.push(`people: ${ev.people}`);
  const locs = eventLocations(ev);
  if (locs.length) lines.push(`location: ${locs[0]}`);
  if (locs.length > 1) lines.push(`locations: ${locs.join(' | ')}`);
  if (ev.delivery) lines.push(`delivery: ${ev.delivery}`);
  lines.push('publish: true', '---', '', ev.title, '');
  if (ev.description) lines.push(ev.description, '');
  const file = ev.sometime ? `Sometime/${ev.sometime} ${ev.title}.md` : `${ev.start} ${ev.title}.md`;
  return `<!-- file: Calendar/Linear/${file} -->\n${lines.join('\n')}`;
}
export function parseMdNote(s, text, filename) {
  text = text.replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  const fm = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv) fm[kv[1]] = kv[2].trim();
  }
  const start = (fm.start || '').slice(0, 10), month = (fm.month || '').slice(0, 7);
  const time = /T(\d{2}:\d{2})/.test(fm.start || '') ? fm.start.match(/T(\d{2}:\d{2})/)[1] : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) && !/^\d{4}-\d{2}$/.test(month)) return null;
  const category = (fm.category || 'Personal').replace(/^\[|\]$/g, '').split(',')[0].trim() || 'Personal';
  if (!s.categories.find(c => c.name === category))
    s.categories.push({ name: category,
      color: /^#[0-9a-f]{6}$/i.test((fm.color || '').replace(/"/g, '').trim())
        ? fm.color.replace(/"/g, '').trim() : '#888888',
      icon: ICONS[fm.icon] ? fm.icon : 'star',
      kind: ['task', 'social', 'other', 'sneaky'].includes(fm.kind) ? fm.kind : 'other' });
  /* Old notes may carry tags: keep them as stages, silently. */
  for (const tn of (fm.tags || '').replace(/^\[|\]$/g, '').split(',').map(t => t.trim()).filter(Boolean))
    if (!s.categories.some(c => foldKey(c.name) === foldKey(tn)))
      s.categories.push({ name: tn, color: '#a9b7e4', icon: 'flag', kind: 'other' });
  const bodyLines = m[2].trim().split('\n');
  const title = (bodyLines[0] || '').trim()
    || filename.replace(/\.md$/, '').replace(/^\d{4}-\d{2}(-\d{2})?\s*/, '');
  return { id: uid(), title: title || 'Event', category, time: month ? '' : time,
    status: STATUS[fm.status] ? fm.status : null,
    priority: PRIORITY[fm.priority] ? fm.priority : null,
    start: month ? '' : start, end: month ? '' : ((fm.end || start).slice(0, 10)),
    sometime: month || '', people: fm.people || '',
    locations: fm.locations ? fm.locations.split('|').map(v => v.trim()).filter(Boolean)
      : (fm.location ? [fm.location] : []),
    location: fm.location || '', delivery: (fm.delivery || '').trim(),
    description: bodyLines.slice(1).join('\n').trim(),
    repeat: ['weekly', 'monthly', 'yearly'].includes(fm.repeat) ? fm.repeat : '' };
}
export const currentState = () => get(appState);

/* --- stages (the only system) ---
   One stage per event; it carries icon, color and board kind. The data
   field keeps the legacy name `category` for sync/import compatibility. */
export const uniqueName = (list, wanted) => {
  const base = nfc(wanted || 'New').trim() || 'New';
  if (!list.some(v => foldKey(v.name) === foldKey(base))) return base;
  let i = 2; while (list.some(v => foldKey(v.name) === foldKey(`${base} ${i}`))) i++;
  return `${base} ${i}`;
};
export function addStage(s, name, opts = {}) {
  const kind = ['task', 'social', 'other', 'sneaky'].includes(opts.kind) ? opts.kind : 'other';
  const stage = { name: nfc(uniqueName(s.categories, name)),
    color: /^#[0-9a-f]{6}$/i.test(opts.color || '')
      ? opts.color : PASTEL_COLORS[s.categories.length % PASTEL_COLORS.length],
    icon: ICONS[opts.icon] ? opts.icon : 'star', kind };
  return { ...s, categories: [...s.categories, stage] };
}
/* Rename a stage everywhere: the stage itself, every event in it and
   active stage filters. Refuses empty names and names another stage
   already uses (folded); accent/case-only changes are allowed. */
export function renameStage(s, oldName, newName) {
  const next = nfc(newName).trim();
  if (!next || !s.categories.some(c => c.name === oldName)) return s;
  if (s.categories.some(c => c.name !== oldName && foldKey(c.name) === foldKey(next)))
    return s;
  const filters = { ...(s.settings?.filters || {}) };
  if (Array.isArray(filters.stages))
    filters.stages = uniqueNames(filters.stages.map(v => v === oldName ? next : v));
  const hiddenStages = uniqueNames((s.settings?.hiddenStages || [])
    .map(v => v === oldName ? next : v));
  return { ...s,
    categories: s.categories.map(c => c.name === oldName ? { ...c, name: next } : c),
    events: s.events.map(e => e.category === oldName ? { ...e, category: next } : e),
    settings: { ...s.settings, filters, hiddenStages } };
}
/* Deleting a stage also deletes its events (Alex asked for an explicit
   warning listing them first). The last stage can never be deleted:
   events must belong somewhere. */
export const stageEvents = (s, name) => s.events.filter(e => e.category === name);
export function deleteStage(s, name) {
  if (s.categories.length <= 1 || !s.categories.some(c => c.name === name)) return s;
  return { ...s, categories: s.categories.filter(c => c.name !== name),
           events: s.events.filter(e => e.category !== name),
           settings: { ...s.settings, hiddenStages:
             (s.settings?.hiddenStages || []).filter(n => n !== name) } };
}
export const formatClock = (date, format = '24') => {
  let h = date.getHours(); const m = pad(date.getMinutes()), sec = pad(date.getSeconds());
  if (format === '12') { const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${h}:${m}:${sec} ${ap}`; }
  return `${pad(h)}:${m}:${sec}`;
};
export function duplicateEvent(s, id, shiftDays = 0) {
  const ev = s.events.find(e => e.id === id);
  if (!ev) return s;
  const copy = { ...ev, id: uid(), icsUid: '' };
  if (shiftDays && validDate(copy.start)) {
    copy.start = addDays(copy.start, shiftDays);
    copy.end = addDays(copy.end || copy.start, shiftDays);
  }
  return { ...s, events: [...s.events, copy] };
}
