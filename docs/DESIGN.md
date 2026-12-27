# Design Bible — Linear Calendar

Research basis: Nick Milo linear calendar (year at a glance, month rows, day boxes,
ranges across months, life/obligations/sneaky layers, intentions + reflection,
spot clusters, manage energy); mobile calendar patterns (don't shrink desktop:
compact header, primary action visible, secondary actions in a menu, agenda/boards
first, large tap targets ≥44px, horizontal day scroll beats unreadable squeeze);
design systems (tokens only, no one-off values).

## Tokens (only allowed values)
Spacing (4px grid): --space-1 4, --space-2 8, --space-3 12, --space-4 16, --space-5 24, --space-6 32.
Radius: --radius-s 8, --radius-m 12, --radius-l 16, --radius-pill 999.
Padding: buttons space-1/space-3, cards space-3/space-4, modals space-4..6, header space-2/space-3.
Borders: 1px divider only between day cells; no gaps in day grid.

## Color 70/30/10
70% soft paper cream background/surface. 30% navy-tinted surfaces (year bar, month
label, headers). 10% accent: saturated, noticeable (blue #2563eb, purple #7c3aed,
teal #0d9488, coral #ea580c, pink #db2777). Accent = primary buttons (solid, white
text), active states, today ring, countdowns, focus/hover outlines. Pastel category
colors are content, not UI chrome; custom color wheel for exact colors.
Dark mode: same ratios, deep navy-charcoal base, accent lightened one step.

## Typography
OpenDyslexic default ON (toggle in Settings), fallback system sans. Scale: brand 19,
year 16, month 15, event label 12.5, day number 12, meta 11. Never vertical text;
event labels horizontal, overflow into neighbour cells, ellipsis at 300px.

## Components
Header sticky, one row desktop; zoom segmented control; sun/moon toggle visible;
CA/EN/ES segmented; primary +Event solid accent. Boards: two cards, countdown pill
accent. Filters: pastel chips, off = 30% opacity + strike. Events: dot on exact
start day, line to end dot, label above with name + days left (customizable display:
name/days/icon/time/people, marker shape, line style, label position).
Modals min(720px,94vw), max-height 90dvh, vertical scroll only.

## Calendar grid
Month = row, day = cell, continuous grid, thin dividers, no gaps. Days always span
full available width (grid minmax(0,1fr) columns, .days width:100%). Layouts:
linear (day 1 always first column) / stacked (weekdays aligned). Weekends show/
hide/shade in Settings. Zoom fit/comfortable/large changes row height + font only.

## Mobile (<760px)
Compact sticky header: brand, +Event, sun/moon, hamburger. Everything else
(zoom, language, Today, Boards, Settings, More, filters) inside hamburger dropdown,
rows ≥44px. Calendar: month rows scroll horizontally, day cells min 34px so labels
stay readable; month label sticky left, Sometime sticky right. Intentions/reflection
stack full-width and wrap. Boards single column. No horizontal page scroll.

## Pickers & controls
No native date/time/color popups: custom ColorPicker (pastel + HSL + hex), DatePicker, TimePicker, PreviewSelect with inherit previews, SelectChips (select-only library pickers; creation lives in Settings — see docs/STRUCTURE.md). Zoom/language/theme/boards live only in header, never duplicated in Settings. Accent: 16 pastel presets + custom hex, applies to whole UI incl. year bars. Switches are custom pills. Drag: 6px threshold, pointer capture, Esc/pointercancel restores.


## Audit loop (2026-12-27)
- Day numbers: centred, nowrap, container-sized (`cqw`); hidden weekends keep their grid place (`visibility:hidden`, never `display:none`).
- Overlay z-index 200 above sticky header 120; picker popovers 130 inside overlay.
- Touch: `pan-y` on cells/events so the page scrolls; horizontal drag still creates.
- Accent: `--on-accent` computed from luminance for readable text on accent.
- Print forces the paper palette regardless of screen theme.
- Visible `:focus-visible` outlines; `prefers-reduced-motion` respected in CSS and JS scrolling.

## Sidebar boards, years, dyslexia (2026-12-27 loop 2)
- Boards live in a fixed LEFT sidebar (330px, own vertical scroll); calendar
  scrolls independently beside it. Sidebar collapses to a 56px rail
  (persisted); on mobile (<=900px) it becomes a drawer with backdrop,
  toggled from the header Boards button.
- Board filters (persisted): status chips To do / Doing / Done and range
  Next week / Next month / Next 3 months / All. Done shows recent done too.
- Years run 2018-2050, virtualized: only years near the viewport render
  month rows (IntersectionObserver, 1400px margin, render-once); other
  years are placeholders with estimated height + year bar. Opens on the
  current year. Print forces the chosen year to render.
- Dyslexia (British Dyslexia Association style guide): OpenDyslexic default,
  line-height 1.5, letter-spacing .03em, word-spacing .08em, left-aligned,
  max 65ch text lines, no italics/underline emphasis, soft paper contrast,
  larger board text, clear heading hierarchy.

## Filters, identity, months, PWA (2026-12-27)
- Filters are cumulative multi-select: OR within people/locations/
  stages/status, AND across types. Chips carry the identity color.
- Every person and location has a color + icon (auto-assigned stable
  color, default users/pin icon; editable in Settings with pastel +
  custom picker and the icon library), shown in filters, boards,
  detail, calendar labels and suggestions. Stages likewise.
- Header buttons are grouped tightly: view (zoom), filters (layers,
  stages, filters, sort), preferences (theme, language), actions.
- Months are clearly highlighted: accent month label, alternating
  tint, current month outlined with solid accent label.
- Zoom changes always anchor scroll to today.
- Event description lives in its own framed card in the detail.
- PWA: manifest + icons + service worker (offline shell, API never
  cached), first-run onboarding, empty states, skip link.
