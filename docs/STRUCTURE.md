# Structure — Linear Calendar

Less is more. One rule decides where everything lives:

> **Settings creates. Events only select.**

If a thing can be reused (stage, person, location, delivery place, color,
icon, default), it is created and managed in **Settings**. The event form
never creates reusable things; it only picks from what already exists.

## 1. Data model (single state object, localStorage + optional sync)

```text
state
├─ theme                 'paper' | 'dark'
├─ categories[]          stages (legacy field name, kept for sync/import)
│    { name, color, icon, kind: task|social|other|sneaky }
├─ libraries             reusable things, created ONLY in Settings
│  ├─ people[]           { name, color, icon }
│  ├─ locations[]        { name, color, icon }   where it happens
│  └─ delivery[]         { name, color, icon }   where it is handed in
├─ events[]
│    { id, title, category (stage name),
│      start, end, time, sometime, repeat,
│      status:   'todo'|'doing'|'done'|null,     null = ✕ none
│      priority: 'high'|'medium'|'low'|null,     null = ✕ none
│      people: 'A, B',                            selected from library
│      locations: ['…'], location: first one,     selected from library
│      delivery: '…'|'',                          selected from library
│      description, icsUid }
├─ intentions            { '2027': { text, reflection } }
└─ settings
     lang, accent, zoom, layout, density, spacing, contrast, dyslexic,
     showBoards, boardsCollapsed, boardsWidth, showWeekends, weekendShade,
     clockFormat, hiddenLayers[], hiddenStages[], pomodoro{…}, display{…},
     defaultStatus, defaultPriority,          null allowed (✕)
     filters{ people[], locations[], delivery[], stages[], statuses[], priorities[],
              range, sort },
     deletedSaved{ people[], locations[], delivery[] }   tombstones
```

Rules:

- **Location ≠ Delivery place.** Two separate libraries, two separate
  form sections, two separate rows in detail/boards. Renaming or deleting
  one never touches the other.
- **Status and Priority are optional.** `null` is a real value, shown as
  a ✕ chip. No outline, no chip text, sorts last, filters via ✕.
- Names keep accents exactly as typed (NFC); comparisons fold case and
  diacritics, so `nuria` finds `Núria`.
- `normalize()` is the only door in: load, import and sync all pass
  through it. It migrates old data (tags → stages, single location →
  list, saved values found in events → libraries) and drops the rest.
- Deleting a library item removes it from the library only; events keep
  their text. Undo restores it. Deleting a stage deletes its events,
  after a warning that lists them. The last stage cannot be deleted.

## 2. Screens

| Screen | Job | Creates reusable things? |
|---|---|---|
| Calendar (App + MonthRow) | See the year, drag to create/move, click for detail | No |
| Boards (sidebar) | Upcoming tasks / meetups / events, quick status/priority cycle | No |
| Event form (Modals) | Title, dates, stage, status/priority (✕ allowed), pick people / locations / delivery from libraries, description | **No — select only** |
| Event detail (Modals) | Read everything; location and delivery are separate Maps chips; cycle status/priority | No |
| **Settings (Modals)** | **Create/edit/delete stages, people, locations, delivery places; colors, icons, accent; status/priority defaults; display, pomodoro, general** | **Yes — only here** |
| Stages manager (Modals) | Same stage list as Settings, from the header menu | Yes (it is Settings) |
| Filters (App header) | Cumulative multi-select: people, locations, stages, status (incl. ✕), priority (incl. ✕), range, sort | No |

## 3. Components

```text
src/
├─ App.svelte            shell: header, filters, years scroll, boards sidebar
├─ app.css               design tokens + all styles (docs/DESIGN.md)
├─ components/
│  ├─ MonthRow.svelte    one month: day grid + dot-line events + sometime
│  ├─ Boards.svelte      three upcoming boards
│  ├─ Modals.svelte      form / detail / settings / stages / auth / print
│  ├─ SelectChips.svelte pick existing library items as chips (no typing
│  │                     to create; search only filters the list)
│  ├─ ColorPicker.svelte pastel swatches + HSL sliders + hex
│  ├─ IconPicker.svelte  icon library grid
│  ├─ DatePicker.svelte  custom calendar (day or month mode)
│  ├─ TimePicker.svelte  hour/minute columns, no-time option
│  ├─ PreviewSelect.svelte shape/line previews for display settings
│  ├─ Pomodoro.svelte    focus timer
│  └─ Icon.svelte        one SVG from lib/icons.js
└─ lib/
   ├─ store.js     state, normalize, libraries, filters, boards, import/export
   ├─ i18n.js      CA / EN / ES strings (parity enforced by tests)
   ├─ icons.js     minimal SVG icon set
   ├─ ics.js       iCalendar import/export
   ├─ sync.js      optional account sync against the Worker API
   └─ popover.js   portal + viewport-safe popover positioning
worker/            optional Cloudflare Worker + D1 accounts API
tests/             jsdom suite over the built bundle (npm test)
```

No native color/date/time pickers. No per-event style overrides.
No tags. No per-stage field configuration. Every field is always in the
form; empty stays empty.

## 4. Flows

**Create an event** — drag days (or + Event, or long-press) → form opens
with Settings defaults for status/priority → pick stage (existing only),
pick people / locations / delivery from library lists (empty library =
hint to create it in Settings) → Save.

**Create a reusable thing** — Settings → section (Stages / People /
Locations / Delivery places) → name + Add → Edit for name/icon/color/kind.
Renaming updates every event and filter that uses it.

**Change status/priority fast** — click the chip in boards or detail:
✕ → todo → doing → done → ✕ (priority: ✕ → high → medium → low → ✕).

**Filter** — header Filters menu; OR within a type, AND across types;
✕ matches events with no status/priority. Boards and calendar share it.

**Accounts / sync** — the site is public; there is no site-wide
password. The Worker serves the app to anyone, and calendar data is
protected by the account login: `/api/signup` and `/api/login` are
open (throttled), every other `/api/` route requires a valid session
cookie, and state is stored per user in D1. Logged out, the app runs
local-only and shows the sync banner. Settings (logged in) can
generate/revoke one personal API token per account (`lc_pat_…`,
hash-only in D1 `api_tokens`, created lazily by the Worker) for an
agent: `GET /api/agent/state`, `POST /api/agent/events` (validated,
existing stages only, Settings defaults),
`PATCH|DELETE /api/agent/events/:id`, `GET|POST /api/agent/stages`
(create-if-missing) and `GET /api/agent/upcoming?days=` (repeats expanded).

**Import/export** — JSON (whole state), Markdown notes, ICS. Imports go
through `normalize()`, so imported people/places join the libraries and
imported stages join the stage list. Export omits null status/priority.

## 5. Invariants (tests enforce these)

1. Event form contains no stage/person/location/delivery creation control.
2. Settings can create, edit (rename everywhere) and delete each library
   kind and stages, with the stage-delete warning.
3. Location and delivery libraries are independent end to end.
4. Status/priority accept null in form, boards, detail, calendar,
   filters, sort, export and normalize; defaults come from Settings.
5. CA/EN/ES string parity. Build passes. No dead exports/components.
6. No site-wide password gate: the app is public even if old
   `SITE_USER`/`SITE_PASSWORD` secrets exist; `/api/me` and
   `/api/state` answer 401 without a session.

## Mobile (<=760px)
- Vertical split by default: boards top 44%, calendar below; both scroll
  independently and share state/filters. Bottom nav: Boards / Split /
  Calendar / Focus / + Event. Boards-only and calendar-only are tabs.
- Focus/Pomodoro, pickers and suggest popovers are bottom sheets spanning
  the viewport (8px margins, above the bottom nav); header menus are
  full-width static; modals fit width with single-column rows.
- Desktop layout unchanged.
