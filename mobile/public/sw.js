/*
 * Service worker de MacroEntreno (web / PWA).
 *  - Permite instalar la app en la pantalla de inicio (iPhone y Android).
 *  - Muestra las notificaciones de los recordatorios y abre la app al tocarlas.
 *  - La API nunca se guarda en caché: los datos siempre son los del servidor.
 */
const CACHE = 'macroentreno-shell-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(['/', '/manifest.webmanifest', '/icon-192.png'])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

// Red primero; si no hay conexión, la última copia del "cascarón" de la app.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/')));
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const open = wins.find((w) => w.url.includes(self.location.origin));
      if (open) return open.focus();
      return self.clients.openWindow('/routine');
    }),
  );
});
