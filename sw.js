/**
 * ADA Sports — Service Worker
 *
 * Strategy (SAME-ORIGIN GET requests only — everything else is never intercepted):
 *  - HTML pages (navigations): network-first, cached copy, then the "/index.html" shell. This is the ONLY place an HTML fallback is used.
 *  - Manifest: network, then cache, then Response.error() (never HTML).
 *  - Other same-origin assets (icons, /assets/*.js, hub files): stale-while-revalidate; a failed fetch with nothing cached is
 *    Response.error() (never HTML, never undefined).
 *  - Only ok, non-redirected 200 responses are cached for assets; a navigation that was redirected is returned (re-wrapped) but not cached.
 *  - Cross-origin requests (Firebase SDK on gstatic, Google Fonts, googleapis, Polar) and non-GET requests go straight to the network, untouched.
 *  - Firestore / Auth / Cloud Functions / Polar OAuth callback: never intercepted. Firestore's own offline persistence
 *    (enabled in assets/firebase-config.js) handles offline *data*; this service worker only ever handles the offline *app shell*.
 *
 * The /fencing-hub/assets/ entries below carry ?v=<hash> (node scripts/stamp-assets.js): the pages request exactly those
 * URLs, so a changed asset is a new cache key and an old copy is never served for it.
 *
 * Bump CACHE_VERSION on every deploy that changes cached files, so old caches are
 * cleaned up and clients pick up fresh HTML instead of a stale cached copy.
 */

const CACHE_VERSION = 'ada-sports-v67';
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
  '/teamsaudi/',
  '/teamsaudi/index.html',
  '/teamsaudi/signup.html',
  '/teamsaudi/teamsaudi.css',
  '/teamsaudi/ts-i18n.js',
  '/teamsaudi/manifest.webmanifest',
  '/teamsaudi/icon-192.png',
  '/teamsaudi/icon-512.png',
  '/teamsaudi/maskable-192.png',
  '/teamsaudi/maskable-512.png',
  '/teamsaudi/apple-touch-icon.png',
  '/assets/team-saudi-logo.png',
  '/assets/login-core.js',
  '/assets/signup-core.js',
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
  '/assets/plan-copy.js',
  '/assets/invite-code.js',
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
  '/fencing-hub/assets/hub.css?v=f8d2aff9',
  '/fencing-hub/assets/hub-constants.js?v=a627f0ea',
  '/fencing-hub/assets/hub-planned.js?v=bac589a8',
  '/fencing-hub/assets/hub-attendance.js?v=d3a83d4a',
  '/fencing-hub/assets/hub-comments.js?v=07fb562e',
  '/fencing-hub/assets/hub-perf.js?v=6b7faca0',
  '/fencing-hub/assets/hub-i18n.js?v=5a40b2cf',
  '/fencing-hub/athlete-profiles/groups/index.html',
  '/fencing-hub/attendance/index.html',
  '/fencing-hub/attendance/reports/index.html',
  '/fencing-hub/performance/index.html',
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
  '/fencing-hub/periodization/individual/print/',
  '/fencing-hub/performance/'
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
            if (res.redirected) throw new Error('redirected (not cached)');   // never cache a redirected response; the final URL is precached on its own
            return cache.put(url, res);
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
          .filter(function (key) { return key !== STATIC_CACHE && key !== PAGES_CACHE; })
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

function isNavigation(request) { return request.mode === 'navigate' || request.destination === 'document'; }
// Only a plain ok 200 (not redirected, not opaque) may be stored.
function cacheable(res) { return !!res && res.ok === true && res.status === 200 && res.redirected !== true && res.type !== 'opaque' && res.type !== 'opaqueredirect'; }

// Navigations: network, then the cached page, then the app shell. The ONLY request type that may fall back to HTML.
function networkFirstPage(request) {
  return fetch(request)
    .then(function (response) {
      var out = cleanRedirect(response);                        // a redirected response can't be handed to a navigation as it is
      if (cacheable(response)) {
        var copy = out.clone();
        caches.open(PAGES_CACHE).then(function (cache) { cache.put(request, copy); });
      }
      return out;
    })
    .catch(function () {
      return caches.match(request).then(function (cached) {
        return cached || caches.match('/index.html');
      }).then(function (page) { return page || Response.error(); });
    });
}

// Manifest (and any other non-navigation request that must be fresh): network, then cache, then an error. Never HTML.
function networkCacheOrError(request) {
  return fetch(request)
    .then(function (response) {
      if (cacheable(response)) {
        var copy = response.clone();
        caches.open(STATIC_CACHE).then(function (cache) { cache.put(request, copy); });
      }
      return response;
    })
    .catch(function () {
      return caches.match(request).then(function (cached) { return cached || Response.error(); });
    });
}

function staleWhileRevalidate(request) {
  return caches.open(STATIC_CACHE).then(function (cache) {
    // precached files (e.g. /fencing-hub/assets/*?v=<hash>) live in PAGES_CACHE: look there too, so they are served offline
    return cache.match(request).then(function (hit) { return hit || caches.match(request, { cacheName: PAGES_CACHE }); }).then(function (cached) {
      var networkFetch = fetch(request)
        .then(function (response) {
          if (cacheable(response)) {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(function () { return cached || Response.error(); });   // never undefined, never an HTML page
      return cached || networkFetch;
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  var url = new URL(request.url);
  // Same-origin GET only. Cross-origin (gstatic Firebase SDK, fonts, googleapis, Polar) and writes go straight to the network.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (shouldBypass(url)) return; // same-origin paths such as /polar/callback

  if (isNavigation(request)) {
    event.respondWith(networkFirstPage(request));
    return;
  }

  // The manifest drives install-time metadata (start_url, icons, name): freshness matters, but it must never be answered with HTML.
  if (url.pathname === '/site.webmanifest' || url.pathname === '/teamsaudi/manifest.webmanifest') {
    event.respondWith(networkCacheOrError(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});
