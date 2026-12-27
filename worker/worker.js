/* Linear Calendar — accounts + per-user sync API (Cloudflare Worker + D1).
 *
 * Routes (same origin as the static app):
 *   POST /api/signup  {email, password}  -> creates account, sets session cookie
 *   POST /api/login   {email, password}  -> sets session cookie
 *   POST /api/logout                     -> clears session
 *   GET  /api/me                         -> {email} or 401
 *   GET  /api/state                      -> {state, updated_at} or {state:null}
 *   PUT  /api/state   {state}            -> {updated_at}  (last-write-wins)
 * Everything else is served from static assets.
 *
 * Security: passwords are PBKDF2-SHA256 (100k iterations, random salt) via
 * WebCrypto — never stored in plaintext. Session tokens are random 32 bytes;
 * only their SHA-256 hash is stored. Cookie is HttpOnly + Secure + SameSite=Lax.
 *
 * Optional private mode: set env SITE_USER + SITE_PASSWORD secrets and the
 * whole site (app + API) sits behind Basic Auth, like Alex's instance.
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
    const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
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

  return json({ error: 'not found' }, 404);
}

export default {
  async fetch(request, env) {
    // Optional private instance: Basic Auth in front of everything.
    if (env.SITE_PASSWORD) {
      const creds = `${env.SITE_USER || 'alex'}:${env.SITE_PASSWORD}`;
      const expected = 'Basic ' + btoa(String.fromCharCode(...new TextEncoder().encode(creds)));
      // Compare hashes in constant time: no length/content timing oracle.
      const [got, want] = await Promise.all([
        sha256Hex(request.headers.get('Authorization') || ''), sha256Hex(expected)]);
      if (!timingSafeEqual(got, want))
        return new Response('Unauthorized', {
          status: 401,
          headers: { 'WWW-Authenticate': 'Basic realm="Linear Calendar"',
                     ...SECURITY_HEADERS },
        });
    }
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
