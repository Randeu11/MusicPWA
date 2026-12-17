const CACHE_NAME = 'randeumusic-shell-v10';
const RUNTIME_CACHE = 'randeumusic-runtime-v10';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/api-config.js',
  './js/cloud-sync.js',
  './js/db.js',
  './js/player.js',
  './js/library.js',
  './js/playlists.js',
  './js/app.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/logo.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

// Estrategia:
// - App shell propio (HTML/CSS/JS/iconos) y librerías externas (jsmediatags):
//   cache-first con fallback a red. Es lo que permite que la app abra offline.
// - Peticiones a nuestra propia API (/api/*): SIEMPRE red primero, sin servir
//   nunca una respuesta cacheada. Cachear esto rompería la sincronización,
//   sirviendo para siempre la primera respuesta (p. ej. la primera vez que
//   se pidió la lista de canciones) aunque luego se añadan canciones nuevas
//   desde otro dispositivo.
// - Peticiones a /uploads/* (audio/portadas servidos por el propio backend):
//   cache-first, ya que un archivo subido no cambia de contenido bajo la
//   misma URL (cada canción tiene su propia ruta única).
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // No interceptar blobs locales de audio (se sirven desde memoria/IndexedDB, no via red)
  if (url.protocol === 'blob:') return;

  const isApi = url.pathname.startsWith('/api/');

  if (isApi) {
    event.respondWith(fetch(request));
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type !== 'opaque') {
            const clone = response.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => cached);
    })
  );
});
