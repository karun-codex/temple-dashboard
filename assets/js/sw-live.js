// Live app (Vercel): lets the temple app open and work without internet. Same-origin files only: the page,
// scripts, styles, fonts. Never /api/ and never Supabase (data goes through the app's own outbox).
// Internet first (so a new version shows at once); the saved copy when the line is down or slower than 4 s.
// tools/build-demo.sh fills in VERSION and FILES.
const VERSION = '__VERSION__', C = 'tc-live-' + VERSION, FILES = __FILES__;
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('tc-live-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname === '/sw.js') return;
  // Every temple and console address is the same page (vercel.json rewrites them to /app.html).
  const page = req.mode === 'navigate' && /^\/(t\/|platform)/.test(u.pathname);
  const k = page ? '/app.html' : u.pathname;
  e.respondWith((async () => {
    const c = await caches.open(C);
    const net = fetch(req).then(r => { if (r.ok && r.type === 'basic') c.put(k, r.clone()); return r; });
    const saved = await c.match(k);
    if (!saved) return net;
    const slow = new Promise(res => setTimeout(() => res(saved), 4000));
    return Promise.race([net.catch(() => saved), slow]);
  })());
});
