/* Chauchera — service worker. Nunca guarda llamadas a Supabase. */
const PRE = 'chauchera-', CACHE = PRE + 'ui-v9';
const SHELL = ['./', './supabase-2.121.0.js', './manifest.webmanifest', './icon-192.png', './logos-1.json', './marcas-1.css',
  'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap'];
const OK = [self.location.origin + '/', 'https://fonts.googleapis.com/', 'https://fonts.gstatic.com/'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.add(new Request('./', { cache: 'reload' }));            // sin la página no hay modo sin conexión: si falla, no se instala
    await c.add(new Request('./supabase-2.121.0.js', { cache: 'reload' }));
    await Promise.allSettled(SHELL.slice(2).map(u => c.add(u)));
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  /* solo borra cachés propias: en github.io todos los proyectos comparten origen */
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PRE) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const guardada = () => caches.match('./', { ignoreSearch: true, ignoreVary: true });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !OK.some(o => req.url.startsWith(o))) return;
  if (req.mode === 'navigate') {
    /* la guardada abre al instante y la red la renueva por detrás; si cambió, se avisa a la app */
    const red = (async () => {
      const v = await guardada(), r = await fetch(req.url, { cache: 'no-cache' });
      if (r.ok) {
        const et = x => x && (x.headers.get('etag') || x.headers.get('last-modified')), cambio = v && et(v) !== et(r);
        await (await caches.open(CACHE)).put('./', r.clone());
        if (cambio) {
          const c = e.resultingClientId && await self.clients.get(e.resultingClientId);
          (c ? [c] : await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).forEach(x => x.postMessage({ nueva: true }));
        }
      }
      return r;
    })();
    e.waitUntil(red.catch(() => {}));
    e.respondWith(guardada().then(v => v || red));
    return;
  }
  e.respondWith(caches.match(req, { ignoreVary: true }).then(hit => hit || fetch(req).then(r => {
    if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
    return r;
  })));
});

/* ---- avisos ---- iOS exige mostrar una notificación por cada push */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch (_) {}
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.titulo || 'Chauchera', { body: d.texto || 'Hay un movimiento nuevo', tag: d.tag, data: { url: d.url || './?ir=mov' }, icon: './icon-192.png' }),
    (d.pendientes != null && self.navigator.setAppBadge) ? self.navigator.setAppBadge(d.pendientes).catch(() => {}) : null
  ]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data || {}).url || './', self.registration.scope).href;
  if (!url.startsWith(self.registration.scope)) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs =>
    cs.length ? cs[0].focus().then(c => c.postMessage({ ir: new URL(url).searchParams.get('ir') })) : self.clients.openWindow(url)));
});
