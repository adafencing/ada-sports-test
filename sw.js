/**
 * ADA Sports — Service Worker
 *
 * Strategy:
 *  - HTML pages (navigations): network-first, cache fallback, offline fallback to "/".
 *  - Same-origin static assets (icons, manifest, /assets/*.js): stale-while-revalidate.
 *  - Cross-origin static assets (Google Fonts, Firebase SDK CDN): stale-while-revalidate.
 *  - Firestore / Auth / Cloud Functions / Polar OAuth callback: NEVER intercepted —
 *    these must always hit the live network. Firestore's own offline persistence
 *    (enabled in assets/firebase-config.js) handles offline *data*; this service
 *    worker only ever handles offline *app shell*.
 *
 * The /fencing-hub/assets/ entries below carry ?v=<hash> (node scripts/stamp-assets.js): the pages request exactly those
 * URLs, so a changed asset is a new cache key and an old copy is never served for it.
 *
 * Bump CACHE_VERSION on every deploy that changes cached files, so old caches are
 * cleaned up and clients pick up fresh HTML instead of a stale cached copy.
 */

const CACHE_VERSION = 'ada-sports-v12';
const STATIC_CACHE = CACHE_VERSION + '-static';
const PAGES_CACHE = CACHE_VERSION + '-pages';

// Never intercept these — always go straight to the network.
const BYPASS_HOSTS = [
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'cloudfunctions.net',
  'www.googleapis.com',
  'polaraccesslink.com',
  'polarremote.com',
  'flow.polar.com'
];
const BYPASS_PATHS = ['/polar/callback'];

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/login.html',
  '/signup.html',
  '/privacy-policy.html',
  '/terms.html',
  '/site.webmanifest',
  '/favicon.ico',
  '/favicon-16x16.png',
  '/favicon-32x32.png',
  '/apple-touch-icon.png',
  '/android-chrome-192x192.png',
  '/android-chrome-512x512.png',
  '/maskable-icon-192x192.png',
  '/maskable-icon-512x512.png',
  '/assets/ada-logo-black.svg',
  '/assets/firebase-config.js',
  '/assets/auth-gate.js',
  '/assets/pwa-register.js',
  '/trial/individual/',
  '/trial/individual/index.html',
  '/trial/team/',
  '/trial/team/index.html',
  '/fencing/athlete.html',
  '/fencing/coach-desktop.html',
  '/fencing/coach-mobile.html',
  '/handball/athlete.html',
  '/handball/coach-desktop.html',
  '/handball/coach-mobile.html',
  '/individual-general/athlete.html',
  '/individual-general/coach-desktop.html',
  '/individual-general/coach-mobile.html',
  '/squash/athlete.html',
  '/squash/coach-desktop.html',
  '/squash/coach-mobile.html',
  '/table-tennis/athlete.html',
  '/table-tennis/coach-desktop.html',
  '/table-tennis/coach-mobile.html',
  '/team-sport/athlete.html',
  '/team-sport/coach-desktop.html',
  '/team-sport/coach-mobile.html',
  '/fencing-hub/index.html',
  '/fencing-hub/assets/hub.css?v=7d579cc2',
  '/fencing-hub/assets/hub-constants.js?v=6f29527d',
  '/fencing-hub/assets/hub-planned.js?v=465d534b',
  '/fencing-hub/assets/hub-i18n.js?v=bcbf8e7d',
  '/fencing-hub/athlete-profiles/groups/index.html',
  '/fencing-hub/attendance/index.html',
  '/fencing-hub/attendance/reports/index.html',
  // every hub page by the URL a navigation requests (trailing slash), so each is served offline
  '/fencing-hub/',
  '/fencing-hub/athlete-profiles/',
  '/fencing-hub/athlete-profiles/athlete/',
  '/fencing-hub/athlete-profiles/groups/',
  '/fencing-hub/attendance/',
  '/fencing-hub/attendance/reports/',
  '/fencing-hub/periodization/',
  '/fencing-hub/periodization/season/',
  '/fencing-hub/periodization/mesocycle/',
  '/fencing-hub/periodization/weeks/',
  '/fencing-hub/periodization/individual/',
  '/fencing-hub/periodization/individual/print/'
];

// A response that followed a redirect (e.g. /x/index.html -> /x/) can't be
// served to a navigation request — the browser rejects it. Re-wrap it as a
// plain response before caching or returning it.
function cleanRedirect(res) {
  if (res && res.redirected === true) {
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
  }
  return res;
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(PAGES_CACHE).then(function (cache) {
      // Cache each URL independently so one missing/failed file (e.g. a route
      // that 404s in this environment) never aborts the whole precache.
      return Promise.allSettled(
        PRECACHE_URLS.map(function (url) {
          return fetch(url).then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return cache.put(url, cleanRedirect(res));
          }).catch(function (err) {
            console.warn('[sw] precache failed for', url, err);
          });
        })
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (key) { return key.indexOf(CACHE_VERSION) !== 0; })
          .map(function (key) { return caches.delete(key); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

// Let the page trigger an immediate activation after showing an
// "update available" prompt (see assets/pwa-register.js).
self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function shouldBypass(url) {
  if (BYPASS_HOSTS.some(function (h) { return url.hostname.indexOf(h) !== -1; })) return true;
  if (BYPASS_PATHS.some(function (p) { return url.pathname.indexOf(p) === 0; })) return true;
  return false;
}

function networkFirstPage(request) {
  return fetch(request)
    .then(function (response) {
      response = cleanRedirect(response);
      var copy = response.clone();
      caches.open(PAGES_CACHE).then(function (cache) { cache.put(request, copy); });
      return response;
    })
    .catch(function () {
      return caches.match(request).then(function (cached) {
        return cached || caches.match('/index.html');
      });
    });
}

function staleWhileRevalidate(request) {
  return caches.open(STATIC_CACHE).then(function (cache) {
    // precached files (e.g. /fencing-hub/assets/*?v=<hash>) live in PAGES_CACHE: look there too, so they are served offline
    return cache.match(request).then(function (hit) { return hit || caches.match(request, { cacheName: PAGES_CACHE }); }).then(function (cached) {
      var networkFetch = fetch(request)
        .then(function (response) {
          if (response && response.status === 200) {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(function () { return cached; });
      return cached || networkFetch;
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return; // never intercept writes

  var url = new URL(request.url);
  if (shouldBypass(url)) return; // let the browser handle it natively

  var isNavigation = request.mode === 'navigate' || request.destination === 'document';
  if (isNavigation) {
    event.respondWith(networkFirstPage(request));
    return;
  }

  // The manifest drives install-time metadata (start_url, icons, name).
  // Freshness matters far more than offline availability here, so it gets
  // the same network-first treatment as pages rather than
  // stale-while-revalidate — a stale cached manifest can otherwise persist
  // silently for a while after a change, since SW-update detection only
  // fires when sw.js itself changes, not when cached data goes stale.
  if (url.pathname === '/site.webmanifest') {
    event.respondWith(networkFirstPage(request));
    return;
  }

  // Same-origin static assets and cross-origin CDN assets (fonts, Firebase SDK)
  event.respondWith(staleWhileRevalidate(request));
});
