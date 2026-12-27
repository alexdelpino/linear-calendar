# Privacy

Linear Calendar is local-first.

- **No account:** your calendar lives only in your browser
  (`localStorage`). Nothing is sent anywhere. The only network calls
  are the OpenDyslexic font, optional place suggestions
  (OpenStreetMap Nominatim, only while you type a location), and any
  ICS URL you explicitly import.
- **The site is public, your data is not:** anyone can open the app,
  but calendar data sits behind the account login. Every sync API
  route except signup/login requires a valid session — except
  `/api/agent/*`, which requires the account's personal API token
  (generated in Settings, shown once, stored only as a SHA-256 hash,
  revocable anytime) — so each account only ever sees its own
  calendar. Whoever holds that token can read the calendar and add
  events: treat it like a password.
- **With an account** (self-hosted instances): your calendar state is
  stored on that instance's server (Cloudflare D1) so it can sync
  between your devices. Passwords are stored only as PBKDF2-SHA256
  hashes with a random salt — never in plaintext. Sessions use an
  HttpOnly cookie. There is no tracking, no analytics and no ads.
- **Export anytime:** JSON, Markdown notes and ICS from the More menu.
  Deleting your browser data (or your account's state row on the
  server) deletes your calendar.

If you self-host for other people, tell them who runs the instance
and how long data is kept.
