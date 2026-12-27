/* Automated audit: every Settings control end-to-end
   (click/change -> state -> localStorage persisted -> visual effect).
   Run: npm run build && npm test */
import { JSDOM } from 'jsdom';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert';

const dist = new URL('../dist/', import.meta.url);
const jsFile = readdirSync(new URL('assets/', dist)).find(f => f.endsWith('.js'));
const bundle = readFileSync(new URL(`assets/${jsFile}`, dist), 'utf8');

function loadApp(seedState, scroll, fetchImpl) {
  const dom = new JSDOM(`<!doctype html><html><body><div id="app"></div></body></html>`, {
    url: 'https://calendari.example/', runScripts: 'dangerously', pretendToBeVisual: true,
  });
  const { window } = dom;
  window.fetch = fetchImpl || (() => Promise.reject(new Error('offline'))); // local-only mode
  if (seedState) window.localStorage.setItem('linear-calendar-v2', JSON.stringify(seedState));
  if (scroll !== undefined) window.localStorage.setItem('linear-calendar-scroll', String(scroll));
  const script = window.document.createElement('script');
  script.textContent = bundle;
  window.document.body.appendChild(script);
  return window;
}
const tick = () => new Promise(r => setTimeout(r, 30));
const state = w => JSON.parse(w.localStorage.getItem('linear-calendar-v2'));
const btnByText = (w, text) => [...w.document.querySelectorAll('button')]
  .filter(b => !b.closest('#boards-sidebar'))
  .find(b => b.textContent.trim().startsWith(text));
let passed = 0;
const check = (name, cond) => { assert(cond, name); passed++; console.log('  ok -', name); };

let w = loadApp(); await tick();
let d = w.document;
check('onboarding shows on first run', !!d.querySelector('.onboarding'));
d.querySelector('[data-onboarding-start]').click(); await tick();
console.log('render + dot-line events');
check('33 years 2018-2050 sections', d.querySelectorAll('.year-section').length === 33 && d.querySelector('#year-2018') && d.querySelector('#year-2050'));
check('virtualized: only near years render months', d.querySelectorAll('.month-row').length <= 36 && d.querySelectorAll('.year-placeholder').length >= 29);
check('dot-line events rendered', d.querySelectorAll('.ev-line').length >= 3);
check('label shows name + days left', [...d.querySelectorAll('.ev-label-text')]
  .some(el => /Example/.test(el.textContent) && /days left|tomorrow|h left/.test(el.textContent)));
check('markers have shapes', d.querySelectorAll('.marker.shape-dot,.marker.shape-ring,.marker.shape-diamond').length >= 3);
check('multi-day line segment', d.querySelectorAll('.ev-seg').length >= 1);
check('boards visible with countdown', !!d.querySelector('#boards .count'));
check('sun/moon toggle visible', !!d.querySelector('.theme-toggle'));

console.log('header controls');
d.querySelector('.theme-toggle').click(); await tick();
check('theme toggle -> dark persisted + body', state(w).theme === 'dark' && d.body.dataset.theme === 'dark');
d.querySelector('.theme-toggle').click(); await tick();
check('theme toggle -> paper', state(w).theme === 'paper' && d.body.dataset.theme === 'paper');
btnByText(w, 'Whole year').click(); await tick();
check('zoom fit persisted + body', state(w).settings.zoom === 'fit' && d.body.dataset.zoom === 'fit');
btnByText(w, 'Comfortable').click(); await tick();
check('zoom comfortable', state(w).settings.zoom === 'comfortable');
btnByText(w, 'Boards').click(); await tick();
check('boards toggle off', state(w).settings.showBoards === false && !d.querySelector('#boards'));
btnByText(w, 'Boards').click(); await tick();
check('boards toggle on', state(w).settings.showBoards === true && !!d.querySelector('#boards'));

console.log('settings modal: every control');
btnByText(w, 'Settings').click(); await tick();
check('settings modal opens', !!d.querySelector('[data-setting="spacing"]'));
const setSelect = async (key, value) => {
  const el = d.querySelector(`[data-setting="${key}"]`);
  el.value = value; el.dispatchEvent(new w.Event('change', { bubbles: true })); await tick();
};
await setSelect('spacing', 'roomy');
check('spacing persisted + body', state(w).settings.spacing === 'roomy' && d.body.dataset.spacing === 'roomy');
await setSelect('contrast', 'high');
check('contrast persisted + body', state(w).settings.contrast === 'high' && d.body.dataset.contrast === 'high');
await setSelect('contrast', 'normal');
[...d.querySelectorAll('.accent-row .swatch')].find(b => b.title === 'purple').click(); await tick();
check('accent persisted + CSS var', state(w).settings.accent === 'purple' &&
  d.body.style.getPropertyValue('--accent') === '#8a6fd1');
for (const key of ['showWeekends', 'weekendShade', 'dyslexic']) {
  const el = d.querySelector(`[data-setting="${key}"]`);
  const before = state(w).settings[key];
  el.click(); await tick();
  check(`${key} toggles + persists`, state(w).settings[key] === !before);
  el.click(); await tick();
  check(`${key} toggles back`, state(w).settings[key] === before);
}
check('dyslexic class on body', d.body.classList.contains('dyslexic'));
await setSelect('layout', 'stacked');
check('layout stacked persisted + offset cells', state(w).settings.layout === 'stacked' &&
  d.querySelectorAll('.cell.empty').length > 100);
await setSelect('layout', 'linear');
await setSelect('density', 'ample');
check('density persisted + body', state(w).settings.density === 'ample' && d.body.dataset.density === 'ample');
check('no duplicate theme/lang/boards in settings (header owns them)',
  !d.querySelector('[data-setting="theme"]') && !d.querySelector('[data-setting="lang"]') &&
  !d.querySelector('[data-setting="showBoards"]'));
check('many pastel accent swatches', d.querySelectorAll('.accent-row .swatch').length >= 16);
check('custom accent color picker present', !!d.querySelector('.accent-row .cp-trigger'));
check('switches are custom', d.querySelectorAll('.switch[role="switch"]').length >= 8);

console.log('display settings');
const dispBox = async key => {
  const el = d.querySelector(`[data-display="${key}"]`); el.click(); await tick();
};
await dispBox('daysLeft');
check('daysLeft off persisted + label', state(w).settings.display.daysLeft === false &&
  ![...d.querySelectorAll('.ev-label-text')].some(el => /days left/.test(el.textContent)));
await dispBox('daysLeft');
await dispBox('name');
check('name off persisted + label', state(w).settings.display.name === false &&
  ![...d.querySelectorAll('.ev-label-text')].some(el => /Example/.test(el.textContent)));
await dispBox('name');
await dispBox('icon');
check('icon off persisted + no label svg', state(w).settings.display.icon === false &&
  d.querySelectorAll('.ev-label svg').length === 0);
await dispBox('icon');
await dispBox('time');
check('time on persisted + label shows time', state(w).settings.display.time === true &&
  [...d.querySelectorAll('.ev-label-text')].some(el => /\d{2}:\d{2}/.test(el.textContent)));
await dispBox('people');
check('people on persisted + label', state(w).settings.display.people === true &&
  [...d.querySelectorAll('.ev-label-text')].some(el => /Friends/.test(el.textContent)));
await setSelect('display-labelpos', 'below');
check('labelPos below persisted + class', state(w).settings.display.labelPos === 'below' &&
  d.querySelectorAll('.ev-line.below').length >= 3);
await setSelect('display-labelpos', 'above');
const pickPreview = async (label, optionText) => {
  const trig = [...d.querySelectorAll('.preview-select .picker-trigger')]
    .find(b => b.getAttribute('aria-label') === label);
  trig.click(); await tick();
  const opt = [...d.querySelectorAll('.pv-opt')].find(b => b.textContent.trim().startsWith(optionText));
  opt.click(); await tick();
};
await pickPreview('Marker shape', 'Diamond');
check('display shape persisted via preview select', state(w).settings.display.shape === 'diamond');
await pickPreview('Line style', 'Dashed');
check('display line persisted via preview select', state(w).settings.display.lineStyle === 'dashed');

btnByText(w, 'CA').click(); await tick();
check('lang ca persisted + UI translated', state(w).settings.lang === 'ca' &&
  d.querySelector('.sheet h2').textContent === 'Ajustos');
btnByText(w, 'ES').click(); await tick();
check('lang es UI', d.querySelector('.sheet h2').textContent === 'Ajustes');
btnByText(w, 'EN').click(); await tick();
d.querySelector('.sheet .form-actions .primary').click(); await tick();
check('settings modal closes', !d.querySelector('[data-setting="spacing"]'));

console.log('display shape/line visual effect (global settings)');
const seed = state(w);
seed.settings.display.shape = 'square'; seed.settings.display.lineStyle = 'gradient';
w = loadApp(seed); await tick(); d = w.document;
check('markers use display shape', d.querySelectorAll('.marker.shape-square').length >= 3);
check('lines use display style', d.querySelectorAll('.ev-track.line-gradient').length >= 3);
check('settings survive reload', state(w).settings.display.shape === 'square' &&
  d.body.dataset.density === 'ample');

console.log('stages pastel + custom wheel');
btnByText(w, 'More').click(); await tick();
[...d.querySelectorAll('.menu button')].find(b => b.textContent.trim() === 'Stages').click(); await tick();
check('stages modal + color pickers', d.querySelectorAll('.style-row .cp-trigger').length >= 4);
check('no native color inputs anywhere', !d.querySelector('input[type="color"]'));
check('custom color picker present', !!d.querySelector('.style-row .cp-trigger'));
d.querySelector('.style-row .cp-trigger').click(); await tick();
check('color picker popover with sliders + hex', !!d.querySelector('.cp-pop .cp-hexinput') &&
  d.querySelectorAll('.cp-slider input').length === 3);
d.querySelectorAll('.cp-pop .pastel-swatch')[5].click(); await tick();
check('pastel pick persisted + picker closes', state(w).categories[0].color === '#f6c39a' && !d.querySelector('.cp-pop'));
d.querySelector('.style-row .cp-trigger').click(); await tick();
const hexIn = d.querySelector('.cp-hexinput');
hexIn.value = '#123456'; hexIn.dispatchEvent(new w.Event('input', { bubbles: true }));
hexIn.dispatchEvent(new w.Event('change', { bubbles: true })); await tick();
check('custom hex color persisted', state(w).categories[0].color === '#123456');
check('stages modal has no shape/line/inherit selectors',
  !d.querySelector('.sheet .preview-select') && !/Inherit|Hereta|Hereda/.test(d.querySelector('.sheet').textContent));

console.log('design tokens + continuous grid + print picker');
const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
check('spacing tokens defined', /--space-1:4px/.test(css) && /--space-6:32px/.test(css));
check('radius tokens defined', /--radius-s:/.test(css) && /--radius-pill:/.test(css));
check('no one-off border-radius', !/border-radius:\d+px/.test(css));
check('continuous grid rule', /\.month-row\{margin:0/.test(css) && /\.days\{gap:0\}/.test(css));
check('print only selected year', /\.year-section\.print-selected\{display:block/.test(css) && /size:A3 landscape/.test(css));
d.querySelector('.sheet .form-actions .primary').click(); await tick();
btnByText(w, 'More').click(); await tick();
btnByText(w, 'Print').click(); await tick();
check('print year picker opens', !!d.querySelector('[data-setting="print-year"]'));
const py = d.querySelector('[data-setting="print-year"]');
py.value = String(new Date().getFullYear() + 1);
py.dispatchEvent(new w.Event('change', { bubbles: true })); await tick();
check('print year selectable', py.value === String(new Date().getFullYear() + 1));

console.log('every header/menu button works');
const closeModal=async()=>{const b=btnByText(w,'Cancel')||btnByText(w,'Done')||btnByText(w,'Close'); if(b){b.click(); await tick();}};
btnByText(w,'Cancel')?.click(); await tick();
btnByText(w,'+ Event')?.click() || btnByText(w,'New')?.click(); await tick();
check('+Event opens form', !!d.querySelector('#eventForm')); await closeModal();
btnByText(w,'Today').click(); await tick(); check('Today clickable no crash', true);
for(const lang of ['CA','ES','EN']){ btnByText(w,lang).click(); await tick();
  check('lang '+lang+' persisted', state(w).settings.lang===lang.toLowerCase()); }
btnByText(w,'Large').click(); await tick(); check('zoom large', state(w).settings.zoom==='large');
btnByText(w,'Comfortable').click(); await tick();
d.querySelector('.hamburger').click(); await tick();
check('hamburger opens nav', d.querySelector('header').classList.contains('nav-open'));
d.querySelector('.hamburger').click(); await tick();
check('hamburger closes nav', !d.querySelector('header').classList.contains('nav-open'));
for(const item of ['Stages','Print']){
  btnByText(w,'More').click(); await tick();
  [...d.querySelectorAll('.menu button')].find(b => b.textContent.trim().startsWith(item)).click(); await tick();
  check('More>'+item+' opens modal', !!d.querySelector('.overlay')); await closeModal(); }
const chip=d.querySelector('header .layer-seg-btn[data-layer="life"]'); chip.click(); await tick();
check('layer segmented toggles', chip.classList.contains('off') || state(w).settings.hiddenLayers.length>0);
chip.click(); await tick();
const css2=readFileSync(new URL('../src/app.css',import.meta.url),'utf8');
check('mobile hamburger CSS', /@media\(max-width:760px\)/.test(css2) && /\.hamburger\{display:inline-flex\}/.test(css2));
check('mobile days horizontal scroll', /\.days\{min-width:1054px/.test(css2));
check('days full width', /\.days\{width:100%/.test(css2));
check('accent solid primary', /header button\.primary\{background:var\(--accent\)/.test(css2));

console.log('custom date/time pickers + autocomplete');
btnByText(w,'+ Event').click(); await tick();
check('no native date/time/month inputs', !d.querySelector('input[type="date"],input[type="time"],input[type="month"]'));
const trig = label => [...d.querySelectorAll('#eventForm .picker-trigger')]
  .find(b => b.getAttribute('aria-label') === label);
trig('Start').click(); await tick();
check('date picker calendar opens', d.querySelectorAll('.picker-day').length >= 28);
[...d.querySelectorAll('.picker-day')].find(b => b.textContent.trim() === '15').click(); await tick();
check('date picker sets start day 15', /-15$/.test(trig('Start').textContent.trim().length ? state(w).events[0].start : '') || trig('Start').textContent.includes('15'));
trig('Time').click(); await tick();
check('time picker columns + presets', d.querySelectorAll('.time-opt').length >= 36 &&
  d.querySelectorAll('.time-preset').length >= 6);
[...d.querySelectorAll('.time-preset')].find(b => b.textContent.trim() === '18:00').click(); await tick();
check('time preset applied', trig('Time').textContent.includes('18:00'));
[...d.querySelectorAll('#eventForm .tag-check')].find(b => /Meetups/.test(b.textContent)).click(); await tick();
const peopleIn = d.querySelector('#eventForm .suggest input[aria-label="People"]');
peopleIn.focus(); peopleIn.dispatchEvent(new w.Event('focus', { bubbles: true })); await tick();
check('saved people suggested', [...d.querySelectorAll('.suggest-opt')].some(b => /Friends/.test(b.textContent)));
const locIn = d.querySelector('#eventForm .suggest input[aria-label="Location"]');
locIn.focus(); locIn.dispatchEvent(new w.Event('focus', { bubbles: true })); await tick();
check('saved locations suggested', [...d.querySelectorAll('.suggest-opt')].some(b => /Main Square/.test(b.textContent)));
btnByText(w,'Cancel').click(); await tick();

console.log('drag: threshold, click vs drag, Esc cancel, no stuck');
const ptr = (el, type, x, y) => el.dispatchEvent(new w.MouseEvent(type,
  { bubbles: true, clientX: x, clientY: y, button: 0 }));
const line = d.querySelector('.ev-line');
ptr(line, 'pointerdown', 100, 100); await tick();
ptr(w, 'pointermove', 103, 102); await tick(); // below threshold: still a click
ptr(w, 'pointerup', 103, 102); await tick();
check('small jitter still opens detail (click)', !!d.querySelector('.sheet.detail'));
btnByText(w,'Close').click(); await tick();
const before = JSON.stringify(state(w).events.map(e => [e.start, e.end]));
ptr(d.querySelector('.ev-line'), 'pointerdown', 100, 100); await tick();
ptr(w, 'pointermove', 220, 100); await tick();
d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick();
ptr(w, 'pointerup', 220, 100); await tick();
check('Esc cancels drag, dates restored, no detail', JSON.stringify(state(w).events.map(e => [e.start, e.end])) === before &&
  !d.querySelector('.sheet.detail'));
ptr(d.querySelector('.ev-line'), 'pointerdown', 100, 100); await tick();
ptr(w, 'pointercancel', 100, 100); await tick();
ptr(w, 'pointerup', 100, 100); await tick();
check('pointercancel ends drag cleanly', !d.querySelector('.sheet.detail'));
const cell = d.querySelector('.cell[data-date]');
ptr(cell, 'pointerdown', 50, 50); await tick();
ptr(w, 'pointerup', 50, 50); await tick();
check('click day opens create form', !!d.querySelector('#eventForm'));
btnByText(w,'Cancel').click(); await tick();


console.log('audit loop: overlap, boards, escape, pickers, corrupt data');
const css3 = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
check('hidden weekends keep grid place (no display:none shift)',
  /\.cell\.no-weekend\{display:block;visibility:hidden/.test(css3));
check('day numbers centered nowrap no overlap',
  /\.day-num\{display:block;text-align:center;white-space:nowrap;overflow:hidden/.test(css3));
check('visible keyboard focus', /:focus-visible\{outline:2.5px solid var\(--accent\)/.test(css3));
check('reduced motion respected', /prefers-reduced-motion/.test(css3));
const boardsBtn = btnByText(w, 'Boards');
check('boards button has icon + aria-pressed', !!boardsBtn.querySelector('svg') &&
  boardsBtn.getAttribute('aria-pressed') === 'true');
boardsBtn.click(); await tick();
check('boards aria-pressed flips', boardsBtn.getAttribute('aria-pressed') === 'false');
boardsBtn.click(); await tick();
// picker closes on outside click and Escape closes modal only after picker
btnByText(w, '+ Event').click(); await tick();
trig('Start').click(); await tick();
check('date picker open for outside test', !!d.querySelector('.picker-pop'));
d.querySelector('#eventForm h2').click(); await tick();
check('picker closes on outside click', !d.querySelector('.picker-pop'));
trig('Start').click(); await tick();
d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick();
check('Escape closes picker, modal stays', !d.querySelector('.picker-pop') && !!d.querySelector('#eventForm'));
d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick();
check('Escape closes modal', !d.querySelector('#eventForm'));
// corrupt / old-shape data must not crash
const corrupt = loadApp({ events: 'nope', categories: null, tags: 42, settings: 'x', intentions: [] });
await tick();
check('corrupt saved data recovers', corrupt.document.querySelectorAll('.year-section').length === 33);
const noCats = loadApp({ events: [], categories: [], tags: [], settings: {} });
await tick();
check('empty categories recover to defaults', !!noCats.document.querySelector('header .stage-menu-btn'));
// i18n parity
const { STR } = await import('../src/lib/i18n.js');
const keys = l => Object.keys(STR[l]).sort().join(',');
check('i18n CA/EN/ES key parity', keys('ca') === keys('en') && keys('es') === keys('en'));


console.log('audit loop 2: overlay, print, stacked, menu');
const css4 = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
check('overlay above header', /\.overlay\{z-index:200\}/.test(css4));
check('print forces paper vars', /@media print\{[\s\S]*--text:#22201b/.test(css4));
check('touch pan-y scroll', /\.cell,\.ev-line\{touch-action:pan-y\}/.test(css4));
check('day-num container sized', /1\.9cqw/.test(css4));
check('boards rows keyboard focusable', !!d.querySelector('#boards li[tabindex="0"]'));
btnByText(w, 'More').click(); await tick();
check('more menu aria-expanded', [...d.querySelectorAll('button')].some(b => b.getAttribute('aria-expanded') === 'true'));
btnByText(w, 'Export JSON').click(); await tick();
check('menu closes after export', !d.querySelector('.menu'));


console.log('audit loop 3: logic units');
const store = await import('../src/lib/store.js');
const ics = await import('../src/lib/ics.js');
const base = store.normalize({ events: [{ id:'m', title:'Monthly', start:`${new Date().getFullYear()}-01-31`, end:`${new Date().getFullYear()}-01-31`, category:'Uni', repeat:'monthly' }], categories: store.DEFAULT_CATEGORIES, tags: [] });
const months = store.instances(base, new Set(), new Set()).map(e => e.start.slice(5,7));
check('monthly Jan31 hits February', months.includes('02'));
const nulled = store.normalize({ events:[null,42], categories:[null], tags:[null] });
check('normalize survives null entries', nulled.categories.length >= 4 && nulled.events.length === 0);
const todayIso = store.iso(new Date());
check('countdown ongoing = today', store.countdown({ start: store.addDays(todayIso,-2), end: store.addDays(todayIso,2), status:'todo' }).text === 'today');
check('countdown tomorrow wording', store.countdown({ start: store.addDays(todayIso,1), end: store.addDays(todayIso,1), status:'todo' }).text === 'tomorrow');
const crlf = '---\r\nstart: 2027-01-03\r\ncategory: [Uni]\r\n---\r\nCRLF event\r\n';
check('markdown CRLF imports', store.parseMdNote(store.normalize({}), crlf, 'x.md')?.title === 'CRLF event');
const withAlarm = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nDTSTART:20270103T180000\r\nSUMMARY:Real\r\nBEGIN:VALARM\r\nDESCRIPTION:alarm text\r\nEND:VALARM\r\nDESCRIPTION:event text\r\nEND:VEVENT\r\nEND:VCALENDAR';
check('ics VALARM does not hijack description', ics.parseIcs(withAlarm)[0]?.description === 'event text');
check('ics invalid date rejected', ics.parseIcs('BEGIN:VEVENT\nDTSTART:20261340\nSUMMARY:X\nEND:VEVENT').length === 0);
const exported = ics.eventsToIcs([{ id:'a', title:'T'.repeat(120), start:'2027-01-03', end:'2027-01-03', time:'18:00' }]);
check('ics export DTEND + folded lines', exported.includes('DTEND:20270103T180000') &&
  exported.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75));


console.log('stages only + duplicate + icon library');
btnByText(w, 'More').click(); await tick();
[...d.querySelectorAll('.menu button')].find(b => b.textContent.trim() === 'Stages').click(); await tick();
check('stages-only modal, no labels anywhere', !!d.querySelector('.cat-row') &&
  !d.querySelector('.tag-row') && !/Labels|Etiquetes|Etiquetas/.test(d.querySelector('.sheet').textContent));
const stagesBefore = state(w).categories.length;
const stageInput = d.querySelector('input[aria-label="New stage name"]');
stageInput.value = 'Health2'; stageInput.dispatchEvent(new w.Event('input', { bubbles: true })); await tick();
btnByText(w, '+ New stage').click(); await tick();
check('create stage by name works + persists', state(w).categories.length === stagesBefore + 1 &&
  state(w).categories.at(-1).name === 'Health2');
btnByText(w, '+ New stage').click(); await tick();
check('create stage with empty name still works (unique)', state(w).categories.length === stagesBefore + 2);
// icon library picker on first stage
d.querySelector('.cat-row .icon-trigger').click(); await tick();
check('icon library grouped grid opens + cake icon', d.querySelectorAll('.icon-cell').length >= 40 &&
  d.querySelectorAll('.icon-group').length >= 5 && !!d.querySelector('.icon-cell[aria-label="cake"]'));
d.querySelector('.icon-cell[aria-label="cake"]').click(); await tick();
check('stage icon set to cake persists', state(w).categories[0].icon === 'cake');
d.querySelector('.sheet .form-actions .primary').click(); await tick();
// event form: stage chips, no tags, no per-event style, every field always
btnByText(w, '+ Event').click(); await tick();
check('stage chips in form (one per event), first preselected',
  d.querySelectorAll('#eventForm [role="radio"]').length >= 4 &&
  d.querySelector('#eventForm [role="radio"]').getAttribute('aria-checked') === 'true');
check('form has no tags / event style / inherit',
  !d.querySelector('#eventForm input[aria-label="New label name"]') &&
  !/Labels|Event style|Inherit/.test(d.querySelector('#eventForm').textContent));
const statusSelect = () => d.querySelectorAll('#eventForm [data-form-status]').length === 4 &&
  d.querySelectorAll('#eventForm [data-form-priority]').length === 4 &&
  !!d.querySelector('#eventForm [data-form-status="none"]') &&
  !!d.querySelector('#eventForm [data-form-priority="none"]');
const allFormFields = () => ['status','priority','people','location','delivery',
  'time','repeat','description'].every(f => d.querySelector(`[data-form-field="${f}"]`));
check('every field shown for task stage (Uni first)', statusSelect() && allFormFields());
[...d.querySelectorAll('#eventForm [role="radio"]')]
  .find(b => /Meetups/.test(b.textContent)).click(); await tick();
check('every field shown for meetups stage', statusSelect() && allFormFields());
[...d.querySelectorAll('#eventForm [role="radio"]')]
  .find(b => /Personal/.test(b.textContent)).click(); await tick();
check('every field shown for other/event stage', statusSelect() && allFormFields());
btnByText(w, 'Cancel').click(); await tick();
// duplicate button in detail
const evCount = state(w).events.length;
ptr(d.querySelector('.ev-line'), 'pointerdown', 100, 100); await tick();
ptr(w, 'pointerup', 100, 100); await tick();
check('detail opens for duplicate test', !!d.querySelector('.sheet.detail'));
btnByText(w, 'Duplicate').click(); await tick();
check('duplicate button copies event', state(w).events.length === evCount + 1);
// Alt+drag duplicates, original stays; Esc removes clone
const altPtr = (el, type, x, y) => el.dispatchEvent(new w.MouseEvent(type,
  { bubbles: true, clientX: x, clientY: y, button: 0, altKey: true }));
altPtr(d.querySelector('.ev-line'), 'pointerdown', 100, 100); await tick();
check('alt+press creates clone immediately', state(w).events.length === evCount + 2);
ptr(w, 'pointermove', 240, 100); await tick();
ptr(w, 'pointerup', 240, 100); await tick();
check('alt+drag keeps duplicate, no detail', state(w).events.length === evCount + 2 &&
  !d.querySelector('.sheet.detail'));
altPtr(d.querySelector('.ev-line'), 'pointerdown', 100, 100); await tick();
d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick();
ptr(w, 'pointerup', 100, 100); await tick();
check('Esc cancels alt-duplicate clone', state(w).events.length === evCount + 2);
// icon library integrity + migration of old data
const icons = await import('../src/lib/icons.js');
check('icon groups cover library, no missing paths',
  icons.ICON_NAMES.every(n => icons.ICONS[n]) && icons.ICON_NAMES.length >= 40);
check('book icon redrawn (open book)', /M12 6.5C10 4.8/.test(icons.ICONS.book));
const migrated = store.normalize({ categories: [{ name:'Uni', color:'#8fb3e8', icon:'book', kind:'task' }],
  tags: [{ name:'Health', color:'#efa8c8', icon:'heart' }],
  events: [{ id:'x', title:'Old', start: todayIso, end: todayIso, category:'Uni', tags:['Health'] }] });
check('old tags migrate to stages, event keeps stage, tags dropped',
  migrated.categories.some(c => c.name === 'Health' && c.icon === 'heart') &&
  migrated.events[0].category === 'Uni' && !('tags' in migrated.events[0]) && !('tags' in migrated));
const dupUnit = store.duplicateEvent(migrated, 'x', 7);
check('duplicateEvent unit: new id, shifted',
  dupUnit.events.length === 2 && dupUnit.events[1].id !== 'x' &&
  dupUnit.events[1].start === store.addDays(todayIso, 7));
check('cake icon in library', !!icons.ICONS.cake && icons.ICON_NAMES.includes('cake'));
check('mapsUrl encodes location', store.mapsUrl('Gran Via 1122, Barcelona') ===
  'https://www.google.com/maps/search/?api=1&query=Gran%20Via%201122%2C%20Barcelona');



console.log('left sidebar boards + filters + ranges');
const css5 = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
check('sidebar left fixed + own scroll', /#boards-sidebar\{flex:0 0 var\(--boards-w,330px\)/.test(css5) && /#boards-sidebar\{[^}]*overflow-y:auto/.test(css5));
check('calendar independent scroll', /\.cal-wrap\{[^}]*overflow-y:auto/.test(css5));
check('mobile drawer CSS', /@media\(max-width:900px\)[\s\S]*translateX\(-105%\)/.test(css5));
check('boards inside sidebar', !!d.querySelector('#boards-sidebar #boards'));
check('filters dropdown in one header bar', !!d.querySelector('header [data-filter-menu]') &&
  !!d.querySelector('header [data-sort-menu]') && !d.querySelector('[data-board-status]'));
d.querySelector('[data-filter-menu]').click(); await tick();
check('filter menu has multi person/location/stage chips + status/range',
  d.querySelectorAll('[data-filter-person]').length >= 1 &&
  d.querySelectorAll('[data-filter-location]').length >= 1 &&
  d.querySelectorAll('[data-filter-stage]').length >= 4 &&
  d.querySelectorAll('[data-filter-status]').length === 4 &&
  !!d.querySelector('[data-filter-status="none"]') &&
  d.querySelectorAll('[data-filter-priority]').length === 4 &&
  !!d.querySelector('[data-filter-priority="none"]') &&
  d.querySelectorAll('[data-filter-range]').length === 4 &&
  !d.querySelector('[data-filter="range"]'));
d.querySelector('[data-filter-range="week"]').click(); await tick();
check('range week chip persisted in filters', state(w).settings.filters.range === 'week');
d.querySelector('[data-filter-range="all"]').click(); await tick();
const doneChip = d.querySelector('[data-filter-status="done"]');
doneChip.click(); await tick();
check('done status filter persisted on', state(w).settings.filters.statuses.includes('done'));
doneChip.click(); await tick();
check('done status filter persisted off', !state(w).settings.filters.statuses.includes('done'));
d.querySelector('[data-filter-menu]').click(); await tick();
d.querySelector('.sidebar-collapse').click(); await tick();
check('sidebar collapses + persists, boards hidden', state(w).settings.boardsCollapsed === true && !d.querySelector('#boards'));
d.querySelector('.sidebar-collapse').click(); await tick();
check('sidebar expands again', state(w).settings.boardsCollapsed === false && !!d.querySelector('#boards'));
// Resizable boards sidebar: drag right edge, clamp, persist, dblclick reset.
check('resize handle + col-resize + hover highlight CSS',
  !!d.querySelector('.sidebar-resize[role="separator"]') &&
  /\.sidebar-resize\{[^}]*cursor:col-resize/.test(css5) &&
  /\.sidebar-resize\{[^}]*touch-action:none/.test(css5) &&
  /\.sidebar-resize:hover::after[^{]*\{[^}]*background:var\(--accent\)/.test(css5) &&
  /@media\(max-width:900px\)\{\s*\.sidebar-resize\{display:none\}/.test(css5));
const layoutW = () => d.querySelector('.layout').style.getPropertyValue('--boards-w');
let handle = d.querySelector('.sidebar-resize');
ptr(handle, 'pointerdown', 330, 200); await tick();
ptr(handle, 'pointermove', 430, 200); await tick();
check('drag widens sidebar live (330 -> 430)', layoutW() === '430px' && handle.classList.contains('active'));
ptr(handle, 'pointerup', 430, 200); await tick();
check('drag end persists boardsWidth', state(w).settings.boardsWidth === 430);
ptr(handle, 'pointerdown', 430, 200); ptr(handle, 'pointermove', 2000, 200); await tick();
ptr(handle, 'pointerup', 2000, 200); await tick();
check('drag clamps to max 600', state(w).settings.boardsWidth === 600 && layoutW() === '600px');
ptr(handle, 'pointerdown', 600, 200); ptr(handle, 'pointermove', -500, 200); await tick();
ptr(handle, 'pointercancel', -500, 200); await tick();
check('pointercancel reverts, no persist', state(w).settings.boardsWidth === 600 && layoutW() === '600px');
ptr(handle, 'pointerdown', 600, 200); ptr(handle, 'pointermove', 0, 200); await tick();
ptr(handle, 'pointerup', 0, 200); await tick();
check('drag clamps to min 240', state(w).settings.boardsWidth === 240 && layoutW() === '240px');
// Touch pointer (pointerId + pointerType) drags too.
const touchPtr = (type, x) => { const ev = new w.MouseEvent(type,
  { bubbles: true, clientX: x, clientY: 200, button: 0 });
  Object.defineProperties(ev, { pointerId: { value: 7 }, pointerType: { value: 'touch' } });
  handle.dispatchEvent(ev); };
touchPtr('pointerdown', 240); touchPtr('pointermove', 340); await tick();
touchPtr('pointerup', 340); await tick();
check('touch drag resizes + persists', state(w).settings.boardsWidth === 340);
handle.dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true })); await tick();
check('double-click resets to 330', state(w).settings.boardsWidth === 330 && layoutW() === '330px');
handle.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await tick();
check('keyboard arrow resizes + persists', state(w).settings.boardsWidth === 346);
d.querySelector('.sidebar-collapse').click(); await tick();
check('collapsed rail unaffected (56px, no handle)',
  !d.querySelector('.sidebar-resize') &&
  /\.layout\.boards-collapsed #boards-sidebar\{flex-basis:56px;width:56px/.test(css5));
d.querySelector('.sidebar-collapse').click(); await tick();
handle = d.querySelector('.sidebar-resize');
check('expand restores dragged width + handle', !!handle && layoutW() === '346px');
handle.dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true })); await tick();
check('boardsWidth normalize clamps junk', store.normalize({ settings: { boardsWidth: 99999 } }).settings.boardsWidth === 600 &&
  store.normalize({ settings: { boardsWidth: 'x' } }).settings.boardsWidth === 330 &&
  store.clampBoardsWidth(100) === 240);
// upcoming() filter units: status + range + done visibility
const mkEv = (id, off, status) => ({ id, title: id, start: store.addDays(todayIso, off),
  end: store.addDays(todayIso, off), category: 'Uni', status, tags: [] });
const boardState = store.normalize({ categories: store.DEFAULT_CATEGORIES, tags: [],
  events: [mkEv('soon', 3, 'todo'), mkEv('far', 60, 'todo'), mkEv('doing1', 2, 'doing'),
           mkEv('donePast', -2, 'done'), mkEv('doneFuture', 4, 'done')] });
const ids = list => list.map(e => e.id);
check('upcoming default hides done + far included in all',
  ids(store.upcoming(boardState, 'task', { statuses: ['todo','doing'], range: 'all' })).join() === 'doing1,soon,far');
check('upcoming week range cuts far',
  ids(store.upcoming(boardState, 'task', { statuses: ['todo','doing'], range: 'week' })).join() === 'doing1,soon');
check('upcoming quarter includes 60d, month cuts it',
  ids(store.upcoming(boardState, 'task', { statuses: ['todo'], range: 'quarter' })).includes('far') &&
  !ids(store.upcoming(boardState, 'task', { statuses: ['todo'], range: 'month' })).includes('far'));
check('upcoming done filter shows done past+future',
  ids(store.upcoming(boardState, 'task', { statuses: ['done'], range: 'all' })).join() === 'doneFuture,donePast');
check('boardFilters normalize invalid', (() => { const n = store.normalize({ settings: { boardFilters: { statuses: ['bogus'], range: 'bogus' } } });
  return n.settings.boardFilters.range === 'all' && n.settings.boardFilters.statuses.join() === 'todo,doing,none'; })());
check('years range constants', store.FIRST_YEAR === 2018 && store.LAST_YEAR === 2050 && store.YEARS.length === 33);
check('dyslexia spacing CSS (BDA)', /body\.dyslexic\{letter-spacing:\.03em;word-spacing:\.08em;line-height:1\.5\}/.test(css5) &&
  /max-width:65ch/.test(css5));

console.log('polish: clock, pomodoro, layers, stage delete, scroll, dark');
check('one top bar only, no second filter bar', !d.querySelector('#filters') && !!d.querySelector('header .layer-seg') && !!d.querySelector('header .stage-menu-btn') && !!d.querySelector('header .clock') && !!d.querySelector('header .zoom-ctl'));
check('clock with seconds in header', /^\d{2}:\d{2}:\d{2}$/.test(d.querySelector('header .clock').textContent.trim()));
check('today button highlighted', !!d.querySelector('header .today-btn .today-dot'));
check('entry animations + reduced motion guard', /@keyframes app-in/.test(css5) && /@keyframes sheet-in/.test(css5) &&
  /prefers-reduced-motion:reduce\)\{\*\{transition:none!important;animation:none!important/.test(css5));
check('board cards separated from background', /\.board li\{background:var\(--surface\);border:1px solid var\(--border\);/.test(css5) &&
  !!d.querySelector('#boards li[style*="--cat"]'));
check('dark soft divider lines + bright text vars',
  /body\[data-theme=dark\]\{--bg:#14161f;[^}]*--text:#f4f2ea;[^}]*--muted:#c9d0e4;[^}]*--divider:rgba\(180,190,225,\.08\)/.test(css5) &&
  /body\[data-theme=dark\] \.day-num\{color:#dbe1f2/.test(css5));
// layer buttons work + eye state
const lifeChip = d.querySelector('[data-layer="life"]');
const evBefore = d.querySelectorAll('.ev-line').length;
lifeChip.click(); await tick();
check('layer Life off hides social/other + persists + eye-off',
  state(w).settings.hiddenLayers.includes('life') && lifeChip.classList.contains('off') &&
  lifeChip.getAttribute('aria-pressed') === 'false' && d.querySelectorAll('.ev-line').length < evBefore);
lifeChip.click(); await tick();
check('layer Life back on', !state(w).settings.hiddenLayers.includes('life') &&
  d.querySelectorAll('.ev-line').length === evBefore);
// clock format setting
btnByText(w, 'Settings').click(); await tick();
await setSelect('clockFormat', '12');
check('clock 12h persisted + header AM/PM', state(w).settings.clockFormat === '12' &&
  /(AM|PM)$/.test(d.querySelector('header .clock').textContent.trim()));
await setSelect('clockFormat', '24');
// pomodoro settings
const pomoFocus = d.querySelector('[data-setting="pomodoro-focus"]');
pomoFocus.value = '30'; pomoFocus.dispatchEvent(new w.Event('change', { bubbles: true })); await tick();
check('pomodoro focus minutes persisted', state(w).settings.pomodoro.focus === 30);
d.querySelector('[data-setting="pomodoro-sound"]').click(); await tick();
check('pomodoro sound toggles', state(w).settings.pomodoro.sound === false);
d.querySelector('[data-setting="pomodoro-sound"]').click(); await tick();
d.querySelector('.sheet .form-actions .primary').click(); await tick();
// pomodoro timer UI
d.querySelector('.focus-btn').click(); await tick();
check('pomodoro popover opens 30:00', !!d.querySelector('.pomodoro') &&
  d.querySelector('.pomo-time').textContent.trim() === '30:00');
d.querySelector('[data-pomo="toggle"]').click(); await tick();
check('pomodoro starts (pause offered)', /Pause|Pausa/.test(d.querySelector('[data-pomo="toggle"]').textContent));
d.querySelector('[data-pomo="toggle"]').click(); await tick();
check('pomodoro pauses (resume offered)', /Resume|Contin/.test(d.querySelector('[data-pomo="toggle"]').textContent));
d.querySelector('[data-pomo="reset"]').click(); await tick();
check('pomodoro reset to start', /Start|Comen|Empieza/.test(d.querySelector('[data-pomo="toggle"]').textContent));
// dark accent lifted
d.querySelector('.theme-toggle').click(); await tick();
check('dark accent lightened for visibility',
  d.body.dataset.theme === 'dark' && d.body.style.getPropertyValue('--accent') !== '#8a6fd1');
d.querySelector('.theme-toggle').click(); await tick();
// stage delete with warning listing events
btnByText(w, 'More').click(); await tick();
[...d.querySelectorAll('.menu button')].find(b => b.textContent.trim() === 'Stages').click(); await tick();
const uniEvents = state(w).events.filter(e => e.category === 'Uni').length;
const catsBefore = state(w).categories.length, evsBefore = state(w).events.length;
d.querySelector('.cat-row .del').click(); await tick();
check('stage delete warns listing its events', !!d.querySelector('.confirm-box') &&
  /will also delete|también se borrarán|també s’esborraran/.test(d.querySelector('.confirm-box').textContent) &&
  d.querySelectorAll('.doomed-list li').length >= Math.min(uniEvents, 12));
btnByText(w, 'Cancel').click(); await tick();
check('stage delete cancel keeps everything', !d.querySelector('.confirm-box') &&
  state(w).categories.length === catsBefore && state(w).events.length === evsBefore);
d.querySelector('.cat-row .del').click(); await tick();
d.querySelector('[data-confirm-stage-delete]').click(); await tick();
check('stage delete removes stage + its events only',
  state(w).categories.length === catsBefore - 1 && !state(w).categories.some(c => c.name === 'Uni') &&
  state(w).events.length === evsBefore - uniEvents && !state(w).events.some(e => e.category === 'Uni'));
d.querySelector('.sheet .form-actions .primary').click(); await tick();
// deleteStage units + clock format units
check('deleteStage refuses last stage', (() => { const one = store.normalize({ categories: [{ name:'Only', color:'#888888', icon:'star', kind:'other' }], tags: [], events: [] });
  return store.deleteStage(one, 'Only').categories.length === 1; })());
check('formatClock 12/24 with seconds',
  store.formatClock(new Date(2026,0,1,13,5,9), '24') === '13:05:09' &&
  store.formatClock(new Date(2026,0,1,13,5,9), '12') === '1:05:09 PM' &&
  store.formatClock(new Date(2026,0,1,0,5,9), '12') === '12:05:09 AM');
check('pomodoro/clock normalize invalid', (() => { const n = store.normalize({ settings: { clockFormat: 'bogus', pomodoro: { focus: 9999, break: 0, longBreak: 9999, cycles: 99, sound: 1 } } });
  return n.settings.clockFormat === '24' && n.settings.pomodoro.focus === 180 && n.settings.pomodoro.break === 5 && n.settings.pomodoro.longBreak === 120 && n.settings.pomodoro.cycles === 12; })());
// scroll restore: saved position wins, no saved -> today year rendered
const wScroll = loadApp(state(w), 5000); await tick(); await tick();
check('scroll position restored on load', wScroll.document.querySelector('.cal-wrap').scrollTop === 5000);
const wFresh = loadApp(state(w)); await tick();
check('fresh load renders today cell (not top)', !!wFresh.document.querySelector('.cell.today'));


console.log('mobile gestures + markers');
check('marker shapes exact CSS', /\.shape-diamond\{width:10px;height:10px;border-radius:var\(--radius-xs\);transform:translate\(-50%,-50%\) rotate\(45deg\)\}/.test(css5) &&
  /\.shape-square\{border-radius:var\(--radius-marker\)\}/.test(css5) && /\.shape-ring\{width:13px/.test(css5));
check('touch-action allows scroll, app owns pinch', /\.cal-wrap\{touch-action:pan-x pan-y\}/.test(css5));
const touch = (el, type, x, y, id) => { const ev = new w.MouseEvent(type,
  { bubbles: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(ev, { pointerId: { value: id }, pointerType: { value: 'touch' } });
  el.dispatchEvent(ev); };
// pinch out: comfortable -> large, no cell selection/form
const cal = d.querySelector('#calendar');
touch(cal, 'pointerdown', 100, 100, 1); touch(cal, 'pointerdown', 160, 100, 2); await tick();
touch(w, 'pointermove', 220, 100, 2); await tick();
check('pinch out steps zoom up, no form', state(w).settings.zoom === 'large' && !d.querySelector('#eventForm'));
touch(w, 'pointermove', 110, 100, 2); await tick();
check('pinch in steps zoom down', state(w).settings.zoom === 'comfortable');
touch(w, 'pointerup', 100, 100, 1); touch(w, 'pointerup', 110, 100, 2); await tick();
check('pinch end opens nothing', !d.querySelector('#eventForm') && !d.querySelector('.sheet.detail'));
// long-press a day creates (500ms), release does not reopen
const lpCell2 = d.querySelector('.cell[data-date]');
touch(lpCell2, 'pointerdown', 120, 120, 3);
await new Promise(r => setTimeout(r, 560)); await tick();
check('long-press opens create form for that day', !!d.querySelector('#eventForm'));
touch(w, 'pointerup', 120, 120, 3); await tick();
check('long-press release keeps single form', !!d.querySelector('#eventForm'));
btnByText(w, 'Cancel')?.click() || [...d.querySelectorAll('button')].find(b => /Cancel|Cancel·la|Cancela/.test(b.textContent)).click();
await tick();
// tap event = detail
touch(d.querySelector('.ev-line'), 'pointerdown', 100, 100, 4); await tick();
touch(w, 'pointerup', 100, 100, 4); await tick();
check('tap event opens detail', !!d.querySelector('.sheet.detail'));
d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick();


check('label above/below lane geometry CSS', /body\{--lane-h:38px\}/.test(css5) &&
  /\.ev-label\{bottom:14px;max-height:22px/.test(css5) &&
  /\.ev-line\.below \.ev-track\{top:9px\}/.test(css5) &&
  /\.ev-line\.below \.ev-label\{top:16px;bottom:auto\}/.test(css5));

console.log('simplify: dark contrast, status everywhere, maps button');
const lum = h => { const c = [1,3,5].map(i => parseInt(h.slice(i,i+2),16)/255)
  .map(v => v <= .03928 ? v/12.92 : ((v+.055)/1.055)**2.4);
  return .2126*c[0] + .7152*c[1] + .0722*c[2]; };
const ratio = (a,b) => { const [x,y] = [lum(a),lum(b)].sort((m,n) => n-m);
  return (x+.05)/(y+.05); };
check('dark contrast ratios AA+ (text/muted/day-num/accent on surface)',
  ratio('#f4f2ea','#1d202c') >= 12 && ratio('#c9d0e4','#1d202c') >= 8 &&
  ratio('#dbe1f2','#1d202c') >= 10 && ratio('#aec5ec','#1d202c') >= 7);
const kindState = store.normalize({ categories: store.DEFAULT_CATEGORIES,
  events: [
    { id:'t1', title:'TaskDone', start: todayIso, end: todayIso, category:'Uni', status:'done' },
    { id:'m1', title:'MeetDone', start: store.addDays(todayIso,1), end: store.addDays(todayIso,1), category:'Meetups', status:'done' },
    { id:'m2', title:'MeetSoon', start: store.addDays(todayIso,2), end: store.addDays(todayIso,2), category:'Meetups', status:'todo' },
  ] });
check('status filter applies to every kind',
  store.upcoming(kindState, 'social', { statuses:['todo'], range:'all' }).length === 1 &&
  store.upcoming(kindState, 'social', { statuses:['todo','done'], range:'all' }).length === 2);
check('countdown done for every kind',
  store.countdown(kindState.events[0], new Date(), 'en', kindState).text === 'done' &&
  store.countdown(kindState.events[1], new Date(), 'en', kindState).text === 'done');
check('styleOf = stage color/icon + global shape/line, no overrides',
  (() => { const st = store.normalize({ categories: store.DEFAULT_CATEGORIES,
    settings: { display: { shape:'ring', lineStyle:'dashed' } },
    events: [{ id:'z', title:'Z', start: todayIso, end: todayIso, category:'Meetups',
               color:'#000000', icon:'flag', shape:'square', lineStyle:'solid' }] });
    const sty = store.styleOf(st, st.events[0]);
    return sty.icon === 'users' && sty.shape === 'ring' && sty.lineStyle === 'dashed' &&
      !('color' in st.events[0]) && !('icon' in st.events[0]); })());
// detail: meetup status/priority always, location chip -> Maps
const wMeet = loadApp(store.normalize({ categories: store.DEFAULT_CATEGORIES,
  settings:{ lang:'en', filters:{ statuses:['todo','doing','done'] } },
  events: [{ id:'mm', title:'Escape Room', start: store.addDays(todayIso,3),
    end: store.addDays(todayIso,3), time:'13:00', category:'Meetups', status:'done',
    people:'Nuria', location:'Gran Via de les Corts Catalanes 1122, Barcelona' }] }));
await tick();
const dm = wMeet.document;
dm.querySelector('.ev-line').dispatchEvent(new wMeet.MouseEvent('pointerdown',{bubbles:true,clientX:10,clientY:10,button:0}));
wMeet.dispatchEvent(new wMeet.MouseEvent('pointerup',{bubbles:true,clientX:10,clientY:10,button:0}));
await tick();
check('meetup detail: status + priority always shown', !!dm.querySelector('.sheet.detail') &&
  /Done/.test(dm.querySelector('.sheet.detail .detail-meta').textContent) &&
  !!dm.querySelector('[data-detail-status-cycle]') &&
  !!dm.querySelector('[data-detail-priority-cycle]'));
const mapsA = dm.querySelector('.sheet.detail a.maps-chip');
check('detail location chip itself -> Google Maps, no big button', !!mapsA &&
  /Gran Via/.test(mapsA.textContent) && !dm.querySelector('.sheet.detail .maps-btn') &&
  mapsA.href.startsWith('https://www.google.com/maps/search/?api=1&query=Gran%20Via'));
check('meetup calendar label carries done class + status outline',
  !!dm.querySelector('.ev-line.done .ev-label.status-outline'));
check('meetup board row has status + priority chips',
  !!dm.querySelector('#boards [data-board-status-cycle="mm"]') &&
  !!dm.querySelector('#boards [data-board-priority-cycle="mm"]'));

console.log('filter bar simplified + contrast');
check('layers segmented in the one header, no stage chips',
  d.querySelectorAll('header .layer-seg .layer-seg-btn').length === 3 &&
  d.querySelectorAll('header .chip').length === 0 &&
  !!d.querySelector('header .stage-menu-btn') && !d.querySelector('#filters'));
check('layer segmented contrast CSS light+dark',
  /\.layer-seg-btn:not\(\.off\)\{background:var\(--accent\);border-color:var\(--accent\);color:var\(--on-accent/.test(css5) &&
  /body\[data-theme=dark\] \.layer-seg-btn\{color:#f4f2ea\}/.test(css5) &&
  ratio('#f4f2ea','#242837') >= 12 && ratio('#453f31','#fffdf7') >= 9);
d.querySelector('.stage-menu-btn').click(); await tick();
check('stages dropdown opens with eye toggles',
  d.querySelectorAll('.stage-menu .stage-menu-item').length >= 4);
const firstStageItem = d.querySelector('.stage-menu .stage-menu-item');
firstStageItem.click(); await tick();
check('stage toggle in dropdown + hidden count badge',
  firstStageItem.classList.contains('off') && !!d.querySelector('.hidden-count'));
firstStageItem.click(); await tick();
d.querySelector('.stage-menu-btn').click(); await tick();
check('stages dropdown closes', !d.querySelector('.stage-menu'));

console.log('filter/sort dropdowns + saved delete/undo + pomodoro editable');
const fSeed = store.normalize({ categories: store.DEFAULT_CATEGORIES, settings: { lang: 'en' },
  events: [
    { id:'a1', title:'Alpha task', start: store.addDays(todayIso,2), end: store.addDays(todayIso,2), category:'Uni', status:'todo', people:'Nuria', location:'Home' },
    { id:'b1', title:'Beta task', start: store.addDays(todayIso,10), end: store.addDays(todayIso,10), category:'Uni', status:'todo', people:'Pol', location:'Office' },
    { id:'d1', title:'Delta done', start: store.addDays(todayIso,1), end: store.addDays(todayIso,1), category:'Uni', status:'done', people:'Nuria', location:'Home' },
    { id:'g1', title:'Gamma meetup', start: store.addDays(todayIso,3), end: store.addDays(todayIso,3), category:'Meetups', status:'todo', people:'Nuria', location:'Home' },
  ] });
const wf = loadApp(fSeed); await tick();
const df = wf.document;
const boardText = () => df.querySelector('#boards').textContent;
const calText = () => [...df.querySelectorAll('.ev-label-text')].map(e => e.textContent).join('|');
check('default filters hide done task, show others',
  /Alpha/.test(boardText()) && /Beta/.test(boardText()) && !/Delta/.test(boardText()));
df.querySelector('[data-filter-menu]').click(); await tick();
const setFilter = async (key, value) => { df.querySelector(`[data-filter-${key}="${value}"]`).click(); await tick(); };
const toggleChip = async sel => { df.querySelector(sel).click(); await tick(); };
await toggleChip('[data-filter-person="Nuria"]');
check('filter by person: boards + calendar', state(wf).settings.filters.people.join() === 'Nuria' &&
  /Alpha/.test(boardText()) && /Gamma/.test(boardText()) && !/Beta/.test(boardText()) &&
  !/Beta/.test(calText()));
await toggleChip('[data-filter-person="Pol"]');
check('cumulative people OR: Nuria+Pol both show', /Alpha/.test(boardText()) &&
  /Beta/.test(boardText()) && /Gamma/.test(boardText()) &&
  state(wf).settings.filters.people.length === 2);
await toggleChip('[data-filter-location="Office"]');
check('AND across types: people + Office only Beta', /Beta/.test(boardText()) &&
  !/Alpha/.test(boardText()) && !/Gamma/.test(boardText()));
await toggleChip('[data-filter-location="Home"]');
check('cumulative locations OR: Home+Office all show', /Alpha/.test(boardText()) &&
  /Beta/.test(boardText()) && /Gamma/.test(boardText()));
await toggleChip('[data-filter-location="Office"]');
await toggleChip('[data-filter-location="Home"]');
await toggleChip('[data-filter-person="Nuria"]');
await toggleChip('[data-filter-person="Pol"]');
await toggleChip('[data-filter-stage="Meetups"]');
await toggleChip('[data-filter-stage="Uni"]');
check('cumulative stages OR: Uni+Meetups', /Alpha/.test(boardText()) && /Gamma/.test(boardText()));
await toggleChip('[data-filter-stage="Uni"]');
check('filter by stage only Meetups', /Gamma/.test(boardText()) && !/Alpha/.test(boardText()));
await toggleChip('[data-filter-stage="Meetups"]');
df.querySelector('[data-filter-status="done"]').click(); await tick();
check('filter status done shows done task', /Delta/.test(boardText()));
df.querySelector('[data-filter-status="done"]').click(); await tick();
await setFilter('range', 'week');
check('filter range week hides +10d task', /Alpha/.test(boardText()) && !/Beta/.test(boardText()) &&
  !/Beta/.test(calText()));
await setFilter('range', 'all');
df.querySelector('.clear-filters').click(); await tick();
check('clear filters resets + badge gone', state(wf).settings.filters.people.length === 0 &&
  state(wf).settings.filters.locations.length === 0 && state(wf).settings.filters.stages.length === 0 &&
  state(wf).settings.filters.delivery.length === 0 &&
  state(wf).settings.filters.priorities.length === 0 &&
  state(wf).settings.filters.statuses.join() === 'todo,doing,none' &&
  state(wf).settings.filters.range === 'all' && /Beta/.test(boardText()) &&
  !df.querySelector('.board-filter-summary') &&
  !df.querySelector('[data-filter-menu] .hidden-count'));
df.querySelector('[data-filter-menu]').click(); await tick();
// sort dropdown
df.querySelector('[data-sort-menu]').click(); await tick();
check('sort menu date/priority/countdown/title', df.querySelectorAll('[data-sort]').length === 4 && !!df.querySelector('[data-sort="priority"]'));
df.querySelector('[data-sort="title"]').click(); await tick();
check('sort by title persisted + board order', state(wf).settings.filters.sort === 'title' &&
  boardText().indexOf('Alpha') < boardText().indexOf('Beta'));
df.querySelector('[data-sort-menu]').click(); await tick();
df.querySelector('[data-sort="countdown"]').click(); await tick();
check('sort by countdown persisted', state(wf).settings.filters.sort === 'countdown');
check('sortEvents units title/countdown',
  store.sortEvents([{title:'B',start:todayIso},{title:'A',start:todayIso}], 'title')[0].title === 'A' &&
  store.sortEvents([{title:'Far',start:store.addDays(todayIso,9)},{title:'Near',start:store.addDays(todayIso,1)}], 'countdown')[0].title === 'Near');
check('matchesFilters units multi OR within, AND across',
  store.matchesFilters(fSeed, fSeed.events[0], { people:['nuria','pol'], locations:['home','office'], stages:['Uni','Work'], statuses:['todo'] }) &&
  store.matchesFilters(fSeed, fSeed.events[1], { people:['Nuria','Pol'] }) &&
  !store.matchesFilters(fSeed, fSeed.events[1], { people:['Nuria','Pol'], locations:['Home'] }) &&
  !store.matchesFilters(fSeed, fSeed.events[1], { people:['Nuria'] }) &&
  store.matchesFilters(fSeed, fSeed.events[0], { person:'nuria', location:'home', stage:'Uni' }) && // legacy
  !store.matchesFilters(fSeed, fSeed.events[3], { statuses:['done'] })); // status filter: every kind
check('legacy single filters migrate to arrays', (() => {
  const n = store.normalize({ settings: { filters: { person:'Nuria', location:'Home', stage:'Uni' } } });
  return n.settings.filters.people.join() === 'Nuria' &&
    n.settings.filters.locations.join() === 'Home' &&
    n.settings.filters.stages.join() === 'Uni' && !('person' in n.settings.filters); })());
check('person/location meta auto color+icon distinct + custom set',
  store.personMeta(fSeed, 'Nuria').icon === 'users' &&
  store.locationMeta(fSeed, 'Home').icon === 'pin' &&
  /^#[0-9a-f]{6}$/.test(store.personMeta(fSeed, 'Nuria').color) &&
  store.personMeta(store.setSavedMeta(fSeed, 'people', 'Nuria', { color:'#123456', icon:'cake' }), 'nuria').color === '#123456' &&
  store.personMeta(store.setSavedMeta(fSeed, 'people', 'Nuria', { color:'#123456', icon:'cake' }), 'NURIA').icon === 'cake' &&
  store.locationMeta(store.setSavedMeta(fSeed, 'locations', 'Home', { icon:'tent' }), 'home').icon === 'tent');
check('header buttons grouped tightly', df.querySelectorAll('header .hdr-group').length >= 4 &&
  !!df.querySelector('header .filter-group [data-filter-menu]') &&
  !!df.querySelector('header .view-group .zoom-ctl') &&
  !!df.querySelector('header .action-group .today-btn'));
check('boards show person/location chips with color+icon',
  !!df.querySelector('#boards .person-chip') && !!df.querySelector('#boards .location-chip'));
// event form only selects: no delete/create of saved values there
btnByText(wf, '+ Event').click(); await tick();
const pIn = df.querySelector('[data-select-search="People"]');
pIn.focus(); await tick();
check('select rows offer library people, no delete/create in form',
  !!df.querySelector('[data-select-option="Nuria"]') &&
  !df.querySelector('#eventForm [data-delete-saved]') &&
  !df.querySelector('#eventForm [data-create-library]'));
btnByText(wf, 'Cancel').click(); await tick();
// settings manage saved lists + undo
btnByText(wf, 'Settings').click(); await tick();
check('settings person/location/stage Edit buttons',
  !!df.querySelector('[data-edit-person="Pol"]') &&
  !!df.querySelector('[data-edit-location="Office"]') &&
  !!df.querySelector('[data-edit-stage="Uni"]'));
check('settings saved people/locations lists with X',
  !!df.querySelector('[data-delete-saved-person="Pol"]') &&
  !!df.querySelector('[data-delete-saved-location="Office"]'));
df.querySelector('[data-delete-saved-location="Office"]').click(); await tick();
check('settings delete saved location + undo banner',
  state(wf).settings.deletedSaved.locations.includes('Office') &&
  !!df.querySelector('[data-undo-saved-settings]'));
df.querySelector('[data-undo-saved-settings]').click(); await tick();
check('settings undo restores location', store.savedLocations(state(wf)).includes('Office'));
// pomodoro fully editable in settings
const setNum = async (sel, v) => { const el = df.querySelector(sel);
  el.value = String(v); el.dispatchEvent(new wf.Event('change', { bubbles: true })); await tick(); };
await setNum('[data-setting="pomodoro-longBreak"]', 20);
await setNum('[data-setting="pomodoro-cycles"]', 3);
check('settings long break + cycles persisted',
  state(wf).settings.pomodoro.longBreak === 20 && state(wf).settings.pomodoro.cycles === 3);
df.querySelector('.sheet .form-actions .primary').click(); await tick();
// pomodoro editable from panel itself
df.querySelector('.focus-btn').click(); await tick();
check('pomodoro panel edit fields + long phase + cycle indicator',
  df.querySelectorAll('[data-pomo-edit]').length === 5 &&
  /Long break/.test(df.querySelector('.pomodoro').textContent) &&
  /Cycle 1 of 3/.test(df.querySelector('.pomodoro').textContent));
await setNum('[data-pomo-edit="focus"]', 40);
await setNum('[data-pomo-edit="break"]', 8);
await setNum('[data-pomo-edit="longBreak"]', 25);
await setNum('[data-pomo-edit="cycles"]', 5);
df.querySelector('[data-pomo-edit="sound"]').click(); await tick();
check('panel edits persisted (focus/break/long/cycles/sound)',
  state(wf).settings.pomodoro.focus === 40 && state(wf).settings.pomodoro.break === 8 &&
  state(wf).settings.pomodoro.longBreak === 25 && state(wf).settings.pomodoro.cycles === 5 &&
  state(wf).settings.pomodoro.sound === false);
check('panel timer follows edited focus', df.querySelector('.pomo-time').textContent.trim() === '40:00');
const css6 = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
check('saved delete red X hover CSS', /\.saved-row:hover \.saved-delete/.test(css6) &&
  /\.saved-delete\{[^}]*color:var\(--danger/.test(css6));


console.log('official app: onboarding, PWA, months, description card, a11y');
// first run (no saved state) shows onboarding; start dismisses + persists
const wo = loadApp(); await tick();
check('onboarding first-run visible', !!wo.document.querySelector('.onboarding [data-onboarding-start]'));
wo.document.querySelector('[data-onboarding-start]').click(); await tick();
check('onboarding start dismisses + persists', !wo.document.querySelector('.onboarding') &&
  state(wo).settings.onboarded === true);
check('existing users skip onboarding (seeded state)', !df.querySelector('.onboarding'));
// PWA assets in dist + manifest valid
const manifest = JSON.parse(readFileSync(new URL('manifest.webmanifest', dist), 'utf8'));
check('PWA manifest installable', manifest.display === 'standalone' &&
  manifest.icons.some(i => i.sizes === '192x192') &&
  manifest.icons.some(i => i.sizes === '512x512') &&
  manifest.icons.some(i => i.purpose === 'maskable'));
const sw = readFileSync(new URL('sw.js', dist), 'utf8');
check('service worker offline shell, api never cached',
  /caches\.open/.test(sw) && /\/api\//.test(sw) && /skipWaiting/.test(sw));
const indexHtml = readFileSync(new URL('index.html', dist), 'utf8');
check('index links manifest + theme-color + touch icon',
  /rel="manifest"/.test(indexHtml) && /theme-color/.test(indexHtml) &&
  /apple-touch-icon/.test(indexHtml));
// months highlighted + current month
check('only month label highlighted, day cells normal',
  !!df.querySelector('.month-row.current-month .month-label') &&
  /\.month-row\.current-month\{outline:none/.test(css6) &&
  /\.month-row\.month-even\{background:var\(--surface\)\}/.test(css6) &&
  /\.month-row\.current-month \.month-label\{background:var\(--accent\)/.test(css6));
// description in own framed card
const wd = loadApp(store.normalize({ settings: { lang: 'en', onboarded: true }, events: [
  { id:'x1', title:'With desc', start: store.addDays(todayIso,2), end: store.addDays(todayIso,2),
    category:'Meetups', status:'todo', people:'Nuria, Pol', location:'Home',
    description:'Line one\nLine two with details.' } ] })); await tick();
wd.document.querySelector('#boards li').click(); await tick();
check('detail description inside same box under location + chips',
  !!wd.document.querySelector('.detail-rows .detail-desc-row .detail-desc') &&
  !wd.document.querySelector('.detail-desc-box') &&
  /Line two/.test(wd.document.querySelector('.detail-desc-row').textContent) &&
  wd.document.querySelectorAll('.detail .person-chip').length >= 3);
// accessibility basics
check('skip link + focus visible + aria on filter chips',
  !!df.querySelector('.skip-link') &&
  /:focus-visible\{outline:2\.5px solid var\(--accent\)/.test(css6));
df.querySelector('[data-filter-menu]').click(); await tick();
check('filter chips aria-pressed + colored identity',
  [...df.querySelectorAll('[data-filter-person]')].every(b =>
    b.hasAttribute('aria-pressed') && /--cat:/.test(b.getAttribute('style') || '')) &&
  [...df.querySelectorAll('[data-filter-stage]')].every(b => /--cat:/.test(b.getAttribute('style') || '')));
df.querySelector('[data-filter-menu]').click(); await tick();
// empty state
const we = loadApp(store.normalize({ settings: { lang: 'en', onboarded: true }, events: [] })); await tick();
const i18n = await import('../src/lib/i18n.js');
check('i18n parity + en not polluted by ca/es duplicates',
  i18n.strings('en').clockFormat === 'Clock format' &&
  i18n.strings('ca').clockFormat === 'Format del rellotge' &&
  ['en','ca','es'].every(l => Object.keys(i18n.STR[l]).length ===
    Object.keys(i18n.STR.en).length));
check('zoom change anchors to today in code',
  /function setZoom[\s\S]{0,400}scrollToToday/.test(
    readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')));
check('@aldepix credit bottom of expanded sidebar',
  df.querySelector('#boards-sidebar .sidebar-credit')?.textContent.trim() === '@aldepix');
check('empty state shown with no events', !!we.document.querySelector('#boards .empty-state'));


console.log('alex screenshots: accent buttons, priority, accents, pastel dark, pickers');
const css7 = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
check('primary Edit/Save buttons use accent', /button\.primary,\.cp-done[^{]*\{[^}]*background:var\(--accent\)/.test(css7));
check('board chips ellipsis inside card CSS', /\.chip-text\{[^}]*text-overflow:ellipsis/.test(css7) &&
  /\.board li\{[^}]*overflow:hidden/.test(css7) && /\.person-chip\{[^}]*min-width:0/.test(css7));
check('status colors todo red doing yellow done green',
  store.STATUS.todo.color === '#e0655a' && store.STATUS.doing.color === '#e9b949' &&
  store.STATUS.done.color === '#57b47e');
check('priority colors high pink medium lilac low blue',
  store.PRIORITY.high.color === '#efa8c8' && store.PRIORITY.medium.color === '#c9b6e8' &&
  store.PRIORITY.low.color === '#8fb3e8');
check('dark keeps pastel chips on dark bg CSS',
  /body\[data-theme=dark\] \.chip,body\[data-theme=dark\] \.person-chip,[\s\S]{0,400}42%,#fffdf7/.test(css7));
check('pomodoro phase alignment CSS', /\.pomo-phase\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/.test(css7));
check('color popover fixed in viewport CSS', /\.cp-pop,\.icon-pop\{position:fixed;z-index:400/.test(css7) &&
  /max-height:calc\(100dvh - 16px\);overflow-y:auto/.test(css7));
check('saved picker popover not clipped CSS', /\.saved-row\{overflow:visible/.test(css7) &&
  /\.saved-row \.picker-pop,\.saved-row \.cp-pop\{z-index:260/.test(css7));
// diacritics preserved + folded matching
const accState = store.normalize({ categories: store.DEFAULT_CATEGORIES, settings: { lang: 'en', onboarded: true },
  events: [
    { id:'n1', title:'Cafè amb Núria', start: store.addDays(todayIso,2), end: store.addDays(todayIso,2),
      category:'Uni', status:'doing', priority:'high', people:'Núria Puig', location:'Casa Núria',
      description:'Aniversari' },
    { id:'n2', title:'Low task', start: store.addDays(todayIso,3), end: store.addDays(todayIso,3),
      category:'Uni', status:'todo', priority:'low', people:'Pol', location:'Home' },
  ] });
check('diacritics preserved in normalize/saved', accState.events[0].people === 'Núria Puig' &&
  store.savedPeople(accState).includes('Núria Puig') &&
  store.foldKey('Núria') === 'nuria' &&
  store.matchesFilters(accState, accState.events[0], { people:['nuria puig'] }));
check('priority normalize + filter only tasks',
  accState.events[0].priority === 'high' &&
  store.matchesFilters(accState, accState.events[0], { priorities:['high'] }) &&
  !store.matchesFilters(accState, accState.events[1], { priorities:['high'] }) &&
  store.normalize({ events:[{ title:'X', start: todayIso, priority:'bogus' }] }).events[0].priority === null);
const wn = loadApp(accState); await tick();
const dn = wn.document;
check('boards show status outline + priority chip',
  !!dn.querySelector('#boards li.status-outline') &&
  !!dn.querySelector('#boards .priority-chip.priority-high') &&
  !!dn.querySelector('#boards a.maps-chip'));
check('calendar label status outline, no dot/flag icons',
  !!dn.querySelector('.ev-line .ev-label.status-outline') &&
  dn.querySelector('.ev-line .ev-label.status-outline').style.getPropertyValue('--status') === store.STATUS.doing.color &&
  !dn.querySelector('.ev-line .ev-status-dot') && !dn.querySelector('.ev-line .ev-prio'));
dn.querySelector('#boards li').click(); await tick();
check('detail status/priority chips + description under location',
  !!dn.querySelector('.detail .status-chip.status-doing') &&
  !!dn.querySelector('.detail .priority-chip.priority-high') &&
  dn.querySelector('.detail-rows').textContent.indexOf('Casa Núria') <
    dn.querySelector('.detail-rows').textContent.indexOf('Aniversari'));
btnByText(wn, 'Edit').click(); await tick();
check('form status/priority chips for tasks, high preselected',
  dn.querySelectorAll('[data-form-status]').length === 4 &&
  dn.querySelectorAll('[data-form-priority]').length === 4 &&
  dn.querySelector('[data-form-priority="high"]').getAttribute('aria-checked') === 'true');
dn.querySelector('[data-form-priority="low"]').click(); await tick();
btnByText(wn, 'Save').click(); await tick();
check('priority saved from form', state(wn).events.find(e => e.id === 'n1').priority === 'low');
// settings saved people Edit panel: rename + icon + color end-to-end
btnByText(wn, 'Settings').click(); await tick();
dn.querySelector('[data-edit-person="Núria Puig"]').click(); await tick();
const personPanel = dn.querySelector('[data-edit-panel="people:Núria Puig"]');
check('settings person Edit panel: name + icon + color + save/cancel',
  !!personPanel && personPanel.querySelector('[data-edit-name]').value === 'Núria Puig' &&
  !!personPanel.querySelector('.icon-trigger') && !!personPanel.querySelector('.cp-trigger') &&
  !!personPanel.querySelector('[data-edit-save]') && !!personPanel.querySelector('[data-edit-cancel]'));
personPanel.querySelector('.icon-trigger').click(); await tick();
check('settings person icon picker opens portaled to body', !!dn.querySelector('body > .icon-pop') && !personPanel.querySelector('.icon-pop'));
dn.querySelector('body > .icon-pop .icon-cell[aria-label="cake"]').click(); await tick();
dn.querySelector('[data-edit-panel="people:Núria Puig"] .cp-trigger').click(); await tick();
const cpPop = dn.querySelector('body > .cp-pop');
check('settings person color picker opens positioned in viewport', !!cpPop &&
  /px$/.test(cpPop.style.left) && /px$/.test(cpPop.style.top) &&
  parseFloat(cpPop.style.left) >= 0 && parseFloat(cpPop.style.top) >= 0 &&
  !!cpPop.dataset.placement);
cpPop.querySelector('.cp-swatches .pastel-swatch').click(); await tick();
dn.querySelector('[data-edit-panel="people:Núria Puig"] [data-edit-save]').click(); await tick();
check('settings person icon+color change persists after Save',
  store.personMeta(state(wn), 'Nuria Puig').icon === 'cake' &&
  store.personMeta(state(wn), 'Núria Puig').color === store.PASTEL_COLORS[0] &&
  !dn.querySelector('[data-edit-panel]'));
dn.querySelector('[data-edit-location="Casa Núria"]').click(); await tick();
const locPanel = dn.querySelector('[data-edit-panel="locations:Casa Núria"]');
check('settings location Edit panel present', !!locPanel);
locPanel.querySelector('.icon-trigger').click(); await tick();
dn.querySelector('body > .icon-pop .icon-cell[aria-label="tent"]').click(); await tick();
dn.querySelector('[data-edit-panel="locations:Casa Núria"] [data-edit-save]').click(); await tick();
check('settings location icon change persists', store.locationMeta(state(wn), 'Casa Nuria').icon === 'tent');
// priority filter chips in menu
dn.querySelector('.sheet .form-actions .primary').click(); await tick();
dn.querySelector('[data-filter-menu]').click(); await tick();
check('filter menu priority + range chips, no range select',
  dn.querySelectorAll('[data-filter-priority]').length === 4 &&
  dn.querySelectorAll('[data-filter-range]').length === 4 &&
  !dn.querySelector('[data-filter="range"]'));
dn.querySelector('[data-filter-priority="low"]').click(); await tick();
check('priority filter persists + boards filtered',
  state(wn).settings.filters.priorities.join() === 'low' &&
  /Low task/.test(dn.querySelector('#boards').textContent));


console.log('picker portal visibility + settings stages + priority sort + board rows');
// accent custom picker: popover at body level, fixed, inside viewport
btnByText(wn, 'Settings').click(); await tick();
dn.querySelector('.accent-row .cp-trigger').click(); await tick();
const accentPop = dn.querySelector('body > .cp-pop');
check('custom accent popover visible: body portal, fixed, in viewport',
  !!accentPop && !dn.querySelector('.sheet .cp-pop') &&
  accentPop.style.left.endsWith('px') && accentPop.style.top.endsWith('px') &&
  parseFloat(accentPop.style.left) >= 0 && parseFloat(accentPop.style.left) < wn.innerWidth &&
  parseFloat(accentPop.style.top) >= 0 && parseFloat(accentPop.style.top) < wn.innerHeight &&
  /\.cp-pop,\.icon-pop\{position:fixed;z-index:400/.test(css7));
accentPop.querySelector('.cp-done').click(); await tick();
check('accent popover closes', !dn.querySelector('body > .cp-pop'));
// settings stage Edit panel: name + icon + color + kind
dn.querySelector('[data-edit-stage="Uni"]').click(); await tick();
const stagePanel = dn.querySelector('[data-edit-panel="stage:Uni"]');
check('settings stage Edit panel: name + icon + color + kind',
  !!stagePanel && stagePanel.querySelector('[data-edit-name]').value === 'Uni' &&
  !!stagePanel.querySelector('.icon-trigger') && !!stagePanel.querySelector('.cp-trigger') &&
  stagePanel.querySelector('[data-edit-kind]').value === 'task');
stagePanel.querySelector('.icon-trigger').click(); await tick();
dn.querySelector('body > .icon-pop .icon-cell[aria-label="flask"]').click(); await tick();
dn.querySelector('[data-edit-panel="stage:Uni"] .cp-trigger').click(); await tick();
dn.querySelector('body > .cp-pop .cp-swatches .pastel-swatch').click(); await tick();
dn.querySelector('[data-edit-panel="stage:Uni"] [data-edit-save]').click(); await tick();
check('settings stage icon+color change persists after Save',
  state(wn).categories.find(c => c.name === 'Uni').icon === 'flask' &&
  state(wn).categories.find(c => c.name === 'Uni').color === store.PASTEL_COLORS[0]);
dn.querySelector('.sheet .form-actions .primary').click(); await tick();
// sort by priority: unit + UI
check('sortEvents priority high>medium>low, date tiebreak',
  store.sortEvents([
    { title:'L', start:todayIso, priority:'low' },
    { title:'H2', start:store.addDays(todayIso,2), priority:'high' },
    { title:'M', start:todayIso, priority:'medium' },
    { title:'H1', start:store.addDays(todayIso,1), priority:'high' },
  ], 'priority').map(e => e.title).join() === 'H1,H2,M,L' &&
  store.normalize({ settings:{ filters:{ sort:'priority' } } }).settings.filters.sort === 'priority');
dn.querySelector('[data-sort-menu]').click(); await tick();
dn.querySelector('[data-sort="priority"]').click(); await tick();
check('sort by priority persisted via menu', state(wn).settings.filters.sort === 'priority');
// board cards: status outline + 3 compact rows, date+count same row
const card = dn.querySelector('#boards li.status-outline');
check('board card status outline + rows structure',
  !!card && card.style.getPropertyValue('--status') === store.STATUS.doing.color &&
  !!card.querySelector('.board-title-row .t') &&
  !!card.querySelector('.board-meta-row .person-chip') &&
  !!card.querySelector('.board-when-row .when') &&
  !!card.querySelector('.board-when-row .count') &&
  !!card.querySelector('button.status-chip[data-board-status-cycle]'));
check('board rows CSS nowrap, no overflow',
  /\.board-row\{[^}]*flex-wrap:nowrap;overflow:hidden/.test(css7) &&
  /\.board li\.status-outline\{border:2px solid var\(--status\)/.test(css7) &&
  /\.ev-label\.status-outline,\.st-chip\.status-outline\{\s*box-shadow:inset 0 0 0 2px var\(--status\)\}/.test(css7));


// --- final pass: description, stage delete in settings, stage pills ---
check('description label grid CSS (no overlap)',
  /\.detail-desc-row\{display:grid;grid-template-columns:auto 1fr/.test(css7) &&
  /\.detail-desc-row \.detail-desc\{grid-column:1\/-1/.test(css7));
check('stage filter pills CSS',
  /\.stage-menu \.stage-menu-item\{border-radius:var\(--radius-pill\);[\s\S]{0,200}color-mix\(in srgb,var\(--cat\) 34%/.test(css7));
const multiState = store.normalize({ libraries: {
    people: [{ name:'Marc', color:'#8fb3e8', icon:'users' }],
    locations: [{ name:'Casa Gym', color:'#9fd4c0', icon:'pin' }], delivery: [] },
  categories: [...store.DEFAULT_CATEGORIES,
    { name:'Empty', color:'#a9b7e4', icon:'star', kind:'other' }],
  settings: { lang:'en', onboarded:true },
  events: [{ id:'mp1', title:'Multi meet', start: store.addDays(todayIso,2),
    end: store.addDays(todayIso,2), category:'Meetups', people:'Núria Puig, Pol',
    location:'Gran Via 1122, Barcelona', description:'Long description text here' },
   { id:'mp2', title:'Legacy loc', start: store.addDays(todayIso,4),
     end: store.addDays(todayIso,4), category:'Uni', location:'Home' }] });
check('multi migration: people list + locations array + legacy first',
  store.eventPeople(multiState.events[0]).join() === 'Núria Puig,Pol' &&
  store.eventLocations(multiState.events[0]).join() === 'Gran Via 1122, Barcelona' &&
  multiState.events[0].location === 'Gran Via 1122, Barcelona' &&
  store.eventLocations(multiState.events[1]).join() === 'Home' &&
  store.matchesFilters(multiState, { ...multiState.events[0],
    locations:['Gran Via 1122, Barcelona','Casa Gym'] }, { locations:['casa gym'] }));
const wm = loadApp(multiState); await tick();
const dm2 = wm.document;
// stage pills in filter dropdown
btnByText(wm, 'Stages').click(); await tick();
const pill = dm2.querySelector('.stage-menu .stage-menu-item');
check('stage filter items are colored pills', !!pill && !!pill.style.getPropertyValue('--cat'));
btnByText(wm, 'Stages').click(); await tick();
// detail + form multi chips
[...dm2.querySelectorAll('#boards li')].find(li => /Multi meet/.test(li.textContent)).click(); await tick();
check('detail shows both people + location maps chip + description row',
  dm2.querySelectorAll('.detail .person-chip').length >= 3 &&
  !!dm2.querySelector('.detail a.maps-chip') && !!dm2.querySelector('.detail-desc-row .detail-desc'));
btnByText(wm, 'Edit').click(); await tick();
check('form people/location chips preselected',
  dm2.querySelectorAll('[data-select-chips="People"] .form-chip').length === 2 &&
  dm2.querySelectorAll('[data-select-chips="Location"] .form-chip').length === 1);
const typeIn = async (sel, text, key='Enter') => {
  const input = dm2.querySelector(sel);
  input.focus(); input.value = text;
  input.dispatchEvent(new wm.Event('input', { bubbles:true })); await tick();
  input.dispatchEvent(new wm.KeyboardEvent('keydown', { key, bubbles:true })); await tick();
};
await typeIn('[data-select-chips="People"] input', 'Inventat');
check('typing in event form creates nothing (select only)',
  dm2.querySelectorAll('[data-select-chips="People"] .form-chip').length === 2 &&
  !dm2.querySelector('[data-select-option="Inventat"]'));
const peopleSearch = dm2.querySelector('[data-select-chips="People"] input');
peopleSearch.value = ''; peopleSearch.dispatchEvent(new wm.Event('input', { bubbles:true }));
peopleSearch.focus(); await tick();
dm2.querySelector('[data-select-option="Marc"]')
  .dispatchEvent(new wm.MouseEvent('pointerdown', { bubbles:true })); await tick();
dm2.querySelector('[data-select-chips="Location"] input').focus(); await tick();
dm2.querySelector('[data-select-option="Casa Gym"]')
  .dispatchEvent(new wm.MouseEvent('pointerdown', { bubbles:true })); await tick();
check('chips add by selecting library items (person + second location)',
  dm2.querySelectorAll('[data-select-chips="People"] .form-chip').length === 3 &&
  dm2.querySelectorAll('[data-select-chips="Location"] .form-chip').length === 2);
dm2.querySelector('[data-remove-chip="Pol"]').click(); await tick();
btnByText(wm, 'Save').click(); await tick();
const savedMulti = state(wm).events.find(e => e.id === 'mp1');
check('multi saved: people string, locations array, legacy location first',
  savedMulti.people === 'Núria Puig, Marc' &&
  savedMulti.locations.join('|') === 'Gran Via 1122, Barcelona|Casa Gym' &&
  savedMulti.location === 'Gran Via 1122, Barcelona' &&
  store.savedLocations(state(wm)).includes('Casa Gym'));
[...dm2.querySelectorAll('#boards li')].find(li => /Multi meet/.test(li.textContent)).click(); await tick();
check('detail shows every location as own maps chip',
  dm2.querySelectorAll('.detail a.maps-chip').length === 2);
btnByText(wm, 'Close').click(); await tick();
// settings delete stage with warning listing events
btnByText(wm, 'Settings').click(); await tick();
check('settings stage delete buttons present', !!dm2.querySelector('[data-delete-stage="Meetups"]'));
dm2.querySelector('[data-delete-stage="Meetups"]').click(); await tick();
const confirmBox = dm2.querySelector('.confirm-box');
check('delete stage warning lists its events', !!confirmBox &&
  /Multi meet/.test(confirmBox.textContent) && /1 event/.test(confirmBox.textContent));
btnByText(wm, 'Cancel').click(); await tick();
check('cancel keeps stage + events', state(wm).categories.some(c => c.name === 'Meetups') &&
  state(wm).events.some(e => e.id === 'mp1'));
dm2.querySelector('[data-delete-stage="Empty"]').click(); await tick();
dm2.querySelector('[data-confirm-stage-delete]').click(); await tick();
check('empty stage deleted from settings', !state(wm).categories.some(c => c.name === 'Empty'));
btnByText(wm, 'Done').click(); await tick();
// --- security audit static checks ---
const workerSrc = readFileSync(new URL('../worker/worker.js', import.meta.url), 'utf8');
const swSrc = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const appSrc = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8');
check('worker: no site password gate + CSRF origin + security headers',
  !/SITE_PASSWORD|WWW-Authenticate/.test(workerSrc) && /bad origin/.test(workerSrc) &&
  /X-Content-Type-Options/.test(workerSrc) && /frame-ancestors 'none'/.test(workerSrc));
check('worker: login/signup rate limit + hashed sessions + PBKDF2',
  /ATTEMPT_LIMIT = 10/.test(workerSrc) && /too many attempts/.test(workerSrc) &&
  /PBKDF2_ITERATIONS = 100000/.test(workerSrc) && /HttpOnly; Secure; SameSite=Lax/.test(workerSrc));
check('sw: never caches api/private/set-cookie, versioned cache',
  /linear-calendar-v3/.test(swSrc) && /no-store\|private/.test(swSrc) &&
  /Set-Cookie/.test(swSrc) && /includes\('\/api\/'\)/.test(swSrc));
check('import caps + https-only ICS url',
  /MAX_IMPORT_BYTES = 2 \* 1024 \* 1024/.test(appSrc) && /https only/.test(appSrc));
const iconsSrc = readFileSync(new URL('../src/lib/icons.js', import.meta.url), 'utf8');
check('iconSvg cls sanitized, name allowlisted',
  /replace\(\/\[\^a-zA-Z0-9 _-\]\/g/.test(iconsSrc) && /ICONS\[name\] \|\| ICONS\.star/.test(iconsSrc));
const mdBase = store.normalize({});
const mdEvil = store.parseMdNote(mdBase,
  '---\nstart: 2027-01-05\ncategory: [Evil]\ncolor: "red;position:fixed;inset:0"\n---\nEvil event\n', 'x.md');
check('md import color validated hex only',
  mdEvil.title === 'Evil event' &&
  mdBase.categories.find(c => c.name === 'Evil').color === '#888888');

// --- every field always + delivery place + typed accents ---
console.log('all fields always: migration, creation, settings, empty stays empty, accents');
check('no per-stage field config API left',
  !('defaultStageFields' in store) && !('stageFields' in store) &&
  !('stageHasField' in store) && !('hasStatus' in store));
const legacyFields = store.normalize({ categories: [
    { name:'Uni', color:'#8fb3e8', icon:'book', kind:'task',
      fields:{ people:false, location:false, delivery:false, status:false } },
    { name:'Meetups', color:'#9fd4c0', icon:'users', kind:'social',
      fields:{ status:false, priority:false } }],
  events: [
    { id:'lf1', title:'Legacy task', start:todayIso, end:todayIso, category:'Uni',
      people:'Núria Puig', location:'Ubicació antiga', delivery:'Secretaria' },
    { id:'lf2', title:'Legacy meet', start:todayIso, end:todayIso, category:'Meetups',
      people:'Pol', location:'Plaça' }] });
check('migration: old field config dropped, kind + data kept',
  legacyFields.categories.every(c => !('fields' in c)) &&
  legacyFields.categories[0].kind === 'task' &&
  legacyFields.categories[1].kind === 'social' &&
  legacyFields.events[0].people === 'Núria Puig' &&
  legacyFields.events[0].delivery === 'Secretaria');
check('addStage ignores old fields option',
  (() => { const n = store.addStage(legacyFields, 'Nova', { kind:'other',
      fields:{ status:false } });
    const c = n.categories.find(v => v.name === 'Nova');
    return c.kind === 'other' && !('fields' in c); })());
check('i18n field labels with correct CA/ES accents, no toggle strings',
  i18n.strings('ca').delivery === "Lloc d'entrega" &&
  i18n.strings('ca').location === 'Ubicació' &&
  i18n.strings('ca').description === 'Descripció' &&
  i18n.strings('es').delivery === 'Lugar de entrega' &&
  i18n.strings('es').location === 'Ubicación' &&
  i18n.strings('es').description === 'Descripción' &&
  !('stageFields' in i18n.strings('ca')) && !('fieldLabels' in i18n.strings('en')));
// creation ONLY in Settings, typing accents; event form only selects
const wAcc = loadApp(store.normalize({ settings:{ lang:'ca', onboarded:true }, events:[] }));
await tick(); const dAcc = wAcc.document;
btnByText(wAcc, '+ Event').click(); await tick();
check('event form has no creation controls (stage/people/location/delivery)',
  !dAcc.querySelector('#eventForm input[placeholder="Nom de la nova etapa"]') &&
  !dAcc.querySelector('#eventForm [data-new-stage-kind]') &&
  !dAcc.querySelector('#eventForm [data-create-library]') &&
  !!dAcc.querySelector('[data-select-chips="Persones"]') &&
  !!dAcc.querySelector('[data-select-chips="Ubicació"]') &&
  !!dAcc.querySelector("[data-select-chips=\"Lloc d'entrega\"]"));
btnByText(wAcc, 'Cancel·la').click(); await tick();
btnByText(wAcc, 'Ajustos').click(); await tick();
const typeVal = async (el, text) => { el.focus(); el.value = text;
  el.dispatchEvent(new wAcc.Event('input', { bubbles:true })); await tick(); };
await typeVal(dAcc.querySelector('input[placeholder="Nom de la nova etapa"]'), 'Entregues Núria');
const kindSel = dAcc.querySelector('[data-new-stage-kind]');
kindSel.value = 'task'; kindSel.dispatchEvent(new wAcc.Event('change', { bubbles:true })); await tick();
btnByText(wAcc, '+ Nova etapa').click(); await tick();
const createdStage = state(wAcc).categories.find(c => c.name === 'Entregues Núria');
check('stage created in Settings with typed accent name',
  !!createdStage && createdStage.kind === 'task' && !('fields' in createdStage));
await typeVal(dAcc.querySelector('[data-new-library="people"]'), 'Núria Puig');
dAcc.querySelector('[data-create-library="people"]').click(); await tick();
await typeVal(dAcc.querySelector('[data-new-library="locations"]'), 'Ubicació Núria');
dAcc.querySelector('[data-create-library="locations"]').click(); await tick();
await typeVal(dAcc.querySelector('[data-new-library="delivery"]'), 'Recepció Núria');
dAcc.querySelector('[data-create-library="delivery"]').click(); await tick();
check('libraries created in Settings, location and delivery separate',
  store.savedPeople(state(wAcc)).includes('Núria Puig') &&
  store.savedLocations(state(wAcc)).join() === 'Ubicació Núria' &&
  store.savedDeliveryPlaces(state(wAcc)).join() === 'Recepció Núria');
dAcc.querySelector('.sheet .form-actions .primary').click(); await tick();
btnByText(wAcc, '+ Event').click(); await tick();
[...dAcc.querySelectorAll('#eventForm [role="radio"]')]
  .find(b => /Entregues Núria/.test(b.textContent)).click(); await tick();
await typeVal(dAcc.querySelector('#eventForm label input'), 'Revisió de la ubicació');
for (const [label, name] of [['Persones','Núria Puig'], ['Ubicació','Ubicació Núria'],
                             ["Lloc d'entrega",'Recepció Núria']]) {
  dAcc.querySelector(`[data-select-search="${label}"]`).focus(); await tick();
  dAcc.querySelector(`[data-select-option="${name}"]`)
    .dispatchEvent(new wAcc.MouseEvent('pointerdown', { bubbles:true })); await tick();
}
btnByText(wAcc, 'Desa').click(); await tick();
check('typed accents saved: title + person + stage + location + delivery separate',
  state(wAcc).events.some(e => e.title === 'Revisió de la ubicació' &&
    e.people === 'Núria Puig' && e.category === 'Entregues Núria' &&
    e.location === 'Ubicació Núria' && e.delivery === 'Recepció Núria'));
// settings: stages listed, no field config UI
btnByText(wAcc, 'Ajustos').click(); await tick();
check('settings stages have no field config UI',
  !!dAcc.querySelector('[data-edit-stage="Entregues Núria"]') &&
  !dAcc.querySelector('[data-expand-stage-fields]') &&
  !dAcc.querySelector('[data-stage-fields-panel]') &&
  !dAcc.querySelector('[data-stage-field]'));
dAcc.querySelector('.sheet .form-actions .primary').click(); await tick();
// old all-off field config is ignored: filled values show everywhere
const gateState = store.normalize({ settings:{ lang:'en', onboarded:true },
  categories: [{ name:'Bare', color:'#a9b7e4', icon:'star', kind:'task',
    fields:{ people:false, location:false, delivery:false, status:false,
             priority:false, time:false, description:false, repeat:false } },
    { name:'Full', color:'#8fb3e8', icon:'book', kind:'task',
      fields:{ people:true, location:true, delivery:true, status:true,
               priority:true, time:true, description:true, repeat:true } }],
  events: [
    { id:'g1', title:'Bare event', start:store.addDays(todayIso,2), end:store.addDays(todayIso,2),
      category:'Bare', status:'doing', priority:'high', time:'10:00', repeat:'weekly',
      people:'Hidden Person', location:'Hidden Place', delivery:'Hidden Desk',
      description:'Hidden description' },
    { id:'g2', title:'Full event', start:store.addDays(todayIso,3), end:store.addDays(todayIso,3),
      category:'Full', status:'doing', priority:'high', time:'11:00',
      people:'Núria Puig', location:'Casa Núria', delivery:"Secretaria d'Ubicació",
      description:'Visible description' },
    { id:'g3', title:'Empty event', start:store.addDays(todayIso,4), end:store.addDays(todayIso,4),
      category:'Meetups', status:'todo', priority:'medium' }] });
const wGate = loadApp(gateState); await tick(); const dGate = wGate.document;
const bareCard = [...dGate.querySelectorAll('#boards li')].find(li => /Bare event/.test(li.textContent));
const fullCard = [...dGate.querySelectorAll('#boards li')].find(li => /Full event/.test(li.textContent));
check('boards show filled fields despite old all-off config + delivery chip separate',
  !!bareCard && /Hidden Person/.test(bareCard.textContent) &&
  /Hidden Place/.test(bareCard.textContent) && /Hidden Desk/.test(bareCard.textContent) &&
  !!bareCard.querySelector('.priority-chip') && !!bareCard.querySelector('.status-chip') &&
  bareCard.classList.contains('status-outline') && /10:00/.test(bareCard.textContent) &&
  !!fullCard && /Núria Puig/.test(fullCard.textContent) && /Casa Núria/.test(fullCard.textContent) &&
  !!fullCard.querySelector('.delivery-chip') && /Secretaria d'Ubicació/.test(fullCard.textContent));
bareCard.click(); await tick();
check('detail shows filled fields despite old all-off config',
  !!dGate.querySelector('.sheet.detail') && /Hidden Person/.test(dGate.querySelector('.sheet.detail').textContent) &&
  !!dGate.querySelector('[data-detail-field="delivery"]') &&
  state(wGate).events.find(e => e.id === 'g1').people === 'Hidden Person');
btnByText(wGate, 'Edit').click(); await tick();
check('form always shows every field',
  ['status','priority','people','location','delivery','time','repeat','description']
    .every(f => dGate.querySelector(`[data-form-field="${f}"]`)));
btnByText(wGate, 'Cancel').click(); await tick();
const emptyCard = [...dGate.querySelectorAll('#boards li')]
  .find(li => /Empty event/.test(li.textContent));
check('boards: empty stays empty, status/priority still there',
  !!emptyCard && !!emptyCard.querySelector('.status-chip') &&
  !!emptyCard.querySelector('.priority-chip') &&
  !emptyCard.querySelector('.board-meta-row') && !emptyCard.querySelector('.board-desc'));
emptyCard.click(); await tick();
check('detail: empty rows absent, status/priority present',
  !!dGate.querySelector('[data-detail-status-cycle]') &&
  !!dGate.querySelector('[data-detail-priority-cycle]') &&
  !dGate.querySelector('[data-detail-field="people"]') &&
  !dGate.querySelector('[data-detail-field="location"]') &&
  !dGate.querySelector('[data-detail-field="delivery"]') &&
  !dGate.querySelector('[data-detail-field="description"]') &&
  !dGate.querySelector('[data-detail-field="time"]'));
btnByText(wGate, 'Close').click(); await tick();
fullCard.click(); await tick();
check('detail delivery row separate + accents intact',
  !!dGate.querySelector('[data-detail-field="delivery"]') &&
  /Secretaria d'Ubicació/.test(dGate.querySelector('[data-detail-field="delivery"]').textContent) &&
  !!dGate.querySelector('[data-detail-field="location"]'));
btnByText(wGate, 'Edit').click(); await tick();
check('form delivery chip preselected with accents, separate section',
  !!dGate.querySelector('[data-select-chips="Delivery place"] [data-remove-chip="Secretaria d\'Ubicació"]') &&
  !!dGate.querySelector('[data-select-chips="Location"]'));
btnByText(wGate, 'Cancel').click(); await tick();
check('delivery untouched after cancel, location separate',
  state(wGate).events.find(e => e.id === 'g2').delivery === "Secretaria d'Ubicació" &&
  state(wGate).events.find(e => e.id === 'g2').location === 'Casa Núria');
check('repeat always applies in instances',
  store.instances(gateState, new Set()).filter(e => e.id === 'g1').length > 1);
// rename a stage typing accents (stages modal)
btnByText(wGate, 'More').click(); await tick();
[...dGate.querySelectorAll('.menu button')].find(b => b.textContent.trim() === 'Stages').click(); await tick();
const renameIn = dGate.querySelector('.cat-row input');
renameIn.focus(); renameIn.value = 'Etapa Núria';
renameIn.dispatchEvent(new wGate.Event('input', { bubbles:true }));
renameIn.dispatchEvent(new wGate.Event('change', { bubbles:true })); await tick();
check('stage rename keeps typed accents + events follow',
  state(wGate).categories.some(c => c.name === 'Etapa Núria') &&
  state(wGate).events.find(e => e.id === 'g1').category === 'Etapa Núria');


console.log('all fields linked everywhere: boards, filters, export, quick change');
const linkState = store.normalize({ settings:{ lang:'en', onboarded:true },
  categories: [
    { name:'Uni', color:'#8fb3e8', icon:'book', kind:'task',
      fields:{ people:true, location:true, delivery:true, status:true, priority:true, time:true, description:true, repeat:true } },
    { name:'Meetups', color:'#9fd4c0', icon:'users', kind:'social',
      fields:{ people:true, location:true, status:true, priority:true, time:true, description:true } },
    { name:'Personal', color:'#c9b6e8', icon:'star', kind:'other',
      fields:{ location:true, status:true, priority:true, time:true, description:true } },
    { name:'Secret', color:'#888888', icon:'eye', kind:'sneaky',
      fields:{ people:true, status:true } }],
  events: [
    { id:'L1', title:'Linked task', start:store.addDays(todayIso,2), end:store.addDays(todayIso,2),
      category:'Uni', status:'todo', priority:'high', time:'23:59', repeat:'weekly',
      people:'Núria Puig', location:'Casa', delivery:'Secretaria', description:'Task description' },
    { id:'L2', title:'Linked meetup', start:store.addDays(todayIso,3), end:store.addDays(todayIso,3),
      category:'Meetups', status:'doing', priority:'low', time:'18:00',
      people:'Pol', location:'Plaça', description:'Meetup description' },
    { id:'L3', title:'Linked event', start:store.addDays(todayIso,4), end:store.addDays(todayIso,4),
      category:'Personal', status:'todo', priority:'medium', location:'Museu',
      description:'Event description' },
    { id:'L4', title:'Linked secret', start:store.addDays(todayIso,5), end:store.addDays(todayIso,5),
      category:'Secret', status:'todo', people:'Núria Puig' }] });
const wLink = loadApp(linkState); await tick(); const dLink = wLink.document;
const boardOf = title => [...dLink.querySelectorAll('#boards .board')]
  .find(b => b.querySelector('h3')?.textContent.includes(title));
check('boards: tasks + meetups + events boards all present',
  !!boardOf('Upcoming tasks') && !!boardOf('Upcoming meetups') && !!boardOf('Upcoming events'));
check('boards: other/sneaky stage events appear in events board',
  /Linked event/.test(boardOf('Upcoming events').textContent) &&
  /Linked secret/.test(boardOf('Upcoming events').textContent));
check('boards: filled fields on every board (people/location/delivery/desc/time/repeat)',
  /Núria Puig/.test(boardOf('Upcoming tasks').textContent) &&
  /Secretaria/.test(boardOf('Upcoming tasks').textContent) &&
  /Task description/.test(boardOf('Upcoming tasks').textContent) &&
  /repeats every week/.test(boardOf('Upcoming tasks').textContent) &&
  /Pol/.test(boardOf('Upcoming meetups').textContent) &&
  /Meetup description/.test(boardOf('Upcoming meetups').textContent) &&
  /Museu/.test(boardOf('Upcoming events').textContent) &&
  /Event description/.test(boardOf('Upcoming events').textContent));
check('boards: status chip + outline + priority chip always (incl meetups/events)',
  !!boardOf('Upcoming tasks').querySelector('[data-board-status-cycle="L1"]') &&
  !!boardOf('Upcoming meetups').querySelector('[data-board-status-cycle="L2"]') &&
  !!boardOf('Upcoming events').querySelector('[data-board-status-cycle="L3"]') &&
  !!boardOf('Upcoming meetups').querySelector('[data-board-priority-cycle="L2"]') &&
  boardOf('Upcoming meetups').querySelector('li').classList.contains('status-outline'));
dLink.querySelector('[data-board-status-cycle="L1"]').click(); await tick();
check('board quick status change todo->doing, detail not opened',
  state(wLink).events.find(e => e.id === 'L1').status === 'doing' &&
  !dLink.querySelector('.sheet.detail'));
dLink.querySelector('[data-board-priority-cycle="L1"]').click(); await tick();
check('board quick priority change high->medium',
  state(wLink).events.find(e => e.id === 'L1').priority === 'medium');
[...boardOf('Upcoming tasks').querySelectorAll('li')]
  .find(li => /Linked task/.test(li.textContent)).click(); await tick();
dLink.querySelector('[data-detail-status-cycle]').click(); await tick();
check('detail quick status change doing->done',
  state(wLink).events.find(e => e.id === 'L1').status === 'done' &&
  /Done/.test(dLink.querySelector('[data-detail-status-cycle]').textContent));
dLink.querySelector('[data-detail-priority-cycle]').click(); await tick();
check('detail quick priority change medium->low',
  state(wLink).events.find(e => e.id === 'L1').priority === 'low');
btnByText(wLink, 'Edit').click(); await tick();
check('form status/priority chips always selectable',
  !!dLink.querySelector('[data-form-status="todo"]') &&
  !!dLink.querySelector('[data-form-priority="high"]'));
dLink.querySelector('[data-form-status="todo"]').click(); await tick();
dLink.querySelector('[data-form-priority="high"]').click(); await tick();
btnByText(wLink, 'Save').click(); await tick();
check('form status/priority selection saved',
  state(wLink).events.find(e => e.id === 'L1').status === 'todo' &&
  state(wLink).events.find(e => e.id === 'L1').priority === 'high');
check('cycle helpers always cycle (doing->done, high->medium)',
  store.cycleStatus(gateState, 'g1').events.find(e => e.id === 'g1').status === 'done' &&
  store.cyclePriority(gateState, 'g1').events.find(e => e.id === 'g1').priority === 'medium' &&
  store.cycleStatus(gateState, 'missing') === gateState);
check('location filter does NOT match delivery; delivery filter does',
  !store.matchesFilters(linkState, linkState.events[0],
    { people:[], locations:['Secretaria'], stages:[], statuses:['todo','doing','done'], priorities:[] }) &&
  store.matchesFilters(linkState, linkState.events[0],
    { people:[], locations:[], delivery:['Secretaria'], stages:[], statuses:['todo','doing','done'], priorities:[] }));
check('priority sort: high before low for every stage',
  store.sortEvents([
    { id:'a', title:'HighPrio', start:todayIso, category:'Bare', priority:'high' },
    { id:'b', title:'LowPrio', start:todayIso, category:'Full', priority:'low' }],
    'priority', gateState)[0].id === 'a');
const mdBare = store.eventToMd(gateState, gateState.events.find(e => e.id === 'g1'));
check('markdown export keeps filled fields + status/priority, no fields line',
  /Hidden Person/.test(mdBare) && /delivery: Hidden Desk/.test(mdBare) &&
  /^status: doing$/m.test(mdBare) && /^priority: high$/m.test(mdBare) &&
  !/^fields:/m.test(mdBare));
const mdEmpty = store.eventToMd(gateState, gateState.events.find(e => e.id === 'g3'));
check('markdown export: empty stays empty',
  !/^people:/m.test(mdEmpty) && !/^location:/m.test(mdEmpty) &&
  !/^delivery:/m.test(mdEmpty) && /^status: todo$/m.test(mdEmpty));
const icsBare = ics.eventsToIcs([gateState.events.find(e => e.id === 'g1')], gateState);
check('ics export keeps filled fields despite old all-off config',
  /LOCATION:Hidden Place/.test(icsBare) && /X-DELIVERY-PLACE:Hidden Desk/.test(icsBare) &&
  /DESCRIPTION:Hidden description/.test(icsBare) && /RRULE:FREQ=WEEKLY/.test(icsBare));
const icsFull = ics.eventsToIcs([linkState.events[0]], linkState);
check('ics export keeps filled fields incl delivery',
  /LOCATION:Casa/.test(icsFull) && /X-DELIVERY-PLACE:Secretaria/.test(icsFull) &&
  /DESCRIPTION:Task description/.test(icsFull) && /RRULE:FREQ=WEEKLY/.test(icsFull));



console.log('edit rename: person/location/stage update every event');
const renState = store.normalize({ settings:{ lang:'en', onboarded:true,
    filters:{ people:['Nuria'], locations:['Casa'], stages:['Uni'],
              statuses:['todo','doing','done'] } },
  categories: store.DEFAULT_CATEGORIES,
  peopleMeta: { nuria:{ color:'#efa8c8', icon:'heart' } },
  locationMeta: { casa:{ color:'#9fd4c0', icon:'tent' } },
  events: [
    { id:'r1', title:'One', start:store.addDays(todayIso,1), end:store.addDays(todayIso,1),
      category:'Uni', people:'Nuria, Pol', locations:['Casa','Office'], delivery:'Casa' },
    { id:'r2', title:'Two', start:store.addDays(todayIso,2), end:store.addDays(todayIso,2),
      category:'Uni', people:'Núria', location:'Casa' },
    { id:'r3', title:'Three', start:store.addDays(todayIso,3), end:store.addDays(todayIso,3),
      category:'Meetups', people:'Pol', location:'Office', delivery:'Office' }] });
const renPerson = store.renameSavedValue(renState, 'people', 'Nuria', 'Núria Puig');
check('rename person updates all events (accent variants) + meta + filter',
  renPerson.events[0].people === 'Núria Puig, Pol' &&
  renPerson.events[1].people === 'Núria Puig' &&
  renPerson.events[2].people === 'Pol' &&
  store.personMeta(renPerson, 'Núria Puig').icon === 'heart' &&
  renPerson.settings.filters.people.join() === 'Núria Puig');
const renLoc = store.renameSavedValue(renState, 'locations', 'Casa', 'Casa Núria');
check('rename location updates locations only, delivery untouched',
  renLoc.events[0].locations.join() === 'Casa Núria,Office' &&
  renLoc.events[0].location === 'Casa Núria' && renLoc.events[0].delivery === 'Casa' &&
  renLoc.events[1].location === 'Casa Núria' && renLoc.events[2].delivery === 'Office' &&
  store.locationMeta(renLoc, 'Casa Núria').icon === 'tent' &&
  renLoc.settings.filters.locations.join() === 'Casa Núria');
const renMerge = store.renameSavedValue(renState, 'people', 'Pol', 'Nuria');
check('rename onto existing person merges without duplicates',
  renMerge.events[0].people === 'Nuria' && renMerge.events[2].people === 'Nuria');
const renStage = store.renameStage(renState, 'Uni', 'Universitat Núria');
check('rename stage updates category + all its events + filter',
  renStage.categories.some(c => c.name === 'Universitat Núria') &&
  renStage.events.filter(e => e.category === 'Universitat Núria').length === 2 &&
  renStage.events[2].category === 'Meetups' &&
  renStage.settings.filters.stages.join() === 'Universitat Núria');
check('rename stage refuses taken/empty name',
  store.renameStage(renState, 'Uni', 'meetups') === renState &&
  store.renameStage(renState, 'Uni', '  ') === renState);
// UI: edit person rename in Settings, events follow, no recreate
const wRen = loadApp(renState); await tick(); const dRen = wRen.document;
btnByText(wRen, 'Settings').click(); await tick();
dRen.querySelector('[data-edit-person="Nuria"]').click(); await tick();
const renPersonInput = dRen.querySelector('[data-edit-panel="people:Nuria"] [data-edit-name]');
renPersonInput.focus(); renPersonInput.value = 'Núria Puig';
renPersonInput.dispatchEvent(new wRen.Event('input', { bubbles:true })); await tick();
dRen.querySelector('[data-edit-panel="people:Nuria"] [data-edit-save]').click(); await tick();
check('UI edit rename person: all events updated, panel closed',
  state(wRen).events[0].people === 'Núria Puig, Pol' &&
  state(wRen).events[1].people === 'Núria Puig' &&
  !!dRen.querySelector('[data-edit-person="Núria Puig"]') &&
  !dRen.querySelector('[data-edit-panel]'));
dRen.querySelector('[data-edit-location="Casa"]').click(); await tick();
const renLocInput = dRen.querySelector('[data-edit-panel="locations:Casa"] [data-edit-name]');
renLocInput.focus(); renLocInput.value = 'Casa Núria';
renLocInput.dispatchEvent(new wRen.Event('input', { bubbles:true })); await tick();
dRen.querySelector('[data-edit-panel="locations:Casa"] [data-edit-save]').click(); await tick();
check('UI edit rename location: locations updated, delivery separate',
  state(wRen).events[0].locations.join() === 'Casa Núria,Office' &&
  state(wRen).events[0].delivery === 'Casa' &&
  state(wRen).events[1].location === 'Casa Núria');
dRen.querySelector('[data-edit-stage="Uni"]').click(); await tick();
const renStageInput = dRen.querySelector('[data-edit-panel="stage:Uni"] [data-edit-name]');
renStageInput.focus(); renStageInput.value = 'Meetups';
renStageInput.dispatchEvent(new wRen.Event('input', { bubbles:true })); await tick();
dRen.querySelector('[data-edit-panel="stage:Uni"] [data-edit-save]').click(); await tick();
check('UI edit stage taken name: error shown, nothing renamed',
  !!dRen.querySelector('[data-edit-panel="stage:Uni"] [role="alert"]') &&
  state(wRen).categories.some(c => c.name === 'Uni'));
renStageInput.value = 'Universitat Núria';
renStageInput.dispatchEvent(new wRen.Event('input', { bubbles:true })); await tick();
dRen.querySelector('[data-edit-panel="stage:Uni"] [data-edit-save]').click(); await tick();
check('UI edit rename stage: events follow, panel closed',
  state(wRen).events.filter(e => e.category === 'Universitat Núria').length === 2 &&
  !!dRen.querySelector('[data-edit-stage="Universitat Núria"]') &&
  !dRen.querySelector('[data-edit-panel]'));
dRen.querySelector('[data-edit-person="Pol"]').click(); await tick();
dRen.querySelector('[data-edit-panel="people:Pol"] [data-edit-cancel]').click(); await tick();
check('UI edit cancel closes without changes',
  !dRen.querySelector('[data-edit-panel]') && state(wRen).events[2].people === 'Pol');


// --- STRUCTURE.md invariants: Settings creates, events select, null ✕ ---
console.log('structure: libraries, null status/priority, defaults');
const libState = store.normalize({ settings:{ lang:'en', onboarded:true,
    defaultStatus:null, defaultPriority:null },
  events:[{ id:'z1', title:'No status', start:store.addDays(todayIso,1),
    end:store.addDays(todayIso,1), category:'Uni', status:null, priority:null,
    location:'Casa', delivery:'Secretaria' }] });
check('null status/priority survive normalize + defaults null kept',
  libState.events[0].status === null && libState.events[0].priority === null &&
  libState.settings.defaultStatus === null && libState.settings.defaultPriority === null);
check('libraries migrate from events, location/delivery separate',
  store.savedLocations(libState).join() === 'Casa' &&
  store.savedDeliveryPlaces(libState).join() === 'Secretaria' &&
  store.savedPeople(libState).length === 0);
check('addLibraryItem only adds to its own library, dedupes folded',
  (() => { let n = store.addLibraryItem(libState, 'delivery', 'Casa');
    n = store.addLibraryItem(n, 'delivery', 'casa');
    return store.savedDeliveryPlaces(n).join() === 'Casa,Secretaria' &&
      store.savedLocations(n).join() === 'Casa'; })());
check('delete library item keeps event text, undo restores',
  (() => { const n = store.deleteSavedValue(libState, 'locations', 'Casa');
    return !store.savedLocations(n).includes('Casa') &&
      n.events[0].location === 'Casa' &&
      store.savedLocations(store.restoreSavedValue(n, 'locations', 'Casa')).includes('Casa') &&
      store.savedDeliveryPlaces(n).includes('Secretaria'); })());
check('cycle includes null: null->todo, done->null, null->high, low->null',
  store.cycleStatus(libState, 'z1').events[0].status === 'todo' &&
  store.cycleStatus(store.normalize({ events:[{ id:'z2', title:'D', start:todayIso,
    category:'Uni', status:'done' }] }), 'z2').events[0].status === null &&
  store.cyclePriority(libState, 'z1').events[0].priority === 'high' &&
  store.cyclePriority(store.normalize({ events:[{ id:'z3', title:'L', start:todayIso,
    category:'Uni', priority:'low' }] }), 'z3').events[0].priority === null);
check('null filters match ✕, priority sort puts null last, export omits null',
  store.matchesFilters(libState, libState.events[0],
    { statuses:['none'], priorities:['none'] }) &&
  !store.matchesFilters(libState, libState.events[0], { statuses:['todo'] }) &&
  store.sortEvents([{ title:'N', start:todayIso, priority:null },
    { title:'L', start:todayIso, priority:'low' }], 'priority')[0].title === 'L' &&
  !/^status:/m.test(store.eventToMd(libState, libState.events[0])) &&
  !/^priority:/m.test(store.eventToMd(libState, libState.events[0])));
const wz = loadApp(libState); await tick(); const dz = wz.document;
check('boards show null event with ✕ chips, no status outline color',
  !!dz.querySelector('[data-board-status-cycle="z1"]') &&
  /✕/.test(dz.querySelector('[data-board-status-cycle="z1"]').textContent) &&
  /✕/.test(dz.querySelector('[data-board-priority-cycle="z1"]').textContent));
btnByText(wz, '+ Event').click(); await tick();
check('new event form defaults to ✕ none from Settings defaults',
  dz.querySelector('[data-form-status="none"]').getAttribute('aria-checked') === 'true' &&
  dz.querySelector('[data-form-priority="none"]').getAttribute('aria-checked') === 'true' &&
  !dz.querySelector('#eventForm [data-create-library]') &&
  !dz.querySelector('#eventForm input[aria-label="New stage name"]'));
dz.querySelector('#eventForm label input').value = 'Null event';
dz.querySelector('#eventForm label input')
  .dispatchEvent(new wz.Event('input', { bubbles:true })); await tick();
btnByText(wz, 'Save').click(); await tick();
check('event saved with null status/priority',
  state(wz).events.some(e => e.title === 'Null event' &&
    e.status === null && e.priority === null));
btnByText(wz, 'Settings').click(); await tick();
check('settings has defaults + delivery library + stage creation',
  !!dz.querySelector('[data-default-status="none"]') &&
  !!dz.querySelector('[data-default-priority="none"]') &&
  !!dz.querySelector('[data-new-library="delivery"]') &&
  !!dz.querySelector('[data-edit-delivery="Secretaria"]') &&
  !!dz.querySelector('input[aria-label="New stage name"]'));
dz.querySelector('[data-default-status="doing"]').click(); await tick();
check('default status change persists', state(wz).settings.defaultStatus === 'doing');


console.log('clear filters units + worker sync roundtrip (mock D1)');
check('activeFilterCount: neutral defaults count zero, any deviation counts',
  store.activeFilterCount(store.DEFAULT_FILTERS) === 0 &&
  store.activeFilterCount({ ...store.DEFAULT_FILTERS, statuses: ['done'] }) === 1 &&
  store.activeFilterCount({ ...store.DEFAULT_FILTERS, people: ['Nuria'] }) === 1);
check('clearFiltersState resets every group + layers, keeps sort', (() => {
  const dirty = store.normalize({ settings: { hiddenLayers: ['life'],
    filters: { people: ['Nuria'], locations: ['Home'], delivery: ['Office'],
      stages: ['Uni'], statuses: ['done'], priorities: ['high'],
      range: 'week', sort: 'title' } } });
  const c = store.clearFiltersState(dirty);
  return store.activeFilterCount(c.settings.filters) === 0 &&
    c.settings.hiddenLayers.length === 0 &&
    c.settings.filters.sort === 'title' &&
    c.settings.boardFilters.range === 'all'; })());
/* Sync must carry ALL settings, not just events: build a state with
   every setting non-default, JSON-roundtrip it (the push payload),
   normalize it (the pull), and check nothing was dropped/reset. */
const syncState = store.normalize({
  theme: 'dark',
  categories: [
    { name: 'Uni', color: '#123456', icon: 'flask', kind: 'task' },
    { name: 'Quedades Núria', color: '#654321', icon: 'cake', kind: 'social' }],
  events: [{ id: 'e1', title: 'Entrega', start: '2027-01-03', end: '2027-01-03',
    time: '23:59', category: 'Uni', status: 'doing', priority: 'high',
    people: 'Núria Puig', locations: ['Casa'], delivery: 'Secretaria',
    description: 'desc' }],
  libraries: {
    people: [{ name: 'Núria Puig', color: '#aa3366', icon: 'star' }],
    locations: [{ name: 'Casa', color: '#3366aa', icon: 'home' }],
    delivery: [{ name: 'Secretaria', color: '#66aa33', icon: 'pin' }] },
  peopleMeta: { 'núria puig': { color: '#aa3366', icon: 'star' } },
  locationMeta: { casa: { color: '#3366aa', icon: 'home' } },
  deliveryMeta: { secretaria: { color: '#66aa33', icon: 'pin' } },
  intentions: { 2027: { intentions: 'Acabar el TFG' } },
  settings: {
    showBoards: false, boardsCollapsed: true, boardsWidth: 456,
    showWeekends: false, weekendShade: false,
    filters: { people: ['Núria Puig'], locations: ['Casa'],
      delivery: ['Secretaria'], stages: ['Uni'], statuses: ['doing', 'done'],
      priorities: ['high', 'none'], range: 'month', sort: 'priority' },
    deletedSaved: { people: ['Vell'], locations: [], delivery: [] },
    defaultStatus: null, defaultPriority: 'low',
    onboarded: true, clockFormat: '12',
    pomodoro: { focus: 50, break: 10, longBreak: 30, cycles: 3, sound: false },
    layout: 'stacked', density: 'compact', dyslexic: false, zoom: 'large',
    hiddenLayers: ['sneaky'], hiddenStages: ['Quedades Núria'],
    lang: 'ca', spacing: 'roomy', contrast: 'high', accent: '#12ab34',
    display: { name: false, daysLeft: false, icon: false, time: true,
      people: true, labelPos: 'below', shape: 'ring', lineStyle: 'dashed' } },
});
const pulled = store.normalize(JSON.parse(JSON.stringify(syncState)));
check('sync roundtrip: theme/accent/lang/zoom/clock/display survive', (() => {
  const a = syncState.settings, b = pulled.settings;
  return pulled.theme === 'dark' && b.accent === '#12ab34' && b.lang === 'ca' &&
    b.zoom === 'large' && b.clockFormat === '12' && b.layout === 'stacked' &&
    b.density === 'compact' && b.spacing === 'roomy' && b.contrast === 'high' &&
    b.dyslexic === false && b.showWeekends === false && b.weekendShade === false &&
    JSON.stringify(b.display) === JSON.stringify(a.display); })());
check('sync roundtrip: boards width/collapsed/filters/sort/hidden survive', (() => {
  const b = pulled.settings;
  return b.showBoards === false && b.boardsCollapsed === true &&
    b.boardsWidth === 456 &&
    JSON.stringify(b.filters) === JSON.stringify(syncState.settings.filters) &&
    JSON.stringify(b.hiddenLayers) === '["sneaky"]' &&
    JSON.stringify(b.hiddenStages) === '["Quedades Núria"]'; })());
check('sync roundtrip: pomodoro/defaults/stages/libraries/meta/intentions survive', (() => {
  const b = pulled.settings;
  return JSON.stringify(b.pomodoro) === JSON.stringify(syncState.settings.pomodoro) &&
    b.defaultStatus === null && b.defaultPriority === 'low' &&
    JSON.stringify(b.deletedSaved) === JSON.stringify(syncState.settings.deletedSaved) &&
    JSON.stringify(pulled.categories) === JSON.stringify(syncState.categories) &&
    JSON.stringify(pulled.libraries) === JSON.stringify(syncState.libraries) &&
    JSON.stringify(pulled.peopleMeta) === JSON.stringify(syncState.peopleMeta) &&
    JSON.stringify(pulled.locationMeta) === JSON.stringify(syncState.locationMeta) &&
    JSON.stringify(pulled.deliveryMeta) === JSON.stringify(syncState.deliveryMeta) &&
    pulled.intentions[2027].intentions === 'Acabar el TFG' &&
    pulled.events[0].delivery === 'Secretaria'; })());
check('hidden stages: rename/delete/clear keep settings in step', (() => {
  const renamed = store.renameStage(syncState, 'Quedades Núria', 'Aniversaris');
  const deleted = store.deleteStage(renamed, 'Aniversaris');
  const cleared = store.clearFiltersState(syncState);
  return renamed.settings.hiddenStages.join() === 'Aniversaris' &&
    deleted.settings.hiddenStages.length === 0 &&
    cleared.settings.hiddenStages.length === 0 &&
    store.toggleHiddenStage(syncState, 'Uni').settings.hiddenStages.length === 2 &&
    store.toggleHiddenStage(syncState, 'Quedades Núria')
      .settings.hiddenStages.length === 0; })());
{
  // In-memory D1 mock: just enough SQL surface for worker/worker.js.
  const users = [], sessions = new Map(), states = new Map(), attempts = new Map(), apiTokens = new Map();
  let nextId = 1;
  const DB = { prepare(sql) { let args = [];
    const stmt = { bind(...a) { args = a; return stmt; },
      async first() {
        if (sql.includes('FROM sessions')) { const t = sessions.get(args[0]);
          const u = t && users.find(x => x.id === t.user_id);
          return u && t.expires_at > args[1] ? { id: u.id, email: u.email } : null; }
        if (sql.includes('FROM api_tokens t')) {
          const t = [...apiTokens.values()].find(x => x.token_hash === args[0]);
          const u = t && users.find(x => x.id === t.user_id);
          return u ? { id: u.id, email: u.email } : null; }
        if (sql.includes('FROM api_tokens')) { const t = apiTokens.get(args[0]);
          return t ? { created_at: t.created_at, last_used_at: t.last_used_at } : null; }
        if (sql.includes('FROM auth_attempts')) return attempts.get(args[0]) || null;
        if (sql.includes('FROM states')) return states.get(args[0]) || null;
        if (sql.includes('FROM users')) { const u = users.find(x => x.email === args[0]);
          return u ? { id: u.id, pass_hash: u.pass_hash, salt: u.salt } : null; }
        return null; },
      async run() {
        if (sql.startsWith('CREATE TABLE')) return { meta: {} };
        if (sql.includes('INSERT INTO users')) { const u = { id: nextId++,
          email: args[0], pass_hash: args[1], salt: args[2] }; users.push(u);
          return { meta: { last_row_id: u.id } }; }
        if (sql.includes('INSERT INTO sessions'))
          sessions.set(args[0], { user_id: args[1], expires_at: args[2] });
        else if (sql.includes('DELETE FROM sessions')) sessions.delete(args[0]);
        else if (sql.includes('INSERT INTO api_tokens'))
          apiTokens.set(args[0], { user_id: args[0], token_hash: args[1],
            created_at: args[2], last_used_at: null });
        else if (sql.includes('DELETE FROM api_tokens')) apiTokens.delete(args[0]);
        else if (sql.includes('UPDATE api_tokens')) {
          const t = [...apiTokens.values()].find(x => x.token_hash === args[1]);
          if (t) t.last_used_at = args[0]; }
        else if (sql.startsWith('UPDATE states')) {
          const cur = states.get(args[2]);
          if (!cur || cur.updated_at !== args[3]) return { meta: { changes: 0 } };
          states.set(args[2], { json: args[0], updated_at: args[1] });
          return { meta: { changes: 1 } }; }
        else if (sql.includes('INSERT INTO states'))
          states.set(args[0], { json: args[1], updated_at: args[2] });
        else if (sql.includes('INSERT INTO auth_attempts'))
          attempts.set(args[0], { count: (attempts.get(args[0])?.count || 0) + 1,
                                  window_start: args[1] });
        else if (sql.includes('DELETE FROM auth_attempts')) attempts.delete(args[0]);
        return { meta: {} }; } };
    return stmt; } };
  const worker = (await import('../worker/worker.js')).default;
  const env = { DB, ASSETS: { fetch: async () => new Response('app') } };
  const req = (path, opts = {}) =>
    worker.fetch(new Request('https://calendari.example' + path, opts), env);
  const noDb = await worker.fetch(new Request('https://x.example/api/me'),
    { ASSETS: env.ASSETS });
  check('worker: no D1 binding -> 501 (app stays local-only)', noDb.status === 501);
  check('worker: /api/me logged out -> 401 (login UI appears)',
    (await req('/api/me')).status === 401);
  const signup = await req('/api/signup', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'Alex@Example.com', password: 'secret123' }) });
  const cookie = (signup.headers.get('Set-Cookie') || '').split(';')[0];
  check('worker: signup 201 + HttpOnly session cookie',
    signup.status === 201 && /lc_session=[0-9a-f]{64}/.test(cookie) &&
    /HttpOnly/.test(signup.headers.get('Set-Cookie')));
  const put = await req('/api/state', { method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ state: syncState }) });
  const got = await (await req('/api/state', { headers: { Cookie: cookie } })).json();
  check('worker: PUT then GET state roundtrip (other browser sees it)',
    put.status === 200 && got.state.events[0].id === 'e1' && !!got.updated_at);
  check('worker: synced state includes ALL settings verbatim',
    JSON.stringify(got.state.settings) === JSON.stringify(syncState.settings) &&
    got.state.theme === 'dark' &&
    JSON.stringify(got.state.libraries) === JSON.stringify(syncState.libraries) &&
    JSON.stringify(got.state.categories) === JSON.stringify(syncState.categories));
  const badLogin = await req('/api/login', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alex@example.com', password: 'wrong-pass' }) });
  const login = await req('/api/login', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alex@example.com', password: 'secret123' }) });
  check('worker: wrong password 401, right password logs in',
    badLogin.status === 401 && login.status === 200);
  // Public site: even with legacy SITE_* secrets present there is no
  // site-wide password; data stays behind the account session.
  const legacy = { ...env, SITE_USER: 'alex', SITE_PASSWORD: 'pw' };
  const publicApp = await worker.fetch(
    new Request('https://calendari.example/'), legacy);
  const meAnon = await worker.fetch(
    new Request('https://calendari.example/api/me'), legacy);
  const stateAnon = await worker.fetch(
    new Request('https://calendari.example/api/state'), legacy);
  const meSession = await worker.fetch(new Request('https://calendari.example/api/me',
    { headers: { Cookie: cookie } }), legacy);
  check('worker: site public without password, /api/ needs account session',
    publicApp.status === 200 && meAnon.status === 401 &&
    stateAnon.status === 401 && meSession.status === 200);
  /* Personal API token for Dustin/agent. */
  const tokStatusAnon = await req('/api/token');
  const tokStatus0 = await (await req('/api/token',
    { headers: { Cookie: cookie } })).json();
  check('worker token: status needs session, none at first',
    tokStatusAnon.status === 401 && tokStatus0.exists === false);
  const gen = await req('/api/token', { method: 'POST',
    headers: { Cookie: cookie } });
  const { token } = await gen.json();
  const tokStatus1 = await (await req('/api/token',
    { headers: { Cookie: cookie } })).json();
  check('worker token: generate shows lc_pat_ once, status hides it',
    gen.status === 201 && /^lc_pat_[0-9a-f]{64}$/.test(token) &&
    tokStatus1.exists === true && !('token' in tokStatus1) &&
    [...apiTokens.values()][0].token_hash !== token);
  const agent = (path, opts = {}) => req(path, { ...opts,
    headers: { 'Content-Type': 'application/json',
               Authorization: 'Bearer ' + token, ...(opts.headers || {}) } });
  check('worker agent: no/bad/session-only auth -> 401',
    (await req('/api/agent/state')).status === 401 &&
    (await req('/api/agent/state', { headers: {
      Authorization: 'Bearer lc_pat_' + '0'.repeat(64) } })).status === 401 &&
    (await req('/api/agent/state', { headers: { Cookie: cookie } })).status === 401);
  const agentState = await (await agent('/api/agent/state')).json();
  check('worker agent: GET state with token',
    agentState.state.events[0].id === 'e1' && !!agentState.updated_at);
  const added = await agent('/api/agent/events', { method: 'POST',
    body: JSON.stringify({ title: 'Dentista', start: '2027-01-05',
      time: '10:30', stage: 'quedades núria', people: ['Núria Puig'],
      location: 'Casa', description: 'revisió' }) });
  const addedBody = await added.json();
  check('worker agent: POST event defaults + stage/people/location normalized',
    added.status === 201 && addedBody.event.category === 'Quedades Núria' &&
    addedBody.event.status === null && addedBody.event.priority === 'low' &&
    addedBody.event.people === 'Núria Puig' &&
    addedBody.event.locations.join() === 'Casa' &&
    addedBody.event.end === '2027-01-05');
  const minimal = await agent('/api/agent/events', { method: 'POST',
    body: JSON.stringify({ event: { title: 'Gimnàs setmanal',
      start: '2027-01-04', repeat: 'weekly' } }) });
  check('worker agent: minimal event defaults to first stage',
    minimal.status === 201 &&
    (await minimal.json()).event.category === 'Uni');
  await agent('/api/agent/events', { method: 'POST',
    body: JSON.stringify({ title: 'Ja fet', start: '2027-01-02',
      status: 'done' }) });
  const invalid = await Promise.all([
    { start: '2027-01-05' },
    { title: 'X', start: '2027-02-30' },
    { title: 'X', start: '2027-01-05', end: '2027-01-04' },
    { title: 'X', start: '2027-01-05', time: '25:00' },
    { title: 'X', start: '2027-01-05', status: 'later' },
    { title: 'X', start: '2027-01-05', stage: 'Nope' },
  ].map(body => agent('/api/agent/events',
    { method: 'POST', body: JSON.stringify(body) })));
  check('worker agent: invalid events rejected 400',
    invalid.every(r => r.status === 400));
  const upcoming = await (await agent(
    '/api/agent/upcoming?from=2027-01-01&days=7')).json();
  check('worker agent: upcoming sorted, done excluded, days_left set',
    upcoming.from === '2027-01-01' && upcoming.to === '2027-01-07' &&
    upcoming.events.map(e => e.title).join('|') ===
      'Entrega|Gimnàs setmanal|Dentista' &&
    upcoming.events[0].days_left === 2);
  const upcomingDone = await (await agent(
    '/api/agent/upcoming?from=2027-01-01&days=21&include_done=1')).json();
  check('worker agent: upcoming expands weekly + include_done',
    upcomingDone.events.filter(e => e.title === 'Gimnàs setmanal').length === 3 &&
    upcomingDone.events.some(e => e.title === 'Ja fet'));
  const stateAfter = await (await req('/api/state',
    { headers: { Cookie: cookie } })).json();
  check('worker agent: appended events visible to the app session',
    stateAfter.state.events.some(e => e.title === 'Dentista') &&
    stateAfter.updated_at !== got.updated_at);
  const stages0 = await (await agent('/api/agent/stages')).json();
  check('worker agent: GET stages lists existing',
    stages0.stages.map(c => c.name).join('|') === 'Uni|Quedades Núria');
  const cinema = await agent('/api/agent/stages', { method: 'POST',
    body: JSON.stringify({ name: 'Cinema', kind: 'other', icon: 'film' }) });
  const cinemaBody = await cinema.json();
  const cinemaAgain = await agent('/api/agent/stages', { method: 'POST',
    body: JSON.stringify({ name: 'cinema', kind: 'task' }) });
  check('worker agent: POST stage creates once, folded re-post is no-op',
    cinema.status === 201 && cinemaBody.created === true &&
    cinemaBody.stage.icon === 'film' && /^#[0-9a-f]{6}$/.test(cinemaBody.stage.color) &&
    cinemaAgain.status === 200 &&
    (await cinemaAgain.json()).created === false);
  const badStages = await Promise.all([
    {}, { name: 'X', kind: 'nope' }, { name: 'X', color: 'red' },
    { name: 'X', icon: 'nope' },
  ].map(body => agent('/api/agent/stages',
    { method: 'POST', body: JSON.stringify(body) })));
  check('worker agent: invalid stages rejected 400',
    badStages.every(r => r.status === 400));
  const patched = await agent('/api/agent/events/' + addedBody.event.id,
    { method: 'PATCH', body: JSON.stringify({ stage: 'cinema',
      title: 'Dentista nou', status: 'doing', time: '11:00' }) });
  const patchedBody = await patched.json();
  check('worker agent: PATCH moves stage + fields, keeps id/people',
    patched.status === 200 && patchedBody.event.id === addedBody.event.id &&
    patchedBody.event.category === 'Cinema' &&
    patchedBody.event.title === 'Dentista nou' &&
    patchedBody.event.status === 'doing' && patchedBody.event.time === '11:00' &&
    patchedBody.event.people === 'Núria Puig' &&
    patchedBody.event.start === '2027-01-05');
  const sometimeEv = await (await agent('/api/agent/events',
    { method: 'POST', body: JSON.stringify({ title: 'Mirar Raygun',
      sometime: '2027-01', stage: 'Uni' }) })).json();
  const movedSometime = await (await agent(
    '/api/agent/events/' + sometimeEv.event.id, { method: 'PATCH',
      body: JSON.stringify({ category: 'Cinema' }) })).json();
  check('worker agent: PATCH sometime event stage only (Raygun case)',
    movedSometime.event.category === 'Cinema' &&
    movedSometime.event.sometime === '2027-01' &&
    movedSometime.event.start === '');
  const dated = await (await agent(
    '/api/agent/events/' + sometimeEv.event.id, { method: 'PATCH',
      body: JSON.stringify({ start: '2027-01-20' }) })).json();
  check('worker agent: PATCH start clears sometime',
    dated.event.start === '2027-01-20' && dated.event.end === '2027-01-20' &&
    dated.event.sometime === '');
  const badPatch = await Promise.all([
    agent('/api/agent/events/nope', { method: 'PATCH',
      body: JSON.stringify({ title: 'X' }) }),
    agent('/api/agent/events/' + addedBody.event.id, { method: 'PATCH',
      body: JSON.stringify({ stage: 'Nope' }) }),
    agent('/api/agent/events/' + addedBody.event.id, { method: 'PATCH',
      body: JSON.stringify({ end: '2020-01-01' }) }),
  ]);
  check('worker agent: PATCH unknown id 404, invalid 400',
    badPatch[0].status === 404 && badPatch[1].status === 400 &&
    badPatch[2].status === 400);
  const deleted = await agent('/api/agent/events/' + sometimeEv.event.id,
    { method: 'DELETE' });
  const deletedAgain = await agent(
    '/api/agent/events/' + sometimeEv.event.id, { method: 'DELETE' });
  const stateFinal = await (await agent('/api/agent/state')).json();
  check('worker agent: DELETE removes once, second 404, stage persists',
    deleted.status === 200 && (await deleted.json()).deleted === sometimeEv.event.id &&
    deletedAgain.status === 404 &&
    !stateFinal.state.events.some(e => e.id === sometimeEv.event.id) &&
    stateFinal.state.categories.some(c => c.name === 'Cinema') &&
    stateFinal.state.events.find(e => e.id === addedBody.event.id)
      .category === 'Cinema');
  const regen = await (await req('/api/token', { method: 'POST',
    headers: { Cookie: cookie } })).json();
  check('worker token: regenerate revokes the old token',
    regen.token !== token &&
    (await agent('/api/agent/state')).status === 401 &&
    (await req('/api/agent/state', { headers: {
      Authorization: 'Bearer ' + regen.token } })).status === 200);
  await req('/api/token', { method: 'DELETE', headers: { Cookie: cookie } });
  check('worker token: revoke kills access, status empty',
    (await req('/api/agent/state', { headers: {
      Authorization: 'Bearer ' + regen.token } })).status === 401 &&
    (await (await req('/api/token',
      { headers: { Cookie: cookie } })).json()).exists === false);
}

check('sync client: probes /api/me, 15s pull, focus refresh',
  /api\('\/api\/me'\)/.test(readFileSync(new URL('../src/lib/sync.js', import.meta.url), 'utf8')) &&
  /setInterval\(refresh, 15000\)/.test(readFileSync(new URL('../src/lib/sync.js', import.meta.url), 'utf8')));


{
  const wh = loadApp(syncState); await tick();
  const dh = wh.document;
  check('hidden stages load from synced settings (badge + persisted)',
    dh.querySelector('.stage-menu-btn .hidden-count')?.textContent === '1' &&
    state(wh).settings.hiddenStages.join() === 'Quedades Núria');
  dh.querySelector('.stage-menu-btn').click(); await tick();
  const uniItem = [...dh.querySelectorAll('.stage-menu-item')]
    .find(b => b.textContent.includes('Uni'));
  uniItem.click(); await tick();
  check('eye toggle writes settings.hiddenStages (persisted + synced)',
    state(wh).settings.hiddenStages.includes('Uni') &&
    state(wh).settings.hiddenStages.length === 2);
}
/* Account login visibility + first-sync directions, end to end in the
   bundle with a mocked /api: logged out (401) must show a prominent
   banner + header button; signup uploads the existing local calendar;
   login downloads the remote calendar over this browser's local one. */
{
  const jsonRes = (status, body) => Promise.resolve({
    status, ok: status >= 200 && status < 300, json: async () => body });
  const seed = title => ({ settings: { onboarded: true, lang: 'en' },
    events: [{ id: 'x1', title, start: '2027-01-03', end: '2027-01-03',
      category: 'Uni', status: 'doing', priority: 'high' }] });
  const fillAuth = async (win, email, password) => {
    const doc = win.document;
    const em = doc.querySelector('.auth-sheet input[type="email"]');
    const pw = doc.querySelector('.auth-sheet input[type="password"]');
    em.value = email; em.dispatchEvent(new win.Event('input', { bubbles: true }));
    pw.value = password; pw.dispatchEvent(new win.Event('input', { bubbles: true }));
    await tick();
    doc.querySelector('.auth-sheet button[type="submit"]').click();
    await tick(); await tick();
  };

  // Signup on the browser that already has the calendar -> uploads it.
  let uploaded = null;
  const wUp = loadApp(seed('Local calendar'), undefined, (path, opts = {}) => {
    if (path === '/api/me') return jsonRes(401, { user: null });
    if (path === '/api/signup') return jsonRes(201, { email: 'alex@example.com' });
    if (path === '/api/state' && opts.method === 'PUT') {
      uploaded = JSON.parse(opts.body).state;
      return jsonRes(200, { updated_at: '2026-12-27T20:00:00Z' });
    }
    if (path === '/api/state') return jsonRes(200, { state: null, updated_at: null });
    return jsonRes(404, {});
  });
  await tick(); await tick();
  const dUp = wUp.document;
  check('logged out + API available: sync banner + header Log in are prominent',
    !!dUp.querySelector('[data-sync-banner]') &&
    /Log in to sync across browsers/.test(dUp.querySelector('[data-sync-banner]').textContent) &&
    !!dUp.querySelector('header [data-login]') &&
    !!dUp.querySelector('[data-sync-login]'));
  dUp.querySelector('[data-sync-login]').click(); await tick();
  check('banner button opens the account login modal',
    !!dUp.querySelector('.auth-sheet input[type="email"]'));
  [...dUp.querySelectorAll('.auth-sheet button')]
    .find(b => /Create account/.test(b.textContent)).click(); await tick();
  await fillAuth(wUp, 'alex@example.com', 'secret123');
  check('signup uploads existing local state immediately, banner gone',
    uploaded?.events?.some(e => e.title === 'Local calendar') &&
    !dUp.querySelector('[data-sync-banner]'));
  check('sync indicator left in brand cluster, Saved state, not in actions',
    !!dUp.querySelector('header .brand-cluster .sync-status.sync-saved[data-sync-status="saved"]') &&
    !dUp.querySelector('header .action-group .sync-status') &&
    dUp.querySelector('header').firstElementChild.classList.contains('brand-cluster') &&
    /Saved/.test(dUp.querySelector('.sync-status .sync-label').textContent));

  // Login in a fresh/incognito browser -> downloads the remote calendar.
  const remote = seed('Remote calendar');
  const wDown = loadApp(seed('Incognito local'), undefined, (path, opts = {}) => {
    if (path === '/api/me') return jsonRes(401, { user: null });
    if (path === '/api/login') return jsonRes(200, { email: 'alex@example.com' });
    if (path === '/api/state' && !opts.method)
      return jsonRes(200, { state: remote, updated_at: '2026-12-27T20:05:00Z' });
    if (path === '/api/token' && !opts.method)
      return jsonRes(200, { exists: false, created_at: null, last_used_at: null });
    if (path === '/api/token' && opts.method === 'POST')
      return jsonRes(201, { token: 'lc_pat_' + 'a'.repeat(64),
        created_at: '2026-12-27T22:00:00Z' });
    if (path === '/api/token' && opts.method === 'DELETE')
      return jsonRes(200, { ok: true, exists: false });
    return jsonRes(404, {});
  });
  await tick(); await tick();
  const dDown = wDown.document;
  check('incognito: banner explains account protects the calendar',
    /protected by your account/.test(
      dDown.querySelector('[data-sync-banner]')?.textContent || ''));
  dDown.querySelector('[data-sync-login]').click(); await tick();
  await fillAuth(wDown, 'alex@example.com', 'secret123');
  check('login downloads remote state over local, banner gone',
    state(wDown).events.some(e => e.title === 'Remote calendar') &&
    !state(wDown).events.some(e => e.title === 'Incognito local') &&
    !dDown.querySelector('[data-sync-banner]'));
  [...dDown.querySelectorAll('header button')]
    .find(b => b.textContent.trim() === 'Settings').click();
  await tick(); await tick();
  check('settings: agent token section with generate when logged in',
    !!dDown.querySelector('[data-generate-token]') &&
    /Dustin \/ agent API token/.test(dDown.querySelector('.sheet').textContent));
  dDown.querySelector('[data-generate-token]').click();
  await tick(); await tick();
  check('settings: token shown once with copy + revoke',
    dDown.querySelector('[data-agent-token]')?.value ===
      'lc_pat_' + 'a'.repeat(64) &&
    !!dDown.querySelector('[data-copy-token]') &&
    !!dDown.querySelector('[data-revoke-token]'));
  dDown.querySelector('[data-revoke-token]').click();
  await tick(); await tick();
  check('settings: revoke hides token again',
    !dDown.querySelector('[data-agent-token]') &&
    !dDown.querySelector('[data-revoke-token]'));
}

/* Crowded month: labels must never overlap. Unit-pack 40 long-titled
   events into one week and verify reserved intervals per lane are
   disjoint, secondary info is hidden first, titles abbreviated and
   font shrunk; then the same through the real UI. */
{
  check('abbreviateTitle: initials when tight, words when room',
    store.abbreviateTitle('VFX III Flips render final', 6) === 'VIFRF…' &&
    store.abbreviateTitle('Showreel checkpoint delivery', 14) === 'Showreel…' &&
    store.abbreviateTitle('Short', 10) === 'Short');
  const items = Array.from({ length: 40 }, (_, i) => ({
    x: (i % 7) + 0.5, xEnd: (i % 7) + 0.5, multi: false,
    title: `Very long event title number ${i} with extra words`,
    secondary: '3 days left · 23:59 · Núria Puig', iconCount: 3 }));
  const { laid, lanes, tier } = store.layoutLabels(items, 31);
  let overlap = false;
  for (let l = 0; l < lanes; l++) {
    const row = laid.filter(x => x.lane === l)
      .sort((a, b) => a.occStart - b.occStart);
    for (let i = 1; i < row.length; i++)
      if (row[i].occStart < row[i - 1].occEnd + 0.12 - 1e-9) overlap = true;
  }
  check('crowded month: no label overlap in any lane', !overlap && lanes > 1);
  check('crowded month: secondary hidden, titles abbreviated, font shrunk',
    tier >= 2 && laid.every(x => !x.showSecondary && x.fontScale < 1 &&
      x.labelText.length <= 18 && !/days left|23:59/.test(x.labelText)));
  const calm = store.layoutLabels([{ x: 2.5, xEnd: 2.5, multi: false,
    title: 'Dentist', secondary: '2 days left', iconCount: 1 }], 31);
  check('calm month: full label + secondary kept',
    calm.tier === 0 && calm.laid[0].labelText === 'Dentist · 2 days left' &&
    calm.laid[0].fontScale === 1);
  const late = store.layoutLabels([{ x: 29.5, xEnd: 29.5, multi: false,
    title: 'A very long late month event title here', secondary: '', iconCount: 1 }], 31);
  check('late-month label flips left inside the month',
    late.laid[0].flip && late.laid[0].occStart >= 0 && late.laid[0].occEnd <= 31);

  const crowded = { settings: { onboarded: true, lang: 'en',
      display: { name: true, daysLeft: true, icon: true, time: true, people: true } },
    events: Array.from({ length: 30 }, (_, i) => ({
      id: 'crowd' + i, title: `Extremely long crowded event title ${i} for testing`,
      start: store.addDays(todayIso, i % 7), end: store.addDays(todayIso, i % 7),
      time: '23:59', category: 'Uni', status: 'doing', people: 'Núria Puig',
      location: 'Gran Via de les Corts Catalanes 1122, Barcelona' })) };
  const wCrowd = loadApp(crowded); await tick(); await tick();
  const lines = [...wCrowd.document.querySelectorAll('.current-month .ev-line')];
  check('crowded UI month: tiered labels, no secondary, abbreviated',
    lines.length >= 20 && lines.every(el => +el.dataset.tier >= 1) &&
    lines.every(el => !/days left|23:59|Núria/.test(
      el.querySelector('.ev-label-text').textContent)) &&
    lines.every(el => el.querySelector('.ev-label-text').textContent.length <= 30));
  const cssCrowd = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
  check('label width/font driven by reserved interval CSS',
    /\.ev-label\{max-width:calc\(var\(--label-units,8\) \* 100cqw \/ var\(--total-units,31\)\)/.test(cssCrowd) &&
    /var\(--label-font,1\)/.test(cssCrowd));
  check('sync indicator left + fixed width: state text never shifts header',
    /\.brand-cluster\{display:inline-flex;align-items:center;[^}]*margin-right:auto/.test(cssCrowd) &&
    /\.brand-cluster \.sync-status\{display:inline-flex;align-items:center;justify-content:center;[^}]*width:112px;flex:0 0 112px;[^}]*overflow:hidden/.test(cssCrowd) &&
    /\.brand-cluster \.sync-label\{min-width:0;overflow:hidden;[^}]*text-overflow:ellipsis/.test(cssCrowd) &&
    !/\.action-group \.sync-status/.test(cssCrowd) &&
    /sync-saving \.sync-dot\{background:#e9b949/.test(cssCrowd) &&
    /sync-error\{border-color:#e0655a/.test(cssCrowd));
  check('board person+location chips shrink proportionally (flex 1 1 0)',
    /\.board-meta-row \.person-chip\{flex:1 1 0;min-width:0\}/.test(cssCrowd) &&
    !!wCrowd.document.querySelector('.board-meta-row .person-chip') &&
    !!wCrowd.document.querySelector('.board-meta-row .location-chip'));
}

  /* Mobile vertical UI: boards top / calendar bottom split, bottom nav,
     Focus as bottom sheet fitting 390px (Alex Android screenshot). */
  const cssMob = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
  const mob = cssMob.slice(cssMob.indexOf('Mobile vertical UI'));
  const wMob = loadApp({ settings: { onboarded: true, lang: 'en' }, events: [] }); await tick();
  check('mobile: split layout boards 44% top, calendar fills below',
    /\.layout\{flex-direction:column;height:calc\(100dvh - var\(--header-h,58px\) - var\(--mobile-nav-h\)\)/.test(mob) &&
    /#boards-sidebar\{position:static;transform:none;[^}]*width:100%;flex:0 0 44%/.test(mob) &&
    /\.cal-wrap\{flex:1 1 0;min-height:0;width:100%\}/.test(mob) &&
    /\.layout\.mobile-boards \.cal-wrap\{display:none\}/.test(mob) &&
    /\.layout\.mobile-calendar #boards-sidebar\{display:none\}/.test(mob));
  check('mobile: bottom nav 5 tabs, desktop hidden',
    /\.mobile-nav\{display:none\}/.test(cssMob) &&
    /\.mobile-nav\{display:grid;grid-template-columns:repeat\(5,1fr\);position:fixed;left:0;right:0;bottom:0/.test(mob) &&
    !!wMob.document.querySelector('.mobile-nav [data-mobile-view="boards"]') &&
    !!wMob.document.querySelector('.mobile-nav [data-mobile-view="split"]') &&
    !!wMob.document.querySelector('.mobile-nav [data-mobile-view="calendar"]'));
  check('mobile: focus panel is a viewport-width bottom sheet',
    /header \.menu\.pomodoro\{position:fixed;left:var\(--space-2\);right:var\(--space-2\);/.test(mob) &&
    /width:auto;min-width:0;max-width:none;max-height:calc\(100dvh - var\(--mobile-nav-h\)/.test(mob));
  check('mobile: menus, pickers and modals fit viewport width',
    /header \.menu\{position:static;width:100%;min-width:0;max-width:100%/.test(mob) &&
    /\.picker-pop,\.suggest-pop,\.pv-pop\{position:fixed;left:var\(--space-2\)!important;right:var\(--space-2\);/.test(mob) &&
    /#eventForm,\.sheet,\.detail,\.auth-sheet,\.onboarding\{width:100%;max-width:100%;/.test(mob));

  /* Mobile: linear calendar (week view reverted, illegible) +
     full-screen Focus via portal + keyboard-safe login */
  const wMob2 = loadApp({ settings: { onboarded: true, lang: 'en' }, events: [] });
  await tick(); await tick();
  check('mobile: linear year calendar, no week view',
    !!wMob2.document.querySelector('#calendar .month-row') &&
    !wMob2.document.querySelector('.week-cal') &&
    !/\.week-cal|#calendar,\.cal-wrap \.hint\{display:none\}/.test(mob));
  Object.defineProperty(wMob2, 'innerWidth', { value: 390, configurable: true });
  wMob2.document.querySelector('[data-mobile-focus]').click(); await tick();
  const pomoDlg = wMob2.document.querySelector('body > .menu.pomodoro.pomodoro-portal');
  check('mobile: bottom-nav Focus opens full-screen sheet portaled to body',
    !!pomoDlg && !!pomoDlg.querySelector('[data-pomo="close"]') &&
    /body>\.menu\.pomodoro\.pomodoro-portal\{position:fixed;inset:0;[^}]*z-index:600;pointer-events:auto;[^}]*height:100dvh/.test(mob) &&
    /\.pomodoro \.pomo-time\{font-size:clamp\(72px,22vw,104px\)/.test(mob));
  pomoDlg.querySelector('[data-pomo="close"]').click(); await tick();
  check('mobile: Focus close returns to calendar',
    !wMob2.document.querySelector('.menu.pomodoro'));
  const modalsSrc = readFileSync(new URL('../src/components/Modals.svelte', import.meta.url), 'utf8');
  check('mobile: login sized to visualViewport, inputs scroll into view',
    /visualViewport/.test(modalsSrc) && /auth-overlay/.test(modalsSrc) &&
    /scrollIntoView/.test(modalsSrc) &&
    /\.auth-sheet input\{min-height:52px;font-size:16px\}/.test(mob));

console.log(`\nALL ${passed} CHECKS PASSED`);
process.exit(0);
