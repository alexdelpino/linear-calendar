/* Linear Calendar — accounts + per-user sync API (Cloudflare Worker + D1).
 *
 * Routes (same origin as the static app):
 *   POST /api/signup  {email, password}  -> creates account, sets session cookie
 *   POST /api/login   {email, password}  -> sets session cookie
 *   POST /api/logout                     -> clears session
 *   GET  /api/me                         -> {email} or 401
 *   GET  /api/state                      -> {state, updated_at} or {state:null}
 *   PUT  /api/state   {state}            -> {updated_at}  (last-write-wins)
 *   GET  /api/token                      -> personal API token status (session)
 *   POST /api/token                      -> generate/replace token, shown once
 *   DELETE /api/token                    -> revoke token (session)
 *   GET  /api/agent/state                -> state (Bearer personal token)
 *   POST /api/agent/events               -> append one validated event
 *   PATCH /api/agent/events/:id          -> update fields (incl. stage)
 *   DELETE /api/agent/events/:id         -> delete one event
 *   GET  /api/agent/stages               -> list stages
 *   POST /api/agent/stages               -> create stage if missing
 *   GET  /api/agent/upcoming?days=14     -> upcoming occurrences
 * Everything else is served from static assets.
 *
 * Security: passwords are PBKDF2-SHA256 (100k iterations, random salt) via
 * WebCrypto — never stored in plaintext. Session tokens are random 32 bytes;
 * only their SHA-256 hash is stored. Cookie is HttpOnly + Secure + SameSite=Lax.
 *
 * The site itself is public: anyone can open the app. Calendar data is
 * protected by the account login — every /api/ route except signup/login
 * requires a valid session, except /api/agent/* which requires the
 * account's personal API token (for an assistant/agent the user trusts;
 * only its SHA-256 hash is stored, it is shown once, and generating a
 * new one or revoking it in Settings kills the old one immediately).
 * There is no site-wide password gate.
 * Without a D1 binding (env.DB) the API answers 501 and the app runs local-only.
 */

const PBKDF2_ITERATIONS = 100000;
const SESSION_DAYS = 30;
const MAX_STATE_BYTES = 1024 * 1024;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
};
const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
               ...SECURITY_HEADERS, ...extra },
  });

const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

async function hashPassword(password, saltBytes) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations: PBKDF2_ITERATIONS }, key, 256);
  return b64(bits);
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const sha256Hex = async s =>
  hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

function sessionCookie(token, maxAge) {
  return `lc_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

async function createSession(env, userId) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const expires = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256Hex(token), userId, expires).run();
  return token;
}

async function currentUser(env, request) {
  const cookie = request.headers.get('Cookie') || '';
  const m = cookie.match(/(?:^|;\s*)lc_session=([0-9a-f]{64})/);
  const bearer = (request.headers.get('Authorization') || '').match(/^Bearer ([0-9a-f]{64})$/);
  const token = m?.[1] || bearer?.[1];
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`)
    .bind(await sha256Hex(token), Math.floor(Date.now() / 1000)).first();
  return row || null;
}

const validEmail = e => typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;
const validPassword = p => typeof p === 'string' && p.length >= 8 && p.length <= 200;

/* Brute-force throttle: max 10 failed logins (or signups) per
   email+IP in a 15-minute window, counted in D1. */
const ATTEMPT_LIMIT = 10, ATTEMPT_WINDOW = 900;
async function attempts(env, request, scope) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const key = scope + '|' + ip;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS auth_attempts (
    key TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start INTEGER NOT NULL)`).run();
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    'SELECT count, window_start FROM auth_attempts WHERE key = ?').bind(key).first();
  const fresh = !row || now - row.window_start >= ATTEMPT_WINDOW;
  return { key, now, count: fresh ? 0 : row.count,
           limited: !fresh && row.count >= ATTEMPT_LIMIT };
}
const recordAttempt = (env, a) => env.DB.prepare(
  `INSERT INTO auth_attempts (key, count, window_start) VALUES (?, 1, ?)
   ON CONFLICT(key) DO UPDATE SET
     count = CASE WHEN ? - window_start >= ${ATTEMPT_WINDOW} THEN 1 ELSE count + 1 END,
     window_start = CASE WHEN ? - window_start >= ${ATTEMPT_WINDOW} THEN ? ELSE window_start END`)
  .bind(a.key, a.now, a.now, a.now, a.now).run();
const clearAttempts = (env, a) =>
  env.DB.prepare('DELETE FROM auth_attempts WHERE key = ?').bind(a.key).run();


/* --- Personal API token (one per account, for Dustin / an agent) ---
   Format lc_pat_<64 hex>. Only the SHA-256 hash is stored. Generating
   replaces any previous token; revoking deletes the row. The table is
   created lazily so existing D1 databases migrate themselves. */
const TOKEN_RE = /^lc_pat_[0-9a-f]{64}$/;
async function ensureTokenTable(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS api_tokens (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    last_used_at TEXT)`).run();
}
async function agentUser(env, request) {
  const m = (request.headers.get('Authorization') || '')
    .match(/^Bearer (lc_pat_[0-9a-f]{64})$/);
  if (!m) return null;
  await ensureTokenTable(env);
  const hash = await sha256Hex(m[1]);
  const row = await env.DB.prepare(
    `SELECT u.id, u.email FROM api_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ?`).bind(hash).first();
  if (!row) return null;
  await env.DB.prepare('UPDATE api_tokens SET last_used_at = ? WHERE token_hash = ?')
    .bind(new Date().toISOString(), hash).run();
  return row;
}
async function readStateRow(env, userId) {
  const row = await env.DB.prepare(
    'SELECT json, updated_at FROM states WHERE user_id = ?').bind(userId).first();
  if (!row) return null;
  try { return { state: JSON.parse(row.json), updated_at: row.updated_at }; }
  catch { return null; }
}
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const validDateStr = v => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v || '')) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
const addDaysStr = (s, n) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const cleanStr = (v, max) => typeof v === 'string'
  ? v.normalize('NFC').trim().slice(0, max) : '';
const foldKey = v => String(v ?? '').normalize('NFC').trim().toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const findStage = (categories, wanted) => categories.find(c => isObj(c) &&
  foldKey(c.name) === foldKey(wanted));
const cleanList = v => {
  const list = Array.isArray(v) ? v : (typeof v === 'string' ? v.split(',') : []);
  const seen = new Set(), out = [];
  for (const item of list.slice(0, 20)) {
    const name = cleanStr(item, 120), key = name.toLowerCase();
    if (name && !seen.has(key)) { seen.add(key); out.push(name); }
  }
  return out;
};

/* Validate + normalize one agent-submitted event against the account's
   existing stages/defaults. Returns {event} or {error}. Unknown stage
   is rejected (Settings creates, events only select — same rule as
   the UI) with the valid stage names, so the agent can retry. */
function buildAgentEvent(state, input) {
  if (!isObj(input)) return { error: 'event must be an object' };
  const title = cleanStr(input.title, 200);
  if (!title) return { error: 'title is required' };
  const sometime = typeof input.sometime === 'string' && input.sometime
    ? input.sometime : '';
  if (sometime && !/^\d{4}-(0[1-9]|1[0-2])$/.test(sometime))
    return { error: 'sometime must be YYYY-MM' };
  const start = sometime ? '' : (input.start || '');
  if (!sometime && !validDateStr(start))
    return { error: 'start must be a valid YYYY-MM-DD date' };
  const end = sometime ? '' : (input.end || start);
  if (!sometime && (!validDateStr(end) || end < start))
    return { error: 'end must be a valid date on or after start' };
  const time = sometime ? '' : (input.time || '');
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    return { error: 'time must be HH:MM (24h)' };
  const categories = Array.isArray(state.categories) ? state.categories : [];
  const wanted = cleanStr(input.stage ?? input.category, 80);
  const stage = wanted ? findStage(categories, wanted) : categories[0];
  if (!stage) return { error: `unknown stage "${wanted}"`,
                       stages: categories.map(c => c.name) };
  const settings = isObj(state.settings) ? state.settings : {};
  const pick = (value, allowed, fallback) =>
    value === undefined ? fallback
    : (value === null || allowed.includes(value)) ? value : undefined;
  const status = pick(input.status, ['todo', 'doing', 'done'],
    ['todo', 'doing', 'done'].includes(settings.defaultStatus)
      ? settings.defaultStatus : null);
  if (status === undefined) return { error: 'status must be todo|doing|done|null' };
  const priority = pick(input.priority, ['high', 'medium', 'low'],
    ['high', 'medium', 'low'].includes(settings.defaultPriority)
      ? settings.defaultPriority : null);
  if (priority === undefined) return { error: 'priority must be high|medium|low|null' };
  const repeat = sometime ? '' : (input.repeat || '');
  if (!['', 'weekly', 'monthly', 'yearly'].includes(repeat))
    return { error: 'repeat must be weekly|monthly|yearly or omitted' };
  const people = cleanList(input.people);
  const locations = cleanList(input.locations ?? input.location);
  return { event: {
    id: crypto.randomUUID().replace(/-/g, '').slice(0, 16),
    title, start, end, time, category: stage.name, status, priority,
    repeat, sometime, people: people.join(', '), locations,
    location: locations[0] || '', delivery: cleanStr(input.delivery, 160),
    description: typeof input.description === 'string'
      ? input.description.normalize('NFC').trim().slice(0, 4000) : '',
    icsUid: '',
  } };
}


const STAGE_KINDS = ['task', 'social', 'other', 'sneaky'];
const STAGE_ICONS = ['menu','chevron-left','chevron-right','calendar','book',
  'heart','briefcase','star','users','plane','cake','gift','dumbbell',
  'music','film','check','clock','flag','home','euro','pin','note','spark',
  'camera','code','gamepad','coffee','car','train','sun','moon','target',
  'rocket','leaf','wallet','phone','mail','mountain','palette','utensils',
  'bed','pill','graduation','pencil','flask','stethoscope','swim','bike',
  'tent','paw','ticket','copy','layers','eye','eye-off','timer','dumbbell2'];
const PASTEL_COLORS = ['#8fb3e8','#a8c8ec','#9fd4c0','#b5dfa7','#f2d492',
  '#f6c39a','#f2a9a2','#efa8c8','#c9b6e8','#a9b7e4','#93cfd4','#cbb9a0'];

/* Build a stage from agent input, or return the existing one (folded
   name match). Existing stages are never modified by POST. */
function buildAgentStage(state, input) {
  if (!isObj(input)) return { error: 'stage must be an object' };
  const name = cleanStr(input.name, 80);
  if (!name) return { error: 'name is required' };
  const categories = Array.isArray(state.categories) ? state.categories : [];
  const existing = findStage(categories, name);
  if (existing) return { stage: existing, created: false };
  const kind = input.kind === undefined ? 'other' : input.kind;
  if (!STAGE_KINDS.includes(kind))
    return { error: 'kind must be task|social|other|sneaky' };
  if (input.color !== undefined && !/^#[0-9a-f]{6}$/i.test(input.color || ''))
    return { error: 'color must be #rrggbb' };
  if (input.icon !== undefined && !STAGE_ICONS.includes(input.icon))
    return { error: 'unknown icon', icons: STAGE_ICONS };
  return { created: true, stage: { name, kind,
    color: input.color || PASTEL_COLORS[categories.length % PASTEL_COLORS.length],
    icon: input.icon || 'star' } };
}

/* Merge a PATCH into an existing event and revalidate the whole thing
   through buildAgentEvent, keeping id/icsUid and untouched fields.
   Setting start clears sometime; setting sometime (or clearing it
   with null/'') switches modes explicitly. */
function patchAgentEvent(state, existing, input) {
  if (!isObj(input)) return { error: 'patch must be an object' };
  const merged = { ...existing, ...input, id: existing.id };
  if ('stage' in input || 'category' in input)
    merged.stage = input.stage ?? input.category;
  else merged.stage = existing.category;
  delete merged.category;
  if ('sometime' in input) merged.sometime = input.sometime || '';
  else if ('start' in input) merged.sometime = '';
  if (merged.sometime) { merged.start = ''; merged.end = ''; }
  else if (!('end' in input) && existing.sometime && 'start' in input)
    merged.end = input.start;
  const built = buildAgentEvent(state, merged);
  if (built.error) return built;
  return { event: { ...existing, ...built.event,
    id: existing.id, icsUid: existing.icsUid || '' } };
}

/* Optimistic read-modify-write shared by agent mutations: fn(state)
   returns {state, result, status} to write, {result, status} for a
   no-op, or {error, status, ...} to reject. Retries on concurrent
   browser sync instead of clobbering it. */
async function mutateAgentState(env, userId, fn) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await readStateRow(env, userId);
    if (!row) return json(
      { error: 'calendar not initialized: log in in the app first' }, 409);
    const out = fn(row.state);
    if (out.error) return json(out, out.status || 400);
    if (!out.state) return json({ ...out.result,
      updated_at: row.updated_at }, out.status || 200);
    const text = JSON.stringify(out.state);
    if (new TextEncoder().encode(text).length > MAX_STATE_BYTES)
      return json({ error: 'state too large' }, 413);
    const updatedAt = new Date().toISOString() + '-' +
      crypto.randomUUID().slice(0, 8);
    const res = await env.DB.prepare(
      `UPDATE states SET json = ?, updated_at = ?
       WHERE user_id = ? AND updated_at = ?`)
      .bind(text, updatedAt, userId, row.updated_at).run();
    if (res?.meta?.changes) return json({ ...out.result,
      updated_at: updatedAt }, out.status || 200);
  }
  return json({ error: 'state changed concurrently, retry' }, 409);
}

/* Upcoming occurrences in [from, from+days): expands weekly/monthly/yearly
   repeats, includes multi-day events overlapping the window and
   sometime (month-only) events whose month intersects it. Done events
   are excluded unless include_done=1. */
function upcomingEvents(state, from, days, includeDone) {
  const to = addDaysStr(from, days - 1), out = [];
  const events = Array.isArray(state.events) ? state.events.filter(isObj) : [];
  for (const ev of events) {
    if (!includeDone && ev.status === 'done') continue;
    if (ev.sometime) {
      if (/^\d{4}-\d{2}$/.test(ev.sometime) &&
          ev.sometime >= from.slice(0, 7) && ev.sometime <= to.slice(0, 7))
        out.push({ ...ev, days_left: null });
      continue;
    }
    if (!validDateStr(ev.start)) continue;
    const end0 = validDateStr(ev.end) && ev.end >= ev.start ? ev.end : ev.start;
    const lenMs = Date.parse(end0) - Date.parse(ev.start);
    let cur = ev.start, guard = 0;
    while (cur <= to && guard++ < 400) {
      const occEnd = new Date(Date.parse(cur) + lenMs).toISOString().slice(0, 10);
      if (occEnd >= from)
        out.push({ ...ev, start: cur, end: occEnd,
          days_left: Math.round((Date.parse(cur) - Date.parse(from)) / 86400000) });
      if (ev.repeat === 'weekly') cur = addDaysStr(cur, 7);
      else if (ev.repeat === 'yearly') {
        const [y, m, d] = ev.start.split('-').map(Number);
        const nextY = Number(cur.slice(0, 4)) + 1;
        const dim = new Date(Date.UTC(nextY, m, 0)).getUTCDate();
        cur = new Date(Date.UTC(nextY, m - 1, Math.min(d, dim)))
          .toISOString().slice(0, 10);
      } else if (ev.repeat === 'monthly') {
        const [y, m, d] = cur.split('-').map(Number);
        const day = Number(ev.start.slice(8, 10));
        const next = new Date(Date.UTC(y, m, 1));
        const dim = new Date(Date.UTC(next.getUTCFullYear(),
          next.getUTCMonth() + 1, 0)).getUTCDate();
        next.setUTCDate(Math.min(day, dim));
        cur = next.toISOString().slice(0, 10);
      } else break;
    }
  }
  out.sort((a, b) => (a.start || a.sometime + '-01')
    .localeCompare(b.start || b.sometime + '-01') ||
    (a.time || '').localeCompare(b.time || '') ||
    String(a.title).localeCompare(String(b.title)));
  return out.slice(0, 200);
}
const todayInTz = tz => {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch { return new Date().toISOString().slice(0, 10); }
};

async function readJson(request) {
  try { return await request.json(); } catch { return null; }
}

async function api(env, request, url) {
  if (!env.DB) return json({ error: 'accounts not configured' }, 501);
  const path = url.pathname;

  if (path === '/api/signup' && request.method === 'POST') {
    const body = await readJson(request);
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!validEmail(email)) return json({ error: 'invalid email' }, 400);
    if (!validPassword(body?.password))
      return json({ error: 'password must be at least 8 characters' }, 400);
    const signupGate = await attempts(env, request, 'signup');
    if (signupGate.limited) return json({ error: 'too many attempts, try later' }, 429);
    await recordAttempt(env, signupGate);
    const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (existing) return json({ error: 'email already registered' }, 409);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await hashPassword(body.password, salt);
    let res;
    try {
      res = await env.DB.prepare(
        'INSERT INTO users (email, pass_hash, salt) VALUES (?, ?, ?)')
        .bind(email, hash, b64(salt.buffer)).run();
    } catch { return json({ error: 'email already registered' }, 409); }
    const token = await createSession(env, res.meta.last_row_id);
    return json({ email }, 201, { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86400) });
  }

  if (path === '/api/login' && request.method === 'POST') {
    const body = await readJson(request);
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!validEmail(email) || !validPassword(body?.password))
      return json({ error: 'invalid credentials' }, 401);
    const gate = await attempts(env, request, 'login:' + email);
    if (gate.limited) return json({ error: 'too many attempts, try later' }, 429);
    const user = await env.DB.prepare(
      'SELECT id, pass_hash, salt FROM users WHERE email = ?').bind(email).first();
    // Hash even when the user does not exist, to avoid timing oracles.
    const hash = await hashPassword(body.password,
      user ? unb64(user.salt) : new Uint8Array(16));
    if (!user || !timingSafeEqual(hash, user.pass_hash)) {
      await recordAttempt(env, gate);
      return json({ error: 'invalid credentials' }, 401);
    }
    await clearAttempts(env, gate);
    const token = await createSession(env, user.id);
    return json({ email }, 200, { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86400) });
  }

  if (path === '/api/logout' && request.method === 'POST') {
    const user = await currentUser(env, request);
    if (user) {
      const cookie = request.headers.get('Cookie') || '';
      const token = cookie.match(/(?:^|;\s*)lc_session=([0-9a-f]{64})/)?.[1] ||
        (request.headers.get('Authorization') || '').match(/^Bearer ([0-9a-f]{64})$/)?.[1];
      if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
        .bind(await sha256Hex(token)).run();
    }
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
  }

  if (path === '/api/me' && request.method === 'GET') {
    const user = await currentUser(env, request);
    return user ? json({ email: user.email }) : json({ error: 'not logged in' }, 401);
  }

  if (path === '/api/state' && request.method === 'GET') {
    const user = await currentUser(env, request);
    if (!user) return json({ error: 'not logged in' }, 401);
    const row = await env.DB.prepare(
      'SELECT json, updated_at FROM states WHERE user_id = ?').bind(user.id).first();
    if (!row) return json({ state: null, updated_at: null });
    try { return json({ state: JSON.parse(row.json), updated_at: row.updated_at }); }
    catch { return json({ state: null, updated_at: null }); }
  }

  if (path === '/api/state' && request.method === 'PUT') {
    const user = await currentUser(env, request);
    if (!user) return json({ error: 'not logged in' }, 401);
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_STATE_BYTES) return json({ error: 'state too large' }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: 'invalid json' }, 400); }
    const state = body?.state;
    if (!isObj(state) || !Array.isArray(state.events) || !Array.isArray(state.categories) ||
        !state.events.every(isObj) || !state.categories.every(isObj))
      return json({ error: 'invalid state shape' }, 400);
    const updatedAt = new Date().toISOString() + '-' + crypto.randomUUID().slice(0, 8);
    await env.DB.prepare(
      `INSERT INTO states (user_id, json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`)
      .bind(user.id, JSON.stringify(state), updatedAt).run();
    return json({ updated_at: updatedAt });
  }


  /* Personal API token management: session only. The plaintext token
     is returned exactly once, by POST; GET only reports status. */
  if (path === '/api/token' && ['GET', 'POST', 'DELETE'].includes(request.method)) {
    const user = await currentUser(env, request);
    if (!user) return json({ error: 'not logged in' }, 401);
    await ensureTokenTable(env);
    if (request.method === 'GET') {
      const row = await env.DB.prepare(
        'SELECT created_at, last_used_at FROM api_tokens WHERE user_id = ?')
        .bind(user.id).first();
      return json(row ? { exists: true, created_at: row.created_at,
                          last_used_at: row.last_used_at }
                      : { exists: false, created_at: null, last_used_at: null });
    }
    if (request.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM api_tokens WHERE user_id = ?')
        .bind(user.id).run();
      return json({ ok: true, exists: false });
    }
    const token = 'lc_pat_' + hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
    const createdAt = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO api_tokens (user_id, token_hash, created_at, last_used_at)
       VALUES (?, ?, ?, NULL)
       ON CONFLICT(user_id) DO UPDATE SET token_hash = excluded.token_hash,
         created_at = excluded.created_at, last_used_at = NULL`)
      .bind(user.id, await sha256Hex(token), createdAt).run();
    return json({ token, created_at: createdAt }, 201);
  }

  /* Agent API: Bearer personal token only (never the session cookie),
     so a leaked token can be revoked without touching the account. */
  if (path.startsWith('/api/agent/')) {
    const user = await agentUser(env, request);
    if (!user) return json({ error: 'invalid or missing API token' }, 401);
    if (path === '/api/agent/state' && request.method === 'GET') {
      const row = await readStateRow(env, user.id);
      return json(row ? { state: row.state, updated_at: row.updated_at }
                      : { state: null, updated_at: null });
    }
    if (path === '/api/agent/upcoming' && request.method === 'GET') {
      const row = await readStateRow(env, user.id);
      if (!row) return json({ error: 'calendar not initialized: log in in the app first' }, 409);
      const daysRaw = Number(url.searchParams.get('days') ?? 14);
      const days = Number.isFinite(daysRaw)
        ? Math.min(365, Math.max(1, Math.round(daysRaw))) : 14;
      const fromParam = url.searchParams.get('from') || '';
      const from = validDateStr(fromParam) ? fromParam
        : todayInTz(url.searchParams.get('tz') || 'Europe/Madrid');
      const includeDone = ['1', 'true'].includes(url.searchParams.get('include_done'));
      return json({ from, to: addDaysStr(from, days - 1), days,
        events: upcomingEvents(row.state, from, days, includeDone) });
    }
    if (path === '/api/agent/events' && request.method === 'POST') {
      const body = await readJson(request);
      const input = isObj(body?.event) ? body.event : body;
      return mutateAgentState(env, user.id, state => {
        const built = buildAgentEvent(state, input);
        if (built.error) return built;
        return { status: 201, result: { event: built.event },
          state: { ...state, events: [
            ...(Array.isArray(state.events) ? state.events : []),
            built.event] } };
      });
    }
    const eventMatch = path.match(/^\/api\/agent\/events\/([^/]+)$/);
    if (eventMatch && ['PATCH', 'DELETE'].includes(request.method)) {
      const id = decodeURIComponent(eventMatch[1]);
      const body = request.method === 'PATCH' ? await readJson(request) : null;
      const input = isObj(body?.event) ? body.event : body;
      return mutateAgentState(env, user.id, state => {
        const events = Array.isArray(state.events) ? state.events : [];
        const existing = events.find(e => isObj(e) && e.id === id);
        if (!existing) return { error: 'event not found', status: 404 };
        if (request.method === 'DELETE')
          return { result: { ok: true, deleted: id, event: existing },
            state: { ...state,
              events: events.filter(e => !(isObj(e) && e.id === id)) } };
        const patched = patchAgentEvent(state, existing, input);
        if (patched.error) return patched;
        return { result: { event: patched.event },
          state: { ...state, events: events.map(e =>
            isObj(e) && e.id === id ? patched.event : e) } };
      });
    }
    if (path === '/api/agent/stages' && request.method === 'GET') {
      const row = await readStateRow(env, user.id);
      if (!row) return json(
        { error: 'calendar not initialized: log in in the app first' }, 409);
      const stages = Array.isArray(row.state.categories)
        ? row.state.categories : [];
      return json({ stages, updated_at: row.updated_at });
    }
    if (path === '/api/agent/stages' && request.method === 'POST') {
      const body = await readJson(request);
      const input = isObj(body?.stage) ? body.stage : body;
      return mutateAgentState(env, user.id, state => {
        const built = buildAgentStage(state, input);
        if (built.error) return built;
        if (!built.created)
          return { result: { stage: built.stage, created: false } };
        return { status: 201,
          result: { stage: built.stage, created: true },
          state: { ...state, categories: [
            ...(Array.isArray(state.categories) ? state.categories : []),
            built.stage] } };
      });
    }
    return json({ error: 'not found' }, 404);
  }

  return json({ error: 'not found' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      // CSRF defense in depth (cookie is already SameSite=Lax): a browser
      // mutation must come from our own origin. Non-browser API clients
      // send no Origin and use the Bearer token instead.
      const origin = request.headers.get('Origin');
      if (request.method !== 'GET' && origin && origin !== url.origin)
        return json({ error: 'bad origin' }, 403);
      return api(env, request, url);
    }
    const res = await env.ASSETS.fetch(request);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  },
};
