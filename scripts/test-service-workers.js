#!/usr/bin/env node
/**
 * Tests for the fetch handlers of BOTH service workers (sw.js and apps/attendance/sw.js). Node built-ins only.
 *
 *   node scripts/test-service-workers.js
 *
 * Each worker is loaded into a vm context with a fake `self`, `caches`, `fetch` and `Response`; fetch events are fired by hand.
 * Rules checked:
 *   - only same-origin GET requests are intercepted: cross-origin (gstatic Firebase SDK, fonts, googleapis, Polar) and POST go straight to the network
 *   - an HTML page is a fallback ONLY for navigations; the manifest and every other asset end in network -> cache -> Response.error()
 *   - a failed asset fetch with nothing cached is Response.error(), never undefined and never HTML
 *   - redirected and non-ok responses are never cached (a redirected navigation is still returned, re-wrapped)
 *   - activate deletes every cache that is not the current one and claims the clients; install calls skipWaiting()
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ORIGIN = 'https://app.test';
const WORKERS = [
  { name: 'sw.js', file: 'sw.js', shell: '/index.html', version: /ada-sports-v(\d+)/, bypassPath: '/polar/callback' },
  { name: 'apps/attendance/sw.js', file: 'apps/attendance/sw.js', shell: '/fencing-hub/attendance/', version: /ts-attendance-v(\d+)/, bypassPath: null }
];
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log('FAIL  ' + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail))); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const abs = u => new URL(typeof u === 'string' ? u : u.url, ORIGIN).href;

/* a minimal Response stand-in with the fields the workers read; clone() returns a copy */
function res(opts) {
  opts = opts || {};
  const r = { ok: opts.ok !== false && (opts.status || 200) >= 200 && (opts.status || 200) < 300, status: opts.status || 200, redirected: !!opts.redirected, type: opts.type || 'basic', statusText: '', headers: {}, body: null, tag: opts.tag || 'asset', html: !!opts.html };
  r.clone = () => Object.assign({}, r, { clone: r.clone });
  return r;
}
function makeWorld(file) {
  const store = {};                                  // cacheName -> Map(url -> response)
  const caches = {
    open: async n => { store[n] = store[n] || new Map(); const m = store[n]; return { put: async (rq, rs) => { m.set(abs(rq), rs); }, match: async rq => m.get(abs(rq)), add: async () => {} }; },
    match: async (rq, o) => { for (const n of Object.keys(store)) { if (o && o.cacheName && n !== o.cacheName) continue; const hit = store[n].get(abs(rq)); if (hit) return hit; } return undefined; },
    keys: async () => Object.keys(store), delete: async n => { const had = n in store; delete store[n]; return had; }
  };
  const handlers = {}; let skipped = 0, claimed = 0, fetchImpl = async () => { throw new TypeError('offline'); }, fetched = [];
  const FakeResponse = function (body, init) { return Object.assign(res({ status: (init && init.status) || 200, tag: 'rewrapped' }), { fromCtor: true }); };
  FakeResponse.error = () => ({ type: 'error', ok: false, status: 0, isError: true, clone() { return this; } });
  const self = { location: { origin: ORIGIN }, addEventListener: (t, fn) => { handlers[t] = fn; }, skipWaiting: () => { skipped++; }, clients: { claim: async () => { claimed++; } } };
  const ctx = vm.createContext({ self, caches, Response: FakeResponse, URL, Promise, console: { warn() {}, log() {}, error() {} }, fetch: (rq) => { fetched.push(typeof rq === 'string' ? rq : rq.url); return fetchImpl(rq); } });
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8'), ctx);
  return {
    store, handlers, setFetch: f => { fetchImpl = f; }, fetched: () => fetched, skipped: () => skipped, claimed: () => claimed,
    put: async (cacheName, url, r) => { (await caches.open(cacheName)).put(url, r); },
    /* fire a fetch event; returns {intercepted, result} (result = what the worker answered with) */
    async fire(url, o) {
      o = o || {};
      const req = { url: abs(url), method: o.method || 'GET', mode: o.mode || 'cors', destination: o.destination || '' };
      let p = null; const ev = { request: req, respondWith: x => { p = Promise.resolve(x); } };
      handlers.fetch(ev);
      const out = { intercepted: p !== null };
      if (p) { try { out.result = await p; } catch (e) { out.error = e; } await sleep(5); }
      return out;
    }
  };
}
const isErr = r => !!r && (r.isError === true || r.type === 'error');

(async () => {
  for (const W of WORKERS) {
    const tag = '[' + W.name + '] ';
    const src = fs.readFileSync(path.resolve(__dirname, '..', W.file), 'utf8');
    const ver = W.version.exec(src);

    /* ---- only same-origin GET is intercepted ---- */
    let w = makeWorld(W.file);
    for (const u of ['https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js', 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore-compat.js', 'https://fonts.googleapis.com/css2?family=Inter', 'https://fonts.gstatic.com/s/inter.woff2', 'https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen', 'https://flow.polaraccesslink.com/x']) {
      const r = await w.fire(u);
      check(tag + 'cross-origin GET is NOT intercepted (goes straight to the network): ' + u.slice(0, 60), !r.intercepted && w.fetched().length === 0, r);
    }
    check(tag + 'cross-origin NAVIGATION is not intercepted either', !(await w.fire('https://flow.polar.com/oauth', { mode: 'navigate', destination: 'document' })).intercepted);
    for (const m of ['POST', 'PUT', 'DELETE', 'PATCH']) check(tag + m + ' (same origin) is not intercepted', !(await w.fire('/api/x', { method: m })).intercepted);
    check(tag + 'a same-origin GET IS intercepted (asset, navigation, manifest)', (await w.fire('/assets/app.js')).intercepted && (await w.fire('/page/', { mode: 'navigate', destination: 'document' })).intercepted && (await w.fire('/site.webmanifest')).intercepted);
    if (W.bypassPath) { w = makeWorld(W.file); check(tag + 'same-origin ' + W.bypassPath + ' is still bypassed (shouldBypass)', !(await w.fire(W.bypassPath + '?code=1')).intercepted); }

    /* ---- a failed asset: Response.error(), never HTML, never undefined ---- */
    w = makeWorld(W.file);
    let r = await w.fire('/assets/app.js');
    check(tag + 'same-origin JS fails, nothing cached -> Response.error() (not undefined, not HTML)', r.intercepted && isErr(r.result) && !r.error, r);
    await w.put('whatever-pages', W.shell, res({ html: true, tag: 'shell' }));
    r = await w.fire('/assets/app.js');
    check(tag + '...even when the HTML shell IS cached: the asset still gets Response.error(), not the page', isErr(r.result) && r.result.html !== true, r);
    r = await w.fire('/assets/app.css?v=abc');
    check(tag + 'same for CSS / images (any non-navigation request)', isErr(r.result));
    w = makeWorld(W.file);
    await w.fire('/assets/app.js');   // fails; now seed the static cache by a successful fetch
    w.setFetch(async () => res({ tag: 'js-v1' }));
    r = await w.fire('/assets/app.js'); await sleep(5);
    check(tag + 'a good response is served and cached (ok, 200, not redirected)', r.result.tag === 'js-v1' && Object.values(w.store).some(m => m.has(abs('/assets/app.js'))));
    w.setFetch(async () => { throw new TypeError('offline'); });
    r = await w.fire('/assets/app.js');
    check(tag + 'offline again: the cached copy is served', r.result && r.result.tag === 'js-v1', r);

    /* ---- the manifest: never HTML ---- */
    w = makeWorld(W.file);
    r = await w.fire('/site.webmanifest');
    check(tag + 'manifest fails, nothing cached -> Response.error(), not HTML', isErr(r.result), r);
    await w.put('x-pages', W.shell, res({ html: true, tag: 'shell' }));
    r = await w.fire('/site.webmanifest');
    check(tag + 'manifest fails while the shell page is cached -> still Response.error() (never the shell)', isErr(r.result) && r.result.tag !== 'shell', r);
    w.setFetch(async () => res({ tag: 'manifest-live' })); r = await w.fire('/site.webmanifest');
    check(tag + 'manifest online: the network copy, network-first', r.result.tag === 'manifest-live');
    w.setFetch(async () => { throw new TypeError('offline'); }); r = await w.fire('/site.webmanifest');
    check(tag + 'manifest offline: its own cached copy (not the shell)', r.result && r.result.tag === 'manifest-live', r);

    /* ---- navigations: the ONLY request with an HTML fallback ---- */
    w = makeWorld(W.file);
    w.setFetch(async () => res({ tag: 'page-live', html: true })); await w.fire('/fencing-hub/attendance/reports/', { mode: 'navigate', destination: 'document' });
    w.setFetch(async () => { throw new TypeError('offline'); });
    r = await w.fire('/fencing-hub/attendance/reports/', { mode: 'navigate', destination: 'document' });
    check(tag + 'navigation offline -> the cached copy of THAT page', r.result && r.result.tag === 'page-live', r);
    await w.put('x-pages', W.shell, res({ html: true, tag: 'shell' }));
    r = await w.fire('/some/other/page/', { mode: 'navigate', destination: 'document' });
    check(tag + 'navigation offline, page not cached -> the app shell (' + W.shell + ')', r.result && r.result.tag === 'shell', r);
    r = await w.fire('/other/', { destination: 'document' });
    check(tag + 'destination "document" counts as a navigation too', r.result && r.result.tag === 'shell');
    w = makeWorld(W.file);
    r = await w.fire('/x/', { mode: 'navigate', destination: 'document' });
    check(tag + 'navigation offline with nothing cached at all -> Response.error() (never undefined)', isErr(r.result) && !r.error, r);

    /* ---- never cache redirected / non-ok responses ---- */
    w = makeWorld(W.file);
    w.setFetch(async () => res({ redirected: true, tag: 'redir' })); r = await w.fire('/assets/moved.js'); await sleep(5);
    check(tag + 'a redirected asset response is returned but NOT cached', r.result.tag === 'redir' && !Object.values(w.store).some(m => m.has(abs('/assets/moved.js'))));
    for (const st of [404, 500, 503]) {
      w.setFetch(async () => res({ status: st, ok: false, tag: 'bad' })); r = await w.fire('/assets/bad' + st + '.js'); await sleep(5);
      check(tag + 'a ' + st + ' asset response is returned but NOT cached', r.result.tag === 'bad' && !Object.values(w.store).some(m => m.has(abs('/assets/bad' + st + '.js'))));
    }
    w.setFetch(async () => res({ type: 'opaque', status: 0, ok: false, tag: 'opaque' })); r = await w.fire('/assets/o.js'); await sleep(5);
    check(tag + 'an opaque response is not cached', !Object.values(w.store).some(m => m.has(abs('/assets/o.js'))));
    w.setFetch(async () => res({ redirected: true, tag: 'redirected-page', html: true })); r = await w.fire('/old/index.html', { mode: 'navigate', destination: 'document' }); await sleep(5);
    check(tag + 'a redirected NAVIGATION is returned (re-wrapped by cleanRedirect) but NOT cached', r.result && r.result.fromCtor === true && !Object.values(w.store).some(m => m.has(abs('/old/index.html'))), r);
    w.setFetch(async () => res({ status: 500, ok: false, tag: 'err-page', html: true })); await w.fire('/err/', { mode: 'navigate', destination: 'document' }); await sleep(5);
    check(tag + 'a 500 navigation response is not cached', !Object.values(w.store).some(m => m.has(abs('/err/'))));
    w.setFetch(async () => res({ tag: 'ok-page', html: true })); await w.fire('/ok/', { mode: 'navigate', destination: 'document' }); await sleep(5);
    check(tag + 'an ok navigation response IS cached (offline copy)', Object.values(w.store).some(m => m.has(abs('/ok/'))));

    /* ---- lifecycle ---- */
    w = makeWorld(W.file);
    w.setFetch(async () => res({ tag: 'p' }));
    let waited = null; w.handlers.install({ waitUntil: p => { waited = p; } }); await waited;
    check(tag + 'install calls skipWaiting() (phones holding the old worker switch on the next load)', w.skipped() >= 1);
    const names = Object.keys(w.store);
    check(tag + 'install fills the pages cache of the CURRENT version only', names.length === 1 && names[0].indexOf(ver[0]) === 0, names);
    await w.put('ada-sports-v1-static', '/a', res()); await w.put('ts-attendance-v1-pages', '/a', res()); await w.put('ada-sports-v15-pages', '/a', res()); await w.put('ts-attendance-v6-static', '/a', res()); await w.put('foreign', '/a', res());
    await w.put(ver[0] + '-static', '/a', res());
    waited = null; w.handlers.activate({ waitUntil: p => { waited = p; } }); await waited;
    const left = Object.keys(w.store).sort();
    check(tag + 'activate deletes EVERY cache that is not the current version (old versions, other names, v1 vs v16 prefixes) and keeps the current ones', left.every(n => n.indexOf(ver[0] + '-') === 0) && left.indexOf(ver[0] + '-static') > -1, left);
    check(tag + 'activate claims the clients', w.claimed() === 1);
    waited = null; await w.handlers.message({ data: { type: 'SKIP_WAITING' } });
    check(tag + 'the SKIP_WAITING message still activates a waiting worker', w.skipped() >= 2);
  }
  console.log('test-service-workers: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH', e && e.stack || e); process.exit(1); });
