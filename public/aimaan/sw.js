// Keeps the DSA revision page on the device. Scope is /aimaan/ only, the rest of the site is not touched.
const CACHE = 'dsa-revision-1', PAGE = '/aimaan/revision';
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.add(new Request(PAGE, { cache: 'reload' }))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('dsa-revision-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// Newest page when there is internet. Saved copy when there is none, or when it takes over 4 seconds.
self.addEventListener('fetch', e => {
  const path = new URL(e.request.url).pathname.replace(/\/$/, '');
  if (e.request.mode !== 'navigate' || path !== PAGE) return;
  const live = fetch(e.request).then(async r => {
    if (!r.ok) throw new Error('bad status');
    if (!r.redirected) await (await caches.open(CACHE)).put(PAGE, r.clone());
    return r;
  });
  const slow = new Promise((_, no) => setTimeout(no, 4000));
  e.respondWith(Promise.race([live, slow]).catch(async () => (await caches.match(PAGE)) || live));
  e.waitUntil(live.catch(() => {}));
});
