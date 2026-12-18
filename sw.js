const CACHE_NAME = 'chancho-v35';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './styles/tokens.css',
  './styles/app.css',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './src/main.js',
  './src/db/defaults.js',
  './src/db/repository.js',
  './src/db/indexedDbRepository.js',
  './src/lib/calculations.js',
  './src/lib/billingCycle.js',
  './src/lib/formatters.js',
  './src/lib/backup.js',
  './src/lib/icons.js',
  './src/state/store.js',
  './src/ui/appShell.js',
  './src/ui/txItemRenderer.js',
  './src/ui/views/homeView.js',
  './src/ui/views/historyView.js',
  './src/ui/views/settingsView.js',
  './src/ui/modals/transactionSheet.js',
  './src/ui/modals/cashExpenseSheet.js',
  './src/ui/modals/extraIncomeSheet.js',
  './src/ui/modals/quickRateModal.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) {
        // Stale-while-revalidate in background
        fetch(request)
          .then((response) => {
            if (response && response.ok) {
              caches.open(CACHE_NAME).then((cache) => cache.put(request, response));
            }
          })
          .catch(() => {});
        return cached;
      }

      return fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html'));
    })
  );
});
