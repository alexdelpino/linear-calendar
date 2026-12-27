"use strict";
/* Calendari lineal — zero dependències. Les dades viuen al navegador
   (localStorage) i s'importen/exporten en JSON o Markdown (Obsidian).
   Cap dada personal al codi: exemples genèrics només. */
const LS_KEY = "linear-calendar-v2";
const LS_OLD = "linear-calendar-v1";
const MONTHS = ["Gen","Feb","Mar","Abr","Mai","Jun","Jul","Ago","Set","Oct","Nov","Des"];
const MONTHS_FULL = ["gener","febrer","març","abril","maig","juny","juliol","agost","setembre","octubre","novembre","desembre"];

/* --- icones SVG (sense emoji) --- */
const ICONS = {
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  book:'<path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2Zm0 0a2 2 0 0 0 2 2h13"/>',
  heart:'<path d="M12 20.5C7 16.5 3.5 13.3 3.5 9.6A4.6 4.6 0 0 1 12 6a4.6 4.6 0 0 1 8.5 3.6c0 3.7-3.5 6.9-8.5 10.9Z"/>',
  briefcase:'<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V6a3 3 0 0 1 3-3v0a3 3 0 0 1 3 3v2M3 13h18"/>',
  star:'<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9Z"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.5 3.5 0 0 1 0 6.6M17.5 14.2A6.5 6.5 0 0 1 21.5 20"/>',
  plane:'<path d="M10.5 13.5 3 11l1.5-1.5L11 11l3.5-6.5c.6-1 2.5-1 2.5.5L15.5 11l4 1.5-1 2-4.5-1-2 4.5-2 .5.5-2.5Z"/>',
  gift:'<rect x="3.5" y="8" width="17" height="4"/><path d="M5.5 12v8.5h13V12M12 8v12.5M12 8s-4.5.3-4.5-2.2C7.5 3.4 12 4 12 8Zm0 0s4.5.3 4.5-2.2C16.5 3.4 12 4 12 8Z"/>',
  dumbbell:'<path d="M7 8v8M17 8v8M3.5 10v4M20.5 10v4M7 12h10"/>',
  music:'<path d="M9 18V6l10-2v11"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/>',
  film:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/>',
  check:'<circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5.5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  flag:'<path d="M5 21V4m0 1h12l-2.5 3.5L17 12H5"/>',
  home:'<path d="m4 11 8-7 8 7M6.5 9.5V20h11V9.5"/>',
  euro:'<path d="M17.5 6.5A7 7 0 1 0 17.5 17.5M4 10.5h8M4 14h7"/>',
  pin:'<path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11Z"/><circle cx="12" cy="10" r="2.6"/>',
  note:'<path d="M5 4h14v16H5zM9 8h6M9 12h6M9 16h4"/>',
  spark:'<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>',
};
const icon = (name, cls="ic") =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.star}</svg>`;
const STATUS = {
  todo:  { label:"Per fer", ic:"clock" },
  doing: { label:"Fent",    ic:"spark" },
  done:  { label:"Fet",     ic:"check" },
};

const DEFAULT_CATEGORIES = [
  { name:"Uni",      color:"#3d6db5", icon:"book",      kind:"task" },
  { name:"Feina",    color:"#e07a5f", icon:"briefcase", kind:"task" },
  { name:"Quedades", color:"#43a06a", icon:"users",     kind:"social" },
  { name:"Personal", color:"#8e6cc8", icon:"star",      kind:"other" },
];
/* Exemples genèrics (cap dada personal). S'esborren amb un clic. */
function seedEvents(){
  const t = new Date();
  const at = n => { const d = new Date(t); d.setDate(d.getDate()+n);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
  return [
    { id:uid(), title:"Exemple: entrega", start:at(6), end:at(6), time:"23:59", category:"Uni", status:"todo", repeat:"", sometime:"", people:"", location:"", description:"Exemple genèric: esborra'l o edita'l." },
    { id:uid(), title:"Exemple: quedada", start:at(3), end:at(3), time:"18:00", category:"Quedades", status:"todo", repeat:"", sometime:"", people:"Amics", location:"Plaça Major", description:"Exemple genèric de quedada." },
  ];
}

let state = load();
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({length:9}, (_,i) => THIS_YEAR - 2 + i); /* scroll continu: 2 anys enrere, 6 endavant */
let hiddenCats = new Set();
let editingId = null;

function uid(){ return Math.random().toString(36).slice(2,10) + Date.now().toString(36); }
function normalize(s){
  s.categories = (s.categories || DEFAULT_CATEGORIES).map(c => ({
    name:c.name, color:c.color || "#888888",
    icon: ICONS[c.icon] ? c.icon : "star",
    kind: ["task","social","other"].includes(c.kind) ? c.kind : "other",
  }));
  s.events = (s.events || []).map(e => ({
    id:e.id || uid(), title:e.title || "Event",
    start:e.start || "", end:e.end || e.start || "", time:e.time || "",
    category:e.category || "Personal",
    status: STATUS[e.status] ? e.status : "todo",
    repeat:e.repeat || "", sometime:e.sometime || "",
    people:e.people || "", location:e.location || "", description:e.description || "",
  }));
  s.theme = s.theme || "paper";
  return s;
}
function load(){
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw){ const s = JSON.parse(raw); if (s.events && s.categories) return normalize(s); }
    const old = localStorage.getItem(LS_OLD);
    if (old){
      const s = JSON.parse(old);
      if (s.events && s.categories){
        return normalize(s);
      }
    }
  } catch(e){}
  return normalize({ events: seedEvents(), categories: DEFAULT_CATEGORIES, theme:"paper" });
}
function save(){ localStorage.setItem(LS_KEY, JSON.stringify(state)); }

/* --- dates --- */
const pad = n => String(n).padStart(2,"0");
const iso = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parse = s => { const [y,m,d] = s.split("-").map(Number); return new Date(y, m-1, d); };
const addDays = (s,n) => { const d = parse(s); d.setDate(d.getDate()+n); return iso(d); };
const diffDays = (a,b) => Math.round((parse(b)-parse(a))/86400000);
const daysInMonth = (y,m) => new Date(y, m+1, 0).getDate();
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const catOf = name => state.categories.find(c => c.name === name) || { color:"#888", icon:"star", kind:"other" };

function instances(){
  const out = [], yStart = `${YEARS[0]}-01-01`, yEnd = `${YEARS[YEARS.length-1]}-12-31`;
  for (const ev of state.events){
    if (ev.sometime || hiddenCats.has(ev.category)) continue;
    const len = diffDays(ev.start, ev.end);
    let cur = ev.start, guard = 0;
    while (cur <= yEnd && guard++ < 3000){
      const end = addDays(cur, len);
      if (end >= yStart) out.push({ ...ev, start:cur, end });
      if (ev.repeat === "weekly") cur = addDays(cur, 7);
      else if (ev.repeat === "monthly"){
        const d = parse(cur), day = parse(ev.start).getDate();
        d.setMonth(d.getMonth()+1);
        d.setDate(Math.min(day, daysInMonth(d.getFullYear(), d.getMonth())));
        cur = iso(d);
      } else break;
    }
  }
  return out;
}

/* --- compte enrere --- */
function countdown(ev){
  const now = new Date();
  const target = parse(ev.start);
  if (ev.time){ const [h,m] = ev.time.split(":").map(Number); target.setHours(h, m, 0, 0); }
  else target.setHours(23, 59, 0, 0);
  const ms = target - now;
  const today = iso(now);
  if (ev.status === "done") return { text:"fet", cls:"" };
  if (ms < 0){
    const d = diffDays(ev.start, today);
    return { text: d <= 0 ? "avui" : `fa ${d} ${d===1?"dia":"dies"}`, cls:"urgent" };
  }
  const hours = ms / 3600000;
  if (ev.start === today) return { text: hours < 1 ? "ara mateix" : `queden ${Math.ceil(hours)}h`, cls:"urgent" };
  if (hours < 48) return { text:`queden ${Math.round(hours)}h`, cls:"soon" };
  const d = diffDays(today, ev.start);
  return { text: d === 1 ? "demà" : `queden ${d} dies`, cls: d <= 3 ? "soon" : "" };
}

/* --- render --- */
const cal = document.getElementById("calendar");
const $ = id => document.getElementById(id);
document.querySelectorAll("[data-icon]").forEach(el => el.innerHTML = icon(el.dataset.icon));

function render(){
  document.body.dataset.theme = state.theme || "paper";
  $("themeSel").value = state.theme || "paper";
  renderBoards();
  renderFilters();
  const today = iso(new Date());
  const inst = instances();
  cal.innerHTML = "";
  for (const year of YEARS){
    const section = document.createElement("section");
    section.className = "year-section"; section.id = `year-${year}`;
    const yearInst = inst.filter(e => e.end >= `${year}-01-01` && e.start <= `${year}-12-31`);
    const bar = document.createElement("div");
    bar.className = "year-bar";
    bar.innerHTML = `<span>${year}</span><small>${yearInst.length} events</small>`;
    section.appendChild(bar);
    for (let m = 0; m < 12; m++){
      const row = document.createElement("div"); row.className = "month-row";
      if (year === THIS_YEAR && m === new Date().getMonth()) row.id = "current-month";
      const dim = daysInMonth(year, m);
      row.innerHTML = `<div class="month-label">${MONTHS[m]}<small>${year}</small></div>`;
      const days = document.createElement("div"); days.className = "days";
      days.dataset.month = m; days.dataset.year = year;
      const mStart = `${year}-${pad(m+1)}-01`, mEnd = `${year}-${pad(m+1)}-${pad(dim)}`;
      const monthInst = inst.filter(e => e.start <= mEnd && e.end >= mStart);
      const singles = monthInst.filter(e => e.start === e.end);
      const multis = monthInst.filter(e => e.start !== e.end);
      /* barres multi-dia en carrils a dalt de la fila */
      const segs = multis
        .map(e => ({ e, s:Math.max(1, e.start <= mStart ? 1 : parse(e.start).getDate()),
                        en:Math.min(dim, e.end >= mEnd ? dim : parse(e.end).getDate()) }))
        .sort((a,b) => a.s - b.s || b.en - a.en);
      const laneEnds = [];
      for (const seg of segs){
        let lane = laneEnds.findIndex(end => end < seg.s);
        if (lane < 0){ lane = laneEnds.length; laneEnds.push(seg.en); } else laneEnds[lane] = seg.en;
        seg.lane = lane;
      }
      const lanesH = laneEnds.length * 21;
      for (let d = 1; d <= 31; d++){
        const cell = document.createElement("div"); cell.className = "cell";
        if (d > dim) cell.classList.add("empty");
        else {
          const date = `${year}-${pad(m+1)}-${pad(d)}`;
          cell.dataset.date = date;
          const dow = parse(date).getDay();
          if (dow === 0 || dow === 6) cell.classList.add("weekend");
          if (date === today) cell.classList.add("today");
          cell.innerHTML = `<span class="day-num">${d}</span>`;
          const list = document.createElement("div"); list.className = "ev-list";
          list.style.marginTop = lanesH ? `${lanesH + 2}px` : "0";
          for (const e of singles.filter(v => v.start === date)){
            const c = catOf(e.category);
            const item = document.createElement("div");
            item.className = "ev-item " + e.status; item.dataset.id = e.id;
            item.style.setProperty("--cat", c.color);
            item.title = `${e.title}${e.time ? " · "+e.time : ""} · ${STATUS[e.status].label}`;
            item.innerHTML = `<span class="ev-status" style="color:${c.color}">${icon(e.status==="done" ? "check" : c.icon)}</span><span class="ev-title">${escapeHtml(e.title)}</span>${e.time ? `<span class="ev-time">${e.time}</span>` : ""}`;
            list.appendChild(item);
          }
          cell.appendChild(list);
        }
        days.appendChild(cell);
      }
      for (const seg of segs){
        const c = catOf(seg.e.category);
        const el = document.createElement("div");
        el.className = "bar " + seg.e.status; el.dataset.id = seg.e.id;
        el.style.left = `calc(${(seg.s-1)/31*100}% + 2px)`;
        el.style.width = `calc(${(seg.en-seg.s+1)/31*100}% - 4px)`;
        el.style.top = `${24 + seg.lane*21}px`;
        el.style.background = c.color;
        el.title = `${seg.e.title} · ${seg.e.start} → ${seg.e.end} · ${STATUS[seg.e.status].label}`;
        el.innerHTML = `<span class="handle l"></span>${icon(seg.e.status==="done" ? "check" : c.icon)}<span class="bt">${escapeHtml(seg.e.title)}</span><span class="handle r"></span>`;
        days.appendChild(el);
      }
      row.appendChild(days);
      const col = document.createElement("div"); col.className = "sometime-col";
      const key = `${year}-${pad(m+1)}`;
      for (const e of state.events.filter(v => v.sometime === key && !hiddenCats.has(v.category))){
        const b = document.createElement("button");
        b.className = "st-chip"; b.style.background = catOf(e.category).color;
        b.innerHTML = `${icon(catOf(e.category).icon)}<span>${escapeHtml(e.title)}</span>`;
        b.title = `${e.title} · sometime ${MONTHS_FULL[m]} ${year}`;
        if (e.status === "done") b.style.opacity = ".5";
        b.onclick = () => openDetail(e);
        col.appendChild(b);
      }
      const add = document.createElement("button");
      add.className = "sometime-btn"; add.textContent = "+ Sometime";
      add.onclick = () => openForm(null, { sometime:true, month:key });
      col.appendChild(add);
      row.appendChild(col);
      section.appendChild(row);
    }
    cal.appendChild(section);
  }
}

function upcoming(kind, limit = 6){
  const today = iso(new Date());
  return state.events
    .filter(e => !e.sometime && catOf(e.category).kind === kind && e.end >= today && e.status !== "done")
    .sort((a,b) => (a.start + (a.time||"99")) < (b.start + (b.time||"99")) ? -1 : 1)
    .slice(0, limit);
}
function renderBoard(el, title, ic, kind, emptyText){
  const items = upcoming(kind);
  el.innerHTML = `<h3>${icon(ic)}${title}</h3>` + (items.length
    ? `<ul>${items.map(e => {
        const c = catOf(e.category), cd = countdown(e);
        const when = `${parse(e.start).getDate()} ${MONTHS[parse(e.start).getMonth()]}${e.time ? " · "+e.time : ""}`;
        return `<li data-id="${e.id}"><span class="dot" style="background:${c.color}"></span>
          <span class="st-ic ${e.status}" title="${STATUS[e.status].label}">${icon(STATUS[e.status].ic)}</span>
          <span class="t">${escapeHtml(e.title)}</span>
          <span class="when">${when}</span>
          <span class="count ${cd.cls}">${cd.text}</span></li>`;
      }).join("")}</ul>`
    : `<p class="empty">${emptyText}</p>`);
  el.querySelectorAll("li").forEach(li =>
    li.onclick = () => openDetail(state.events.find(e => e.id === li.dataset.id)));
}
function renderBoards(){
  renderBoard($("taskBoard"), "Properes tasques", "flag", "task", "Cap tasca propera. Crea'n una arrossegant sobre els dies.");
  renderBoard($("socialBoard"), "Properes quedades", "users", "social", "Cap quedada propera. Afegeix-ne una amb categoria de tipus quedades.");
}
function renderFilters(){
  const f = $("filters"); f.innerHTML = "";
  for (const c of state.categories){
    const b = document.createElement("button");
    b.className = "chip" + (hiddenCats.has(c.name) ? " off" : "");
    b.style.background = c.color;
    b.innerHTML = `${icon(c.icon)}${escapeHtml(c.name)}`;
    b.title = hiddenCats.has(c.name) ? "Mostra" : "Amaga";
    b.onclick = () => { hiddenCats.has(c.name) ? hiddenCats.delete(c.name) : hiddenCats.add(c.name); render(); };
    f.appendChild(b);
  }
}

/* --- drag: crear / moure / redimensionar --- */
let drag = null;
function dateAtPoint(x, y){
  const el = document.elementFromPoint ? document.elementFromPoint(x, y) : null;
  const cell = el && el.closest ? el.closest(".cell[data-date]") : null;
  if (cell) return cell.dataset.date;
  const days = el && el.closest ? el.closest(".days") : null;
  if (days){
    const r = days.getBoundingClientRect();
    const m = Number(days.dataset.month), y = Number(days.dataset.year);
    const d = Math.min(daysInMonth(y,m), Math.max(1, Math.floor((x-r.left)/r.width*31)+1));
    return `${y}-${pad(m+1)}-${pad(d)}`;
  }
  return null;
}
cal.addEventListener("pointerdown", e => {
  const bar = e.target.closest(".bar, .ev-item");
  const cell = e.target.closest(".cell[data-date]");
  if (bar){
    const ev = state.events.find(v => v.id === bar.dataset.id);
    if (!ev) return;
    const mode = e.target.classList.contains("l") ? "resize-l"
               : e.target.classList.contains("r") ? "resize-r" : "move";
    drag = { mode, ev, startX:e.clientX, origStart:ev.start, origEnd:ev.end, moved:false, downDate:dateAtPoint(e.clientX, e.clientY) || ev.start };
  } else if (cell){
    drag = { mode:"create", start:cell.dataset.date, end:cell.dataset.date, moved:false, startX:e.clientX };
    highlightSelection();
  } else return;
  e.preventDefault();
});
window.addEventListener("pointermove", e => {
  if (!drag) return;
  const date = dateAtPoint(e.clientX, e.clientY);
  if (drag.mode === "create"){
    if (date){ drag.end = date; drag.moved = true; highlightSelection(); }
  } else if (date && drag.downDate){
    const delta = diffDays(drag.downDate, date);
    if (delta) drag.moved = true;
    if (drag.mode === "move"){ drag.ev.start = addDays(drag.origStart, delta); drag.ev.end = addDays(drag.origEnd, delta); }
    if (drag.mode === "resize-l"){ const s = addDays(drag.origStart, delta); drag.ev.start = s <= drag.ev.end ? s : drag.ev.end; }
    if (drag.mode === "resize-r"){ const en = addDays(drag.origEnd, delta); drag.ev.end = en >= drag.ev.start ? en : drag.ev.start; }
    render();
  }
});
window.addEventListener("pointerup", () => {
  if (!drag) return;
  const d = drag; drag = null;
  clearSelection();
  if (d.mode === "create"){
    const [s, en] = d.start <= d.end ? [d.start, d.end] : [d.end, d.start];
    openForm(null, { start:s, end:en });
  } else if (d.moved){ save(); render(); }
  else openDetail(d.ev);
});
function highlightSelection(){
  clearSelection();
  if (!drag || drag.mode !== "create") return;
  const [s, en] = drag.start <= drag.end ? [drag.start, drag.end] : [drag.end, drag.start];
  document.querySelectorAll(".cell[data-date]").forEach(c => {
    if (c.dataset.date >= s && c.dataset.date <= en) c.classList.add("selecting");
  });
}
function clearSelection(){ document.querySelectorAll(".cell.selecting").forEach(c => c.classList.remove("selecting")); }

/* --- formulari d'event --- */
const modal = $("modal");
function openForm(ev, preset = {}){
  editingId = ev ? ev.id : null;
  $("formTitle").textContent = ev ? "Edita event" : "Nou event";
  $("fTitle").value = ev ? ev.title : "";
  const sometime = ev ? !!ev.sometime : !!preset.sometime;
  $("fSometime").checked = sometime;
  $("fStart").value = ev && !sometime ? ev.start : (preset.start || iso(new Date()));
  $("fEnd").value = ev && !sometime ? ev.end : (preset.end || preset.start || iso(new Date()));
  $("fTime").value = ev ? (ev.time || "") : "";
  $("fMonth").value = ev && sometime ? ev.sometime : (preset.month || `${THIS_YEAR}-${pad(new Date().getMonth()+1)}`);
  $("fPeople").value = ev ? (ev.people || "") : "";
  $("fLocation").value = ev ? (ev.location || "") : "";
  $("fDescription").value = ev ? (ev.description || "") : "";
  $("fRepeat").value = ev ? (ev.repeat || "") : "";
  $("fStatus").value = ev ? ev.status : "todo";
  const sel = $("fCategory"); sel.innerHTML = "";
  for (const c of state.categories){
    const o = document.createElement("option"); o.value = o.textContent = c.name; sel.appendChild(o);
  }
  sel.value = ev ? ev.category : state.categories[0].name;
  $("deleteBtn").classList.toggle("hidden", !ev);
  toggleSometime();
  modal.classList.remove("hidden");
  $("fTitle").focus();
}
function toggleSometime(){
  const st = $("fSometime").checked;
  $("dateFields").classList.toggle("hidden", st);
  $("monthField").classList.toggle("hidden", !st);
}
$("fSometime").onchange = toggleSometime;
$("cancelBtn").onclick = () => modal.classList.add("hidden");
modal.addEventListener("pointerdown", e => { if (e.target === modal) modal.classList.add("hidden"); });
$("deleteBtn").onclick = () => {
  state.events = state.events.filter(e => e.id !== editingId);
  save(); modal.classList.add("hidden"); render();
};
$("eventForm").onsubmit = e => {
  e.preventDefault();
  const sometime = $("fSometime").checked;
  let start = $("fStart").value, end = $("fEnd").value;
  if (end < start) [start, end] = [end, start];
  const data = { title:$("fTitle").value.trim(), category:$("fCategory").value,
    status:$("fStatus").value, time: sometime ? "" : $("fTime").value,
    start: sometime ? "" : start, end: sometime ? "" : end,
    sometime: sometime ? $("fMonth").value : "",
    repeat: sometime ? "" : $("fRepeat").value,
    people:$("fPeople").value.trim(), location:$("fLocation").value.trim(),
    description:$("fDescription").value.trim() };
  if (editingId) Object.assign(state.events.find(v => v.id === editingId), data);
  else state.events.push({ id:uid(), ...data });
  save(); modal.classList.add("hidden"); render();
};


/* --- panell de detall --- */
const detailModal = $("detailModal");
let detailId = null;
function fmtDate(isoDate){
  const d = parse(isoDate);
  return `${d.getDate()} ${MONTHS_FULL[d.getMonth()]} ${d.getFullYear()}`;
}
function openDetail(ev){
  if (!ev) return;
  detailId = ev.id;
  const c = catOf(ev.category);
  $("dIcon").innerHTML = icon(c.icon);
  $("dIcon").style.background = c.color;
  $("dTitle").textContent = ev.title;
  $("dMeta").innerHTML =
    `<span class="chip mini" style="background:${c.color}">${icon(c.icon)}${escapeHtml(ev.category)}</span>` +
    `<span class="st-ic ${ev.status}">${icon(STATUS[ev.status].ic)}</span> ${STATUS[ev.status].label}` +
    (ev.repeat ? ` · es repeteix ${ev.repeat==="weekly" ? "cada setmana" : "cada mes"}` : "");
  const cd = ev.sometime ? { text:"sometime", cls:"" } : countdown(ev);
  const countEl = $("dCount");
  countEl.textContent = cd.text; countEl.className = "count " + cd.cls;
  const rows = [];
  if (ev.sometime){
    const [y,m] = ev.sometime.split("-").map(Number);
    rows.push(["calendar","Quan",`Sometime · ${MONTHS_FULL[m-1]} ${y}`]);
  } else {
    rows.push(["calendar","Quan", ev.end !== ev.start
      ? `${fmtDate(ev.start)} → ${fmtDate(ev.end)}` : fmtDate(ev.start)]);
    if (ev.time) rows.push(["clock","Hora",ev.time]);
  }
  if (ev.people) rows.push(["users","Persones",ev.people]);
  if (ev.location) rows.push(["pin","Ubicació",ev.location]);
  $("dRows").innerHTML = rows.map(([ic,label,val]) =>
    `<div class="detail-row">${icon(ic)}<span class="detail-label">${label}</span><span>${escapeHtml(val)}</span></div>`).join("");
  $("dDesc").textContent = ev.description || "";
  $("dDesc").classList.toggle("hidden", !ev.description);
  detailModal.classList.remove("hidden");
}
$("dCloseBtn").onclick = () => detailModal.classList.add("hidden");
detailModal.addEventListener("pointerdown", e => { if (e.target === detailModal) detailModal.classList.add("hidden"); });
$("dEditBtn").onclick = () => {
  const ev = state.events.find(e => e.id === detailId);
  detailModal.classList.add("hidden");
  if (ev) openForm(ev);
};
$("dDeleteBtn").onclick = () => {
  state.events = state.events.filter(e => e.id !== detailId);
  save(); detailModal.classList.add("hidden"); render();
};

/* --- editor de categories --- */
const catModal = $("catModal");
function renderCatEditor(){
  const list = $("catList"); list.innerHTML = "";
  state.categories.forEach((c, i) => {
    const row = document.createElement("div"); row.className = "cat-row";
    row.innerHTML = `
      <input value="${escapeHtml(c.name)}" aria-label="Nom">
      <input type="color" value="${c.color}" aria-label="Color">
      <select aria-label="Icona">${Object.keys(ICONS).map(k =>
        `<option value="${k}" ${k===c.icon?"selected":""}>${k}</option>`).join("")}</select>
      <select aria-label="Tipus">
        <option value="task" ${c.kind==="task"?"selected":""}>Tasques</option>
        <option value="social" ${c.kind==="social"?"selected":""}>Quedades</option>
        <option value="other" ${c.kind==="other"?"selected":""}>Altre</option>
      </select>
      <button class="del danger" title="Esborra categoria">✕</button>`;
    const [nameEl, colorEl, iconEl, kindEl, delEl] = row.children;
    nameEl.onchange = () => {
      const old = c.name, name = nameEl.value.trim();
      if (!name || state.categories.some((v,j) => j!==i && v.name===name)){ nameEl.value = old; return; }
      state.events.forEach(e => { if (e.category === old) e.category = name; });
      if (hiddenCats.has(old)){ hiddenCats.delete(old); hiddenCats.add(name); }
      c.name = name; save(); render();
    };
    colorEl.oninput = () => { c.color = colorEl.value; save(); render(); };
    iconEl.onchange = () => { c.icon = iconEl.value; save(); render(); };
    kindEl.onchange = () => { c.kind = kindEl.value; save(); render(); };
    delEl.onclick = () => {
      if (state.categories.length <= 1) return;
      const fallback = state.categories.find((v,j) => j!==i).name;
      state.events.forEach(e => { if (e.category === c.name) e.category = fallback; });
      state.categories.splice(i, 1);
      save(); renderCatEditor(); render();
    };
    list.appendChild(row);
  });
}
$("catBtn").onclick = () => { renderCatEditor(); catModal.classList.remove("hidden"); };
$("catCloseBtn").onclick = () => catModal.classList.add("hidden");
catModal.addEventListener("pointerdown", e => { if (e.target === catModal) catModal.classList.add("hidden"); });
$("addCatBtn").onclick = () => {
  let n = "Nova", i = 2;
  while (state.categories.find(c => c.name === n)) n = `Nova ${i++}`;
  state.categories.push({ name:n, color:"#43a06a", icon:"star", kind:"other" });
  save(); renderCatEditor(); render();
};

/* --- capçalera --- */
$("todayBtn").onclick = () => scrollToToday();
function scrollToToday(){
  const cell = document.querySelector(".cell.today");
  if (cell && cell.scrollIntoView) cell.scrollIntoView({ behavior:"smooth", block:"center", inline:"center" });
}
$("addBtn").onclick = () => openForm(null);
$("themeSel").onchange = e => { state.theme = e.target.value; save(); render(); };
$("printBtn").onclick = () => window.print();
$("dataBtn").onclick = () => $("dataMenu").classList.toggle("hidden");
document.addEventListener("click", e => {
  if (!e.target.closest(".menu-wrap")) $("dataMenu").classList.add("hidden");
});
$("resetBtn").onclick = () => {
  if (confirm("Esborrar totes les dades i tornar als exemples?")){
    state = normalize({ events:seedEvents(), categories:JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)), theme:state.theme });
    save(); render();
  }
};

/* --- import / export --- */
function download(name, text, type = "text/plain"){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$("exportJson").onclick = () => download("calendari-lineal.json", JSON.stringify(state, null, 2), "application/json");
$("importJsonBtn").onclick = () => $("importJson").click();
$("importJson").onchange = async e => {
  try {
    const s = JSON.parse(await e.target.files[0].text());
    if (!s.events || !s.categories) throw new Error("format");
    state = normalize(s); save(); render();
  } catch(err){ alert("JSON no vàlid"); }
  e.target.value = "";
};
function eventToMd(ev){
  const c = catOf(ev.category);
  const lines = ["---"];
  if (ev.sometime) lines.push(`month: ${ev.sometime}`);
  else {
    lines.push(`start: ${ev.start}${ev.time ? "T"+ev.time : ""}`);
    if (ev.end !== ev.start) lines.push(`end: ${ev.end}`);
  }
  lines.push(`category: [${ev.category}]`, `status: ${ev.status}`,
             `icon: ${c.icon}`, `kind: ${c.kind}`, `color: "${c.color}"`);
  if (ev.repeat) lines.push(`repeat: ${ev.repeat}`);
  if (ev.people) lines.push(`people: ${ev.people}`);
  if (ev.location) lines.push(`location: ${ev.location}`);
  lines.push("publish: true", "---", "", ev.title, "");
  if (ev.description) lines.push(ev.description, "");
  const file = ev.sometime ? `Sometime/${ev.sometime} ${ev.title}.md` : `${ev.start} ${ev.title}.md`;
  return `<!-- file: Calendar/Linear/${file} -->\n${lines.join("\n")}`;
}
$("exportMd").onclick = () =>
  download("calendari-lineal-notes.md", state.events.map(eventToMd).join("\n"), "text/markdown");
$("importMdBtn").onclick = () => $("importMd").click();
$("importMd").onchange = async e => {
  let added = 0;
  for (const file of e.target.files){
    const text = await file.text();
    const chunks = text.split(/<!-- file: .*? -->\n/).filter(c => c.trim());
    for (const chunk of chunks){
      const ev = parseMdNote(chunk, file.name);
      if (ev){ state.events.push(ev); added++; }
    }
  }
  save(); render();
  alert(added ? `${added} events importats` : "Cap event trobat als fitxers");
  e.target.value = "";
};
function parseMdNote(text, filename){
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  const fm = {};
  for (const line of m[1].split("\n")){
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv) fm[kv[1]] = kv[2].trim();
  }
  const start = (fm.start || "").slice(0,10), month = (fm.month || "").slice(0,7);
  const time = /T(\d{2}:\d{2})/.test(fm.start || "") ? fm.start.match(/T(\d{2}:\d{2})/)[1] : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) && !/^\d{4}-\d{2}$/.test(month)) return null;
  let category = (fm.category || "Personal").replace(/^\[|\]$/g, "").split(",")[0].trim() || "Personal";
  const existing = state.categories.find(c => c.name === category);
  if (!existing)
    state.categories.push({ name:category, color:(fm.color || "#888888").replace(/"/g,""),
      icon: ICONS[fm.icon] ? fm.icon : "star",
      kind: ["task","social","other"].includes(fm.kind) ? fm.kind : "other" });
  const bodyLines = m[2].trim().split("\n");
  const title = (bodyLines[0] || "").trim()
    || filename.replace(/\.md$/, "").replace(/^\d{4}-\d{2}(-\d{2})?\s*/, "");
  return { id:uid(), title:title || "Event", category, time: month ? "" : time,
    status: STATUS[fm.status] ? fm.status : "todo",
    start: month ? "" : start,
    end: month ? "" : ((fm.end || start).slice(0,10)),
    sometime: month || "",
    people: fm.people || "", location: fm.location || "",
    description: bodyLines.slice(1).join("\n").trim(),
    repeat: ["weekly","monthly"].includes(fm.repeat) ? fm.repeat : "" };
}

/* comptes enrere vius */
setInterval(renderBoards, 60000);
render();
requestAnimationFrame(() => {
  const el = document.getElementById("current-month");
  if (el && el.scrollIntoView) el.scrollIntoView({ block:"start" });
  const cell = document.querySelector(".cell.today");
  if (cell) cal.scrollLeft = Math.max(0, cell.offsetLeft - cal.clientWidth/2);
});
