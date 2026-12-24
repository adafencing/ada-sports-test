/**
 * Team Saudi Attendance — minimal service worker.
 *  - SAME-ORIGIN GET requests only; cross-origin (Firebase SDK on gstatic, fonts, googleapis) and writes are never intercepted.
 *  - Page navigations: network-first, cached copy, then the attendance shell — the ONLY HTML fallback.
 *  - Manifest: network, cache, then Response.error() (never HTML).  Other same-origin assets: stale-while-revalidate, Response.error() when
 *    the fetch fails with nothing cached (never HTML, never undefined).  Only ok, non-redirected 200 responses are cached.
 *  - Firestore / Auth / Functions traffic is NEVER intercepted (Firestore has its own offline persistence).
 * The /fencing-hub/assets/ entries carry ?v=<hash> (node scripts/stamp-assets.js); pages request exactly those URLs, so the
 * cache key changes whenever an asset changes (cache.match uses the full URL, query included).
 * Bump CACHE_VERSION when this file's behaviour or the precache list changes.
 */
const CACHE_VERSION = 'ts-attendance-v35';
const STATIC_CACHE = CACHE_VERSION + '-static';
const PAGES_CACHE = CACHE_VERSION + '-pages';

const BYPASS_HOSTS = [
  'firestore.googleapis.com', 'identitytoolkit.googleapis.com', 'securetoken.googleapis.com',
  'cloudfunctions.net', 'www.googleapis.com'
];
// The Firebase config file name differs between test and production builds, so it is cached at runtime instead.
const PRECACHE_URLS = [
  '/fencing-hub/attendance/', '/fencing-hub/attendance/reports/', '/login.html',
  '/fencing-hub/assets/hub.css?v=49c8a2d3', '/fencing-hub/assets/hub-constants.js?v=a627f0ea', '/fencing-hub/assets/hub-planned.js?v=546ae069', '/fencing-hub/assets/hub-attendance.js?v=ef913f4f', '/fencing-hub/assets/hub-i18n.js?v=e15e96bf',
  '/assets/auth-gate.js', '/assets/pwa-register.js', '/assets/team-saudi-logo.png',
  '/site.webmanifest', '/favicon.ico', '/apple-touch-icon.png',
  '/android-chrome-192x192.png', '/android-chrome-512x512.png',
  '/maskable-icon-192x192.png', '/maskable-icon-512x512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(PAGES_CACHE).then(function (cache) {
      return Promise.all(PRECACHE_URLS.map(function (url) {
        return fetch(url).then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          if (res.redirected) throw new Error('redirected (not cached)');   // never cache a redirected response
          return cache.put(url, res);
        }).catch(function (err) { console.warn('[sw] precache failed for', url, err); });
      }));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== STATIC_CACHE && k !== PAGES_CACHE; })
                             .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();   // sent by assets/pwa-register.js
});

function isNavigation(request) { return request.mode === 'navigate' || request.destination === 'document'; }
function cleanRedirect(res) {                      // a redirected response can't be handed to a navigation as it is
  if (res && res.redirected === true) return new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
  return res;
}
function cacheable(res) { return !!res && res.ok === true && res.status === 200 && res.redirected !== true && res.type !== 'opaque' && res.type !== 'opaqueredirect'; }

// Navigations: network, then the cached page, then the attendance shell. The ONLY request type that may fall back to HTML.
function networkFirstPage(request) {
  return fetch(request).then(function (response) {
    var out = cleanRedirect(response);
    if (cacheable(response)) {
      var copy = out.clone();
      caches.open(PAGES_CACHE).then(function (cache) { cache.put(request, copy); });
    }
    return out;
  }).catch(function () {
    return caches.match(request).then(function (cached) { return cached || caches.match('/fencing-hub/attendance/'); })
      .then(function (page) { return page || Response.error(); });
  });
}

// Manifest: network, then cache, then an error. Never HTML.
function networkCacheOrError(request) {
  return fetch(request).then(function (response) {
    if (cacheable(response)) {
      var copy = response.clone();
      caches.open(STATIC_CACHE).then(function (cache) { cache.put(request, copy); });
    }
    return response;
  }).catch(function () {
    return caches.match(request).then(function (cached) { return cached || Response.error(); });
  });
}

function staleWhileRevalidate(request) {
  return caches.open(STATIC_CACHE).then(function (cache) {
    return cache.match(request).then(function (hit) { return hit || caches.match(request, { cacheName: PAGES_CACHE }); }).then(function (cached) {
      var net = fetch(request).then(function (response) {
        if (cacheable(response)) cache.put(request, response.clone());
        return response;
      }).catch(function () { return cached || Response.error(); });      // never undefined, never an HTML page
      return cached || net;
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  var url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;   // same-origin GET only
  if (BYPASS_HOSTS.some(function (h) { return url.hostname.indexOf(h) !== -1; })) return;
  if (isNavigation(request)) { event.respondWith(networkFirstPage(request)); return; }
  if (url.pathname === '/site.webmanifest') { event.respondWith(networkCacheOrError(request)); return; }
  event.respondWith(staleWhileRevalidate(request));
});
