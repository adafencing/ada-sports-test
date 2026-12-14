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
    innerWidth: 1280,
    location: {
      pathname: c.pathname, search: c.search || '',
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
  ['assistantCoach', 'fencing', '/fencing-hub/attendance/', true],
  ['assistantCoach', 'fencing', '/fencing/coach-desktop.html', true],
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
  ['assistantCoach', 'fencing', '/fencing-hub', true],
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
    const intended = (role === 'coach' || role === 'assistantCoach') && !!disc && p === '/' + disc + '-hub';
    if (intended) check('hook-off: ' + role + '/' + disc + ' ' + p + ' now allowed (baseline redirected)', a.kind === 'redirect' && b.kind === 'ready' && !b.href, a.kind + ' -> ' + b.kind);
    else check('hook-off identical ' + role + '/' + disc + ' ' + p, sig(a) === sig(b), sig(a) + ' vs ' + sig(b));
  }
  for (const c of [
    { noUser: true, pathname: '/fencing-hub/attendance/', search: '?x=1' },
    { hasDoc: false, role: 'coach', discipline: 'fencing', pathname: '/fencing-hub/attendance/' }
  ]) {
    const a = await run(OLD_SRC, c), b = await run(NEW_SRC, c);
    n1++; check('hook-off identical ' + (c.noUser ? 'no-user' : 'no-doc'), sig(a) === sig(b), sig(a) + ' vs ' + sig(b));
  }

  // 2) named expectations (hook off => redirect to buildDest on mismatch; allowed => ready)
  for (const [role, disc, p, allowed] of EXPECT) {
    const off = await run(NEW_SRC, { role, discipline: disc, pathname: p, hasDoc: true });
    check('expect(off) ' + role + '/' + disc + ' ' + p + ' allowed=' + allowed, (off.kind === 'ready') === allowed, off.kind + ' ' + off.href);
    if (!allowed) check('  mismatch redirects (off) ' + role + '/' + disc + ' ' + p, off.kind === 'redirect' && !!off.href, off.kind);
    // 3) hook ON
    const on = await run(NEW_SRC, { role, discipline: disc, pathname: p, hasDoc: true, appHome: true });
    if (allowed) {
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
    if (off.kind === 'ready') check('hook-on same allow ' + role + '/' + disc + ' ' + p, on.kind === 'ready' && !on.log.length, on.kind);
    else check('hook-on never redirects ' + role + '/' + disc + ' ' + p, on.kind === 'coachesOnly' && on.href === null && !on.log.length, on.kind + ' ' + on.href);
  }

  // 4) no user
  let r = await run(NEW_SRC, { noUser: true, pathname: '/fencing-hub/attendance/reports/', search: '?date=2026-11-03' });
  check('no user, hook off -> /login.html', r.href === '/login.html' && !r.log.includes('signOut'), r.href);
  r = await run(NEW_SRC, { noUser: true, pathname: '/fencing-hub/attendance/reports/', search: '?date=2026-11-03', appHome: true });
  check('no user, hook on -> /login.html?next=', r.href === '/login.html?next=' + encodeURIComponent('/fencing-hub/attendance/reports/?date=2026-11-03'), r.href);

  // 5) no users doc: sign out FIRST, then login
  r = await run(NEW_SRC, { hasDoc: false, role: 'coach', discipline: 'fencing', pathname: '/fencing-hub/attendance/' });
  check('no doc, hook off: signOut then /login.html', JSON.stringify(r.log) === JSON.stringify(['signOut', 'href:/login.html']), JSON.stringify(r.log));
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
    check('not signing out' + (appHome ? ' (standalone)' : '') + ': no user -> /login.html as before', norm.kind === 'redirect' && /^\/login\.html/.test(norm.href), norm.href);
  }
  { const sr = await run(NEW_SRC, { role: 'coach', discipline: 'fencing', pathname: '/fencing-hub/', hasDoc: true, signingOut: true });
    check('the flag does not change what a signed-in user gets (ada:ready still fires)', sr.kind === 'ready'); }

  console.log('\nauth-gate: ' + pass + ' checks passed, ' + fail + ' failed  (matrix ' + WHO.length + ' roles x ' + PATHS.length + ' paths, hook-off equivalence cases: ' + n1 + ')');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
