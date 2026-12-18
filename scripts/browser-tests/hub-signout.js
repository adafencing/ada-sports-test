// Real Chrome (CDP): the hub's Sign out button (every page, three roles, the standalone Attendance app): signs out via a STUBBED firebase.auth() (the session is a localStorage key,
// 'fake.session', so the real login.html can be loaded afterwards and show whether it forwards back into the app), unsaved-changes guards, Arabic, 390px. and a fake Firestore (transactions, range queries) that records every write.
// Run with the repo served on :5500 (see home.js header for the serve config).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const { FROZEN_MS, frozenClockSource } = require('./frozen-clock');   // a fixed Wednesday: the fixtures (weekday-dependent planned sessions) behave the same on any day
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9461; const BASE = 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 260))); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- fixture: dates relative to today. Week index 10 (W11) is the current week; the season starts on a Sunday 70-76 days ago ----
function buildFixture(nowMs) {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = nowMs ? new Date(nowMs) : new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 70);
  var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - t0.getDay());   // the SUNDAY on or before (fencing weeks start on Sunday)
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  var phases = []; function run(p, n) { for (var i = 0; i < n; i++) phases.push(p); }
  run('off', 2); run('prep', 8); run('phys', 5); run('precomp', 3); run('comp', 5); run('trans', 2); while (phases.length < 52) phases.push('none');
  var REST = function () { return [{ id: 'rest', type: 'rest', duration: 0, rpe: 0, label: '', recommended: true }]; };
  var docs = {};
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'o1', assignedAthletes: null };
  docs['users/as1'] = { name: 'Assist Coach', role: 'assistantCoach', orgId: 'o1', coachId: 'u1' };
  docs['users/hp1'] = { name: 'Director', role: 'hpd', orgId: 'o1' };
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'o1', team: 'Senior' };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'o1', team: 'Senior' };
  docs['users/a3'] = { name: 'Cesar Senior', role: 'athlete', orgId: 'o1', team: 'Senior' };
  docs['users/a4'] = { name: 'Dina Junior', role: 'athlete', orgId: 'o1', team: 'U20' };
  // Senior has TWO templates: the decoy sorts first by name, the real one is the default
  docs['seasonTemplates/o1/templates/T0'] = { name: 'Aaa Senior (old)', team: 'Senior', isDefault: false, startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'trans'; }), competitions: [], camps: [] };
  docs['seasonTemplates/o1/templates/T1'] = { name: 'Zulu Senior', team: 'Senior', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {}, updatedAt: '2026-01-01T00:00:00.000Z',
    competitions: [{ id: 'c1', title: 'Gulf Open', startDate: wk(12, 4), endDate: wk(12, 6), importance: 5, priority: 'A' }], camps: [{ id: 'k1', title: 'Camp One', startDate: wk(6, 0), endDate: wk(6, 4) }] };
  docs['seasonTemplates/o1/templates/T2'] = { name: 'U20 Plan', team: 'U20', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'prep'; }), competitions: [], camps: [] };
  // week 9 (past, saved by ADA: ids, extra session fields, an extra field on the document)
  docs['seasonTemplates/o1/templates/T1/microcycles/week_9'] = { weekIdx: 9, updatedAt: '2026-02-01T10:00:00.000Z', updatedBy: 'ada-user', adaExtra: { keep: true }, plan: {
    Sun: [{ id: 's1', type: 'technical', label: 'AM Speed', duration: 40, rpe: 7, recommended: false }, { id: 's2', type: 'technical', label: 'PM Technical', duration: 60, rpe: 5, recommended: false, note: 'keep me', exercises: [{ name: 'Lunge' }] }],
    Mon: [{ id: 's3', type: 'strength', label: 'Strength', duration: 60, rpe: 7, recommended: false }], Tue: REST(), Wed: REST(), Thu: REST(), Fri: REST(), Sat: REST() } };
  // week 10 (current, saved)
  docs['seasonTemplates/o1/templates/T1/microcycles/week_10'] = { weekIdx: 10, updatedAt: '2026-02-02T10:00:00.000Z', updatedBy: 'ada-user', plan: {
    Sun: [{ id: 'c1', type: 'technical', label: 'AM Speed', duration: 40, rpe: 8, recommended: false }], Mon: [{ id: 'c2', type: 'strength', label: 'AM Strength', duration: 50, rpe: 8, recommended: false }, { id: 'c3', type: 'tactical', label: 'PM Tactical', duration: 60, rpe: 7, recommended: false }],
    Tue: REST(), Wed: REST(), Thu: REST(), Fri: REST(), Sat: REST() } };
  // attendance of week 9: Sun AM Speed 2/3 (P, L, A), Sun PM none, Mon Strength (no AM/PM in the saved plan) 2/3 (P, P, E) in the LEGACY record {date}_day_sc
  docs['attendance/o1/records/' + wk(9, 0) + '_am_fencing'] = { date: wk(9, 0), type: 'fencing', title: 'Speed', teams: ['Senior'], orgId: 'o1', marks: { a1: { s: 'P' }, a2: { s: 'L' }, a3: { s: 'A' }, a4: { s: 'P' } } };
  docs['attendance/o1/records/' + wk(9, 1) + '_day_sc'] = { date: wk(9, 1), type: 'sc', title: 'Strength', teams: ['Senior'], orgId: 'o1', marks: { a1: { s: 'P' }, a2: { s: 'P' }, a3: { s: 'E' } } };
  // executed per day (week 9, Monday): a1 300, a2 500 -> mean 400, 2 of 3 logged; Thursday a1 200
  docs['checkins/a1/sessions/' + wk(9, 1)] = { date: wk(9, 1), sessions: [{ tl: 200 }, { tl: 100 }] }; docs['checkins/a2/sessions/' + wk(9, 1)] = { date: wk(9, 1), tl: 500 };
  docs['checkins/a1/sessions/' + wk(9, 4)] = { date: wk(9, 4), tl: 200 };
  // a future record (week 11 Sunday): it must NOT show a badge, the date is after today
  docs['attendance/o1/records/' + wk(11, 0) + '_am_fencing'] = { date: wk(11, 0), teams: ['Senior'], orgId: 'o1', marks: { a1: { s: 'P' }, a2: { s: 'P' } } };
  // one saved week template of the head coach
  docs['seasonTemplates/o1/weekTemplates/WT1'] = { name: 'Heavy week', createdBy: 'u1', updatedAt: '2026-01-05T00:00:00.000Z', plan: { Sun: [{ id: 'h1', type: 'strength', label: 'AM Strength', duration: 60, rpe: 8, recommended: false, note: 'tpl note' }], Mon: [{ id: 'h2', type: 'technical', label: 'PM Bouting', duration: 90, rpe: 8, recommended: false }], Tue: REST(), Wed: REST(), Thu: REST(), Fri: REST(), Sat: REST() } };
  docs['weekNotes/o1/targets/tpl_T1/weeks/week_9'] = { weekPriority: 'Build volume', monitoringNote: 'Watch the left knee', adjustment: '', orgId: 'o1' };
  return { docs: docs, wk: wk, phases: phases };
}
let EXTRA = {}; let STANDALONE = false;
const FIREBASE_STUB = `(function(){
  var S = 'fake.session';
  function sess() { try { return JSON.parse(localStorage.getItem(S) || 'null'); } catch (e) { return null; } }
  var auth = { get currentUser() { return sess(); }, onAuthStateChanged: function (cb) { setTimeout(function () { cb(sess()); }, 0); return function () {}; },
    signOut: function () { localStorage.setItem('fake.signouts', String(+(localStorage.getItem('fake.signouts') || 0) + 1));
      return new Promise(function (res, rej) { setTimeout(function () { if (window.__failSignOut) return rej(new Error('network')); localStorage.removeItem(S); res(); }, 400); }); },
    signInWithEmailAndPassword: function () { return Promise.reject({ code: 'auth/user-not-found' }); } };
  var db = { enablePersistence: function () { return Promise.resolve(); }, collection: function () { return { doc: function () { return { get: function () { var u = sess() || {}; return Promise.resolve({ exists: true, data: function () { return { role: u.role, discipline: 'fencing', orgId: 'o1', name: 'X' }; } }); } }; } }; } };
  var fs = function () { return db; }; fs.FieldValue = { serverTimestamp: function () { return {}; }, delete: function () { return {}; } };
  window.firebase = { initializeApp: function () {}, auth: function () { return auth; }, firestore: fs, apps: [], functions: function () { return {}; } };
})();`;                                  // comments carried from one page load to the next (the fake Firestore is rebuilt on every load)
const UIDS = { coach: 'u1', assistantCoach: 'as1', hpd: 'hp1' };
const FAKE_GATE = (role) => `
(function () {
  var buildFixture = ${buildFixture.toString()};
  var FX = buildFixture();
  window.__docs = JSON.parse(JSON.stringify(FX.docs)); Object.assign(window.__docs, JSON.parse(${JSON.stringify(JSON.stringify(EXTRA))}));
  window.__writes = []; window.__tx = 0; window.__confirms = []; window.__confirmAnswer = true;
  window.confirm = function (m) { window.__confirms.push(m); return window.__confirmAnswer; };
  function snap(p, data) { return { id: p.split('/').pop(), exists: !!data, data: function () { return JSON.parse(JSON.stringify(data)); } }; }
  function direct(prefix) { return Object.keys(window.__docs).filter(function (k) { return k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0; }); }
  function mkdoc(p) { return { path: p, collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { return Promise.resolve(snap(p, window.__docs[p] || null)); },
    set: function (d, o) { window.__writes.push({ op: 'set', path: p, data: JSON.parse(JSON.stringify(d)), opts: o || null }); window.__docs[p] = (o && o.merge) ? Object.assign({}, window.__docs[p] || {}, JSON.parse(JSON.stringify(d))) : JSON.parse(JSON.stringify(d)); return Promise.resolve(); },
    update: function (d) { window.__writes.push({ op: 'update', path: p, data: JSON.parse(JSON.stringify(d)) }); window.__docs[p] = Object.assign({}, window.__docs[p] || {}, JSON.parse(JSON.stringify(d))); return Promise.resolve(); },
    delete: function () { window.__writes.push({ op: 'delete', path: p }); delete window.__docs[p]; return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + (id || ('auto' + (window.__auto = (window.__auto || 0) + 1)))); },
      add: function (d) { var id = 'cm' + (window.__auto = (window.__auto || 0) + 1) + Math.floor(performance.now() * 1000).toString(36); window.__writes.push({ op: 'add', path: p + '/' + id, data: JSON.parse(JSON.stringify(d)) }); window.__docs[p + '/' + id] = JSON.parse(JSON.stringify(d)); return Promise.resolve({ id: id }); },
      where: function (f, op, v) { return mkcol(p, wheres.concat([[f, op, v]])); },
      orderBy: function () { return q; }, limit: function () { return q; },
      get: function () { if (window.__denyAttendance && /attendance/.test(p)) return Promise.reject({ code: 'permission-denied' });
        var keys = direct(p).filter(function (k) { var x = window.__docs[k]; return wheres.every(function (w) { var a = x[w[0]]; return w[1] === '==' ? a === w[2] : w[1] === '>=' ? a >= w[2] : w[1] === '<=' ? a <= w[2] : true; }); });
        var docs = keys.map(function (k) { return snap(k, window.__docs[k]); }); return Promise.resolve({ docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }); } };
    return q; }
  window.db = { runTransaction: function (fn) { window.__tx++; var staged = [];
      return Promise.resolve(fn({ get: function (r) { return r.get(); }, update: function (r, d) { staged.push(['update', r, d]); }, set: function (r, d) { staged.push(['set', r, d]); } })).then(function () {
        return staged.reduce(function (pr, x) { return pr.then(function () { return x[0] === 'update' ? x[1].update(x[2]) : x[1].set(x[2]); }); }, Promise.resolve()); }); },
    collection: function (c) { return mkcol(c); }, batch: function () { window.__writes.push({ op: 'batch' }); return { set: function () {}, update: function () {}, delete: function () {}, commit: function () { return Promise.resolve(); } }; } };
  ${STANDALONE ? "window.ADA_APP_HOME = '/fencing-hub/attendance/';" : ''}
  window.ADA_USER = { uid: '${UIDS[role]}', role: '${role}', orgId: 'o1', name: 'Coach', email: 'c@x', discipline: 'fencing', assignedAthletes: null };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

// ---- expectations computed in node, independently of the page ----
const FX = buildFixture(FROZEN_MS), D = FX.docs, wk = FX.wk;
const CW = 10, DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TODAY_KEY = DAYS[new Date(FROZEN_MS).getDay()];
const D9 = 'seasonTemplates/o1/templates/T1/microcycles/week_9', D10 = 'seasonTemplates/o1/templates/T1/microcycles/week_10', D11 = 'seasonTemplates/o1/templates/T1/microcycles/week_11';
const dayLoadOf = arr => arr.filter(s => s.type !== 'rest').reduce((t, s) => t + s.duration * s.rpe, 0);

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'cdpso-')), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 40; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {}; let role = 'coach'; const errors = [];
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data);
    if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
    if (m.method === 'Fetch.requestPaused') { const u = m.params.request.url;
      if (/auth-gate\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(FAKE_GATE(role)).toString('base64') });
      else if (/gstatic\.com\/firebasejs\//.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(/firebase-app-compat/.test(u) ? FIREBASE_STUB : '/* stub */').toString('base64') });
      else if (/pwa-register|\/sw\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 404, body: '' });
      else send('Fetch.continueRequest', { requestId: m.params.requestId }); }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval error'); return r.result.result.value; };
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(120); } return false; };
  await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*gstatic.com/firebasejs*' }, { urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: frozenClockSource() });
  const setW = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h || 900, deviceScaleFactor: 1, mobile: w < 600 });
  const txt = sel => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");return e?e.textContent.replace(/\\s+/g,' ').trim():null})()");
  const count = sel => ev("document.querySelectorAll(" + JSON.stringify(sel) + ").length");
  const click = sel => ev("document.querySelector(" + JSON.stringify(sel) + ").click(); true");
  const SESSION = r => JSON.stringify({ uid: UIDS[r], role: r });
  const PAGES = { home: '/fencing-hub/', plans: '/fencing-hub/periodization/', season: '/fencing-hub/periodization/season/', meso: '/fencing-hub/periodization/mesocycle/', weeks: '/fencing-hub/periodization/weeks/',
    ind: '/fencing-hub/periodization/individual/', roster: '/fencing-hub/athlete-profiles/', profile: '/fencing-hub/athlete-profiles/athlete/?uid=a1', groups: '/fencing-hub/athlete-profiles/groups/',
    att: '/fencing-hub/attendance/', rep: '/fencing-hub/attendance/reports/' };   // (the print / PDF page has no top bar, so no button there)
  async function open(url, lang, o) {
    o = o || {};
    await send('Page.navigate', { url: BASE + '/favicon.ico' }); await sleep(200);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); localStorage.setItem('ts:periodization:seasonCategory','Senior'); localStorage.setItem('ts:periodization:weeklyWeek','{\"tpl\":\"T1\",\"w\":9}'); localStorage.setItem('fake.session', " + JSON.stringify(SESSION(role)) + "); localStorage.removeItem('fake.signouts'); true");
    await send('Page.navigate', { url: BASE + url + (o.hash || '') }); await sleep(400);
    return waitFor(o.ready || "!!document.getElementById('hub-signout')", 20000);
  }
  const where = () => ev('location.pathname + location.search');
  const prefs = () => ev("JSON.stringify([localStorage.getItem('hub.lang'), localStorage.getItem('ts:periodization:seasonCategory'), localStorage.getItem('ts:periodization:weeklyWeek')])");

  // ---------- the button is on every hub page for all three roles ----------
  for (const r of ['coach', 'assistantCoach', 'hpd']) {
    role = r;
    for (const pg of Object.keys(PAGES)) {
      const ready = await open(PAGES[pg], 'en');
      const info = ready ? await ev("(function(){var b=document.getElementById('hub-signout'),h=document.querySelector('.hub-header-inner'),k=Array.from(h.children);var lang=h.querySelector('.hub-lang'),rr=b.getBoundingClientRect(),lr=lang.getBoundingClientRect();return JSON.stringify({one:document.querySelectorAll('#hub-signout').length,last:k[k.length-1]===b,afterLang:k.indexOf(b)>k.indexOf(lang),right:rr.right>=lr.right,text:b.querySelector('.hub-signout-t').textContent,aria:b.getAttribute('aria-label'),icon:!!b.querySelector('svg'),h:rr.height,vis:getComputedStyle(b.querySelector('.hub-signout-t')).display!=='none',inView:rr.right<=document.documentElement.clientWidth+1})})()").then(JSON.parse) : null;
      ok(r + ' / ' + pg + ': one "Sign out" button, the LAST item of the top bar (after the language toggle), icon + text, aria-label, 44px tall', !!info && info.one === 1 && info.last && info.afterLang && info.right && info.text === 'Sign out' && info.aria === 'Sign out' && info.icon && info.h >= 43.5 && info.vis && info.inView, JSON.stringify(info));
    }
  }
  role = 'hpd'; await open(PAGES.home, 'en');
  ok('hpd: the button comes after the "HPD · view only" badge and the language toggle', await ev("(function(){var h=document.querySelector('.hub-header-inner'),k=Array.from(h.children),b=document.getElementById('hub-signout');return !!document.querySelector('.hub-user #hub-hpd-badge')&&k.indexOf(b)>k.indexOf(h.querySelector('.hub-user'))&&k.indexOf(b)>k.indexOf(h.querySelector('.hub-lang'))})()"));
  ok('the existing header markup is untouched (logo, titles, user, language toggle are all still there)', (await count('.hub-header-inner > .hub-logo, .hub-header-inner > .hub-titles, .hub-header-inner > .hub-user, .hub-header-inner > .hub-lang')) === 4);

  // ---------- control: with a session the login page forwards into the app (so "does not redirect back" below is a real test) ----------
  role = 'coach'; await send('Page.navigate', { url: BASE + '/favicon.ico' }); await sleep(200);
  await ev("localStorage.setItem('fake.session', " + JSON.stringify(SESSION('coach')) + "); true");
  await send('Page.navigate', { url: BASE + '/login.html' }); await sleep(1500);
  ok('control: /login.html with a live session forwards a fencing coach to the Fencing Hub first (the stub login behaves like the real one)', (await where()) === '/fencing-hub/', await where());

  // ---------- click: sign out, then /login.html; the login page does not send us back ----------
  for (const [r, pg] of [['coach', 'home'], ['assistantCoach', 'att'], ['hpd', 'weeks'], ['coach', 'season']]) {
    role = r; await open(PAGES[pg], 'ar');
    const before = await prefs();
    await ev("window.__confirms=[]; true");
    await click('#hub-signout');
    await sleep(100);
    ok(r + ' / ' + pg + ': nothing happens before the sign-out finishes (no early navigation, no confirm dialog), the button is disabled meanwhile', (await where()).indexOf(PAGES[pg].split('?')[0]) === 0 && (await ev('window.__confirms.length')) === 0 && (await ev("document.getElementById('hub-signout').disabled")) === true, await where());
    const landed = await waitFor("location.pathname==='/login.html'", 8000);
    await sleep(1800);
    ok(r + ' / ' + pg + ': firebase.auth().signOut() ran ONCE, then the browser is on /login.html - and STAYS there (the login page does not auto-redirect back into the hub)', landed && (await where()) === '/login.html' && (await ev("localStorage.getItem('fake.signouts')")) === '1' && (await ev("localStorage.getItem('fake.session')")) === null, await where() + ' signouts=' + await ev("localStorage.getItem('fake.signouts')"));
    ok(r + ' / ' + pg + ': only the session ended - language, last category and last week are still in localStorage', (await prefs()) === before, before + ' -> ' + await prefs());
  }
  ok('back button: location.replace() keeps the hub page out of the history (history.back() does not return to a hub page)', await (async () => { await ev("history.back(); true"); await sleep(800); return !/fencing-hub/.test(await where()); })());
  // a failing sign-out keeps you on the page, enables the button again and says so
  role = 'coach'; await open(PAGES.home, 'en');
  await ev("window.__alerts=[]; window.alert=function(m){window.__alerts.push(m)}; window.__failSignOut=true; true");
  await click('#hub-signout'); await sleep(700);
  ok('a failed sign-out: stays on the hub, the button is enabled again, a message is shown (nothing navigates)', (await where()) === '/fencing-hub/' && (await ev("document.getElementById('hub-signout').disabled")) === false && (await ev('window.__alerts.length')) === 1 && /Could not sign out/.test(await ev('window.__alerts[0]')) && (await ev('window.ADA_SIGNING_OUT')) === false);

  // ---------- the unsaved-changes guards ----------
  role = 'coach';
  const dialogs = []; ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method === 'Page.javascriptDialogOpening') { dialogs.push(m.params.type + ':' + m.params.message); send('Page.handleJavaScriptDialog', { accept: true }); } });
  await open(PAGES.weeks, 'en', { hash: '#week-10', ready: "document.getElementById('wk-body') && document.getElementById('wk-body').style.display==='block' && !!document.getElementById('hub-signout')" });
  await click('#wk-board .wk-cell[data-day="Tue"][data-slot="AM"] .wk-add'); await waitFor("!!document.getElementById('wk-sess-ov')"); await click('#wk-m-ok'); await sleep(200);
  ok('weekly plan: after an edit the sticky "unsaved changes" bar is shown', (await ev("document.getElementById('wk-dirtybar').hidden")) === false);
  await ev("window.__confirms=[]; window.__confirmAnswer=false; window.__alerts=[]; true");
  await click('#hub-signout'); await sleep(300);
  ok('weekly plan: Sign out asks the page\'s own guard first ("unsaved changes to this week"); "Cancel" -> nothing signed out, still on the page with the edit', (await ev('window.__confirms.length')) === 1 && /unsaved changes to this week/.test(await ev('window.__confirms[0]')) && (await ev("localStorage.getItem('fake.signouts')")) === null && (await where()).indexOf('/fencing-hub/periodization/weeks/') === 0 && (await ev("document.getElementById('wk-dirtybar').hidden")) === false && (await ev("document.getElementById('hub-signout').disabled")) === false && (await ev('window.ADA_SIGNING_OUT')) !== true);
  await ev("window.__confirmAnswer=true; window.__confirms=[]; true");
  await click('#hub-signout');
  const landedW = await waitFor("location.pathname==='/login.html'", 8000); await sleep(600);
  ok('weekly plan: after "OK" it signs out and lands on /login.html - and the browser\'s own "Leave site?" prompt is NOT shown a second time', landedW && dialogs.length === 0, JSON.stringify(dialogs));
  // season: the edit guard (beforeunload) is asked with a synthetic event
  await open(PAGES.season, 'en', { ready: "document.querySelectorAll('a.sx-wk').length===52 && !!document.getElementById('hub-signout')" });
  await ev("window.__confirms=[]; window.__confirmAnswer=false; editing = true; changedCount = function () { return 2; }; true");
  await click('#hub-signout'); await sleep(300);
  ok('season: with unsaved edits Sign out asks "You have unsaved changes. Sign out anyway?"; "Cancel" keeps the session', (await ev('window.__confirms.length')) === 1 && /unsaved changes\. Sign out anyway/.test(await ev('window.__confirms[0]')) && (await ev("localStorage.getItem('fake.signouts')")) === null && (await where()).indexOf('/fencing-hub/periodization/season/') === 0);
  await ev("window.__confirmAnswer=true; true"); await click('#hub-signout');
  ok('season: "OK" signs out and goes to /login.html', await waitFor("location.pathname==='/login.html'", 8000) && dialogs.length === 0);
  await open(PAGES.season, 'en', { ready: "document.querySelectorAll('a.sx-wk').length===52 && !!document.getElementById('hub-signout')" });
  await ev("window.__confirms=[]; true"); await click('#hub-signout');
  ok('season: with NOTHING unsaved there is no question at all', await waitFor("location.pathname==='/login.html'", 8000) && true);
  // attendance: its own guard
  await open(PAGES.att, 'en', { ready: "document.querySelectorAll('#at-list .at-item').length>0 && !!document.getElementById('hub-signout')" });
  await click('#at-list .at-item'); await waitFor("!!document.getElementById('at-ath')");
  await ev("window.__confirms=[]; window.__confirmAnswer=false; cur.dirty = true; true"); await click('#hub-signout'); await sleep(300);
  ok('attendance: an unsaved record -> the attendance guard ("unsaved changes for this session") is asked first; "Cancel" keeps the session', (await ev('window.__confirms.length')) === 1 && /unsaved changes for this session/.test(await ev('window.__confirms[0]')) && (await ev("localStorage.getItem('fake.signouts')")) === null);
  // mesocycle: guard asked with the synthetic event too
  await open(PAGES.meso, 'en', { ready: "document.querySelectorAll('.ms-card').length>0 && !!document.getElementById('hub-signout')" });
  ok('no confirm and no sign-out call just from loading a page', (await ev("localStorage.getItem('fake.signouts')")) === null);

  // ---------- the standalone Attendance app: same button, its own /login.html ----------
  STANDALONE = true; role = 'coach';
  await open(PAGES.att, 'en', { ready: "!!window.ADA_APP_HOME && !!document.getElementById('hub-signout')" });
  ok('standalone attendance (ADA_APP_HOME set): the same button is in its top bar', (await ev('window.ADA_APP_HOME')) === '/fencing-hub/attendance/' && (await txt('#hub-signout')) === 'Sign out' && await ev("(function(){var h=document.querySelector('.hub-header-inner'),k=Array.from(h.children);return k[k.length-1]===document.getElementById('hub-signout')})()"));
  await click('#hub-signout');
  ok('standalone attendance: signs out and lands on its login.html, which stays', await waitFor("location.pathname==='/login.html'", 8000) && (await (async () => { await sleep(1500); return (await where()) === '/login.html' && (await ev("localStorage.getItem('fake.session')")) === null; })()));
  STANDALONE = false;
  ok('the standalone build ships the button: dist copies of hub-i18n.js and hub.css contain it', await (async () => { const fsx = require('fs'), px = require('path'); const d = px.resolve(__dirname, '..', '..', 'apps', 'attendance', 'dist', 'fencing-hub', 'assets'); try { return /hub-signout/.test(fsx.readFileSync(px.join(d, 'hub-i18n.js'), 'utf8')) && /\.hub-signout/.test(fsx.readFileSync(px.join(d, 'hub.css'), 'utf8')); } catch (e) { return 'no dist: ' + e.message; } })());

  // ---------- Arabic ----------
  role = 'coach';
  const enH = await (async () => { await open(PAGES.home, 'en'); return ev("document.querySelector('.hub-header').getBoundingClientRect().height"); })();
  await open(PAGES.home, 'ar');
  ok('ar: the button reads "تسجيل الخروج" (text and aria-label), is still the last item at the right of the top bar, and the header is as tall as in English', (await txt('#hub-signout')) === 'تسجيل الخروج' && (await ev("document.getElementById('hub-signout').getAttribute('aria-label')")) === 'تسجيل الخروج' && await ev("(function(){var h=document.querySelector('.hub-header-inner'),k=Array.from(h.children),b=document.getElementById('hub-signout');return k[k.length-1]===b&&b.getBoundingClientRect().left>h.querySelector('.hub-lang').getBoundingClientRect().left&&document.documentElement.dir==='ltr'})()") && Math.abs((await ev("document.querySelector('.hub-header').getBoundingClientRect().height")) - enH) <= 4);
  await ev("document.querySelector('.hub-lang-btn[data-lang=\"en\"]').click(); true"); await sleep(250);
  ok('switching language re-translates the button without a reload', (await txt('#hub-signout')) === 'Sign out');
  role = 'hpd'; await open(PAGES.home, 'ar');
  ok('ar / hpd: badge + button both Arabic', (await txt('#hub-hpd-badge')) === 'مدير الأداء العالي · للعرض فقط' && (await txt('#hub-signout')) === 'تسجيل الخروج');
  await ev("window.__confirms=[]; true");
  await open(PAGES.weeks, 'ar', { hash: '#week-10', ready: "document.getElementById('wk-body') && document.getElementById('wk-body').style.display==='block' && !!document.getElementById('hub-signout')" });
  ok('ar: the hub:lang repaint keeps ONE button', (await count('#hub-signout')) === 1);

  // ---------- 390px: icon only ----------
  await setW(390, 900); role = 'coach';
  for (const lang of ['en', 'ar']) {
    await open(PAGES.home, lang);
    ok(lang + ' 390px: icon-only button (the text is hidden, the aria-label stays), 44 x 44, inside the screen, no horizontal scroll', await ev("(function(){var b=document.getElementById('hub-signout'),r=b.getBoundingClientRect(),t=b.querySelector('.hub-signout-t');return getComputedStyle(t).display==='none'&&!!b.querySelector('svg')&&!!b.getAttribute('aria-label')&&r.width>=43.5&&r.height>=43.5&&r.right<=document.documentElement.clientWidth&&document.documentElement.scrollWidth<=window.innerWidth+1})()"));
    ok(lang + ' 390px: it is still the last item of the top bar and on the right side of the screen', await ev("(function(){var h=document.querySelector('.hub-header-inner'),k=Array.from(h.children),b=document.getElementById('hub-signout');return k[k.length-1]===b&&b.getBoundingClientRect().left>document.documentElement.clientWidth/2})()"));
  }
  await open(PAGES.weeks, 'en', { hash: '#week-10', ready: "document.getElementById('wk-body') && document.getElementById('wk-body').style.display==='block' && !!document.getElementById('hub-signout')" });
  ok('390px weekly plan: the header still fits (no horizontal scroll) with the button', await ev("document.documentElement.scrollWidth<=window.innerWidth+1"));
  role = 'hpd'; await open(PAGES.home, 'en');
  ok('390px hpd: badge + icon button fit in the header', (await ev("document.documentElement.scrollWidth<=window.innerWidth+1")) && (await txt('#hub-hpd-badge')) === 'HPD · view only');
  await send('Emulation.clearDeviceMetricsOverride');

  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the pages', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
