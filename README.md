# Linear Calendar

Your whole year on one screen. Few events, chosen by you.

A linear year calendar in the spirit of Nick Milo's LYT Linear
Calendar: twelve month rows per year, three layers (Life /
Obligations / Sneaky), intentions and reflection per year, and
events drawn as a dot on the exact start day, a line, and a label
with the name and days left.

<!-- Screenshots: add docs/screenshot-light.png (whole year, soft
     paper), docs/screenshot-dark.png (dark mode + boards sidebar)
     and docs/screenshot-mobile.png (drawer + pinch zoom), then
     uncomment:
![Linear Calendar, whole year](docs/screenshot-light.png)
![Dark mode with boards](docs/screenshot-dark.png)
-->

**Stack: Vite + Svelte 5.** Static build, installable PWA with
offline support, deployable free on Cloudflare Workers. Optional
accounts + real-time sync via a Cloudflare Worker API with D1.
UI in **English / Català / Español** (header switcher, EN default).

## Features

- **Years 2018–2050** in one continuous scroll, virtualized so it
  stays smooth; months clearly highlighted, current month accented.
  Zoom: **Whole year** (fit one screen) / **Comfortable** / **Large**,
  pinch-to-zoom and long-press-to-create on mobile
- **Boards sidebar** (own scroll): upcoming tasks and meetups with
  live countdowns ("3 days left", "20h left")
- **Stages only** — one per event, each with its own color, icon
  from a 50-icon library and kind (tasks / meetups / events / hidden)
  for boards and layers. Every event form always offers status,
  priority, people, locations, delivery place, time, description and
  repeat; leave any of them empty and they stay empty — boards and
  detail show only filled values (status/priority always).
  Create/delete stages freely (deleting warns which events go with it)
- **People and places have identity too**: every saved person and
  location gets a color and icon, shown in filters, boards, detail,
  calendar labels and suggestions; editable in Settings
- **Cumulative filters**: pick several people, locations and stages
  (OR within a type, AND across types), plus status and time range;
  sort by date, countdown or title
- Drag to create / move / resize, **Alt+drag duplicates**; detail
  panel with people, location ("Take me there" opens Maps),
  description card, countdown, duplicate and edit
- Sometime plans (month only), weekly/monthly/yearly repeat, Pomodoro focus
  timer (fully editable), clock with seconds (12/24h)
- Soft Paper pastel theme + dark mode, accent color (16 presets +
  custom), OpenDyslexic font and dyslexia-friendly spacing by
  default, design-token grid (spacing/radius/colors)
- Import/export **JSON**, **Markdown** (Obsidian frontmatter) and
  **ICS** (Google Calendar); print one chosen year to A3 landscape
- **PWA**: installable, offline app shell via service worker
- First-run onboarding, empty states, keyboard focus visible,
  reduced-motion respected, skip link

## Run locally

```bash
npm install
npm run dev
npm run build   # dist/ static output (includes manifest + sw.js)
npm test        # jsdom audit, run after build
```

Without the API the app is fully local: data lives in each browser's
`localStorage`, and no login UI is shown.

## Self-host

Any static host works for the local-only app: build and serve
`dist/`.

### With accounts + sync (share it with other people)

Accounts are email + password (PBKDF2-SHA256 hashed via WebCrypto,
never plaintext), HttpOnly session cookie, per-user state in D1.
When logged in, every change autosyncs in real time (debounced)
with a saving/saved/error indicator; pull on load, every 15s, on
window focus and on tab visibility; conflicts are last-write-wins by `updated_at`.

```bash
cp worker/wrangler.toml.example wrangler.toml
npx wrangler d1 create linear-calendar        # put the id in wrangler.toml
npx wrangler d1 execute linear-calendar --remote --file=worker/schema.sql
npm run build
npx wrangler deploy
```

API (`worker/worker.js`): `POST /api/signup`, `POST /api/login`,
`POST /api/logout`, `GET /api/me`, `GET|PUT /api/state`.

**Personal API token (for an agent/assistant):** while logged in,
Settings → *Dustin / agent API token* → Generate. The token
(`lc_pat_…`) is shown once; only its SHA-256 hash is stored in D1.
Give it to the agent through a secure vault, never by chat.
Regenerating or revoking kills the old token immediately. With
`Authorization: Bearer <token>`:

- `GET /api/agent/state` → `{state, updated_at}`
- `POST /api/agent/events` `{title, start, end?, time?, stage?,
  status?, priority?, people?, locations?/location?, delivery?,
  description?, repeat?, sometime?}` → `201 {event, updated_at}`.
  Stage must already exist (defaults to the first); status/priority
  default to the account's Settings defaults.
- `PATCH /api/agent/events/:id` partial fields (incl. `stage`/`category`)
  → `{event, updated_at}`; `DELETE /api/agent/events/:id` → `{ok, deleted}`.
- `GET /api/agent/stages` → `{stages}`; `POST /api/agent/stages`
  `{name, kind?, color?, icon?}` creates it if missing (201, `created:true`),
  otherwise returns the existing stage unchanged (200, `created:false`).
- `GET /api/agent/upcoming?days=14&from=YYYY-MM-DD&tz=Europe/Madrid`
  → `{from, to, days, events}` with repeats expanded, done events
  excluded unless `include_done=1`.
Input is validated (email shape, password ≥ 8 chars, state shape and
1 MB cap). Login/signup are throttled in D1 (10 attempts per email+IP
per 15 minutes), mutations check the Origin header, and every
response carries security headers (nosniff, no-referrer,
frame-ancestors 'none'). The site itself is public — anyone can open
the app — but calendar data is protected by the account login: every
`/api/` route except signup/login requires a valid session (or, for
`/api/agent/*`, that account's personal API token), so each person
only ever sees their own calendar.

### Turning sync on for an existing static instance

If your Worker currently only serves static assets (data in each
browser's `localStorage`, different per browser/PC), switch its entry
point to `worker/worker.js` — it serves the app plus the `/api/`
sync endpoints — and bind a D1 database.
`worker/wrangler.jsonc.example` is that config ready to copy to
`wrangler.jsonc` in the repo root. On Windows/PowerShell:

```powershell
cd $HOME\Documents\linear-calendar
git pull
npx wrangler d1 create linear-calendar
# copy the database_id it prints into wrangler.jsonc (from the example)
npx wrangler d1 execute linear-calendar --remote --file=worker/schema.sql
npm run build
Copy-Item dist\* public\ -Recurse -Force
npx wrangler deploy
```

Then open the site: a **Log in** banner/button appears. Create the
account once, and log in with the same account on every other
browser/PC — the calendar then syncs automatically. No site-wide
password is needed; if an older deployment set `SITE_USER` /
`SITE_PASSWORD` secrets, they are now ignored and can be deleted.

## Google Calendar

Works today, no Google account needed: import via the secret iCal
URL or an `.ics` file (events land in a **Google** stage, duplicates
skipped by UID), export `.ics` back out. Two-way OAuth sync is a
documented future option, deliberately not built: ICS covers read-in
and export without giving the app access to anyone's Google account.

## Privacy

Local-first, no tracking, no analytics, no ads. See
[PRIVACY.md](PRIVACY.md).

## Design

See [docs/DESIGN.md](docs/DESIGN.md) (design bible: tokens, 70/30/10
colors, dyslexia rules, mobile rules) and
[docs/SPEC.md](docs/SPEC.md) (full requirements).

## License

[MIT](LICENSE) © 2026 Alex del Pino Sempere.
