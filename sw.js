// The simulator installed as an app: the pages always come from the network when there is one (so an update is
// there at once), and the last copy is used when there is no connection. The card images are left to the browser.
const CACHE = 'pokesim-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || !(u.origin === location.origin || /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))) return;
  e.respondWith((async () => {
    try {
      // the files of the simulator are always checked with the server (the browser's own cache could keep an old engine
      // for 10 minutes, a note of the group: a fix not there yet); unchanged files answer 304, it costs nothing
      const res = await fetch(r, u.origin === location.origin ? { cache: 'no-cache' } : undefined);
      if (res.ok) { const c = await caches.open(CACHE); c.put(r, res.clone()); }
      return res;
    } catch (err) {
      const hit = await caches.match(r, { ignoreSearch: u.origin === location.origin && /\.(js|css)$/.test(u.pathname) });
      if (hit) return hit;
      throw err;
    }
  })());
});
