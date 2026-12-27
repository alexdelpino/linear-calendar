/* Linear Calendar service worker: offline app shell.
   Cache-first for same-origin GETs, network refresh in background.
   API calls (/api/) are never cached. */
const CACHE = 'linear-calendar-v3';
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(['./', 'manifest.webmanifest', 'icons/icon.svg',
                         'icons/icon-192.png', 'icons/icon-512.png']))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin ||
      url.pathname.includes('/api/')) return;
  e.respondWith(caches.match(e.request).then(hit => {
    const refresh = fetch(e.request).then(res => {
      // Never cache auth/API-ish or private responses in the app shell.
      const cc = res.headers.get('Cache-Control') || '';
      if (res.ok && res.type === 'basic' && !res.headers.has('Set-Cookie') &&
          !/no-store|private/.test(cc))
        caches.open(CACHE).then(c => c.put(e.request, res.clone()));
      return res;
    }).catch(() => hit);
    return hit || refresh;
  }));
});
