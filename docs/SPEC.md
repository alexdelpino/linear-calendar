# Master Spec / Prompt — Linear Calendar

Build a private, shareable linear calendar (Nick Milo philosophy): whole year at a
glance, 9 years continuous scroll, month rows, day cells, few chosen events, layers
Life/Obligations/Sneaky, intentions + reflection per year, Sometime per month.

Stack: Vite + Svelte 5, static deploy to Cloudflare Worker (Basic Auth private
instance; accounts + D1 sync for sharing; GitHub-ready self-hosting in README).
Data: localStorage, real-time autosync when logged in with sync status indicator,
import/export JSON + Markdown (LYT frontmatter) + ICS (Google Calendar import by
secret iCal URL/file, export .ics; OAuth two-way documented as future).

Features: drag create/move/resize; click event -> detail (people, location, dates,
description, countdown, Take me there -> Google Maps) -> Edit; stages only:
one stage per event (carries icon/color/board kind; old tags migrate to
stages), created inline by name or in the stages editor, pastel presets +
custom color wheel, grouped minimal SVG icon library (incl. cake); event
look = stage + global display settings, no per-event overrides/inherit;
duplicate via Alt+drag or Duplicate button; status todo/doing/done only
for task-kind stages (meetups/events never show status); filter bar =
layer segmented control (Life/Obligations/Sneaky, eye icons) + stages
dropdown;
repeat weekly/monthly; boards Upcoming tasks / Upcoming meetups with live
countdowns ("3 days left", "20h left"); zoom Whole year/Comfortable/Large;
soft paper + dark mode sun/moon; OpenDyslexic default; CA/EN/ES (EN default);
settings: weekends show/hide/shade, layout linear/stacked, density, spacing,
contrast, accent, display customization; print selected year A3 landscape;
responsive full-width days; mobile hamburger menu + horizontal day scroll.

Rules: design tokens only (docs/DESIGN.md); every button/settings control tested
end-to-end (npm test); no personal data in code/repo; UI translations complete in
CA/EN/ES; verify build + tests before claiming done; never push/deploy unasked.
