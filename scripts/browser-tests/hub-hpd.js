// Real Chrome (CDP): the High Performance Director (role 'hpd') across the hub + the comments (drawer, replies, resolve) with a stubbed gate and a fake Firestore (transactions, range queries) that records every write.
// Run with the repo served on :5500 (see home.js header for the serve config).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const { FROZEN_MS, frozenClockSource } = require('./frozen-clock');   // a fixed Wednesday: the fixtures (weekday-dependent planned sessions) behave the same on any day
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9460; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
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
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC' };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC' };
  docs['users/a3'] = { name: 'Cesar Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC' };
  docs['athleteAdjustments/o1/athletes/a1'] = { athleteUid: 'a1', addCompetitions: [], skipCompetitionIds: [], competitionPriority: {}, updatedBy: 'u1' };   // Ali has an individual plan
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
let EXTRA = {};                                  // comments carried from one page load to the next (the fake Firestore is rebuilt on every load)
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
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdphpd-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {}; let role = 'coach'; const errors = [];
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data);
    if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
    if (m.method === 'Fetch.requestPaused') { const u = m.params.request.url;
      if (/auth-gate\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(FAKE_GATE(role)).toString('base64') });
      else if (/pwa-register|\/sw\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 404, body: '' });
      else send('Fetch.continueRequest', { requestId: m.params.requestId }); }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval error'); return r.result.result.value; };
  const settle = H.makeSettle(ev);   // waits for "nothing pending" (timers, fetches, DOM mutations) instead of a fixed sleep
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(120); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: frozenClockSource() });
  const setW = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h || 900, deviceScaleFactor: 1, mobile: w < 600 });
  const U = { home: '/fencing-hub/', plans: '/fencing-hub/periodization/', season: '/fencing-hub/periodization/season/', meso: '/fencing-hub/periodization/mesocycle/', weeks: '/fencing-hub/periodization/weeks/',
    ind: '/fencing-hub/periodization/individual/', roster: '/fencing-hub/athlete-profiles/', profile: '/fencing-hub/athlete-profiles/athlete/?uid=a1', groups: '/fencing-hub/athlete-profiles/groups/',
    att: '/fencing-hub/attendance/', rep: '/fencing-hub/attendance/reports/' };
  const READY = { home: "document.getElementById('hub-user').style.visibility==='visible'", plans: "document.querySelectorAll('.pl-card').length>0", season: "document.querySelectorAll('a.sx-wk').length===52",
    meso: "document.querySelectorAll('.ms-card').length>0", weeks: "document.getElementById('wk-body').style.display==='block' && document.querySelectorAll('#wk-board .wk-day').length===7",
    ind: "document.querySelectorAll('#ip-rows a.ip-open').length>0", roster: "document.querySelectorAll('.rs-card').length>0", profile: "document.getElementById('ap-body').style.display==='block'",
    groups: "document.querySelectorAll('#ag-body tr').length>0", att: "document.querySelectorAll('#at-sess .at-sc').length>0", rep: "document.getElementById('rp-body').style.display!=='none' && document.getElementById('rp-status').style.display==='none'" };
  async function open(page, lang, o) {
    o = o || {};
    await send('Page.navigate', { url: BASE + '/__blank' }); await settle(150);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); localStorage.setItem('ts:periodization:seasonCategory','Senior'); localStorage.removeItem('ts:periodization:weeklyWeek'); true");
    await send('Page.navigate', { url: BASE + (o.url || U[page]) + (o.hash || '') }); await settle(150);
    return waitFor(o.ready || READY[page], 20000);
  }
  const txt = sel => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");return e?e.textContent.replace(/\\s+/g,' ').trim():null})()");
  const count = sel => ev("document.querySelectorAll(" + JSON.stringify(sel) + ").length");
  const click = sel => ev("document.querySelector(" + JSON.stringify(sel) + ").click(); true");
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const cmDocs = () => ev("JSON.stringify(Object.keys(window.__docs).filter(function(k){return k.indexOf('hpdComments/o1/comments/')===0}).map(function(k){var d=window.__docs[k];d.__id=k.split('/').pop();return d}))").then(JSON.parse);
  const keepComments = async () => { const rows = await cmDocs(); EXTRA = {}; rows.forEach(r => { const id = r.__id; delete r.__id; EXTRA['hpdComments/o1/comments/' + id] = r; }); };
  const setVal = (sel, v) => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");e.value=" + JSON.stringify(v) + ";e.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
  const noError = () => ev("(function(){var e=document.getElementById('hub-error');return !e||e.style.display==='none'||!e.textContent})()");
  const drawerOpen = () => ev("!!document.getElementById('hub-cm-drawer')&&!document.getElementById('hub-cm-drawer').hidden");
  const threadIds = () => ev("Array.from(document.querySelectorAll('#hub-cm-list .hub-cm-thread')).map(function(t){return t.dataset.id+(t.dataset.resolved==='1'?'*':'')})");
  const cBtn = () => txt('#hub-cm-btn');
  const SEED = 'hpdComments/o1/comments/seed1';
  const seed = (over) => Object.assign({ targetType: 'week', targetId: 'T1_week_9', text: 'Check the load of this week', authorUid: 'hp1', authorRole: 'hpd', parentId: null, resolved: false, createdAt: '2026-12-10T09:00:00.000Z', updatedAt: '2026-12-10T09:00:00.000Z' }, over || {});
  const EDIT_FREE = {
    plans: "document.querySelectorAll('.pl-card select, .pl-card .pl-btn').length===0 && document.getElementById('pl-viewonly').style.display==='block'",
    season: "document.querySelectorAll('#sx-edit-phases,#sx-add-comp,#sx-add-camp,#sx-save-suggested,.sx-actcell,.sx-danger').length===0",
    meso: "!document.getElementById('ms-edit') && document.querySelectorAll('#ms-obj input, #ms-obj textarea').length===0",
    weeks: "!document.getElementById('wk-build') && !document.getElementById('wk-more') && !document.getElementById('wk-save') && document.querySelectorAll('.wk-add, .wk-daymenu, textarea').length===0 && document.getElementById('wk-dirtybar').hidden",
    roster: "document.querySelectorAll('.rs-card').length>0 && document.querySelectorAll('.rs-card input, .rs-card select').length===0",
    profile: "!document.getElementById('ap-edit') && !document.getElementById('ap-create') && !!document.getElementById('ap-reports')",
    groups: "document.querySelectorAll('#ag-body select:not([disabled])').length===0 && document.querySelectorAll('#ag-body input[type=checkbox]').length===0 && document.getElementById('ag-bulk').style.display==='none'",
    att: "!document.getElementById('at-extra') && document.getElementById('at-tab-reports').style.display!=='none'"
  };

  // ===================== HPD =====================
  role = 'hpd'; EXTRA = { [SEED]: seed() };
  await open('home', 'en');
  ok('hpd home: badge "HPD · view only" in the header, subtitle by role, no error', (await txt('#hub-hpd-badge')) === 'HPD · view only' && (await ev("!!document.querySelector('.hub-user #hub-hpd-badge')")) && (await txt('#hub-subtitle')) === 'Epee Team · High Performance Director view' && await noError());
  ok('hpd home: all the module cards are there; the "Open comments" card lists the unresolved thread with a link to that week', (await count('#hub-modules .hub-card')) >= 3 && /Open comments \(1\)/.test(await txt('#hub-cm-home h2')) && (await ev("document.querySelector('#hub-cm-home .hub-cm-open').getAttribute('href')")) === '/fencing-hub/periodization/weeks/?cat=Senior#week-10', await txt('#hub-cm-home'));
  await open('home', 'ar');
  ok('hpd home (ar): the badge and the subtitle are Arabic; the layout stays the same (ltr)', (await txt('#hub-hpd-badge')) === 'مدير الأداء العالي · للعرض فقط' && (await txt('#hub-subtitle')) === 'فريق الإيبيه · عرض مدير الأداء العالي' && (await ev("document.documentElement.dir")) === 'ltr' && /التعليقات المفتوحة/.test(await txt('#hub-cm-home h2')));
  await ev("document.querySelector('.hub-lang-btn[data-lang=\"en\"]').click(); true"); await settle(150);
  ok('hpd home: switching language re-translates the badge without a reload', (await txt('#hub-hpd-badge')) === 'HPD · view only');

  for (const pg of ['plans', 'season', 'meso', 'weeks', 'roster', 'profile', 'groups', 'att']) {
    const loaded = await open(pg, 'en');
    ok('hpd ' + pg + ': the page loads (no error banner), the badge is in the header, and it is READ-ONLY (no edit / add / save / apply controls)', loaded && (await txt('#hub-hpd-badge')) === 'HPD · view only' && await noError() && (await ev(EDIT_FREE[pg])) === true, loaded);
  }
  ok('hpd weeks: a plain Print button, no menus; a card opens the session modal READ-ONLY (everything disabled, only Close)', await (async () => {
    await open('weeks', 'en'); const hasPrint = !!(await ev("document.getElementById('wk-print')"));
    await click('#wk-board .wk-card'); await waitFor("!!document.getElementById('wk-sess-ov')");
    const ro = await ev("Array.from(document.querySelectorAll('#wk-sess-ov select, #wk-sess-ov textarea, #wk-sess-ov .wk-dbtn, #wk-sess-ov .wk-rbtn')).every(function(e){return e.disabled})&&Array.from(document.querySelectorAll('#wk-sess-ov .wk-mfoot .wk-btn')).map(function(b){return b.textContent}).join()==='Close'");
    return hasPrint && ro; })());
  ok('hpd weeks: no drag (cards are not draggable) and nothing was written', (await ev("Array.from(document.querySelectorAll('#wk-board .wk-card')).every(function(c){return c.draggable===false})")) === true && (await writes()).length === 0);
  ok('hpd season / meso / weeks / profile all carry the Comments button; plans, groups, roster, attendance do not', await (async () => {
    const r = {}; for (const pg of ['season', 'meso', 'weeks', 'profile', 'groups', 'att', 'roster', 'plans']) { await open(pg, 'en'); await settle(150); r[pg] = !!(await ev("!!document.getElementById('hub-cm-btn')")); }
    return r.season && r.meso && r.weeks && r.profile && !r.groups && !r.att && !r.roster && !r.plans; })());
  // attendance: the HPD sees a record read-only
  await open('att', 'en'); await click('#at-sess .at-sc'); await waitFor("!!document.getElementById('at-ath')");
  ok('hpd attendance: a record opens READ-ONLY - every field and mark button disabled, no Save bar, no "+ New session", the Reports tab is available', await ev("Array.from(document.querySelectorAll('#at-right input, #at-right select, #at-right button')).every(function(e){return e.disabled})&&!document.getElementById('at-save')&&!document.getElementById('at-extra')&&document.getElementById('at-tab-reports').style.display!=='none'"));
  ok('hpd attendance: nothing written', (await writes()).length === 0);
  // reports: allowed (the assistant is not), CSV exports work
  await open('rep', 'en');
  ok('hpd reports: opens (assistants get a notice instead), the filters and the report are shown', (await ev("document.getElementById('rp-denied').style.display")) === 'none' && (await ev("document.getElementById('rp-filters').style.display")) !== 'none' && (await count('#rp-body table, #rp-body .rp-row, #rp-body tbody tr')) > 0, await txt('#rp-status'));
  ok('hpd reports: both CSV exports are available and produce a file (summary + log)', await (async () => {
    await ev("window.__dl=[]; var oc=URL.createObjectURL; URL.createObjectURL=function(b){window.__dl.push(b.size);return oc.call(URL,b)}; HTMLAnchorElement.prototype.click=function(){window.__dl.push(this.download)}; true");
    await click('#rp-exp-sum'); await click('#rp-exp-log'); await settle(150);
    const dl = await ev('window.__dl'); return dl.filter(x => typeof x === 'string' && /\.csv$/.test(x)).length === 2 && dl.some(x => /^attendance-summary_/.test(x)) && dl.some(x => /^attendance-log_/.test(x)); })(), JSON.stringify(await ev('window.__dl')) + ' ' + await ev("JSON.stringify([document.getElementById('rp-exp-sum').disabled, typeof lastReport, document.getElementById('rp-exp-sum').textContent])"));
  // individual plans: list + editor read-only, print/PDF page
  await open('ind', 'en');
  ok('hpd individual plans: the list works, the badge is shown', (await count('#ip-rows a.ip-open')) > 0 && (await txt('#hub-hpd-badge')) === 'HPD · view only' && await noError());
  const editHref = await ev("document.querySelector('#ip-rows a.ip-open').getAttribute('href')");
  await open('ind', 'en', { url: editHref, ready: "document.getElementById('ip-editor').style.display!=='none' && document.getElementById('ip-editor').children.length>0" });
  ok('hpd individual plan editor: all values are text - no input / select / textarea / Save / Approve / add or remove buttons; the Comments button is there', (await ev("document.querySelectorAll('#ip-editor textarea:not([disabled]), #ip-editor input:not([disabled]), #ip-editor [data-save], #ip-editor button.ip-btn, #ip-approve, #ip-create, #ip-own-add, #ip-remove, #ip-comps select.ip-prio').length")) === 0 && !!(await ev("!!document.getElementById('hub-cm-btn')")));
  const printHref = await ev("(document.getElementById('ip-print-one')||{getAttribute:function(){return ''}}).getAttribute('href')");
  ok('hpd: the Print PDF link of an individual plan is available', /\/periodization\/individual\/print\//.test(printHref), printHref);
  await open('ind', 'en', { url: printHref, ready: "document.body.innerText.indexOf('Ali Senior')>-1" });
  ok('hpd: the print / PDF page opens and shows the athlete', (await ev("document.body.innerText.indexOf('Ali Senior')>-1")) && await noError());

  // ---------- comments: HPD adds ----------
  await open('weeks', 'en', { hash: '#week-10' });
  ok('week W10 has the seeded comment: button "Comments (1)"', (await cBtn()) === 'Comments (1)');
  await click('#hub-cm-btn'); await waitFor("document.getElementById('hub-cm-drawer') && !document.getElementById('hub-cm-drawer').hidden");
  ok('the drawer opens on the right (docked, full height), titled Comments with the week / plan name, thread listed, a compose box (the HPD may comment)',
    (await drawerOpen()) && (await txt('#hub-cm-drawer h2')) === 'Comments' && /Week 10 · Zulu Senior/.test(await txt('#hub-cm-for')) && (await ev("(function(){var r=document.getElementById('hub-cm-drawer').getBoundingClientRect();return Math.abs(r.right-document.documentElement.clientWidth)<2&&r.top<2&&Math.abs(r.bottom-window.innerHeight)<2&&r.width<=420})()")) && (await count('#hub-cm-list .hub-cm-thread')) === 1 && !!(await ev("!!document.getElementById('hub-cm-new')")));
  ok('the HPD sees Reply / Edit / Delete on their own comment but NO resolve button', eq(await ev("Array.from(document.querySelectorAll('#hub-cm-list .hub-cm-thread[data-id=seed1] > .hub-cm-c .hub-cm-act button')).map(function(b){return b.dataset.act})"), ['reply', 'edit', 'delete']));
  await setVal('#hub-cm-new', '  Please compare with week 9  '); await click('#hub-cm-send'); await waitFor("window.__writes.some(function(w){return w.op==='add'})");
  { const w = (await writes()).filter(x => x.op === 'add')[0];
    ok('adding writes ONE document hpdComments/o1/comments/<id> with exactly the agreed fields; text trimmed, authorRole hpd, not resolved, no parent, target = the week of the plan', !!w && /^hpdComments\/o1\/comments\/[^/]+$/.test(w.path) && eq(Object.keys(w.data).sort(), ['authorRole', 'authorUid', 'createdAt', 'parentId', 'resolved', 'targetId', 'targetType', 'text', 'updatedAt']) && w.data.text === 'Please compare with week 9' && w.data.authorRole === 'hpd' && w.data.authorUid === 'hp1' && w.data.resolved === false && w.data.parentId === null && w.data.targetType === 'week' && w.data.targetId === 'T1_week_9', JSON.stringify(w)); }
  await waitFor("document.getElementById('hub-cm-btn').textContent==='Comments (2)'");
  ok('the button now says Comments (2); newest thread first; the compose box is empty again', (await cBtn()) === 'Comments (2)' && (await count('#hub-cm-list .hub-cm-thread')) === 2 && (await ev("document.querySelectorAll('#hub-cm-list .hub-cm-thread')[1].dataset.id")) === 'seed1' && (await ev("document.getElementById('hub-cm-new').value")) === '');
  await setVal('#hub-cm-new', ' '); await click('#hub-cm-send'); await settle(150);
  ok('an empty / blank comment is refused with a message and nothing is written', /1 to 2000/.test(await txt('#hub-cm-msg')) && (await writes()).filter(x => x.op === 'add').length === 1);
  await setVal('#hub-cm-new', 'x'.repeat(2001)); await click('#hub-cm-send'); await settle(150);
  ok('a comment over 2000 characters is refused', /1 to 2000/.test(await txt('#hub-cm-msg')) && (await writes()).filter(x => x.op === 'add').length === 1);
  // edit own comment
  await ev("document.querySelector('#hub-cm-list .hub-cm-thread:first-child [data-act=edit]').click(); true"); await waitFor("!!document.getElementById('hub-cm-edit')");
  await setVal('#hub-cm-edit', 'Please compare with week 8'); await click('#hub-cm-edit-save'); await waitFor("window.__writes.some(function(w){return w.op==='update'})");
  { const u = (await writes()).filter(x => x.op === 'update')[0];
    ok('editing your own comment updates ONLY text + updatedAt', !!u && eq(Object.keys(u.data).sort(), ['text', 'updatedAt']) && u.data.text === 'Please compare with week 8'); }
  ok('the edited text is shown', /week 8/.test(await txt('#hub-cm-list .hub-cm-thread:first-child .hub-cm-text')));
  // keep the new comment's id for the following steps
  await keepComments();
  const afterHpd = await cmDocs(); const newId = afterHpd.filter(d => d.__id !== 'seed1')[0].__id;
  // delete own comment (a temporary one)
  await setVal('#hub-cm-new', 'temporary'); await click('#hub-cm-send'); await waitFor("document.getElementById('hub-cm-btn').textContent==='Comments (3)'");
  await ev("window.__confirms=[]; window.__confirmAnswer=true; document.querySelector('#hub-cm-list .hub-cm-thread:first-child [data-act=delete]').click(); true"); await waitFor("document.getElementById('hub-cm-btn').textContent==='Comments (2)'");
  ok('deleting your own comment asks first, then deletes exactly that document', (await ev('window.__confirms.length')) === 1 && (await writes()).filter(x => x.op === 'delete').length === 1 && /^hpdComments\/o1\/comments\//.test((await writes()).filter(x => x.op === 'delete')[0].path));
  await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); true"); await settle(150);
  ok('Esc closes the drawer', !(await drawerOpen()));
  await keepComments();

  // ---------- comments on the other pages: the target ids ----------
  const targetOf = async (page, o, expected, tname) => {
    await open(page, 'en', o); await settle(150);
    const before = (await writes()).length;
    await waitFor("!!document.getElementById('hub-cm-btn')"); await click('#hub-cm-btn'); await waitFor("!!document.getElementById('hub-cm-new')");
    await setVal('#hub-cm-new', 'note for ' + tname); await click('#hub-cm-send'); await waitFor("window.__writes.some(function(w){return w.op==='add'})");
    const w = (await writes()).filter(x => x.op === 'add')[0]; await keepComments();
    return !!w && w.data.targetType === tname && w.data.targetId === expected(w.data);
  };
  ok('season page: the comment targets the season = the template id the page shows (T1 = the category default, the same plan as the Weekly plan - HubPlanned.pickTemplate; T0 is first by name but not the default)', await targetOf('season', null, () => 'T1', 'season'));
  ok('mesocycle page: the comment targets <templateId>_meso_<block index> (T1_meso_N)', await (async () => { const r = await targetOf('meso', null, d => d.targetId, 'mesocycle'); const docs = await cmDocs(); return r && docs.some(d => d.targetType === 'mesocycle' && /^T1_meso_\d+$/.test(d.targetId)); })());
  ok('individual plan page: the comment targets <athleteUid>_<seasonKey>', await (async () => { await open('ind', 'en', { url: editHref, ready: "document.getElementById('ip-editor').children.length>0" }); await click('#hub-cm-btn'); await waitFor("!!document.getElementById('hub-cm-new')"); await setVal('#hub-cm-new', 'plan note'); await click('#hub-cm-send'); await waitFor("window.__writes.some(function(w){return w.op==='add'})"); const w = (await writes()).filter(x => x.op === 'add')[0]; await keepComments(); return w.data.targetType === 'athletePlan' && /^a1_\d{4}-\d{2}$/.test(w.data.targetId); })());
  ok('athlete profile page: the comment targets the athlete uid (a1)', await targetOf('profile', null, () => 'a1', 'athlete'));

  // ---------- the head coach sees it, replies and resolves ----------
  role = 'coach'; await open('home', 'en');
  ok('coach home: the "Open comments" card lists the open threads (6) with links, newest first', /Open comments \((6)\)/.test(await txt('#hub-cm-home h2')) && (await count('#hub-cm-home .hub-cm-hrow')) === 6 && (await ev("Array.from(document.querySelectorAll('#hub-cm-home .hub-cm-open')).map(function(a){return a.getAttribute('href')}).filter(function(h){return /weeks\\/\\?cat=Senior#week-10$/.test(h)}).length")) === 2, await txt('#hub-cm-home h2'));
  ok('coach home: the other links - season, mesocycle, individual plan, athlete profile', await ev("(function(){var h=Array.from(document.querySelectorAll('#hub-cm-home .hub-cm-open')).map(function(a){return a.getAttribute('href')});return h.indexOf('/fencing-hub/periodization/season/?cat=Senior')>-1&&h.some(function(x){return /\\/mesocycle\\/\\?cat=Senior&block=\\d+$/.test(x)})&&h.some(function(x){return /\\/individual\\/\\?uid=a1&season=\\d{4}-\\d{2}$/.test(x)})&&h.indexOf('/fencing-hub/athlete-profiles/athlete/?uid=a1')>-1})()"));
  await open('weeks', 'en', { hash: '#week-10' });
  await click('#hub-cm-btn'); await waitFor("!!document.getElementById('hub-cm-list')");
  ok('the head coach sees both comments (HPD role tags), may comment, and has a "Mark resolved" button on every thread but NO edit / delete on the HPD\'s comments',
    (await cBtn()) === 'Comments (2)' && (await count('#hub-cm-list .hub-cm-thread')) === 2 && (await ev("document.querySelectorAll('#hub-cm-list .hub-cm-role.hpd').length")) === 2 && eq(await ev("Array.from(document.querySelectorAll('#hub-cm-list .hub-cm-thread[data-id=seed1] > .hub-cm-c .hub-cm-act button')).map(function(b){return b.dataset.act})"), ['reply', 'resolve']));
  await ev("document.querySelector('#hub-cm-list .hub-cm-thread[data-id=seed1] [data-act=reply]').click(); true"); await waitFor("!!document.getElementById('hub-cm-reply')");
  await ev("window.__writes=[]; true");
  await setVal('#hub-cm-reply', 'Done: load reduced by 10%'); await click('#hub-cm-reply-send'); await waitFor("window.__writes.some(function(w){return w.op==='add'})");
  { const w = (await writes()).filter(x => x.op === 'add')[0];
    ok('a reply is a comment with parentId = the first comment; authorRole coach', w.data.parentId === 'seed1' && w.data.authorRole === 'coach' && w.data.authorUid === 'u1' && w.data.targetId === 'T1_week_9' && w.data.resolved === false); }
  await waitFor("document.querySelectorAll('#hub-cm-list .hub-cm-thread[data-id=seed1] .hub-cm-reply').length===1");
  ok('the reply is nested one level under its comment; the count is 3', (await cBtn()) === 'Comments (3)' && (await count('#hub-cm-list .hub-cm-thread[data-id=seed1] .hub-cm-reply')) === 1);
  await ev("window.__writes=[]; document.querySelector('#hub-cm-list .hub-cm-thread[data-id=seed1] [data-act=resolve]').click(); true"); await waitFor("document.querySelector('#hub-cm-list .hub-cm-thread[data-id=seed1]').dataset.resolved==='1'");
  { const u = (await writes()).filter(x => x.op === 'update')[0];
    ok('"Mark resolved" updates ONLY resolved + updatedAt of the first comment (resolved: true)', !!u && /\/seed1$/.test(u.path) && eq(Object.keys(u.data).sort(), ['resolved', 'updatedAt']) && u.data.resolved === true); }
  ok('a resolved thread collapses to one line (summary + "Resolved" tag, no text, no buttons except expanding)', (await count('#hub-cm-list .hub-cm-thread[data-id=seed1] .hub-cm-sum')) === 1 && /Resolved thread · 2/.test(await txt('#hub-cm-list .hub-cm-thread[data-id=seed1]')) && (await count('#hub-cm-list .hub-cm-thread[data-id=seed1] .hub-cm-text')) === 0);
  await ev("document.querySelector('#hub-cm-list .hub-cm-thread[data-id=seed1] [data-act=expand]').click(); true");
  ok('it can be expanded again; the head coach can reopen it', (await count('#hub-cm-list .hub-cm-thread[data-id=seed1] .hub-cm-text')) === 2 && (await count('#hub-cm-list .hub-cm-thread[data-id=seed1] [data-act=unresolve]')) === 1);
  await ev("document.querySelector('#hub-cm-list .hub-cm-thread[data-id=seed1] [data-act=unresolve]').click(); true"); await waitFor("document.querySelector('#hub-cm-list .hub-cm-thread[data-id=seed1]').dataset.resolved==='0'");
  ok('reopening writes resolved:false (only resolved + updatedAt)', await (async () => { const u = (await writes()).filter(x => x.op === 'update'); const l = u[u.length - 1]; return eq(Object.keys(l.data).sort(), ['resolved', 'updatedAt']) && l.data.resolved === false; })());
  await ev("document.querySelector('#hub-cm-list .hub-cm-thread[data-id=seed1] [data-act=resolve]').click(); true"); await waitFor("document.querySelector('#hub-cm-list .hub-cm-thread[data-id=seed1]').dataset.resolved==='1'");
  await keepComments();
  await open('home', 'en');
  ok('after resolving, the thread leaves the Home card (5 open left)', /Open comments \((5)\)/.test(await txt('#hub-cm-home h2')));

  // ---------- an assistant can comment and reply but not resolve ----------
  role = 'assistantCoach'; await open('weeks', 'en', { hash: '#week-10' });
  await click('#hub-cm-btn'); await waitFor("!!document.getElementById('hub-cm-list')");
  ok('assistant: sees the thread (collapsed, resolved), has a compose box; NO resolve button on the open thread', (await count('#hub-cm-list .hub-cm-thread')) === 2 && (await count('#hub-cm-list [data-act=resolve], #hub-cm-list [data-act=unresolve]')) === 0 && !!(await ev("!!document.getElementById('hub-cm-new')")));
  await ev("window.__writes=[]; true");
  await setVal('#hub-cm-new', 'Assistant note'); await click('#hub-cm-send'); await waitFor("window.__writes.some(function(w){return w.op==='add'})");
  { const w = (await writes()).filter(x => x.op === 'add')[0]; ok('assistant comment: authorRole "assistant", authorUid as1', w.data.authorRole === 'assistant' && w.data.authorUid === 'as1' && w.data.resolved === false); }
  await ev("document.querySelector('#hub-cm-list .hub-cm-thread:first-child [data-act=reply]').click(); true"); await waitFor("!!document.getElementById('hub-cm-reply')");
  ok('assistant can reply to the open thread; has edit + delete only on their OWN comment (not on the HPD / coach ones); never a resolve button', (await count('#hub-cm-list [data-act=edit]')) === 1 && (await count('#hub-cm-list [data-act=delete]')) === 1 && (await count('#hub-cm-list [data-act=resolve]')) === 0);
  await keepComments();

  // ---------- HPD again: resolved threads are collapsed; no resolve ----------
  role = 'hpd'; await open('weeks', 'en', { hash: '#week-10' });
  await click('#hub-cm-btn'); await waitFor("!!document.getElementById('hub-cm-list')");
  ok('HPD: the resolved thread is collapsed, and the HPD still has no resolve / reopen button even when it is expanded', (await ev("document.querySelector('#hub-cm-list .hub-cm-thread[data-id=seed1]').dataset.resolved")) === '1' && await (async () => { await ev("document.querySelector('#hub-cm-list [data-act=expand]').click(); true"); return (await count('#hub-cm-list [data-act=unresolve], #hub-cm-list [data-act=resolve]')) === 0 && (await count('#hub-cm-list .hub-cm-thread[data-id=seed1] .hub-cm-text')) === 2; })());
  ok('HPD: edit / delete only on the HPD\'s own comments (seed1 root + the new one), not on the coach reply', await ev("(function(){var own=Array.from(document.querySelectorAll('#hub-cm-list [data-act=edit]')).map(function(b){return b.closest('.hub-cm-c').querySelector('.hub-cm-role').textContent});return own.length>0&&own.every(function(r){return r==='HPD'})})()"));

  // ---------- Arabic + 390px ----------
  await open('weeks', 'ar', { hash: '#week-10' });
  ok('ar: the Comments button and the badge are Arabic; ltr layout', /^التعليقات \(\d+\)$/.test(await cBtn()) && (await txt('#hub-hpd-badge')) === 'مدير الأداء العالي · للعرض فقط' && (await ev("document.documentElement.dir")) === 'ltr');
  await click('#hub-cm-btn'); await waitFor("!!document.getElementById('hub-cm-list')");
  ok('ar: the drawer is in Arabic (title, compose box, role tags, buttons) and stays docked on the right', (await txt('#hub-cm-drawer h2')) === 'التعليقات' && /اكتب تعليقًا/.test(await ev("document.getElementById('hub-cm-new').placeholder")) && /مدير الأداء|المدرب/.test(await txt('#hub-cm-list')) && (await ev("(function(){var r=document.getElementById('hub-cm-drawer').getBoundingClientRect();return Math.abs(r.right-document.documentElement.clientWidth)<2})()")));
  await setW(390, 900); await open('weeks', 'en', { hash: '#week-10' });
  await click('#hub-cm-btn'); await waitFor("!!document.getElementById('hub-cm-list')");
  ok('390px: the drawer is a bottom sheet (full width, anchored at the bottom, <= 88% of the height), no horizontal scroll', await ev("(function(){var r=document.getElementById('hub-cm-drawer').getBoundingClientRect();return Math.abs(r.left)<2&&Math.abs(r.right-document.documentElement.clientWidth)<2&&Math.abs(r.bottom-window.innerHeight)<2&&r.height<=window.innerHeight*0.89&&document.documentElement.scrollWidth<=window.innerWidth+1})()"));
  ok('390px: the controls of the drawer are >= 44px tall', await ev("Array.from(document.querySelectorAll('#hub-cm-drawer .hub-cm-b, #hub-cm-drawer .hub-cm-x, #hub-cm-btn')).filter(function(b){return b.offsetParent!==null&&!b.classList.contains('sm')}).every(function(b){return b.getBoundingClientRect().height>=43.5})"));
  await setW(390, 900); await open('home', 'en');
  ok('390px: the HPD home: the badge fits, no horizontal scroll, the Open comments card is stacked', (await ev("document.documentElement.scrollWidth<=window.innerWidth+1")) && (await txt('#hub-hpd-badge')) === 'HPD · view only' && (await count('#hub-cm-home .hub-cm-hrow')) > 0);
  await open('att', 'en');
  ok('390px: attendance page for the HPD: no horizontal scroll', await ev("document.documentElement.scrollWidth<=window.innerWidth+1"));
  await send('Emulation.clearDeviceMetricsOverride');

  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the pages', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
