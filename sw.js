// Offline cache for Holo Lab. After one online visit, the app, its libraries and the
// hand-tracking model are stored on the device so it starts fast and works offline.
const CACHE = 'holo-lab-v6';
const CORE = [
  './', './index.html', './css/style.css', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png',
  './js/main.js', './js/scene.js', './js/hands.js', './js/physics.js', './js/gallery.js',
  './js/words.js', './js/voice.js', './js/overlay.js',
  './vendor/three/three.module.js', './vendor/three/addons/loaders/GLTFLoader.js',
  './vendor/three/addons/loaders/OBJLoader.js', './vendor/three/addons/utils/BufferGeometryUtils.js',
  './vendor/mediapipe/vision_bundle.mjs'
];
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(CORE);
    try { await c.add(new Request(MODEL, { mode: 'cors' })); } catch {}
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === location.origin;
  const heavy = url.pathname.includes('/vendor/') || url.href === MODEL || url.hostname.includes('fonts.');
  if (!same && !heavy) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (hit && heavy) return hit;                       // big libraries + model: cache first
    // app files: network first (so updates arrive at once), cache when offline or slow
    const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; });
    const timeout = new Promise(res => setTimeout(() => res(null), hit ? 2500 : 60000));
    try {
      const r = await Promise.race([net, timeout]);
      if (r) return r;
    } catch {}
    return hit || Response.error();
  })());
});
