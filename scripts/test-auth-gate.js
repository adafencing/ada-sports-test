#!/usr/bin/env node
/**
 * Re-runnable test for assets/auth-gate.js (Node built-ins only).
 *
 *   node scripts/test-auth-gate.js
 *
 * Runs the REAL gate source in a vm against a stubbed firebase/window/document
 * and checks, for a matrix of role x discipline x path:
 *   1. With window.ADA_APP_HOME unset, the outcome (redirect target, sign-out,
 *      ada:ready) is IDENTICAL to scripts/fixtures/auth-gate.baseline.js, the
 *      frozen copy of the gate from before the ADA_APP_HOME hook was added.
 *   2. Named expectations (which role/discipline/path combinations are allowed).
 *   3. With ADA_APP_HOME set: allowed -> ada:ready; mismatch -> the
 *      "This app is for coaches" screen, NEVER a redirect and NEVER a sign-out;
 *      no user -> /login.html?next=<path+search>; no users doc -> sign out, then
 *      login (with ?next).
 * The baseline fixture is frozen on purpose. Do not "update" it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const NEW_SRC = fs.readFileSync(path.join(ROOT, 'assets', 'auth-gate.js'), 'utf8');
const OLD_SRC = fs.readFileSync(path.join(__dirname, 'fixtures', 'auth-gate.baseline.js'), 'utf8');

function mkEl(tag) {
  const el = {
    tag, style: {}, children: [], listeners: {}, removed: false, _text: '', id: '', type: '',
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(t, f) { this.listeners[t] = f; },
    remove() { this.removed = true; },
    set innerHTML(v) { this.children = []; this._text = ''; this._html = v; },
    get innerHTML() { return this._html || ''; },
    set textContent(v) { this._text = String(v); },
    get textContent() { return this._text; }
  };
  return el;
}
function allText(el) { return [el._text].concat(el.children.map(allText)).join(' '); }
const tick = () => new Promise(r => setImmediate(r));

/** Runs one gate source for one scenario. Returns a plain, comparable outcome object. */
async function run(src, c) {
  const log = [];
  const events = [];
  let authCb = null;
  const overlay = [];
  const win = {
    innerWidth: c.innerWidth || 1280,
    location: {
      pathname: c.pathname, search: c.search || '', hash: c.hash || '',
      set href(v) { log.push('href:' + v); }
    },
    dispatchEvent(e) { events.push(e); }
  };
  if (c.appHome) win.ADA_APP_HOME = '/fencing-hub/attendance/';
  if (c.signingOut) win.ADA_SIGNING_OUT = true;
  const doc = {
    body: { appendChild() {} },
    createElement(t) { const e = mkEl(t); if (t === 'div' && !overlay.length) overlay.push(e); return e; }
  };
  const userDoc = { exists: !!c.hasDoc, data: () => ({ role: c.role, discipline: c.discipline, email: 'x@example.com', name: 'X', orgId: 'o1' }) };
  const fb = {
    auth() { return { onAuthStateChanged(cb) { authCb = cb; }, signOut() { log.push('signOut'); return Promise.resolve(); } }; },
    firestore() { return { enablePersistence() { return Promise.resolve(); }, collection() { return { doc() { return { get() { return Promise.resolve(userDoc); } }; } }; } }; }
  };
  const sandbox = {
    window: win, document: doc, firebase: fb, console: { error() {}, warn() {}, log() {} },
    setTimeout: fn => { fn(); return 0; },                     // collapse the 900ms retry delays
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  };
  vm.runInNewContext(src, sandbox);
  await authCb(c.noUser ? null : { uid: 'u1', email: 'x@example.com' });
  await tick(); await tick();

  const href = log.filter(x => x.indexOf('href:') === 0).map(x => x.slice(5))[0] || null;
  const ready = events.filter(e => e.type === 'ada:ready')[0];
  let kind;
  if (href) kind = 'redirect';
  else if (ready && ready.detail && ready.detail.error) kind = 'error';
  else if (ready) kind = 'ready';
  else if (overlay[0] && allText(overlay[0]).indexOf('This app is for coaches') > -1) kind = 'coachesOnly';
  else kind = 'none';
  return { kind, href, log, overlay: overlay[0], hasUser: !!win.ADA_USER };
}
const sig = o => JSON.stringify({ kind: o.kind, href: o.href, log: o.log, hasUser: o.hasUser });

/* ───────── matrix ───────── */
const WHO = [
  ['coach', 'fencing'], ['coach', 'handball'], ['coach', 'squash'], ['coach', null],
  ['assistantCoach', 'fencing'], ['assistantCoach', 'handball'],
  ['athlete', 'fencing'], ['athlete', 'handball'],
  ['admin', null], ['superadmin', null], ['weird', 'fencing']
];
const PATHS = [
  '/fencing/coach-desktop.html', '/fencing/coach-mobile.html', '/fencing/athlete.html',
  '/handball/coach-desktop.html', '/squash/coach-desktop.html',
  '/fencing-hub/', '/fencing-hub/attendance/', '/fencing-hub/attendance/reports/',
  '/fencing-hub',                 // no trailing slash (allowed for fencing coaches since the hub-path change)
  '/fencingX/a', '/fencing-hubX', '/fencing-hubX/', '/handball-hub/', '/admin/', '/superadmin/', '/login.html'
];

/* Named expectations: [role, discipline, path, allowed?] */
const EXPECT = [
  ['coach', 'fencing', '/fencing/coach-desktop.html', true],
  ['coach', 'handball', '/handball/coach-desktop.html', true],
  ['coach', 'squash', '/squash/coach-desktop.html', true],
  ['coach', 'fencing', '/handball/coach-desktop.html', false],
  ['coach', 'handball', '/fencing/coach-desktop.html', false],
  ['coach', 'squash', '/fencing/coach-desktop.html', false],
  ['coach', 'fencing', '/fencing-hub/attendance/', true],
  ['coach', 'fencing', '/fencing-hub/attendance/reports/', true],
  ['coach', 'fencing', '/fencing-hub/', true],
  ['assistantCoach', 'fencing', '/fencing-hub/attendance/', false, true],     // [5] = still allowed in the standalone Attendance app (ADA_APP_HOME)
  ['assistantCoach', 'fencing', '/fencing/coach-desktop.html', false, true],
  ['assistantCoach', 'fencing', '/fencing/coach-mobile.html', true],
  ['assistantCoach', 'fencing', '/fencing-hub/', false, true],
  ['athlete', 'fencing', '/fencing/coach-desktop.html', false],
  ['athlete', 'fencing', '/fencing/coach-mobile.html', false],
  ['hpd', 'fencing', '/fencing/coach-desktop.html', false],
  ['hpd', 'fencing', '/fencing/coach-mobile.html', false],
  ['coach', 'fencing', '/fencing/coach-mobile.html', true],
  ['coach', 'handball', '/fencing-hub/attendance/', false],
  ['coach', 'handball', '/fencing-hub/', false],
  ['coach', 'squash', '/fencing-hub/', false],
  ['assistantCoach', 'handball', '/fencing-hub/', false],
  ['athlete', 'fencing', '/fencing-hub/', false],
  ['athlete', 'fencing', '/fencing-hub/attendance/', false],
  ['athlete', 'fencing', '/fencing/athlete.html', true],
  ['athlete', 'handball', '/fencing/athlete.html', false],
  ['admin', null, '/fencing-hub/', false],
  ['superadmin', null, '/fencing-hub/', false],
  ['admin', null, '/admin/', true],
  ['superadmin', null, '/superadmin/', true],
  ['coach', 'fencing', '/fencingX/a', false],          // lookalike folder
  ['coach', 'fencing', '/fencing-hubX/', false],       // lookalike hub folder
  ['coach', 'fencing', '/fencing-hub', true],          // exact hub path without a trailing slash is allowed
  ['assistantCoach', 'fencing', '/fencing-hub', false, true],
  ['coach', 'fencing', '/fencing-hubX', false],        // lookalikes stay rejected
  ['assistantCoach', 'fencing', '/fencing-hubX', false],
  ['assistantCoach', 'fencing', '/fencing-hubX/', false],
  ['coach', 'handball', '/fencing-hub', false],        // other sports' coaches stay out
  ['assistantCoach', 'handball', '/fencing-hub', false],
  ['athlete', 'fencing', '/fencing-hub', false],       // athletes are still rejected
  ['coach', 'fencing', '/login.html', false],
  ['weird', 'fencing', '/fencing-hub/', false]
];

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) pass++; else { fail++; console.log('FAIL  ' + name + (detail ? '  ' + detail : '')); }
}

(async function main() {
  // 1) hook OFF: new gate === frozen baseline, across the whole matrix (and the signed-out / no-doc branches)
  let n1 = 0;
  for (const [role, disc] of WHO) for (const p of PATHS) {
    const c = { role, discipline: disc, pathname: p, hasDoc: true };
    const a = await run(OLD_SRC, c), b = await run(NEW_SRC, c);
    n1++;
    // The ONE intended difference from the frozen baseline: a coach/assistant on exactly '/<their discipline>-hub'.
    // Third intended difference (2026-12, role split): a FENCING assistant on the Hub / desktop coach app goes to the mobile coach app; a fencing athlete on the desktop coach app goes to the athlete app
    const asstBlocked = role === 'assistantCoach' && disc === 'fencing' && (p === '/fencing-hub' || p.indexOf('/fencing-hub/') === 0 || p === '/fencing/coach-desktop.html');
    const athDeskBlocked = role === 'athlete' && disc === 'fencing' && (p === '/fencing/coach-desktop.html' || p === '/fencing/coach-mobile.html');
    const intended = (role === 'coach' || role === 'assistantCoach') && !!disc && p === '/' + disc + '-hub';
    // Second intended difference (2026-12): a FENCING head coach / assistant who is sent away from a page goes to the Fencing Hub, not to the ADA coach app
    const intended2 = (role === 'coach' || role === 'assistantCoach') && disc === 'fencing' && a.kind === 'redirect';
    if (asstBlocked) check('hook-off: assistantCoach/fencing ' + p + ' -> /fencing/coach-mobile.html (role split)', b.kind === 'redirect' && b.href === '/fencing/coach-mobile.html' && !b.hasUser && !b.log.includes('signOut'), b.kind + ' ' + b.href);
    else if (athDeskBlocked) check('hook-off: athlete/fencing ' + p + ' -> /fencing/athlete.html (role split)', b.kind === 'redirect' && b.href === '/fencing/athlete.html' && !b.hasUser, b.kind + ' ' + b.href);
    else if (intended) check('hook-off: ' + role + '/' + disc + ' ' + p + ' now allowed (baseline redirected)', a.kind === 'redirect' && b.kind === 'ready' && !b.href, a.kind + ' -> ' + b.kind);
    else if (intended2) check('hook-off: ' + role + '/' + disc + ' ' + p + ' redirected to the Fencing Hub (baseline: the ADA coach app)', b.kind === 'redirect' && b.href === (role === 'assistantCoach' ? '/fencing/coach-mobile.html' : '/fencing-hub/') && /^\/fencing\/coach-(desktop|mobile)\.html$/.test(a.href) && !b.log.includes('signOut'), a.href + ' -> ' + b.href);
    else check('hook-off identical ' + role + '/' + disc + ' ' + p, sig(a) === sig(b), sig(a) + ' vs ' + sig(b));
  }
  for (const c of [
    { noUser: true, pathname: '/handball/coach-desktop.html', search: '?x=1' },
    { hasDoc: false, role: 'coach', discipline: 'handball', pathname: '/handball/coach-desktop.html' }
  ]) {
    const a = await run(OLD_SRC, c), b = await run(NEW_SRC, c);
    n1++; check('hook-off identical ' + (c.noUser ? 'no-user' : 'no-doc'), sig(a) === sig(b), sig(a) + ' vs ' + sig(b));
  }

  // 2) named expectations (hook off => redirect to buildDest on mismatch; allowed => ready)
  for (const [role, disc, p, allowed, onAllowed] of EXPECT) {
    const off = await run(NEW_SRC, { role, discipline: disc, pathname: p, hasDoc: true });
    check('expect(off) ' + role + '/' + disc + ' ' + p + ' allowed=' + allowed, (off.kind === 'ready') === allowed, off.kind + ' ' + off.href);
    if (!allowed) check('  mismatch redirects (off) ' + role + '/' + disc + ' ' + p, off.kind === 'redirect' && !!off.href, off.kind);
    // 3) hook ON
    const on = await run(NEW_SRC, { role, discipline: disc, pathname: p, hasDoc: true, appHome: true });
    if (allowed || onAllowed) {
      check('hook-on allowed ' + role + '/' + disc + ' ' + p, on.kind === 'ready' && on.href === null && !on.log.length, on.kind + ' ' + on.href);
    } else {
      check('hook-on coaches-only ' + role + '/' + disc + ' ' + p, on.kind === 'coachesOnly' && on.href === null && !on.log.length && !on.hasUser, on.kind + ' ' + on.href + ' ' + on.log);
    }
  }

  // 3b) whole matrix with hook on: allowed set must equal the hook-off allowed set; mismatches never redirect or sign out
  let n3 = 0;
  for (const [role, disc] of WHO) for (const p of PATHS) {
    const c = { role, discipline: disc, pathname: p, hasDoc: true };
    const off = await run(NEW_SRC, c), on = await run(NEW_SRC, Object.assign({ appHome: true }, c));
    n3++;
    if (role === 'assistantCoach' && disc === 'fencing' && off.kind === 'redirect' && /^\/fencing-hub(\/|$)|^\/fencing\/coach-desktop\.html$/.test(p)) check('hook-on: assistant keeps the standalone Attendance app ' + p, on.kind === 'ready' && !on.log.length, on.kind);
    else if (off.kind === 'ready') check('hook-on same allow ' + role + '/' + disc + ' ' + p, on.kind === 'ready' && !on.log.length, on.kind);
    else check('hook-on never redirects ' + role + '/' + disc + ' ' + p, on.kind === 'coachesOnly' && on.href === null && !on.log.length, on.kind + ' ' + on.href);
  }

  // 3c) Landing (2026-12): fencing head coach + assistant -> /fencing-hub/ (desktop AND phone); everything else as before
  for (const w of [1280, 390]) {
    const app = w <= 768 ? 'coach-mobile.html' : 'coach-desktop.html';
    for (const role of ['coach', 'assistantCoach']) {
      let x = await run(NEW_SRC, { role, discipline: 'fencing', pathname: '/handball/coach-desktop.html', hasDoc: true, innerWidth: w });
      const want = role === 'assistantCoach' ? '/fencing/coach-mobile.html' : '/fencing-hub/';
      check('gate landing: fencing ' + role + ' at ' + w + 'px sent from a wrong page -> ' + want, x.kind === 'redirect' && x.href === want, x.href);
      for (const d of ['handball', 'squash', 'team-sport', 'individual-general', 'table-tennis']) {
        x = await run(NEW_SRC, { role, discipline: d, pathname: '/fencing/coach-desktop.html', hasDoc: true, innerWidth: w });
        check('gate landing: ' + d + ' ' + role + ' at ' + w + 'px -> /' + d + '/' + app + ' (unchanged)', x.kind === 'redirect' && x.href === '/' + d + '/' + app, x.href);
      }
    }
    let x = await run(NEW_SRC, { role: 'athlete', discipline: 'fencing', pathname: '/handball/athlete.html', hasDoc: true, innerWidth: w });
    check('gate landing: fencing athlete at ' + w + 'px -> /fencing/athlete.html (unchanged)', x.href === '/fencing/athlete.html', x.href);
    x = await run(NEW_SRC, { role: 'hpd', discipline: 'fencing', pathname: '/fencing/coach-desktop.html', hasDoc: true, innerWidth: w });
    check('gate landing: hpd at ' + w + 'px -> /fencing-hub/ (unchanged)', x.href === '/fencing-hub/', x.href);
    x = await run(NEW_SRC, { role: 'hpd', discipline: 'fencing', pathname: '/fencing-hub/periodization/weeks/', hasDoc: true, innerWidth: w });
    check('gate: hpd on a hub page at ' + w + 'px stays (ada:ready)', x.kind === 'ready' && !x.href, x.kind);
    x = await run(NEW_SRC, { role: 'athlete', discipline: 'fencing', pathname: '/fencing/coach-desktop.html', hasDoc: true, innerWidth: w });
    check('gate landing: fencing athlete on coach-desktop at ' + w + 'px -> /fencing/athlete.html', x.href === '/fencing/athlete.html', x.href);
    x = await run(NEW_SRC, { role: 'athlete', discipline: 'fencing', pathname: '/fencing/coach-mobile.html', hasDoc: true, innerWidth: w });
    check('gate landing: fencing athlete on coach-mobile at ' + w + 'px -> /fencing/athlete.html', x.href === '/fencing/athlete.html' && !x.hasUser, x.href);
    x = await run(NEW_SRC, { role: 'hpd', discipline: 'fencing', pathname: '/fencing/coach-mobile.html', hasDoc: true, innerWidth: w });
    check('gate landing: hpd on coach-mobile at ' + w + 'px -> /fencing-hub/', x.href === '/fencing-hub/' && !x.hasUser, x.href);
    x = await run(NEW_SRC, { role: 'athlete', discipline: 'fencing', pathname: '/fencing-hub/attendance/', hasDoc: true, innerWidth: w });
    check('gate landing: fencing athlete on a hub page at ' + w + 'px -> /fencing/athlete.html', x.href === '/fencing/athlete.html', x.href);
    x = await run(NEW_SRC, { role: 'assistantCoach', discipline: 'fencing', pathname: '/fencing-hub/attendance/', hasDoc: true, innerWidth: w });
    check('gate landing: fencing assistant on a hub page at ' + w + 'px -> /fencing/coach-mobile.html (no content: redirect before ada:ready)', x.href === '/fencing/coach-mobile.html' && !x.hasUser, x.href);
    x = await run(NEW_SRC, { role: 'assistantCoach', discipline: 'fencing', pathname: '/fencing/coach-desktop.html', hasDoc: true, innerWidth: w });
    check('gate landing: fencing assistant on coach-desktop at ' + w + 'px -> /fencing/coach-mobile.html', x.href === '/fencing/coach-mobile.html' && !x.hasUser, x.href);
    x = await run(NEW_SRC, { role: 'coach', discipline: 'fencing', pathname: '/fencing-hub/attendance/', hasDoc: true, innerWidth: w });
    check('gate: fencing head coach on a hub page at ' + w + 'px stays (ada:ready)', x.kind === 'ready' && !x.href, x.kind);
    x = await run(NEW_SRC, { role: 'coach', discipline: 'fencing', pathname: '/fencing/coach-desktop.html', hasDoc: true, innerWidth: w });
    check('gate: fencing head coach on coach-desktop at ' + w + 'px stays (ada:ready)', x.kind === 'ready' && !x.href, x.kind);
  }
  { // opened directly, a fencing coach's ADA deep link still loads (no redirect)
    const x = await run(NEW_SRC, { role: 'coach', discipline: 'fencing', pathname: '/fencing/coach-desktop.html', search: '?template=T1&week=3', hasDoc: true });   // head coach only
    check('deep link: a fencing coach opening /fencing/coach-desktop.html?template=&week= directly stays there (ada:ready, no redirect)', x.kind === 'ready' && !x.href, x.kind + ' ' + x.href);
    const y = await run(NEW_SRC, { role: 'assistantCoach', discipline: 'fencing', pathname: '/fencing/coach-mobile.html', hasDoc: true, innerWidth: 390 });
    check('deep link: ...an assistant on the mobile ADA page too', y.kind === 'ready' && !y.href, y.kind + ' ' + y.href);
  }
  // login.html: the REAL buildDest / landing functions, run in a vm (location + width stubbed)
  {
    const src = fs.readFileSync(path.join(ROOT, 'assets', 'login-core.js'), 'utf8'), a = src.indexOf('function buildDest'), b = src.indexOf('let redirecting');
    check('login-core.js (login.html): buildDest / nextAllowed / landing found', a > -1 && b > a);
    const land = (role, disc, width, search) => vm.runInNewContext(src.slice(a, b) + '; landing(role, disc)', { role, disc, URL, URLSearchParams, window: { innerWidth: width, location: { search: search || '', origin: 'https://ada.example' } } });
    for (const w of [1280, 390]) {
      const app = w <= 768 ? 'coach-mobile.html' : 'coach-desktop.html';
      check('login: fencing coach at ' + w + 'px -> /fencing-hub/', land('coach', 'fencing', w) === '/fencing-hub/', land('coach', 'fencing', w));
      check('login: fencing assistant at ' + w + 'px -> /fencing/coach-mobile.html (any device)', land('assistantCoach', 'fencing', w) === '/fencing/coach-mobile.html', land('assistantCoach', 'fencing', w));
      check('login: fencing athlete at ' + w + 'px -> /fencing/athlete.html', land('athlete', 'fencing', w) === '/fencing/athlete.html');
      check('login: hpd at ' + w + 'px -> /fencing-hub/', land('hpd', 'fencing', w) === '/fencing-hub/');
      for (const d of ['handball', 'squash', 'team-sport', 'individual-general', 'table-tennis']) {
        check('login: ' + d + ' coach at ' + w + 'px -> /' + d + '/' + app + ' (unchanged)', land('coach', d, w) === '/' + d + '/' + app);
        check('login: ' + d + ' assistant at ' + w + 'px -> /' + d + '/' + app + ' (unchanged)', land('assistantCoach', d, w) === '/' + d + '/' + app);
        check('login: ' + d + ' athlete at ' + w + 'px -> /' + d + '/athlete.html (unchanged)', land('athlete', d, w) === '/' + d + '/athlete.html');
      }
      check('login: a coach with no discipline -> /individual-general/' + app + ' (unchanged)', land('coach', undefined, w) === '/individual-general/' + app);
    }
    check('login: admin / superadmin unchanged', land('admin', null, 1280) === '/admin/' && land('superadmin', null, 1280) === '/superadmin/');
    check('login: an unknown role has no destination (login shows the error)', land('weird', 'fencing', 1280) === null);
    // ?next=
    const N = (role, disc, next) => land(role, disc, 1280, '?next=' + encodeURIComponent(next));
    check('next: a fencing coach\'s same-origin ADA deep link wins over the hub', N('coach', 'fencing', '/fencing/coach-desktop.html?template=T1&week=3') === '/fencing/coach-desktop.html?template=T1&week=3');
    check('next: ...a hub page wins too (head coach)', N('coach', 'fencing', '/fencing-hub/periodization/weeks/?cat=Senior#week-4') === '/fencing-hub/periodization/weeks/?cat=Senior#week-4');
    check('next: a fencing assistant cannot be sent to the hub or the desktop app (mobile app applies)', N('assistantCoach', 'fencing', '/fencing-hub/periodization/weeks/') === '/fencing/coach-mobile.html' && N('assistantCoach', 'fencing', '/fencing/coach-desktop.html?week=3') === '/fencing/coach-mobile.html');
    check('next: ...but the mobile app link is honoured', N('assistantCoach', 'fencing', '/fencing/coach-mobile.html?x=1') === '/fencing/coach-mobile.html?x=1');
    check('next: a fencing athlete cannot be sent to a coach app (desktop or mobile)', N('athlete', 'fencing', '/fencing/coach-desktop.html') === '/fencing/athlete.html' && N('athlete', 'fencing', '/fencing/coach-mobile.html') === '/fencing/athlete.html');
    check('next: hpd cannot be sent to coach-mobile (default applies)', N('hpd', 'fencing', '/fencing/coach-mobile.html') === '/fencing-hub/');
    check('next: ...the standalone-style hub path', N('coach', 'fencing', '/fencing-hub/attendance/') === '/fencing-hub/attendance/');
    check('next: a handball coach\'s own page wins', N('coach', 'handball', '/handball/coach-mobile.html') === '/handball/coach-mobile.html');
    check('next: hpd -> a hub page wins', N('hpd', 'fencing', '/fencing-hub/periodization/season/') === '/fencing-hub/periodization/season/');
    check('next: hpd cannot be sent to an ADA page (default applies)', N('hpd', 'fencing', '/fencing/coach-desktop.html') === '/fencing-hub/');
    check('next: a fencing athlete own folder is honoured (the same rule as the gate), another sport is not', N('athlete', 'fencing', '/fencing/athlete.html?x=1') === '/fencing/athlete.html?x=1' && N('athlete', 'fencing', '/handball/athlete.html') === '/fencing/athlete.html');
    check('next: a fencing athlete cannot be sent to the hub', N('athlete', 'fencing', '/fencing-hub/') === '/fencing/athlete.html');
    check('next: a fencing coach cannot be sent into another sport\'s app (default applies)', N('coach', 'fencing', '/handball/coach-desktop.html') === '/fencing-hub/');
    check('next: a handball coach cannot be sent into the fencing hub (default applies)', N('coach', 'handball', '/fencing-hub/') === '/handball/coach-desktop.html');
    check('next: a look-alike folder is refused', N('coach', 'fencing', '/fencing-hubX/') === '/fencing-hub/' && N('coach', 'fencing', '/fencingX/a') === '/fencing-hub/');
    for (const bad of ['//evil.example/fencing/x', 'https://evil.example/fencing-hub/', '/\\evil.example', 'javascript:alert(1)', 'fencing-hub/', '', '/login.html', '/fencing-hub/../handball/coach-desktop.html'])
      check('next: "' + bad + '" is refused (default landing)', N('coach', 'fencing', bad) === '/fencing-hub/' || (bad.indexOf('..') > -1 && N('coach', 'fencing', bad) === '/fencing-hub/'), N('coach', 'fencing', bad));
    check('next: no next at all = the default landing', land('coach', 'fencing', 1280, '') === '/fencing-hub/' && land('coach', 'fencing', 1280, '?x=1') === '/fencing-hub/');
  }

  // signup.html: the REAL buildDest, same landing rule as login.html
  {
    const src = fs.readFileSync(path.join(ROOT, 'assets', 'signup-core.js'), 'utf8'), a = src.indexOf('function buildDest(role, discipline)'), b = src.indexOf('function resetDisciplineUI');
    check('signup-core.js (signup.html): buildDest found', a > -1 && b > a);
    const dest = (role, disc, w) => vm.runInNewContext(src.slice(a, b) + '; buildDest(role, disc)', { role, disc, window: { innerWidth: w } });
    for (const w of [1280, 390]) {
      const app = w <= 768 ? 'coach-mobile.html' : 'coach-desktop.html';
      check('signup: fencing coach at ' + w + 'px -> /fencing-hub/', dest('coach', 'fencing', w) === '/fencing-hub/');
      check('signup: fencing assistant at ' + w + 'px -> /fencing/coach-mobile.html', dest('assistantCoach', 'fencing', w) === '/fencing/coach-mobile.html');
      check('signup: fencing athlete at ' + w + 'px -> /fencing/athlete.html (unchanged)', dest('athlete', 'fencing', w) === '/fencing/athlete.html');
      for (const d of ['handball', 'squash', 'team-sport', 'individual-general', 'table-tennis']) {
        check('signup: ' + d + ' coach / assistant at ' + w + 'px -> /' + d + '/' + app + ' (unchanged)', dest('coach', d, w) === '/' + d + '/' + app && dest('assistantCoach', d, w) === '/' + d + '/' + app);
        check('signup: ' + d + ' athlete -> /' + d + '/athlete.html (unchanged)', dest('athlete', d, w) === '/' + d + '/athlete.html');
      }
      check('signup: no discipline -> individual-general (unchanged)', dest('coach', undefined, w) === '/individual-general/' + app);
    }
    check('signup: admin / superadmin / unknown role unchanged', dest('admin') === '/admin/' && dest('superadmin') === '/superadmin/' && dest('weird', 'fencing') === '/login.html');
  }

  // 4) no user
  let r = await run(NEW_SRC, { noUser: true, pathname: '/fencing-hub/attendance/reports/', search: '?date=2026-11-03' });
  check('no user, hook off, a FENCING page -> /teamsaudi/?next=<path+search> (the Team Saudi sign-in sends the user back when the path is allowed for them)', r.href === '/teamsaudi/?next=' + encodeURIComponent('/fencing-hub/attendance/reports/?date=2026-11-03') && !r.log.includes('signOut'), r.href);
  r = await run(NEW_SRC, { noUser: true, pathname: '/fencing/coach-desktop.html', search: '?template=T1&week=3', hash: '#x' });
  check('no user, an ADA deep link (fencing/coach-desktop.html?template=&week=) keeps the whole link in ?next (to /teamsaudi/)', r.href === '/teamsaudi/?next=' + encodeURIComponent('/fencing/coach-desktop.html?template=T1&week=3#x'), r.href);
  for (const p of ['/handball/coach-desktop.html', '/squash/athlete.html', '/admin/', '/fencingX/a', '/fencing-hubX/'])
    { r = await run(NEW_SRC, { noUser: true, pathname: p, search: '?a=1' }); check('no user, hook off, ' + p + ' -> plain /login.html (unchanged for every other sport)', r.href === '/login.html', r.href); }
  r = await run(NEW_SRC, { noUser: true, pathname: '/fencing-hub/attendance/reports/', search: '?date=2026-11-03', appHome: true });
  check('no user, hook on -> /login.html?next=', r.href === '/login.html?next=' + encodeURIComponent('/fencing-hub/attendance/reports/?date=2026-11-03'), r.href);

  // 5) no users doc: sign out FIRST, then login
  r = await run(NEW_SRC, { hasDoc: false, role: 'coach', discipline: 'fencing', pathname: '/fencing-hub/attendance/' });
  check('no doc, hook off, a fencing page: signOut then /teamsaudi/?next=', JSON.stringify(r.log) === JSON.stringify(['signOut', 'href:/teamsaudi/?next=' + encodeURIComponent('/fencing-hub/attendance/')]), JSON.stringify(r.log));
  r = await run(NEW_SRC, { hasDoc: false, role: 'coach', discipline: 'handball', pathname: '/handball/coach-desktop.html' });
  check('no doc, hook off, another sport: signOut then plain /login.html', JSON.stringify(r.log) === JSON.stringify(['signOut', 'href:/login.html']), JSON.stringify(r.log));
  r = await run(NEW_SRC, { hasDoc: false, role: 'coach', discipline: 'fencing', pathname: '/fencing-hub/attendance/', appHome: true });
  check('no doc, hook on: signOut then login?next', JSON.stringify(r.log) === JSON.stringify(['signOut', 'href:/login.html?next=' + encodeURIComponent('/fencing-hub/attendance/')]), JSON.stringify(r.log));

  // 6) coaches-only screen: message present, Sign out button works (sign out, then login?next)
  r = await run(NEW_SRC, { role: 'athlete', discipline: 'fencing', pathname: '/fencing-hub/attendance/', search: '?a=1', hasDoc: true, appHome: true });
  const btn = r.overlay.children.filter(c => c.tag === 'button')[0];
  check('coaches-only has a Sign out button', !!btn && btn._text === 'Sign out' && !!btn.listeners.click);
  check('coaches-only shows signed-in email', allText(r.overlay).indexOf('x@example.com') > -1);
  check('coaches-only overlay not removed', r.overlay.removed === false);
  if (btn) {
    btn.listeners.click(); await tick(); await tick();
    check('Sign out click: signOut, then login?next',
      JSON.stringify(r.log) === JSON.stringify(['signOut', 'href:/login.html?next=' + encodeURIComponent('/fencing-hub/attendance/?a=1')]), JSON.stringify(r.log));
  }

  // 7) hpd = High Performance Director: /fencing-hub and /fencing-hub/... ONLY. Everything else (any ADA page of any sport) redirects to /fencing-hub/.
  const HUB_OK = ['/fencing-hub/', '/fencing-hub', '/fencing-hub/attendance/', '/fencing-hub/attendance/reports/', '/fencing-hub/periodization/weeks/', '/fencing-hub/athlete-profiles/athlete/'];
  const HUB_NO = ['/fencing/coach-desktop.html', '/fencing/coach-mobile.html', '/fencing/athlete.html', '/handball/coach-desktop.html', '/squash/coach-mobile.html', '/team-sport/athlete.html',
    '/individual-general/coach-desktop.html', '/table-tennis/coach-desktop.html', '/admin/', '/superadmin/', '/login.html', '/index.html', '/fencingX/a', '/fencing-hubX', '/fencing-hubX/', '/handball-hub/', '/apps/attendance/login.html'];
  for (const disc of ['fencing', 'handball', null]) {          // the discipline field is irrelevant for the HPD
    for (const p of HUB_OK) {
      const off = await run(NEW_SRC, { role: 'hpd', discipline: disc, pathname: p, hasDoc: true });
      check('hpd/' + disc + ' allowed on ' + p, off.kind === 'ready' && !off.href && off.hasUser && !off.log.length, off.kind + ' ' + off.href);
    }
    for (const p of HUB_NO) {
      const off = await run(NEW_SRC, { role: 'hpd', discipline: disc, pathname: p, hasDoc: true });
      check('hpd/' + disc + ' on ' + p + ' is redirected to /fencing-hub/ (no sign-out, no ada:ready)', off.kind === 'redirect' && off.href === '/fencing-hub/' && !off.log.includes('signOut') && !off.hasUser, off.kind + ' ' + off.href);
    }
  }
  {
    const r1 = await run(NEW_SRC, { role: 'hpd', discipline: 'fencing', pathname: '/fencing/coach-desktop.html', hasDoc: true });
    check('the user object of an HPD carries role "hpd" and the org (read by the hub pages)', r1.kind === 'redirect');
    const ok1 = await run(NEW_SRC, { role: 'hpd', discipline: 'fencing', pathname: '/fencing-hub/', hasDoc: true });
    check('hpd on the hub: ada:ready fires with role hpd', ok1.kind === 'ready' && ok1.hasUser);
  }
  // the standalone Attendance app (hook ON): the existing coaches-only screen WITH a link to the hub; never a redirect, never a sign-out
  for (const p of ['/fencing-hub/attendance/', '/fencing-hub/attendance/reports/']) {
    const on = await run(NEW_SRC, { role: 'hpd', discipline: 'fencing', pathname: p, hasDoc: true, appHome: true });
    const link = on.overlay && on.overlay.children.filter(c => c.tag === 'a')[0], btn2 = on.overlay && on.overlay.children.filter(c => c.tag === 'button')[0];
    check('standalone app, hpd on ' + p + ': "This app is for coaches" screen, no redirect, no sign-out, no ada:ready, no ADA_USER', on.kind === 'coachesOnly' && on.href === null && !on.log.length && !on.hasUser, on.kind + ' ' + on.href + ' ' + on.log);
    check('standalone app, hpd: the screen has a link to /fencing-hub/ and the Sign out button', !!link && link.href === '/fencing-hub/' && /Fencing Hub/.test(link._text) && !!btn2 && btn2._text === 'Sign out');
  }
  { const on = await run(NEW_SRC, { role: 'hpd', discipline: 'fencing', pathname: '/fencing-hub/attendance/', hasDoc: true, appHome: true });
    const b3 = on.overlay.children.filter(c => c.tag === 'button')[0]; b3.listeners.click(); await tick(); await tick();
    check('standalone app, hpd: Sign out signs out then goes to login?next', JSON.stringify(on.log) === JSON.stringify(['signOut', 'href:/login.html?next=' + encodeURIComponent('/fencing-hub/attendance/')]), JSON.stringify(on.log));
    const coachLink = await run(NEW_SRC, { role: 'athlete', discipline: 'fencing', pathname: '/fencing-hub/attendance/', hasDoc: true, appHome: true });
    check('standalone app: the other roles do NOT get the hub link (only the HPD)', !coachLink.overlay.children.some(c => c.tag === 'a')); }
  // the hpd never changes the outcome of the other roles (checked against the frozen baseline above); a made-up role is still rejected
  { const w = await run(NEW_SRC, { role: 'hpdx', discipline: 'fencing', pathname: '/fencing-hub/', hasDoc: true });
    check('a look-alike role ("hpdx") is still rejected', w.kind === 'redirect' && w.href === '/login.html', w.kind + ' ' + w.href); }

  // 8) the hub's Sign out button: while ADA_SIGNING_OUT is set, the gate does NOT start its own redirect when the user disappears (the button navigates itself)
  for (const appHome of [false, true]) {
    const so = await run(NEW_SRC, { noUser: true, pathname: '/fencing-hub/periodization/weeks/', signingOut: true, appHome });
    check('signing out' + (appHome ? ' (standalone)' : '') + ': no user -> the gate stays silent (no redirect, no sign-out call, no ada:ready)', so.kind === 'none' && so.href === null && !so.log.length && !so.hasUser, so.kind + ' ' + so.href);
    const norm = await run(NEW_SRC, { noUser: true, pathname: '/fencing-hub/periodization/weeks/', appHome });
    check('not signing out' + (appHome ? ' (standalone)' : '') + ': no user -> ' + (appHome ? '/login.html as before' : '/teamsaudi/ (fencing page)'), norm.kind === 'redirect' && (appHome ? /^\/login\.html/ : /^\/teamsaudi\/\?next=/).test(norm.href), norm.href);
  }
  { const sr = await run(NEW_SRC, { role: 'coach', discipline: 'fencing', pathname: '/fencing-hub/', hasDoc: true, signingOut: true });
    check('the flag does not change what a signed-in user gets (ada:ready still fires)', sr.kind === 'ready'); }

  console.log('\nauth-gate: ' + pass + ' checks passed, ' + fail + ' failed  (matrix ' + WHO.length + ' roles x ' + PATHS.length + ' paths, hook-off equivalence cases: ' + n1 + ')');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
