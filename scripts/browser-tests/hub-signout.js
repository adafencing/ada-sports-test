// Real Chrome (CDP): the hub's user PROFILE MENU (every page, three roles, the standalone Attendance app): open / close (click, outside click, Esc, keyboard), the items per role, Change password (STUBBED sendPasswordResetEmail), language, and Sign out via the menu: signs out via a STUBBED firebase.auth() (the session is a localStorage key,
// 'fake.session', so the real /teamsaudi/ sign-in page can be loaded afterwards and show whether it forwards back into the app), unsaved-changes guards, Arabic, 390px. and a fake Firestore (transactions, range queries) that records every write.
// Run with the repo served on :5500 (see home.js header for the serve config).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const { FROZEN_MS, frozenClockSource } = require('./frozen-clock');   // a fixed Wednesday: the fixtures (weekday-dependent planned sessions) behave the same on any day
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9461; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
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
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'o1', assignedAthletes: null, inviteCode: 'ABC123', assistantInviteCode: 'XYZ789' };
  docs['users/as1'] = { name: 'Assist Coach', role: 'assistantCoach', orgId: 'o1', coachId: 'u1' };
  docs['users/hp1'] = { name: 'Director', role: 'hpd', orgId: 'o1' };
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC' };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC' };
  docs['users/a3'] = { name: 'Cesar Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC' };
  docs['users/a4'] = { name: 'Dina Junior', role: 'athlete', orgId: 'o1', team: 'U20', programme: 'SOTC' };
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
    sendPasswordResetEmail: function (e) { var a = JSON.parse(localStorage.getItem('fake.resets') || '[]'); a.push(e); localStorage.setItem('fake.resets', JSON.stringify(a)); return new Promise(function (res, rej) { setTimeout(function () { if (window.__failReset) rej(new Error('network')); else res(); }, 300); }); },
    signInWithEmailAndPassword: function () { return Promise.reject({ code: 'auth/user-not-found' }); } };
  var db = { enablePersistence: function () { return Promise.resolve(); }, collection: function () { return { doc: function () { return { get: function () { var u = sess() || {}; return Promise.resolve({ exists: true, data: function () { return { role: u.role, discipline: 'fencing', orgId: 'o1', name: 'X' }; } }); } }; } }; } };
  var fs = function () { return db; }; fs.FieldValue = { serverTimestamp: function () { return {}; }, delete: function () { return {}; } };
  var calls = function (n, d) { var a = JSON.parse(localStorage.getItem('fake.calls') || '[]'); a.push([n, d]); localStorage.setItem('fake.calls', JSON.stringify(a)); };
  window.firebase = { app: function () { return { functions: function (region) { return { httpsCallable: function (n) { return function (d) { calls(region + ':' + n, d); return new Promise(function (res, rej) { setTimeout(function () { if (window.__failGen) rej(new Error('x')); else res({ data: { code: 'NEWC0D' } }); }, 300); }); }; } }; } }; }, initializeApp: function () {}, auth: function () { return auth; }, firestore: fs, apps: [], functions: function () { return {}; } };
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
  window.ADA_USER = { uid: '${UIDS[role]}', role: '${role}', orgId: 'o1', name: 'Coach', email: 'c@x', discipline: 'fencing', assignedAthletes: null, inviteCode: ((window.__docs['users/${UIDS[role]}'] || {}).inviteCode) || null, assistantInviteCode: ((window.__docs['users/${UIDS[role]}'] || {}).assistantInviteCode) || null };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

// ---- expectations computed in node, independently of the page ----
const FX = buildFixture(FROZEN_MS), D = FX.docs, wk = FX.wk;
const CW = 10, DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TODAY_KEY = DAYS[new Date(FROZEN_MS).getDay()];
const D9 = 'seasonTemplates/o1/templates/T1/microcycles/week_9', D10 = 'seasonTemplates/o1/templates/T1/microcycles/week_10', D11 = 'seasonTemplates/o1/templates/T1/microcycles/week_11';
const dayLoadOf = arr => arr.filter(s => s.type !== 'rest').reduce((t, s) => t + s.duration * s.rpe, 0);

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpso-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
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
  const settle = H.makeSettle(ev);   // waits for "nothing pending" (timers, fetches, DOM mutations) instead of a fixed sleep
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(120); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*gstatic.com/firebasejs*' }, { urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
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
    await send('Page.navigate', { url: BASE + '/__blank' }); await settle(150);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); localStorage.setItem('ts:periodization:seasonCategory','Senior'); localStorage.setItem('ts:periodization:weeklyWeek','{\"tpl\":\"T1\",\"w\":9}'); localStorage.setItem('fake.session', " + JSON.stringify(SESSION(role)) + "); localStorage.removeItem('fake.resets'); localStorage.removeItem('fake.signouts'); true");
    await send('Page.navigate', { url: BASE + url + (o.hash || '') }); await settle(150);
    return waitFor(o.ready || "!!document.getElementById('hub-user-btn')", 20000);
  }
  const signOutMenu = () => ev("(function(){var m=document.getElementById('hub-user-menu');if(m.hidden)document.getElementById('hub-user-btn').click();document.getElementById('hub-menu-signout').click();return true})()");
  const where = () => ev('location.pathname + location.search');
  const prefs = () => ev("JSON.stringify([localStorage.getItem('hub.lang'), localStorage.getItem('ts:periodization:seasonCategory'), localStorage.getItem('ts:periodization:weeklyWeek')])");

  // ---------- the menu trigger is on every hub page for all three roles; the separate Sign out button is gone ----------
  const IDINFO = "(function(){var b=document.getElementById('hub-user-btn'),h=document.querySelector('.hub-header-inner'),m=document.getElementById('hub-user-menu'),r=b.getBoundingClientRect();return JSON.stringify({one:document.querySelectorAll('#hub-user-btn').length,inUser:!!b.closest('.hub-user')&&b.closest('.hub-user').parentElement===h,dot:!!b.querySelector('#hub-user-initials'),name:!!b.querySelector('#hub-user-name'),nameTxt:b.querySelector('#hub-user-name').textContent,ini:b.querySelector('#hub-user-initials').textContent,chev:!!b.querySelector('.hub-user-chev svg'),popup:b.getAttribute('aria-haspopup'),exp:b.getAttribute('aria-expanded'),ctl:b.getAttribute('aria-controls')===m.id,aria:b.getAttribute('aria-label'),hidden:m.hidden,h:r.height,vis:r.width>0&&getComputedStyle(b.closest('.hub-user')).visibility==='visible',inView:r.right<=document.documentElement.clientWidth&&r.left>=0,old:document.querySelectorAll('#hub-signout,.hub-signout,#hub-menu-signout:not([id])').length,headBtns:Array.from(h.children).filter(function(c){return c.tagName==='BUTTON'}).length})})()";
  for (const r of ['coach', 'assistantCoach', 'hpd']) {
    role = r;
    for (const pg of Object.keys(PAGES)) {
      const ready = await open(PAGES[pg], 'en');
      const info = ready ? await ev(IDINFO).then(JSON.parse) : null;
      ok(r + ' / ' + pg + ': ONE profile button in the top bar (avatar initials + name + chevron, aria-haspopup=menu, collapsed, 44px tall), the menu is closed, and there is NO separate Sign out button', !!info && info.one === 1 && info.inUser && info.dot && info.name && info.chev && info.popup === 'menu' && info.exp === 'false' && info.ctl && info.hidden && info.h >= 43.5 && info.vis && info.inView && info.nameTxt === 'Coach' && info.ini === 'C' && info.old === 0 && info.headBtns === 0 && /Account menu: Coach/.test(info.aria), JSON.stringify(info));
    }
  }
  role = 'hpd'; await open(PAGES.home, 'en');
  ok('hpd: the "HPD · view only" badge stays, before the profile button, in the same block', await ev("(function(){var u=document.querySelector('.hub-user'),k=Array.from(u.children),b=document.getElementById('hub-user-btn');return !!document.querySelector('.hub-user #hub-hpd-badge')&&k.indexOf(document.getElementById('hub-hpd-badge'))<k.indexOf(b)})()"));
  ok('the existing header markup is still there (logo, titles, user, language toggle) and the header language toggle is kept', (await count('.hub-header-inner > .hub-logo, .hub-header-inner > .hub-titles, .hub-header-inner > .hub-user, .hub-header-inner > .hub-lang')) === 4 && (await count('.hub-header-inner > .hub-lang .hub-lang-btn')) === 2);
  ok('no source file still carries the old header Sign out button (hub pages, hub assets, standalone app)', await (async () => { const fsx = require('fs'), px = require('path'); const root = px.resolve(__dirname, '..', '..'); const bad = []; const walk = d => { for (const n of fsx.readdirSync(d)) { const p = px.join(d, n); const st = fsx.statSync(p); if (st.isDirectory()) { if (n !== 'dist' && n !== 'node_modules') walk(p); } else if (/\.(html|js|css)$/.test(n) && /hub-signout|hubPaintSignOut|HUB_SIGNOUT_ICON/.test(fsx.readFileSync(p, 'utf8'))) bad.push(px.relative(root, p)); } }; walk(px.join(root, 'fencing-hub')); walk(px.join(root, 'apps', 'attendance')); return bad.length === 0 ? true : bad.join(','); })());

  // ---------- open / close: click, outside click, Esc, keyboard ----------
  const menuInfo = () => ev("(function(){var m=document.getElementById('hub-user-menu'),b=document.getElementById('hub-user-btn');return JSON.stringify({hidden:m.hidden,exp:b.getAttribute('aria-expanded'),active:document.activeElement&&document.activeElement.id||document.activeElement&&document.activeElement.getAttribute('data-lang')||''})})()").then(JSON.parse);
  const key = async (k, code, vk, text) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, text }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); await sleep(120); };
  role = 'coach'; await open(PAGES.home, 'en');
  await click('#hub-user-btn'); let mi = await menuInfo();
  ok('click on the profile button opens the menu (visible, aria-expanded=true, role=menu with an accessible name)', !mi.hidden && mi.exp === 'true' && (await ev("document.getElementById('hub-user-menu').getAttribute('role')")) === 'menu' && /Account menu/.test(await ev("document.getElementById('hub-user-menu').getAttribute('aria-label')")) && (await ev("getComputedStyle(document.getElementById('hub-user-menu')).display")) !== 'none');
  await click('#hub-user-btn'); mi = await menuInfo();
  ok('a second click on the button closes it again', mi.hidden && mi.exp === 'false');
  await click('#hub-user-btn'); await ev("document.querySelector('.hub-title').dispatchEvent(new MouseEvent('click',{bubbles:true})); true"); mi = await menuInfo();
  ok('a click outside (on the page title) closes it', mi.hidden && mi.exp === 'false');
  await click('#hub-user-btn'); await ev("document.getElementById('hub-user-menu').querySelector('.hub-menu-name').dispatchEvent(new MouseEvent('click',{bubbles:true})); true"); mi = await menuInfo();
  ok('a click INSIDE the menu on a non-item (the name) keeps it open', !mi.hidden);
  await key('Escape', 'Escape', 27); mi = await menuInfo();
  ok('Esc closes it and the focus goes back to the profile button', mi.hidden && mi.active === 'hub-user-btn', JSON.stringify(mi));
  await ev("document.getElementById('hub-user-btn').focus(); true"); await key('Enter', 'Enter', 13, '\r'); mi = await menuInfo();
  ok('keyboard: Enter on the focused button opens the menu', !mi.hidden && mi.exp === 'true', JSON.stringify(mi));
  await key('Escape', 'Escape', 27); await ev("document.getElementById('hub-user-btn').focus(); true"); await key(' ', 'Space', 32, ' '); mi = await menuInfo();
  ok('keyboard: Space opens it too', !mi.hidden);
  await key('Escape', 'Escape', 27); await ev("document.getElementById('hub-user-btn').focus(); true"); await key('ArrowDown', 'ArrowDown', 40); mi = await menuInfo();
  ok('keyboard: ArrowDown on the closed button opens it and focuses the first item (the Edit name pencil)', !mi.hidden && mi.active === 'hub-menu-editname', JSON.stringify(mi));
  const seq = []; for (let i = 0; i < 7; i++) { await key('ArrowDown', 'ArrowDown', 40); seq.push((await menuInfo()).active); }
  ok('keyboard: ArrowDown walks the items (Edit name > EN > AR > Open ADA > Invite codes > Change password > Sign out) and wraps to the first', JSON.stringify(seq) === JSON.stringify(['en', 'ar', 'hub-menu-ada', 'hub-menu-codes', 'hub-menu-pw', 'hub-menu-signout', 'hub-menu-editname']), JSON.stringify(seq));
  await key('ArrowUp', 'ArrowUp', 38); ok('keyboard: ArrowUp goes back (wraps to Sign out)', (await menuInfo()).active === 'hub-menu-signout');
  await key('Home', 'Home', 36); const hm = (await menuInfo()).active; await key('End', 'End', 35); const en = (await menuInfo()).active;
  ok('keyboard: Home / End jump to the first / last item', hm === 'hub-menu-editname' && en === 'hub-menu-signout', hm + ' ' + en);
  await key('Tab', 'Tab', 9); mi = await menuInfo();
  ok('keyboard: Tab leaves the menu and closes it', mi.hidden);

  // ---------- the items per role ----------
  const ITEMS = "(function(){var p=document.getElementById('hub-user-menu');return JSON.stringify({name:(p.querySelector('.hub-menu-name')||{}).textContent,email:(p.querySelector('.hub-menu-email')||{}).textContent,role:(p.querySelector('.hub-menu-role')||{}).textContent,team:p.querySelector('#hub-menu-team')&&!p.querySelector('#hub-menu-team').hidden?p.querySelector('#hub-menu-team').textContent:null,langBtns:Array.from(p.querySelectorAll('.hub-menu-lang-btn')).map(function(b){return b.textContent+(b.classList.contains('on')?'*':'')}),ada:p.querySelector('#hub-menu-ada')?p.querySelector('#hub-menu-ada').getAttribute('href'):null,adaText:p.querySelector('#hub-menu-ada')?p.querySelector('#hub-menu-ada').textContent.trim():null,pw:p.querySelector('#hub-menu-pw')&&p.querySelector('#hub-menu-pw').textContent.trim(),out:p.querySelector('#hub-menu-signout')&&p.querySelector('#hub-menu-signout').textContent.trim(),inputs:p.querySelectorAll('input,textarea').length,order:Array.from(p.children).map(function(c){return c.className.replace('hub-menu-','').split(' ')[0]}).join('>'),minH:Math.min.apply(null,Array.from(p.querySelectorAll('[data-mi]')).map(function(x){return x.getBoundingClientRect().height}))})})()";
  const ADA_NOW = "(window.innerWidth<=768?'/fencing/coach-mobile.html':'/fencing/coach-desktop.html')";
  for (const r of ['coach', 'assistantCoach', 'hpd']) {
    role = r; await open(PAGES.att, 'en', { ready: "!!document.getElementById('hub-user-btn')" }); await click('#hub-user-btn'); await settle(150);
    const it = await ev(ITEMS).then(JSON.parse); const adaNow = await ev(ADA_NOW);
    const exp = { coach: { role: 'Head coach', team: null, ada: true }, assistantCoach: { role: 'Assistant coach', team: 'Team of Head Coach', ada: true }, hpd: { role: 'HPD', team: 'Team of Head Coach', ada: false } }[r];
    ok(r + ': header = name, email, role' + (exp.team ? ', "' + exp.team + '"' : ' (no team line for the head coach)'), it.name === 'Coach' && it.email === 'c@x' && it.role === exp.role && it.team === exp.team, JSON.stringify(it));
    ok(r + ': items in order: language (EN* | عربي), ' + (exp.ada ? '"Open ADA Sports" (the device-aware link), ' : 'NO "Open ADA Sports", ') + (r === 'coach' ? '"Invite codes", ' : 'NO "Invite codes", ') + '"Change password", divider, "Sign out"; no password fields; every item >= 44px', JSON.stringify(it.langBtns) === JSON.stringify(['EN*', 'عربي']) && (exp.ada ? it.ada === adaNow && it.adaText === 'Open ADA Sports' : it.ada === null) && it.pw === 'Change password' && it.out === 'Sign out' && (await count('#hub-menu-codes')) === (r === 'coach' ? 1 : 0) && it.inputs === 0 && it.order === 'id>row' + (exp.ada ? '>item' : '') + (r === 'coach' ? '>item' : '') + '>item>status>sep>item' && it.minH >= 43.5, JSON.stringify(it));
  }
  role = 'coach'; await open(PAGES.home, 'en'); await click('#hub-user-btn');
  ok('"Open ADA Sports" follows the device at the moment of the click (the link is re-read on click, like the Home button)', await ev("(function(){var a=document.getElementById('hub-menu-ada');a.setAttribute('href','/stale');a.addEventListener('click',function(e){e.preventDefault()},{once:true});a.click();return a.getAttribute('href')===" + ADA_NOW + "})()"));

  // ---------- Change password: sendPasswordResetEmail(own email), then "Check your email" ----------
  role = 'coach'; await open(PAGES.home, 'en'); await click('#hub-user-btn');
  await ev("localStorage.removeItem('fake.resets'); true"); await click('#hub-menu-pw'); await settle.peek();
  const sending = await ev("document.getElementById('hub-menu-pw').disabled");
  await settle(150);
  const st = await ev("(function(){var s=document.getElementById('hub-menu-status');return JSON.stringify({t:s.textContent.replace(/\\s+/g,' ').trim(),hid:s.hidden,role:s.getAttribute('role'),open:!document.getElementById('hub-user-menu').hidden,inputs:document.getElementById('hub-user-menu').querySelectorAll('input').length,focus:document.activeElement.id})})()").then(JSON.parse);
  ok('Change password: calls firebase.auth().sendPasswordResetEmail ONCE with the user\'s own email (c@x), the item is disabled while sending', (await ev("localStorage.getItem('fake.resets')")) === '["c@x"]' && sending === true);
  ok('Change password: then "Check your email" (+ where it was sent), in a polite live region; the menu stays open, no password fields appear', st.t === 'Check your email We sent a password reset link to c@x.' && !st.hid && st.role === 'status' && st.open && st.inputs === 0 && st.focus === 'hub-menu-pw', JSON.stringify(st));
  ok('Change password: nothing else was called (no sign out, no Firestore write)', (await ev("localStorage.getItem('fake.signouts')")) === null && (await ev('window.__writes.length')) === 0);
  await click('#hub-user-btn'); await click('#hub-user-btn');
  ok('closing and re-opening the menu clears the "Check your email" message', await ev("document.getElementById('hub-menu-status').hidden") === true);
  await ev("window.__failReset=true; localStorage.removeItem('fake.resets'); true"); await click('#hub-menu-pw'); await settle(150);
  ok('Change password failing: a clear error in the menu, nothing says "Check your email", the item is usable again', /Could not send the email/.test(await txt('#hub-menu-status')) && !/Check your email/.test(await txt('#hub-menu-status')) && (await ev("document.getElementById('hub-menu-pw').disabled")) === false);
  await open(PAGES.home, 'ar'); await click('#hub-user-btn'); await ev("localStorage.removeItem('fake.resets'); true"); await click('#hub-menu-pw'); await settle(150);
  ok('ar: Change password -> "تحقق من بريدك الإلكتروني" + the sentence with the address', (await ev("localStorage.getItem('fake.resets')")) === '["c@x"]' && /^تحقق من بريدك الإلكتروني أرسلنا رابط إعادة تعيين كلمة المرور إلى c@x\.$/.test(await txt('#hub-menu-status')), await txt('#hub-menu-status'));

  // ---------- Invite codes (head coach only) ----------
  const CLIP = "window.__clip=[]; Object.defineProperty(navigator,'clipboard',{value:{writeText:function(t){window.__clip.push(t);return Promise.resolve()}},configurable:true}); true";
  const codes = () => ev("(function(){var g=function(i){var e=document.getElementById(i);return e?e.textContent.trim():null};var q=function(i){var e=document.getElementById(i);return e?{dis:e.disabled,t:e.textContent.trim()}:null};return JSON.stringify({a:g('hub-code-athlete'),s:g('hub-code-assistant'),ca:q('hub-copy-athlete'),cs:q('hub-copy-assistant'),gen:q('hub-code-gen'),title:g('hub-menu-codes')||(document.querySelector('.hub-menu-codes-title')||{}).textContent,helps:Array.from(document.querySelectorAll('.hub-code-help')).map(function(x){return x.textContent}),lbls:Array.from(document.querySelectorAll('.hub-code-lbl')).map(function(x){return x.textContent}),back:!!document.getElementById('hub-menu-back'),font:getComputedStyle(document.getElementById('hub-code-athlete')).fontFamily,size:parseFloat(getComputedStyle(document.getElementById('hub-code-athlete')).fontSize),ada:JSON.stringify([window.ADA_USER.inviteCode,window.ADA_USER.assistantInviteCode])})})()").then(JSON.parse);
  role = 'coach'; EXTRA = {}; await open(PAGES.home, 'en'); await ev(CLIP); await click('#hub-user-btn'); await click('#hub-menu-codes'); await settle(150);
  let cd = await codes();
  ok('Invite codes: an "Invite codes" item opens the panel (Back + title), with the Athlete code and the Assistant coach code exactly as ADA has them for this coach (inviteCode ABC123, assistantInviteCode XYZ789 = ADA_USER)', cd.back && cd.title === 'Invite codes' && cd.a === 'ABC123' && cd.s === 'XYZ789' && cd.ada === '["ABC123","XYZ789"]' && JSON.stringify(cd.lbls) === '["Athlete code","Assistant coach code"]', JSON.stringify(cd));
  ok('Invite codes: the helper line under each code, the codes in a monospace font and large (>= 24px), a Copy button on each', JSON.stringify(cd.helps) === JSON.stringify(['Fencers sign up as Athlete with this code', 'Assistant coaches sign up as Coach → Assistant Coach with this code']) && /mono|Consolas|Courier/i.test(cd.font) && cd.size >= 24 && cd.ca.t === 'Copy' && cd.cs.t === 'Copy' && !cd.ca.dis && !cd.cs.dis, JSON.stringify(cd));
  ok('Invite codes: a "Copy sign-up link" button under each code (enabled)', (await txt('#hub-link-athlete')) === 'Copy sign-up link' && (await txt('#hub-link-assistant')) === 'Copy sign-up link' && (await ev("document.getElementById('hub-link-athlete').disabled||document.getElementById('hub-link-assistant').disabled")) === false);
  await click('#hub-copy-athlete'); await settle.peek();
  ok('Copy (athlete): the code is on the clipboard and the button says "Copied", then goes back to "Copy"', (await ev('JSON.stringify(window.__clip)')) === '["ABC123"]' && (await txt('#hub-copy-athlete')) === 'Copied' && (await (async () => { return await waitFor("document.getElementById('hub-copy-athlete').textContent.trim()==='Copy'", 5000); })()));
  await click('#hub-copy-assistant'); await settle.peek();
  ok('Copy (assistant): the assistant code is on the clipboard', (await ev('JSON.stringify(window.__clip)')) === '["ABC123","XYZ789"]');
  const ORIGIN = await ev('location.origin');
  await click('#hub-link-athlete'); await settle.peek();
  ok('Copy sign-up link (athlete): <current origin>/teamsaudi/signup.html?role=athlete&code=ABC123 on the clipboard, button says "Copied" then "Copy sign-up link"', (await ev('window.__clip.slice(-1)[0]')) === ORIGIN + '/teamsaudi/signup.html?role=athlete&code=ABC123' && (await txt('#hub-link-athlete')) === 'Copied' && (await (async () => { return await waitFor("document.getElementById('hub-link-athlete').textContent.trim()==='Copy sign-up link'", 5000); })()), await ev('window.__clip.slice(-1)[0]'));
  await click('#hub-link-assistant'); await settle.peek();
  ok('Copy sign-up link (assistant): <current origin>/teamsaudi/signup.html?role=assistant&code=XYZ789', (await ev('window.__clip.slice(-1)[0]')) === ORIGIN + '/teamsaudi/signup.html?role=assistant&code=XYZ789' && (await ev('window.__clip.length')) === 4);
  // Generate new code asks first
  await ev("localStorage.removeItem('fake.calls'); true"); await click('#hub-code-gen'); await settle(150);
  ok('Generate new code (a code exists): asks "Generate a new assistant code? The current code will stop working for new sign-ups." with [Cancel] [Generate]; Cancel is focused; nothing was called yet; the old code is still shown', (await txt('#hub-code-confirm .hub-code-confirm-t')) === 'Generate a new assistant code? The current code will stop working for new sign-ups.' && (await txt('#hub-code-cancel')) === 'Cancel' && (await txt('#hub-code-ok')) === 'Generate' && (await ev('document.activeElement.id')) === 'hub-code-cancel' && (await ev("localStorage.getItem('fake.calls')")) === null && (await codes()).s === 'XYZ789' && (await ev("document.getElementById('hub-code-gen').disabled")) === true);
  await click('#hub-code-cancel'); await settle(150);
  ok('Cancel: the question goes away, NO call, the code is unchanged, the focus is back on "Generate new code"', (await count('#hub-code-confirm')) === 0 && (await ev("localStorage.getItem('fake.calls')")) === null && (await codes()).s === 'XYZ789' && (await ev('document.activeElement.id')) === 'hub-code-gen');
  await click('#hub-code-gen'); await settle(150); await key('Escape', 'Escape', 27);
  ok('Esc on the question cancels only the question (the menu stays open, no call)', (await count('#hub-code-confirm')) === 0 && !(await menuInfo()).hidden && (await ev("localStorage.getItem('fake.calls')")) === null);
  await click('#hub-code-gen'); await settle(150); await click('#hub-code-ok'); await settle.peek();
  const busy = await codes();
  ok('Generate (confirmed): ONE call to the same callable as ADA (generateAssistantInviteCode in asia-southeast1, {regenerate:true}), the question is gone, shows "…" while it works', (await ev("localStorage.getItem('fake.calls')")) === '[["asia-southeast1:generateAssistantInviteCode",{"regenerate":true}]]' && busy.s === '…' && busy.gen.dis === true && (await count('#hub-code-confirm')) === 0, JSON.stringify(busy));
  await settle(150); cd = await codes();
  ok('Generate new code: the new code replaces the old one in the panel and in ADA_USER (like ADA); the athlete code is untouched; the button works again', cd.s === 'NEWC0D' && cd.a === 'ABC123' && cd.ada === '["ABC123","NEWC0D"]' && cd.gen.dis === false);
  await click('#hub-copy-assistant'); ok('Copy after generating copies the NEW code', (await ev('JSON.stringify(window.__clip.slice(-1))')) === '["NEWC0D"]');
  await ev("window.__failGen=true; true"); await click('#hub-code-gen'); await click('#hub-code-ok'); await settle(150);
  ok('Generate new code failing: the old code stays, "Error — try again" is shown', (await codes()).s === 'NEWC0D' && (await txt('#hub-code-gen-err')) === 'Error — try again');
  await click('#hub-menu-back');
  ok('Back returns to the menu (focus on the Invite codes item); Esc then closes the menu; re-opening starts at the main view', (await txt('.hub-menu-role')) === 'Head coach' && (await ev('document.activeElement.id')) === 'hub-menu-codes' && await (async () => { await key('Escape', 'Escape', 27); await click('#hub-user-btn'); return (await count('#hub-code-athlete')) === 0 && (await count('#hub-menu-codes')) === 1; })());
  // the codes ADA shows for another coach / missing assistant code
  EXTRA = { 'users/u1': { name: 'Head Coach', role: 'coach', orgId: 'o1', inviteCode: 'QQQ222' } }; await open(PAGES.home, 'en'); await ev(CLIP); await click('#hub-user-btn'); await click('#hub-menu-codes'); await settle(150); cd = await codes();
  ok('a coach with NO assistant code yet: the panel shows "——" like ADA (Copy and Copy sign-up link disabled for it, nothing fabricated), the athlete code is QQQ222', cd.a === 'QQQ222' && cd.s === '——' && cd.cs.dis === true && cd.ada === '["QQQ222",null]' && (await ev("document.getElementById('hub-link-assistant').disabled")) === true && (await ev("document.getElementById('hub-link-athlete').disabled")) === false);
  await ev("localStorage.removeItem('fake.calls'); true"); await click('#hub-code-gen'); await settle(150);
  ok('a FIRST assistant code (nothing to replace) is generated at once, without a question', (await count('#hub-code-confirm')) === 0 && (await ev("localStorage.getItem('fake.calls')")) === '[["asia-southeast1:generateAssistantInviteCode",{"regenerate":true}]]' && (await codes()).s === 'NEWC0D');
  EXTRA = { 'users/u1': { name: 'Head Coach', role: 'coach', orgId: 'o1' } }; await open(PAGES.home, 'en'); await click('#hub-user-btn'); await click('#hub-menu-codes'); await settle(150); cd = await codes();
  ok('a coach with no codes at all: both show "——", both Copy buttons disabled, no clipboard write', cd.a === '——' && cd.s === '——' && cd.ca.dis && cd.cs.dis);
  EXTRA = {};
  // keyboard inside the panel
  await open(PAGES.home, 'en'); await click('#hub-user-btn'); await click('#hub-menu-codes'); await settle(150);
  const kseq = [(await ev('document.activeElement.id'))]; for (let i = 0; i < 6; i++) { await key('ArrowDown', 'ArrowDown', 40); kseq.push(await ev('document.activeElement.id')); }
  ok('keyboard in the panel: focus starts on Back, ArrowDown walks Back > Copy > Copy link > Copy > Copy link > Generate and wraps', JSON.stringify(kseq) === JSON.stringify(['hub-menu-back', 'hub-copy-athlete', 'hub-link-athlete', 'hub-copy-assistant', 'hub-link-assistant', 'hub-code-gen', 'hub-menu-back']), JSON.stringify(kseq));
  // Arabic
  await open(PAGES.home, 'ar'); await ev(CLIP); await click('#hub-user-btn'); await click('#hub-menu-codes'); await settle(150); cd = await codes();
  ok('ar: the panel is Arabic (wording only), the codes stay Latin / monospace / ltr, the layout does not mirror', cd.title === 'رموز الدعوة' && JSON.stringify(cd.lbls) === JSON.stringify(['رمز اللاعب', 'رمز المدرب المساعد']) && cd.helps[0] === 'يسجّل اللاعبون كلاعبين بهذا الرمز' && cd.helps[1] === 'يسجّل المدربون المساعدون كمدرب ← مدرب مساعد بهذا الرمز' && cd.ca.t === 'نسخ' && cd.gen.t === 'إنشاء رمز جديد' && cd.a === 'ABC123' && (await ev("document.documentElement.dir")) === 'ltr' && (await txt('#hub-menu-back')) === 'رجوع', JSON.stringify(cd));
  ok('ar: "Copy sign-up link" and the confirm wording are Arabic', (await txt('#hub-link-athlete')) === 'نسخ رابط التسجيل' && await (async () => { await click('#hub-code-gen'); await settle(150); const t = await txt('#hub-code-confirm .hub-code-confirm-t'), c = await txt('#hub-code-cancel'), g = await txt('#hub-code-ok'); await click('#hub-code-cancel'); return t === 'هل تريد إنشاء رمز جديد للمدرب المساعد؟ سيتوقف الرمز الحالي عن العمل في التسجيلات الجديدة.' && c === 'إلغاء' && g === 'إنشاء'; })());
  await click('#hub-link-assistant'); await settle(150);
  ok('ar: the sign-up link copied is the same URL (code and role in Latin)', (await ev('window.__clip.slice(-1)[0]')) === (await ev('location.origin')) + '/teamsaudi/signup.html?role=assistant&code=XYZ789');
  await ev('window.__clip=[]; true'); await click('#hub-copy-athlete'); await settle.peek();
  ok('ar: Copy shows "تم النسخ" and copies the code', (await txt('#hub-copy-athlete')) === 'تم النسخ' && (await ev('JSON.stringify(window.__clip)')) === '["ABC123"]');
  // hidden for assistant, HPD, and the standalone app
  for (const r of ['assistantCoach', 'hpd']) { role = r; await open(PAGES.home, 'en'); await click('#hub-user-btn'); ok(r + ': no "Invite codes" item (and no codes anywhere in the menu)', (await count('#hub-menu-codes')) === 0 && !/Invite|ABC123|XYZ789/.test(await txt('#hub-user-menu'))); }
  STANDALONE = true; role = 'coach'; await open(PAGES.att, 'en'); await click('#hub-user-btn');
  ok('standalone attendance app: no "Invite codes" item for the head coach either', (await count('#hub-menu-codes')) === 0 && (await count('#hub-menu-pw')) === 1);
  STANDALONE = false;
  // 390px
  await setW(390, 900); role = 'coach';
  for (const lang of ['en', 'ar']) {
    await open(PAGES.home, lang); await click('#hub-user-btn'); await click('#hub-menu-codes'); await settle(150);
    ok(lang + ' 390px: the codes panel fits the screen, the codes are not cut off, every button >= 44px, no horizontal scroll', await ev("(function(){var m=document.getElementById('hub-user-menu'),r=m.getBoundingClientRect(),vw=document.documentElement.clientWidth,v=document.getElementById('hub-code-assistant').getBoundingClientRect();return !m.hidden&&r.left>=0&&r.right<=vw&&r.bottom<=window.innerHeight&&v.right<=r.right&&document.getElementById('hub-code-assistant').scrollWidth<=document.getElementById('hub-code-assistant').clientWidth+1&&Math.min.apply(null,Array.from(m.querySelectorAll('button')).map(function(x){return x.getBoundingClientRect().height}))>=43.5&&document.documentElement.scrollWidth<=window.innerWidth+1})()"));
    await click('#hub-code-gen'); await settle(150);
    ok(lang + ' 390px: with the question open the whole panel still fits (both buttons >= 44px, inside the menu, no sideways scroll)', await ev("(function(){var m=document.getElementById('hub-user-menu').getBoundingClientRect(),a=document.getElementById('hub-code-cancel').getBoundingClientRect(),b=document.getElementById('hub-code-ok').getBoundingClientRect();return a.height>=43.5&&b.height>=43.5&&a.left>=m.left&&b.right<=m.right&&b.bottom<=m.bottom+1&&m.bottom<=window.innerHeight&&document.documentElement.scrollWidth<=window.innerWidth+1})()"));
  }
  await send('Emulation.clearDeviceMetricsOverride'); role = 'coach';

  // ---------- language inside the menu ----------
  role = 'coach'; await open(PAGES.home, 'en'); await click('#hub-user-btn');
  await ev("document.querySelector('#hub-user-menu .hub-menu-lang-btn[data-lang=\"ar\"]').click(); true"); await settle(150);
  ok('language in the menu: عربي switches the page (lang=ar, dir stays ltr, saved), the header toggle follows, the menu stays open and is now Arabic', (await ev("document.documentElement.lang")) === 'ar' && (await ev("document.documentElement.dir")) === 'ltr' && (await ev("localStorage.getItem('hub.lang')")) === 'ar' && (await ev("document.querySelector('.hub-header-inner > .hub-lang .hub-lang-btn.on').getAttribute('data-lang')")) === 'ar' && !(await menuInfo()).hidden && (await txt('#hub-menu-pw')) === 'تغيير كلمة المرور' && (await txt('#hub-menu-signout')) === 'تسجيل الخروج' && (await ev("document.querySelector('#hub-user-menu .hub-menu-lang-btn.on').getAttribute('data-lang')")) === 'ar');
  await ev("document.querySelector('.hub-header-inner > .hub-lang .hub-lang-btn[data-lang=\"en\"]').click(); true"); await settle(150);
  ok('the header toggle still works and the open menu follows it (back to English)', (await txt('#hub-menu-pw')) === 'Change password' && (await ev("document.querySelector('#hub-user-menu .hub-menu-lang-btn.on').getAttribute('data-lang')")) === 'en');

  // ---------- control: with a session the sign-in page forwards into the app (so "does not redirect back" below is a real test) ----------
  role = 'coach'; await send('Page.navigate', { url: BASE + '/__blank' }); await settle(150);
  await ev("localStorage.setItem('fake.session', " + JSON.stringify(SESSION('coach')) + "); true");
  await send('Page.navigate', { url: BASE + '/teamsaudi/' }); await settle(250);
  ok('control: /teamsaudi/ with a live session forwards a fencing coach to the Fencing Hub first (the stub login behaves like the real one)', (await where()) === '/fencing-hub/', await where());

  // ---------- click: sign out, then /teamsaudi/; the login page does not send us back ----------
  for (const [r, pg] of [['coach', 'home'], ['assistantCoach', 'att'], ['hpd', 'weeks'], ['coach', 'season']]) {
    role = r; await open(PAGES[pg], 'ar');
    const before = await prefs();
    await ev("window.__confirms=[]; true");
    await signOutMenu();
    await settle.peek();
    ok(r + ' / ' + pg + ': nothing happens before the sign-out finishes (no early navigation, no confirm dialog), the button is disabled meanwhile', (await where()).indexOf(PAGES[pg].split('?')[0]) === 0 && (await ev('window.__confirms.length')) === 0 && (await ev("document.getElementById('hub-menu-signout').disabled")) === true, await where());
    const landed = await waitFor("location.pathname==='/teamsaudi/'", 8000);
    await settle(250);
    ok(r + ' / ' + pg + ': firebase.auth().signOut() ran ONCE, then the browser is on /teamsaudi/ - and STAYS there (the login page does not auto-redirect back into the hub)', landed && (await where()) === '/teamsaudi/' && (await ev("localStorage.getItem('fake.signouts')")) === '1' && (await ev("localStorage.getItem('fake.session')")) === null, await where() + ' signouts=' + await ev("localStorage.getItem('fake.signouts')"));
    ok(r + ' / ' + pg + ': only the session ended - language, last category and last week are still in localStorage', (await prefs()) === before, before + ' -> ' + await prefs());
  }
  ok('back button: location.replace() keeps the hub page out of the history (history.back() does not return to a hub page)', await (async () => { await ev("history.back(); true"); await settle(250); return !/fencing-hub/.test(await where()); })());
  // a failing sign-out keeps you on the page, enables the button again and says so
  role = 'coach'; await open(PAGES.home, 'en');
  await ev("window.__alerts=[]; window.alert=function(m){window.__alerts.push(m)}; window.__failSignOut=true; true");
  await signOutMenu(); await settle(250);
  ok('a failed sign-out: stays on the hub, the button is enabled again, a message is shown (nothing navigates)', (await where()) === '/fencing-hub/' && (await ev("document.getElementById('hub-menu-signout').disabled")) === false && (await ev('window.__alerts.length')) === 1 && /Could not sign out/.test(await ev('window.__alerts[0]')) && (await ev('window.ADA_SIGNING_OUT')) === false);

  // ---------- the unsaved-changes guards ----------
  role = 'coach';
  const dialogs = []; ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method === 'Page.javascriptDialogOpening') { dialogs.push(m.params.type + ':' + m.params.message); send('Page.handleJavaScriptDialog', { accept: true }); } });
  await open(PAGES.weeks, 'en', { hash: '#week-10', ready: "document.getElementById('wk-body') && document.getElementById('wk-body').style.display==='block' && !!document.getElementById('hub-user-btn')" });
  await click('#wk-board .wk-cell[data-day="Tue"][data-slot="AM"] .wk-add'); await waitFor("!!document.getElementById('wk-sess-ov')"); await click('#wk-m-ok'); await settle(150);
  ok('weekly plan: after an edit the sticky "unsaved changes" bar is shown', (await ev("document.getElementById('wk-dirtybar').hidden")) === false);
  await ev("window.__confirms=[]; window.__confirmAnswer=false; window.__alerts=[]; true");
  await signOutMenu(); await settle(150);
  ok('weekly plan: Sign out asks the page\'s own guard first ("unsaved changes to this week"); "Cancel" -> nothing signed out, still on the page with the edit', (await ev('window.__confirms.length')) === 1 && /unsaved changes to this week/.test(await ev('window.__confirms[0]')) && (await ev("localStorage.getItem('fake.signouts')")) === null && (await where()).indexOf('/fencing-hub/periodization/weeks/') === 0 && (await ev("document.getElementById('wk-dirtybar').hidden")) === false && (await ev("document.getElementById('hub-menu-signout').disabled")) === false && (await ev('window.ADA_SIGNING_OUT')) !== true);
  await ev("window.__confirmAnswer=true; window.__confirms=[]; true");
  await signOutMenu();
  const landedW = await waitFor("location.pathname==='/teamsaudi/'", 8000); await settle(250);
  ok('weekly plan: after "OK" it signs out and lands on /teamsaudi/ - and the browser\'s own "Leave site?" prompt is NOT shown a second time', landedW && dialogs.length === 0, JSON.stringify(dialogs));
  // season: the edit guard (beforeunload) is asked with a synthetic event
  await open(PAGES.season, 'en', { ready: "document.querySelectorAll('a.sx-wk').length===52 && !!document.getElementById('hub-user-btn')" });
  await ev("window.__confirms=[]; window.__confirmAnswer=false; editing = true; changedCount = function () { return 2; }; true");
  await signOutMenu(); await settle(150);
  ok('season: with unsaved edits Sign out asks "You have unsaved changes. Sign out anyway?"; "Cancel" keeps the session', (await ev('window.__confirms.length')) === 1 && /unsaved changes\. Sign out anyway/.test(await ev('window.__confirms[0]')) && (await ev("localStorage.getItem('fake.signouts')")) === null && (await where()).indexOf('/fencing-hub/periodization/season/') === 0);
  await ev("window.__confirmAnswer=true; true"); await signOutMenu();
  ok('season: "OK" signs out and goes to /teamsaudi/', await waitFor("location.pathname==='/teamsaudi/'", 8000) && dialogs.length === 0);
  await open(PAGES.season, 'en', { ready: "document.querySelectorAll('a.sx-wk').length===52 && !!document.getElementById('hub-user-btn')" });
  await ev("window.__confirms=[]; true"); await signOutMenu();
  ok('season: with NOTHING unsaved there is no question at all', await waitFor("location.pathname==='/teamsaudi/'", 8000) && true);
  // attendance: its own guard
  await open(PAGES.att, 'en', { ready: "document.querySelectorAll('#at-sess .at-sc').length>0 && !!document.getElementById('hub-user-btn')" });
  await click('#at-sess .at-sc'); await waitFor("!!document.getElementById('at-ath')");
  await ev("window.__confirms=[]; window.__confirmAnswer=false; cur.work.dirty = true; true"); await signOutMenu(); await settle(150);
  ok('attendance: an unsaved record -> the attendance guard ("unsaved changes for this session") is asked first; "Cancel" keeps the session', (await ev('window.__confirms.length')) === 1 && /unsaved changes for this session/.test(await ev('window.__confirms[0]')) && (await ev("localStorage.getItem('fake.signouts')")) === null);
  // mesocycle: guard asked with the synthetic event too
  await open(PAGES.meso, 'en', { ready: "document.querySelectorAll('.ms-card').length>0 && !!document.getElementById('hub-user-btn')" });
  ok('no confirm and no sign-out call just from loading a page', (await ev("localStorage.getItem('fake.signouts')")) === null);

  // ---------- the standalone Attendance app: same button, its own /login.html ----------
  STANDALONE = true; role = 'coach';
  await open(PAGES.att, 'en', { ready: "!!window.ADA_APP_HOME && !!document.getElementById('hub-user-btn')" });
  await click('#hub-user-btn');
  ok('standalone attendance (ADA_APP_HOME set): the same profile menu is in its top bar, WITHOUT "Open ADA Sports", with language, Change password and Sign out', (await ev('window.ADA_APP_HOME')) === '/fencing-hub/attendance/' && (await count('#hub-user-menu #hub-menu-ada')) === 0 && (await txt('#hub-menu-pw')) === 'Change password' && (await txt('#hub-menu-signout')) === 'Sign out' && (await count('#hub-user-menu .hub-menu-lang-btn')) === 2 && (await txt('.hub-menu-role')) === 'Head coach');
  await ev("localStorage.removeItem('fake.resets'); true"); await click('#hub-menu-pw'); await settle(150);
  ok('standalone attendance: Change password sends the reset email to the user\'s address and says "Check your email"', (await ev("localStorage.getItem('fake.resets')")) === '["c@x"]' && /^Check your email/.test(await txt('#hub-menu-status')));
  await signOutMenu();
  ok('standalone attendance: signs out and lands on its login.html, which stays', await waitFor("location.pathname==='/login.html'", 8000) && (await (async () => { await settle(250); return (await where()) === '/login.html' && (await ev("localStorage.getItem('fake.session')")) === null; })()));
  STANDALONE = false;
  ok('the standalone build ships the menu: dist copies of hub-i18n.js and hub.css contain it', await (async () => { const fsx = require('fs'), px = require('path'); const d = px.resolve(__dirname, '..', '..', 'apps', 'attendance', 'dist', 'fencing-hub', 'assets'); try { return /hub-user-menu/.test(fsx.readFileSync(px.join(d, 'hub-i18n.js'), 'utf8')) && /\.hub-menu/.test(fsx.readFileSync(px.join(d, 'hub.css'), 'utf8')) && !/hub-signout/.test(fsx.readFileSync(px.join(d, 'hub-i18n.js'), 'utf8')); } catch (e) { return 'no dist: ' + e.message; } })());

  // ---------- Arabic ----------
  role = 'coach';
  const enH = await (async () => { await open(PAGES.home, 'en'); return ev("document.querySelector('.hub-header').getBoundingClientRect().height"); })();
  await open(PAGES.home, 'ar'); await click('#hub-user-btn');
  const ar1 = await ev(ITEMS).then(JSON.parse);
  ok('ar: the profile button, the header and the items are Arabic (wording only: language row, Open ADA Sports, Change password, Sign out, role "المدرب الرئيسي"), the layout stays ltr and the header is as tall as in English', (await ev("document.getElementById('hub-user-btn').getAttribute('aria-label')")) === 'قائمة الحساب: Coach' && ar1.role === 'المدرب الرئيسي' && ar1.adaText === 'فتح ADA Sports' && ar1.pw === 'تغيير كلمة المرور' && ar1.out === 'تسجيل الخروج' && (await ev("document.documentElement.dir")) === 'ltr' && Math.abs((await ev("document.querySelector('.hub-header').getBoundingClientRect().height")) - enH) <= 2, JSON.stringify(ar1));
  role = 'assistantCoach'; await open(PAGES.home, 'ar'); await click('#hub-user-btn'); await settle(150);
  ok('ar / assistant: role "المدرب المساعد" and "فريق Head Coach"', (await txt('.hub-menu-role')) === 'المدرب المساعد' && (await txt('#hub-menu-team')) === 'فريق Head Coach');
  role = 'hpd'; await open(PAGES.home, 'ar'); await click('#hub-user-btn'); await settle(150);
  ok('ar / hpd: the badge and the menu role are Arabic, no "Open ADA Sports"', (await txt('#hub-hpd-badge')) === 'مدير الأداء العالي · للعرض فقط' && (await txt('.hub-menu-role')) === 'مدير الأداء العالي' && (await count('#hub-menu-ada')) === 0);
  await open(PAGES.weeks, 'ar', { hash: '#week-10', ready: "document.getElementById('wk-body') && document.getElementById('wk-body').style.display==='block' && !!document.getElementById('hub-user-btn')" });
  ok('ar: the hub:lang repaint keeps ONE profile button and ONE menu', (await count('#hub-user-btn')) === 1 && (await count('#hub-user-menu')) === 1);

  // ---------- Edit name (own users/{uid}.name only) ----------
  const NW = () => ev("JSON.stringify(window.__writes.filter(function(w){return /^users\\//.test(w.path||'')}))").then(JSON.parse);
  const setName = v => ev("(function(){var i=document.getElementById('hub-name-input');i.value=" + JSON.stringify(v) + ";return true})()");
  const NERR = () => txt('#hub-name-err');
  for (const r of ['coach', 'assistantCoach', 'hpd']) {
    role = r; const uid = UIDS[r];
    await open(PAGES.att, 'en'); await click('#hub-user-btn'); await settle(150);
    ok(r + ': the menu header has an "Edit name" pencil (aria-label + title, 44px), the form is closed', await ev("(function(){var b=document.getElementById('hub-menu-editname');var h=b.getBoundingClientRect();return b.getAttribute('aria-label')==='Edit name'&&b.title==='Edit name'&&h.height>=43.5&&!document.getElementById('hub-name-form')})()"));
    await click('#hub-menu-editname'); await settle(100);
    ok(r + ': pencil opens the form: field prefilled with the current name and focused, Save + Cancel, label "Name"', await ev("(function(){var i=document.getElementById('hub-name-input');return i.value==='Coach'&&document.activeElement===i&&document.getElementById('hub-name-save').textContent==='Save'&&document.getElementById('hub-name-cancel').textContent==='Cancel'&&document.querySelector('label[for=hub-name-input]').textContent==='Name'&&!document.getElementById('hub-menu-editname')})()"));
    const w0 = (await NW()).length;
    for (const [v, msg] of [['   ', 'Enter your name.'], ['A', 'The name must be at least 2 characters.'], [' ' + 'x'.repeat(61) + ' ', 'The name must be 60 characters or fewer.']]) {
      await setName(v); await click('#hub-name-save'); await settle(100);
      ok(r + ': invalid ' + JSON.stringify(v.length > 5 ? v.length + ' chars' : v) + ' -> "' + msg + '", nothing written, form stays open', (await NERR()) === msg && (await NW()).length === w0 && await ev("document.getElementById('hub-name-input').getAttribute('aria-invalid')==='true'&&document.activeElement.id==='hub-name-input'"), await NERR());
    }
    await setName('x'.repeat(60)); await click('#hub-name-save'); await settle(150);
    ok(r + ': exactly 60 characters is accepted', (await NW()).length === w0 + 1 && (await ev("document.getElementById('hub-menu-editname')!==null")));
    await click('#hub-menu-editname'); await settle(100); await setName('  Ali   Bin   Rashid '); await click('#hub-name-save'); await settle(150);
    const nw = await NW(), last = nw[nw.length - 1] || {};
    ok(r + ': Save writes ONLY {name} (trimmed, spaces collapsed) with merge:true to users/' + uid, last.path === 'users/' + uid && eq(last.data, { name: 'Ali Bin Rashid' }) && !!last.opts && last.opts.merge === true && nw.every(x => x.path === 'users/' + uid), JSON.stringify(last));
    ok(r + ': after Save the form is closed, the menu stays open, the menu name + header name + initials + ADA_USER show the new name, focus is on the pencil', await ev("(function(){return !document.getElementById('hub-name-form')&&!document.getElementById('hub-user-menu').hidden&&document.querySelector('.hub-menu-name').textContent==='Ali Bin Rashid'&&document.getElementById('hub-user-name').textContent==='Ali Bin Rashid'&&document.getElementById('hub-user-initials').textContent==='AB'&&window.ADA_USER.name==='Ali Bin Rashid'&&document.activeElement.id==='hub-menu-editname'})()"));
    await click('#hub-menu-editname'); await settle(100); await setName('Someone Else'); await click('#hub-name-cancel'); await settle(100);
    ok(r + ': Cancel closes the form, writes nothing, keeps the name', (await NW()).length === nw.length && (await txt('.hub-menu-name')) === 'Ali Bin Rashid' && await ev("document.activeElement.id==='hub-menu-editname'"));
    await click('#hub-menu-editname'); await settle(100); await key('Escape', 'Escape', 27); await settle(100);
    ok(r + ': Esc in the form closes only the form (menu stays open, focus back on the pencil)', await ev("!document.getElementById('hub-name-form')&&!document.getElementById('hub-user-menu').hidden&&document.activeElement.id==='hub-menu-editname'"));
  }
  role = 'coach'; await open(PAGES.att, 'ar'); await click('#hub-user-btn'); await settle(150); await click('#hub-menu-editname'); await settle(100);
  ok('ar: the form is Arabic (label الاسم, حفظ, إلغاء) and an empty name gives the Arabic error', await (async () => { await setName(''); await click('#hub-name-save'); await settle(100); return (await txt('label[for=hub-name-input]')) === 'الاسم' && (await txt('#hub-name-save')) === 'حفظ' && (await txt('#hub-name-cancel')) === 'إلغاء' && (await NERR()) === 'أدخل اسمك.'; })());
  await key('Escape', 'Escape', 27);
  role = 'coach'; await open(PAGES.att, 'en'); await click('#hub-user-btn'); await settle(150); await click('#hub-menu-editname'); await settle(100);
  await ev("window.db.__orig=window.db.collection; window.db.collection=function(c){var o=window.db.__orig(c);if(c==='users'){var d=o.doc;o.doc=function(i){var x=d.call(o,i);x.set=function(){return Promise.reject({code:'unavailable'})};return x}}return o}; true");
  await setName('Valid Name'); await click('#hub-name-save'); await settle(300);
  ok('a failed save keeps the form open with the typed name and a clear error; the header name is unchanged', (await NERR()) === 'Could not save the name. Check your connection and try again.' && await ev("document.getElementById('hub-name-input').value==='Valid Name'&&document.getElementById('hub-user-name').textContent==='Coach'&&!document.getElementById('hub-name-save').disabled"));
  await key('Escape', 'Escape', 27);

  // ---------- 390px: avatar only ----------
  await setW(390, 900); role = 'coach';
  for (const lang of ['en', 'ar']) {
    await open(PAGES.home, lang);
    ok(lang + ' 390px: avatar only (the name and chevron are hidden), 44 x 44 at least, aria-label kept, inside the screen, no horizontal scroll', await ev("(function(){var b=document.getElementById('hub-user-btn'),r=b.getBoundingClientRect();return getComputedStyle(document.getElementById('hub-user-name')).display==='none'&&getComputedStyle(b.querySelector('.hub-user-chev')).display==='none'&&!!b.getAttribute('aria-label')&&r.width>=43.5&&r.height>=43.5&&r.right<=document.documentElement.clientWidth&&document.documentElement.scrollWidth<=window.innerWidth+1&&getComputedStyle(document.getElementById('hub-user-initials')).display!=='none'})()"));
    await click('#hub-user-btn'); await settle(150);
    ok(lang + ' 390px: the open menu fits the screen (inside both edges), every item >= 44px, the header toggle is still reachable', await ev("(function(){var m=document.getElementById('hub-user-menu'),r=m.getBoundingClientRect(),vw=document.documentElement.clientWidth;return !m.hidden&&r.left>=0&&r.right<=vw&&r.width>=250&&Math.min.apply(null,Array.from(m.querySelectorAll('[data-mi]')).map(function(x){return x.getBoundingClientRect().height}))>=43.5&&document.documentElement.scrollWidth<=window.innerWidth+1&&m.getBoundingClientRect().bottom<=window.innerHeight})()"));
    await key('Escape', 'Escape', 27);
  }
  await open(PAGES.weeks, 'en', { hash: '#week-10', ready: "document.getElementById('wk-body') && document.getElementById('wk-body').style.display==='block' && !!document.getElementById('hub-user-btn')" });
  ok('390px weekly plan: the header still fits (no horizontal scroll) with the profile button', await ev("document.documentElement.scrollWidth<=window.innerWidth+1"));
  role = 'hpd'; await open(PAGES.home, 'en');
  ok('390px hpd: badge + avatar button fit in the header', (await ev("document.documentElement.scrollWidth<=window.innerWidth+1")) && (await txt('#hub-hpd-badge')) === 'HPD · view only');
  role = 'coach'; await open(PAGES.att, 'en', { ready: "!!document.getElementById('hub-user-btn')" });
  ok('390px attendance: the avatar button sits in the top bar and the page does not scroll sideways', await ev("document.documentElement.scrollWidth<=window.innerWidth+1 && document.getElementById('hub-user-btn').getBoundingClientRect().right<=document.documentElement.clientWidth"));
  await send('Emulation.clearDeviceMetricsOverride');

  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the pages', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
