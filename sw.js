/* Lapsight service worker (offline support). Built by the swPlugin in vite.config.ts, which fills in
 * __VERSION__ and __PRECACHE__ (every built file); do not edit dist/sw.js by hand.
 *
 * - Install: download every file of this version into a cache named after the version.
 * - Page loads: network first (so a new deploy shows up), the cached page when offline.
 * - Built files (hashed names never change): cache first.
 * - Other files of the site: cached copy at once, refreshed in the background.
 * - Other websites (map tiles from OpenFreeMap): not touched; the browser's own cache applies.
 * - A new version waits until the page says "skip waiting" (the user tapped Reload), so a page is
 *   never switched to new code halfway through.
 */
const VERSION = "843dbc5f0846";
const PRECACHE = ["./","assets/index-CNTGXTOb.js","assets/MiniMap-BNWA1ZdR.js","assets/RouteMap-B4Zoljw4.js","assets/mapMarkers-CTcY1rM4.js","assets/maplibre-gl-DshNgvd_.js","assets/maplibre-gl-worker-JUiIw2PX.js","assets/src-Bz_L9MHu.js","assets/index-CULh3kUY.css","assets/mapMarkers-Do8bDHir.css","assets/maplibre-gl-worker-Cz3vIE41.mjs","credits.html","favicon.ico","favicon.svg","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-192.png","icons/icon-maskable-512.png","icons/icon-monochrome-512.png","icons/mark-dark.svg","icons/mark-light.svg","manifest.webmanifest","og.jpg","preview/feature-dark.jpg","preview/feature-light.jpg","preview/map-dark.jpg","preview/map-light.jpg","privacy.html","robots.txt","sample/lapsight-sample-run.fit","sitemap.xml"];
const CACHE = `lapsight-${VERSION}`;
const SHARE_BOX = 'lapsight-share'; // not version-named: survives updates, emptied by the page
const scope = self.registration.scope;
const url = (p) => new URL(p, scope).href;
// Servers send headers like "Vary: Origin"; the page's script requests carry an Origin the install didn't, so match by
// address alone or Chrome finds nothing in the cache when offline.
const MATCH = { ignoreVary: true };

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE.map(url))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('lapsight-') && k !== CACHE && k !== SHARE_BOX).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // "Share → Lapsight" on Android (manifest share_target): keep the shared files in a cache for the page to pick up.
  if (req.method === 'POST' && req.url === url('share-target')) {
    event.respondWith(
      (async () => {
        const form = await req.formData();
        const files = form.getAll('file').filter((f) => typeof f !== 'string');
        const box = await caches.open(SHARE_BOX);
        await Promise.all(
          files.map((f, i) => box.put(url(`shared/${Date.now()}-${i}`), new Response(f, { headers: { 'x-name': encodeURIComponent(f.name || 'workout') } }))),
        );
        return Response.redirect(url(files.length ? './?shared=1' : './?shared=0'), 303);
      })(),
    );
    return;
  }
  if (req.method !== 'GET' || !req.url.startsWith(scope)) return;

  // Other pages (privacy.html, credits.html): network first, else the precached copy. Never stored as the app page.
  const path = new URL(req.url).pathname;
  if (req.mode === 'navigate' && /\.html$/.test(path) && !path.endsWith('/index.html')) {
    event.respondWith(fetch(req).catch(() => caches.match(req, MATCH).then((r) => r || caches.match(url('./'), MATCH))));
    return;
  }
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(url('./'), copy));
          return res;
        })
        .catch(() => caches.match(url('./'), MATCH).then((r) => r || caches.match(url('index.html'), MATCH))),
    );
    return;
  }

  if (req.url.includes('/assets/')) {
    event.respondWith(caches.match(req, MATCH).then((hit) => hit || fetch(req)));
    return;
  }

  event.respondWith(
    caches.open(CACHE).then((c) =>
      c.match(req, MATCH).then((hit) => {
        const fresh = fetch(req)
          .then((res) => {
            if (res.ok) c.put(req, res.clone());
            return res;
          })
          .catch(() => hit);
        return hit || fresh;
      }),
    ),
  );
});
