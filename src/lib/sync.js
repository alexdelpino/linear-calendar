/* Account + realtime sync client.
 * - Probes /api/me on load: 200 = logged in, 401 = accounts available,
 *   anything else (404/501/network) = local-only mode, no login UI.
 * - When logged in, every state change is autosynced (debounced PUT),
 *   with a saving/saved/error status. Pull on load, every 15s and when
 *   the tab becomes visible again. Conflicts: last-write-wins via the
 *   server updated_at timestamp; unsynced local edits win over a pull.
 * - A failed pull NEVER triggers an upload: local state only goes up
 *   when the server explicitly says the account is empty.
 */
import { writable, get } from 'svelte/store';
import { appState, normalize } from './store.js';

export const auth = writable({ available: false, email: null });
export const syncStatus = writable('local'); // local | saving | saved | error

let serverUpdatedAt = null;
let dirty = false;
let applyingRemote = false;
let saveTimer = null;
let started = false;
let localRev = 0;
let pushing = false;
const OWNER_KEY = 'linear-calendar-owner';
const owner = () => { try { return localStorage.getItem(OWNER_KEY); } catch { return null; } };
const setOwner = email => { try { email ? localStorage.setItem(OWNER_KEY, email)
  : localStorage.removeItem(OWNER_KEY); } catch {} };

const api = (path, opts = {}) =>
  fetch(path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, ...opts });

/* Returns 'ok' (remote applied/current), 'empty' (no server state yet)
   or 'error' (unknown — caller must not upload over it). */
async function pull(force = false) {
  if (!get(auth).email || (dirty && !force)) return 'error';
  const revAtStart = localRev;
  try {
    const r = await api('/api/state');
    if (r.status === 401) { auth.set({ available: true, email: null }); return 'error'; }
    if (!r.ok) return 'error';
    const { state, updated_at } = await r.json();
    if (!state) return 'empty';
    if (!force && (dirty || localRev !== revAtStart)) return 'ok'; // edited during fetch: local wins
    if (force || (updated_at && updated_at !== serverUpdatedAt)) {
      serverUpdatedAt = updated_at;
      applyingRemote = true;
      try { appState.set(normalize(state)); } finally { applyingRemote = false; }
      if (force) dirty = false; // remote just replaced local wholesale
      syncStatus.set('saved');
    }
    return 'ok';
  } catch { return 'error'; }
}

async function push() {
  if (!get(auth).email || pushing) { if (dirty) schedulePush(); return; }
  pushing = true;
  const revAtStart = localRev;
  syncStatus.set('saving');
  try {
    const r = await api('/api/state', {
      method: 'PUT', body: JSON.stringify({ state: get(appState) }),
    });
    if (r.status === 401) { auth.set({ available: true, email: null }); throw new Error(401); }
    if (!r.ok) throw new Error(r.status);
    const { updated_at } = await r.json();
    serverUpdatedAt = updated_at;
    if (localRev === revAtStart) dirty = false;
    syncStatus.set(dirty ? 'saving' : 'saved');
    if (dirty) schedulePush();
  } catch {
    syncStatus.set('error'); // stays dirty; retried on next change/pull cycle
  } finally { pushing = false; }
}

function schedulePush() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(push, 800);
}

async function afterLogin(email, explicit = false) {
  const previousOwner = owner();
  auth.set({ available: true, email });
  serverUpdatedAt = null;
  /* Explicit login/signup is the user saying "bring my calendar here":
     remote state downloads even if this browser (e.g. incognito) has
     unsynced local edits — unless those edits belong to this same
     account, in which case they upload first instead of being lost. */
  if (explicit && dirty && previousOwner === email) await push();
  const result = await pull(explicit && previousOwner !== email);
  if (result === 'empty') {
    if (previousOwner && previousOwner !== email &&
        !confirm('This account is empty, but this browser has a calendar from another account. Upload it to this account?')) {
      // Start clean for the new account instead of leaking the old one.
      applyingRemote = true;
      try { appState.set(normalize({ events: [] })); } finally { applyingRemote = false; }
    }
    /* New/empty account: upload the existing local calendar NOW, before
       the auth modal closes, so signup never leaves it only-local. */
    dirty = true; await push();
  }
  if (result !== 'error') setOwner(email);
}

export async function initSync() {
  if (started) return;
  started = true;
  appState.subscribe(() => {
    if (!get(auth).email || applyingRemote) return;
    dirty = true; localRev++;
    schedulePush();
  });
  try {
    const r = await api('/api/me');
    if (r.ok) {
      const { email } = await r.json();
      await afterLogin(email);
    } else if (r.status === 401) {
      auth.set({ available: true, email: null });
    }
  } catch { /* local-only */ }
  const refresh = () => { if (dirty) push(); else pull(); };
  setInterval(refresh, 15000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
  window.addEventListener('focus', refresh);
}

export async function login(email, password, signup = false) {
  const r = await api(signup ? '/api/signup' : '/api/login', {
    method: 'POST', body: JSON.stringify({ email, password }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'login failed');
  await afterLogin(data.email, true);
}

export async function logout() {
  clearTimeout(saveTimer);
  if (dirty) await push(); // flush pending edits before signing out
  try { await api('/api/logout', { method: 'POST' }); } catch { /* ignore */ }
  auth.set({ available: true, email: null });
  serverUpdatedAt = null;
  dirty = false;
  syncStatus.set('local');
}

/* Personal API token for an agent (Dustin): managed from Settings
   while logged in. The plaintext is returned once by generate. */
async function tokenApi(method) {
  const r = await api('/api/token', { method });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'token request failed');
  return data;
}
export const agentTokenStatus = () => tokenApi('GET');
export const generateAgentToken = () => tokenApi('POST');
export const revokeAgentToken = () => tokenApi('DELETE');
