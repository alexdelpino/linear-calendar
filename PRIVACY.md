# Privacy

Linear Calendar is local-first.

- **No account:** your calendar lives only in your browser
  (`localStorage`). Nothing is sent anywhere. The only network calls
  are the OpenDyslexic font, optional place suggestions
  (OpenStreetMap Nominatim, only while you type a location), and any
  ICS URL you explicitly import.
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
