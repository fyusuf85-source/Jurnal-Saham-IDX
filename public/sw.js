/*
 * Service Worker Jurnal Saham IDX — Personal Edition.
 *
 * Aturan keamanan (SPEC §12.3):
 * - Hanya cache app shell + aset statis same-origin.
 * - JANGAN pernah cache response API/data finansial (Supabase, REST, Auth,
 *   Realtime, Storage, Functions) maupun request non-GET/cross-origin.
 * - Navigasi HTML memakai network-first dengan fallback app shell offline.
 */
const CACHE_PREFIX = 'jurnal-saham-shell-';
const CACHE_VERSION = 'v1';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

const APP_SHELL = [
  '/index.html',
  '/manifest.webmanifest',
  '/theme-init.js',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
];

const STATIC_PREFIXES = ['/assets/', '/icons/'];
const STATIC_EXACT = new Set([
  '/manifest.webmanifest',
  '/theme-init.js',
  '/favicon.ico',
]);

function isCacheableStatic(url) {
  if (STATIC_EXACT.has(url.pathname)) return true;
  return STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // Cache app shell satu per satu agar satu aset opsional yang gagal
      // tidak membatalkan seluruh instalasi service worker.
      await Promise.all(
        APP_SHELL.map(async (path) => {
          try {
            const response = await fetch(path, { cache: 'reload' });
            if (response.ok) await cache.put(path, response);
          } catch {
            // Aset tidak tersedia saat instalasi; akan diambil saat online.
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Hanya same-origin. Semua request ke Supabase (data finansial) dibiarkan
  // langsung ke jaringan dan tidak pernah disentuh cache.
  if (url.origin !== self.location.origin) return;

  // Pertahanan tambahan: endpoint API same-origin tidak pernah di-cache.
  if (/^\/(rest|auth|realtime|storage|functions)(\/|$)/.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response && response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put('/index.html', response.clone());
          }
          return response;
        } catch {
          const cache = await caches.open(CACHE_NAME);
          const cached = (await cache.match('/index.html')) || (await cache.match('/'));
          if (cached) return cached;
          return new Response(
            '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Offline — Jurnal Saham IDX</title></head><body style="font-family:system-ui,sans-serif;padding:24px"><h1>Kamu sedang offline</h1><p>App shell belum tersimpan di perangkat ini. Sambungkan internet lalu muat ulang.</p></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          );
        }
      })(),
    );
    return;
  }

  if (!isCacheableStatic(url)) return;

  // Aset statis (JS/CSS/font/ikon/manifest): cache-first lalu perbarui di latar.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok && response.type === 'basic') {
          await cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        const fallback = await cache.match(request, { ignoreSearch: true });
        if (fallback) return fallback;
        throw error;
      }
    })(),
  );
});
