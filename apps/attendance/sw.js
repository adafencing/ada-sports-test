/**
 * Team Saudi Attendance — minimal service worker.
 *  - Page navigations: network-first, cache fallback (offline shell).
 *  - Manifest: network-first.  Other GET assets (same-origin, fonts, Firebase SDK): stale-while-revalidate.
 *  - Firestore / Auth / Functions traffic is NEVER intercepted (Firestore has its own offline persistence).
 * The /fencing-hub/assets/ entries carry ?v=<hash> (node scripts/stamp-assets.js); pages request exactly those URLs, so the
 * cache key changes whenever an asset changes (cache.match uses the full URL, query included).
 * Bump CACHE_VERSION when this file's behaviour or the precache list changes.
 */
const CACHE_VERSION = 'ts-attendance-v5';
const STATIC_CACHE = CACHE_VERSION + '-static';
const PAGES_CACHE = CACHE_VERSION + '-pages';

const BYPASS_HOSTS = [
  'firestore.googleapis.com', 'identitytoolkit.googleapis.com', 'securetoken.googleapis.com',
  'cloudfunctions.net', 'www.googleapis.com'
];
// The Firebase config file name differs between test and production builds, so it is cached at runtime instead.
const PRECACHE_URLS = [
  '/fencing-hub/attendance/', '/fencing-hub/attendance/reports/', '/login.html',
  '/fencing-hub/assets/hub.css?v=7d579cc2', '/fencing-hub/assets/hub-constants.js?v=6f29527d', '/fencing-hub/assets/hub-planned.js?v=5240e187', '/fencing-hub/assets/hub-i18n.js?v=7bcc8a9b',
  '/assets/auth-gate.js', '/assets/pwa-register.js', '/assets/team-saudi-logo.png',
  '/site.webmanifest', '/favicon.ico', '/apple-touch-icon.png',
  '/android-chrome-192x192.png', '/android-chrome-512x512.png',
  '/maskable-icon-192x192.png', '/maskable-icon-512x512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(PAGES_CACHE).then(function (cache) {
      return Promise.all(PRECACHE_URLS.map(function (url) {
        return cache.add(url).catch(function (err) { console.warn('[sw] precache failed for', url, err); });
      }));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf(CACHE_VERSION) !== 0; })
                             .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();   // sent by assets/pwa-register.js
});

function networkFirstPage(request) {
  return fetch(request).then(function (response) {
    if (response && response.status === 200) {
      var copy = response.clone();
      caches.open(PAGES_CACHE).then(function (cache) { cache.put(request, copy); });
    }
    return response;
  }).catch(function () {
    return caches.match(request).then(function (cached) { return cached || caches.match('/fencing-hub/attendance/'); });
  });
}

function staleWhileRevalidate(request) {
  return caches.open(STATIC_CACHE).then(function (cache) {
    return cache.match(request).then(function (cached) {
      var net = fetch(request).then(function (response) {
        if (response && response.status === 200) cache.put(request, response.clone());
        return response;
      }).catch(function () { return cached; });
      return cached || net;
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url = new URL(request.url);
  if (BYPASS_HOSTS.some(function (h) { return url.hostname.indexOf(h) !== -1; })) return;
  if (request.mode === 'navigate' || request.destination === 'document') { event.respondWith(networkFirstPage(request)); return; }
  if (url.pathname === '/site.webmanifest') { event.respondWith(networkFirstPage(request)); return; }
  event.respondWith(staleWhileRevalidate(request));
});
