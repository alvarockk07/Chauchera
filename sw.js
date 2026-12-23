/* Chauchera — service worker. Nunca guarda llamadas a Supabase. */
const PRE = 'chauchera-', CACHE = PRE + 'ui-v8';
const SHELL = ['./', './supabase-2.121.0.js', './manifest.webmanifest', './icon-192.png', './logos-1.json',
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
    /* red primero, con 4 s de paciencia: con señal mala abre igual */
    let tarde = false; setTimeout(() => { tarde = true; }, 4000);
    const red = fetch(req.url, { cache: 'no-cache' }).then(async r => {
      if (r.ok) {
        const v = await guardada(), et = x => x && x.headers.get('etag');
        await (await caches.open(CACHE)).put('./', r.clone());
        if (tarde && v && et(v) !== et(r)) (await self.clients.matchAll({ type: 'window' })).forEach(c => c.postMessage({ nueva: true }));
      }
      return r;
    });
    e.waitUntil(red.catch(() => {}));
    e.respondWith(Promise.race([red, new Promise((_, no) => setTimeout(no, 4000))])
      .then(async r => r.ok ? r : (await guardada()) || r)
      .catch(async () => (await guardada()) || red));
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
