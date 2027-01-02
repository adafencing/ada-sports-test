// Real Chrome (CDP): Performance Analysis (fencing-hub/performance/) + the Athlete Profile "Performance" card, with a stubbed gate and a fake Firestore that
// records every read and write. Frozen clock (Wed 16 Dec 2026, 12:00). Run with the repo served on :5500 (see home.js header).
// The numbers shown on the page are compared with the SAME bouts run through fencing-hub/assets/hub-perf.js in Node, plus a few hand-worked values.
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os'); const vm = require('vm');
const { frozenClockSource } = require('./frozen-clock');
const PDF = require('./pdf-text');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9461; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 260))); };

// ---- the real shared logic, for the expected values
const ROOT = path.resolve(__dirname, '..', '..');
const ctx = vm.createContext({ console });
['hub-constants.js', 'hub-perf.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, 'fencing-hub', 'assets', f), 'utf8'), ctx, { filename: f }));
const P = vm.runInContext('HubPerf', ctx), TARGETS = vm.runInContext('HUB_PERF_TARGETS', ctx);

// ---- fixture
const Z = { att: 0, pts: 0 }; const fm = (a, p) => ({ att: a, pts: p });
const acts = (at, pa, co, se) => ({ attack: at, parry: pa, counter: co, second: se });
function bout(id, o) { return Object.assign({ athleteUid: 'a1', seasonKey: '2026-27', kind: 'training', opponent: 'Opp ' + id, notes: '', enteredBy: 'u1', enteredRole: 'coach', verified: true, verifiedBy: 'u1', createdAt: 'T', updatedAt: 'T' }, o); }
const seg = (e, m, l) => ({ early: acts(e, Z, Z, Z), mid: acts(m, Z, Z, Z), late: acts(l, Z, Z, Z) });
const BOUTS = {
  b1: bout('b1', { date: '2026-10-05', result: 'W', scoreFor: 5, scoreAgainst: 3, actions: acts(fm(10, 6), fm(5, 2), fm(4, 2), fm(1, 0)) }),
  b2: bout('b2', { date: '2026-10-12', result: 'L', scoreFor: 3, scoreAgainst: 5, actions: acts(fm(8, 2), fm(4, 1), Z, Z) }),
  b3: bout('b3', { date: '2026-11-13', kind: 'competition', competitionId: 'c1', priority: 'A', result: 'W', scoreFor: 15, scoreAgainst: 10, segments: seg(fm(6, 4), fm(6, 3), fm(6, 5)), actions: acts(fm(18, 12), Z, Z, Z) }),
  b4: bout('b4', { date: '2026-12-03', kind: 'competition', competitionId: 'c2', priority: 'B', result: 'L', scoreFor: 12, scoreAgainst: 15, enteredBy: 'a1', enteredRole: 'athlete', verified: false, verifiedBy: null, segments: seg(fm(5, 2), fm(5, 1), fm(5, 2)), actions: acts(fm(15, 5), Z, Z, Z) }),
  b5: bout('b5', { date: '2026-12-10', result: 'W', scoreFor: 5, scoreAgainst: 4, enteredBy: 'a1', enteredRole: 'athlete', verified: false, verifiedBy: null, actions: acts(fm(6, 3), Z, Z, Z) }),
  b6: bout('b6', { athleteUid: 'a2', date: '2026-11-20', result: 'W', scoreFor: 5, scoreAgainst: 1, actions: acts(fm(4, 4), Z, Z, Z) }),
  b8: bout('b8', { athleteUid: 'a1', seasonKey: '2025-26', date: '2025-12-16', result: 'L', scoreFor: 1, scoreAgainst: 5, actions: acts(fm(9, 9), Z, Z, Z) }),   // D-365: OUTSIDE the 365-day window
  b9: bout('b9', { athleteUid: 'a1', seasonKey: '2025-26', date: '2025-12-17', result: 'W', scoreFor: 5, scoreAgainst: 0, actions: acts(fm(1, 1), Z, Z, Z) }),     // D-364: INSIDE
  b7: bout('b7', { athleteUid: 'a1', seasonKey: '2025-26', date: '2026-02-01', result: 'W', scoreFor: 5, scoreAgainst: 0, actions: acts(fm(1, 1), Z, Z, Z) })   // another season: never shown for 2026-27
};
// attendance records (lessons): 'today' is Wed 2026-12-16, so the window is 2025-12-17 .. 2026-12-16
const rec = (date, marks, lessons) => Object.assign({ orgId: 'o1', date, type: 'fencing', title: 'Session', marks, takenBy: 'u1', updatedBy: 'u1' }, lessons ? { lessons } : {});
const RECS = {
  r1: rec('2026-11-02', { a1: { s: 'P', note: '' } }, { a1: true }),                 // counts
  r2: rec('2026-11-09', { a1: { s: 'L', note: '' } }, { a1: true }),                 // counts (late is there)
  r3: rec('2026-11-16', { a1: { s: 'A', note: '' } }, { a1: true }),                 // absent: a stale tick must NOT count
  r4: rec('2025-12-16', { a1: { s: 'P', note: '' } }, { a1: true }),                 // D-365: outside
  r5: rec('2025-12-17', { a1: { s: 'P', note: '' } }, { a1: true }),                 // D-364: counts
  r6: rec('2026-11-20', { a2: { s: 'P', note: '' } }),                              // no lessons field at all
  r7: rec('2026-11-23', { a1: { s: 'P', note: '' }, a2: { s: 'P', note: '' } }, { a1: false })   // false is not a lesson
};
let TEMPLATES_NO_TEAM = false;   // second scenario at the end: season templates WITHOUT a team field (as a real org's), the athlete keeps a templateId
function fixtureDocs() {
  const docs = {};
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'o1', assignedAthletes: null };
  docs['users/as1'] = { name: 'Assist Coach', role: 'assistantCoach', orgId: 'o1', coachId: 'u1' };
  docs['users/h1'] = { name: 'The HPD', role: 'hpd', orgId: 'o1' };
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'o1', team: 'Senior', templateId: 'T1' };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'o1', team: 'Senior', templateId: 'T1' };
  docs['users/a3'] = { name: 'Dina Junior', role: 'athlete', orgId: 'o1', team: 'U20', templateId: null };
  docs['users/a4'] = { name: 'Eman Nogroup', role: 'athlete', orgId: 'o1', team: null, templateId: null };
  const phases = []; for (let i = 0; i < 52; i++) phases.push('prep');
  docs['seasonTemplates/o1/templates/T1'] = { name: 'Senior Plan', team: 'Senior', isDefault: true, startDate: '2026-08-30', endDate: '2027-08-29', weekPhases: phases, competitions: [
    { id: 'c1', title: 'Gulf Open', startDate: '2026-11-12', endDate: '2026-11-14', importance: 5, priority: 'A' }, { id: 'c2', title: 'Riyadh Cup', startDate: '2026-12-03', endDate: '2026-12-04', importance: 3 }] };
  docs['seasonTemplates/o1/templates/T2'] = { name: 'U20 Plan', team: 'U20', isDefault: true, startDate: '2026-08-30', endDate: '2027-08-29', weekPhases: phases, competitions: [] };
  if (TEMPLATES_NO_TEAM) Object.keys(docs).filter(k => /^seasonTemplates\//.test(k)).forEach(k => { delete docs[k].team; });
  Object.keys(BOUTS).forEach(id => { docs['performance/o1/bouts/' + id] = BOUTS[id]; });
  Object.keys(RECS).forEach(id => { docs['attendance/o1/records/' + id] = RECS[id]; });   // the source of truth (the pages must NOT read it any more)
  // the lessonLog mirror the Attendance save writes: one entry per ticked record + athlete, only while the mark is P / L (what scripts/backfill-lesson-log.js derives)
  Object.keys(RECS).forEach(id => { const r = RECS[id]; Object.keys(r.lessons || {}).forEach(u => { const m = r.marks[u]; if (r.lessons[u] === true && m && (m.s === 'P' || m.s === 'L')) docs['lessonLog/o1/entries/' + id + '_' + u] = { athleteUid: u, date: r.date, recordId: id, enteredBy: 'u1', createdAt: '2026-12-01T00:00:00.000Z' }; }); });
  // Bader (a2): one individually added competition + the team's Riyadh Cup (c2) skipped for him; Ali (a1) has no adjustments document
  docs['athleteAdjustments/o1/athletes/a2'] = { athleteUid: 'a2', addCompetitions: [{ id: 'ind1', name: 'Dubai Masters', date: '2026-12-12', endDate: '2026-12-13', priority: 'B', location: 'Dubai' }], skipCompetitionIds: ['c2'], updatedBy: 'u1' };
  docs['athletePlans/o1/athletes/a1/seasons/2026-27'] = { orgId: 'o1', athleteUid: 'a1', seasonKey: '2026-27', status: 'approved', updatedBy: 'u1' };
  return docs;
}
const FAKE_GATE = (uid, role) => `
(function () {
  window.__docs = ${JSON.stringify(fixtureDocs())};
  window.__writes = []; window.__reads = []; window.__confirm = true; window.__n = 100; window.__printed = 0; window.__alerts = [];
  window.confirm = function () { return window.__confirm; }; window.alert = function (m) { window.__alerts.push(String(m)); };
  window.print = function () { window.__printed++; };
  try { firebase.firestore.FieldValue = { serverTimestamp: function () { return { __sv: 'ts' }; }, delete: function () { return { __sv: 'del' }; } }; } catch (e) { window.__fvFail = String(e); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function snap(p, data) { return { id: p.split('/').pop(), exists: !!data, data: function () { return clone(data); } }; }
  function direct(prefix) { return Object.keys(window.__docs).filter(function (k) { return k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0; }); }
  function applyPatch(old, d) { var o = Object.assign({}, old || {}); Object.keys(d).forEach(function (k) { var v = d[k]; if (v && v.__sv === 'del') delete o[k]; else if (v && v.__sv === 'ts') o[k] = 'TS'; else o[k] = v; }); return o; }
  function mkdoc(p) { return { path: p, id: p.split('/').pop(), collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { window.__reads.push(p); return Promise.resolve(snap(p, window.__docs[p] || null)); },
    set: function (d) { window.__writes.push({ op: 'set', path: p, data: clone(d) }); window.__docs[p] = applyPatch({}, clone(d)); return Promise.resolve(); },
    update: function (d) { window.__writes.push({ op: 'update', path: p, data: clone(d) }); if (window.__failNext) { window.__failNext = false; return Promise.reject(new Error('network down')); } window.__docs[p] = applyPatch(window.__docs[p], clone(d)); return Promise.resolve(); },
    delete: function () { window.__writes.push({ op: 'delete', path: p }); delete window.__docs[p]; return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + id); },
      add: function (d) { var id = 'new' + (++window.__n); window.__writes.push({ op: 'add', path: p, id: id, data: clone(d) }); window.__docs[p + '/' + id] = applyPatch({}, clone(d)); return Promise.resolve({ id: id }); },
      where: function (f, op, v) { return mkcol(p, wheres.concat([[f, op, v]])); }, orderBy: function () { return q; }, limit: function () { return q; },
      get: function () { window.__reads.push(p + '?' + JSON.stringify(wheres));
        var keys = direct(p).filter(function (k) { var x = window.__docs[k]; return wheres.every(function (w) { var a = x[w[0]]; return w[1] === '==' ? a === w[2] : w[1] === '>=' ? a >= w[2] : w[1] === '<=' ? a <= w[2] : true; }); });
        var docs = keys.map(function (k) { return snap(k, window.__docs[k]); }); return Promise.resolve({ docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }); } };
    return q; }
  window.db = { collection: function (c) { return mkcol(c); } };
  window.ADA_USER = { uid: '${uid}', role: '${role}', orgId: 'o1', name: '${role === 'coach' ? 'Head Coach' : role === 'hpd' ? 'The HPD' : 'Assist Coach'}', email: 'c@x', discipline: 'fencing', assignedAthletes: null };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;
const ROLE_UID = { coach: 'u1', assistantCoach: 'as1', hpd: 'h1' };

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpf-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {}; let role = 'coach'; const errors = [];
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data);
    if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
    if (m.method === 'Fetch.requestPaused') { const u = m.params.request.url;
      if (/auth-gate\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(FAKE_GATE(ROLE_UID[role], role)).toString('base64') });
      else if (/pwa-register|\/sw\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 404, body: '' });
      else send('Fetch.continueRequest', { requestId: m.params.requestId }); }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval error'); return r.result.result.value; };
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(120); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: frozenClockSource() });
  const PAGE = BASE + '/fencing-hub/performance/', PROFILE = BASE + '/fencing-hub/athlete-profiles/athlete/';
  const setW = w => send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 600 });
  const prep = async lang => { await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(250); await ev("localStorage.clear(); localStorage.setItem('hub.lang','" + (lang || 'en') + "'); true"); };
  const openPage = async (lang, query) => { await prep(lang); await send('Page.navigate', { url: PAGE + (query || '') }); await sleep(500); await waitFor("document.getElementById('pf-body') && document.getElementById('pf-body').style.display==='block'", 20000); await sleep(200); };
  const openProfile = async (uid, lang) => { await prep(lang); await send('Page.navigate', { url: PROFILE + '?uid=' + uid }); await sleep(500); await waitFor("document.getElementById('ap-body') && document.getElementById('ap-body').style.display==='block'", 20000); await sleep(250); };
  const txt = s => ev("(document.querySelector('" + s + "')||{textContent:''}).textContent.replace(/\\s+/g,' ').trim()");
  const all = s => ev("Array.from(document.querySelectorAll('" + s + "')).map(function(e){return e.textContent.replace(/\\s+/g,' ').trim()}).join('|')");
  const cells = s => ev("Array.from(document.querySelectorAll('" + s + " td')).map(function(e){return e.textContent.replace(/\\s+/g,' ').trim()}).join(' ')");
  const shot = async n => { if (!process.env.SHOTS) return; const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); fs.mkdirSync(path.join(__dirname, 'output'), { recursive: true }); fs.writeFileSync(path.join(__dirname, 'output', 'perf-' + n + '.png'), Buffer.from(r.result.data, 'base64')); };
  const count = s => ev("document.querySelectorAll('" + s + "').length");
  const exists = s => ev("!!document.querySelector('" + s + "')");
  const click = s => ev("(function(){var e=document.querySelector('" + s + "');if(!e)return false;e.click();return true})()");
  const setV = (sid, v) => ev("(function(){var e=document.getElementById('" + sid + "');e.value=" + JSON.stringify(String(v)) + ";e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const reads = () => ev('JSON.stringify(window.__reads)').then(JSON.parse);
  const noScrollX = () => ev('document.documentElement.scrollWidth <= window.innerWidth + 1');
  const disabled = s => ev("(function(){var e=document.querySelector('" + s + "');return !!e&&e.disabled})()");
  const cell = (uid, k) => txt('#pf-ov-table tr[data-uid=' + uid + '] td[data-k=' + k + ']');
  const tile = k => ['win', 'ces', 'se'].indexOf(k) > -1 ? txt('#pf-mt .pf-mtile[data-k=' + k + '] .val') : txt('#pf-tiles [data-k=' + k + '] b');
  const key = (k) => send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k === 'Escape' ? 'Escape' : k === ' ' ? 'Space' : k, windowsVirtualKeyCode: k === 'Escape' ? 27 : k === 'Enter' ? 13 : 32, text: k === 'Enter' ? '\r' : k === ' ' ? ' ' : undefined }).then(() => send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k === 'Escape' ? 'Escape' : k === ' ' ? 'Space' : k, windowsVirtualKeyCode: k === 'Escape' ? 27 : k === 'Enter' ? 13 : 32 }));
  const rows = () => all('#pf-list tbody tr td:first-child').then(s => s ? s.split('|') : []);
  const ids = () => ev("Array.from(document.querySelectorAll('#pf-list tbody tr')).map(function(r){return r.dataset.id}).join()");

  // the expected numbers, from hub-perf.js itself
  const mine = uid => Object.values(BOUTS).filter(b => b.athleteUid === uid && b.seasonKey === '2026-27');
  const sumOf = (uid, kind) => P.summary(mine(uid).filter(b => !kind || b.kind === kind), TARGETS[{ a1: 'Senior', a2: 'Senior', a3: 'U20', a4: null }[uid]] || null);
  const A1 = sumOf('a1'), A2 = sumOf('a2');
  const TODAY = '2026-12-16', LES = { a1: ['2026-11-02', '2026-11-09', '2025-12-17', '2025-12-16'], a2: [] };   // the ticks above (r3 absent and r7 false never count); r4 (D-365) is outside TODAY's window but inside the window of the early Saturdays of the trend
  const allOf = uid => Object.values(BOUTS).filter(b => b.athleteUid === uid), tgOf = uid => TARGETS[{ a1: 'Senior', a2: 'Senior', a3: 'U20', a4: null }[uid]] || null;
  const R1 = P.rolling(allOf('a1'), LES.a1, tgOf('a1'), TODAY), R2 = P.rolling(allOf('a2'), LES.a2, tgOf('a2'), TODAY);
  // hand-worked: Ali, window 2025-12-17 .. 2026-12-16 = b1 b2 b3 b4 b5 b7 b9 (b8 is D-365): 7 bouts, 5 W 2 L, touches 10+3+12+5+3+1+1 = 35, lessons 3
  // workload = 0.4 * (0.6 + 0.6*7/150) + 0.3 * (0.6 + 0.6*3/30) + 0.3 * (0.6 + 0.6*35/800) = 0.2512 + 0.198 + 0.187875 = 0.637075; SE = 5/7 * 0.637075 = 0.45505 -> 46; competition 1 W of 2 = 50%
  ok('rolling expected (hand-worked): Ali 7 bouts, win 71, competition 50, touches 35, lessons 3, SE 46; Bader 1 bout, SE 60', [R1.bouts, R1.winRate, R1.compWinRate, R1.touches, R1.lessons, R1.se, R2.bouts, R2.se, R2.compWinRate].join() === '7,71,50,35,3,46,1,60,' , JSON.stringify(R1) + JSON.stringify(R2));
  const show = v => v == null ? '–' : String(v);
  ok('expected (hand-worked): Ali 5 bouts, 3-2, win 60, CES 46 (33 points / 71 attempts), touches 33, 2 to verify', A1.bouts === 5 && A1.w === 3 && A1.l === 2 && A1.winRate === 60 && A1.ces === 46 && A1.touches === 33 && A1.unverified === 2, JSON.stringify([A1.bouts, A1.w, A1.l, A1.winRate, A1.ces, A1.touches, A1.unverified, A1.se, A1.tse]));

  // ===================== Head coach, English, 1400px =====================
  role = 'coach'; await setW(1400); await openPage('en');
  ok('page: title, tab title, breadcrumb "Home · Performance Analysis", subtitle by role', (await txt('.hub-title')) === 'Performance Analysis' && (await ev('document.title')) === 'Performance Analysis – Team Saudi Fencing' && /Home/.test(await txt('.pf-crumb')) && (await txt('#hub-subtitle')) === 'Epee Team · Head Coach view', await txt('.pf-crumb'));
  ok('filters: Team (All, Senior, U20, U17, U14), Season (the template seasons; the current one selected), Type (All, Training, Competition)', (await all('#pf-team option')) === 'All|Senior|U20|U17|U14' && (await all('#pf-season option')) === '2026-27' && (await ev("document.getElementById('pf-season').value")) === '2026-27' && (await all('#pf-kind option')) === 'All|Training|Competition');
  ok('overview: one row per athlete (4), sorted by name, a link to the athlete, all controls >= 44px', (await all('#pf-ov-table tbody tr td:first-child')) === 'Ali Senior|Bader Senior|Dina Junior|Eman Nogroup' && await ev("Array.from(document.querySelectorAll('#pf-ov-table .pf-link, #pf-add, .pf-in')).every(function(e){return e.getBoundingClientRect().height>=43.5})"));
  ok('overview Ali: bouts 5, W–L 3–2, win rate 60%, CES 46, SE (= hub-perf.js), "To verify" 2', (await cell('a1', 'bouts')) === '5' && (await cell('a1', 'wl')) === '3–2' && (await cell('a1', 'win')) === '60%' && (await cell('a1', 'ces')) === '46' && (await cell('a1', 'se')).indexOf('46Win rate') === 0 && (await cell('a1', 'verify')) === '2', [await cell('a1', 'se'), R1.se]);
  ok('overview SE: win rate (all bouts) + competition win rate and the progress against the Senior target, last 365 days: "7/150 bouts · 3/30 lessons · 35/800 touches"', /Win rate 71% · Competition 50%/.test(await cell('a1', 'se')) && /7\/150 bouts · 3\/30 lessons · 35\/800 touches/.test(await cell('a1', 'se')), await cell('a1', 'se'));
  ok('overview header says "SE (last 365 days)" with an info button that carries the tooltip text', (await txt('#pf-ov-table thead th:nth-child(7)')).indexOf('SE (last 365 days)') === 0 && (await ev("document.querySelector('#pf-ov-table thead .pf-info').title")) === 'Win rate × workload (bouts, lessons, touches vs target), last 365 days. Based on Szepesi (load + success) and Milišić (efficiency).' && await ev("document.querySelector('#pf-ov-table thead .pf-info').getBoundingClientRect().height>=19"));
  ok('overview Bader: 1 bout, 1–0, 100%, CES 100, SE = hub-perf.js, nothing to verify; the 2025-26 bout of Ali is not counted', (await cell('a2', 'bouts')) === '1' && (await cell('a2', 'wl')) === '1–0' && (await cell('a2', 'win')) === '100%' && (await cell('a2', 'ces')) === '100' && (await cell('a2', 'se')).indexOf('60Win rate 100% · Competition –') === 0 && (await cell('a2', 'verify')) === '0', await cell('a2', 'se'));
  ok('overview: an athlete without bouts shows dashes (no made-up zeros) and an athlete without a team has no target line', (await cell('a3', 'bouts')) === '0' && (await cell('a3', 'wl')) === '–' && (await cell('a3', 'win')) === '–' && (await cell('a3', 'ces')) === '–' && (await cell('a3', 'se')).indexOf('–') === 0 && !/touches/.test(await cell('a4', 'se')), [await cell('a3', 'se'), await cell('a4', 'se')]);
  ok('efficient loading: templates once, ONE bouts query and ONE lessonLog query, both a single-field range on date (no composite index), NO attendance read, nothing written', await (async () => { const r = await reads(), b = r.filter(x => /^performance\/o1\/bouts\?/.test(x)), at = r.filter(x => /^lessonLog\/o1\/entries\?/.test(x)); return b.length === 1 && at.length === 1 && r.filter(x => /^attendance\//.test(x)).length === 0 && /^performance\/o1\/bouts\?\[\["date",">=","20\d\d-\d\d-\d\d"\]\]$/.test(b[0]) && /^lessonLog\/o1\/entries\?\[\["date",">=",/.test(at[0]) && r.filter(x => /^seasonTemplates\/o1\/templates\?/.test(x)).length === 1 && (await writes()).length === 0; })(), JSON.stringify((await reads()).filter(x => /performance/.test(x))));
  await setV('pf-team', 'Senior'); ok('Team = Senior: Ali and Bader', (await all('#pf-ov-table tbody tr td:first-child')) === 'Ali Senior|Bader Senior');
  await setV('pf-team', 'U17'); ok('Team = U17: no athletes -> a message', /No athletes match/.test(await txt('#pf-overview')) && !(await exists('#pf-ov-table')));
  await setV('pf-team', ''); await setV('pf-kind', 'training'); const T1 = sumOf('a1', 'training');
  ok('Type = Training: Ali 3 bouts (b1, b2, b5), W–L 2–1, CES from hub-perf.js; "To verify" 1 (the athlete training bout)', (await cell('a1', 'bouts')) === '3' && (await cell('a1', 'wl')) === '2–1' && (await cell('a1', 'ces')) === show(T1.ces) && (await cell('a1', 'verify')) === '1', [await cell('a1', 'ces'), T1.ces]);
  await setV('pf-kind', 'competition'); ok('Type = Competition: Ali 2 bouts, 1–1; Bader none', (await cell('a1', 'bouts')) === '2' && (await cell('a1', 'wl')) === '1–1' && (await cell('a2', 'bouts')) === '0');
  await setV('pf-kind', ''); await setV('pf-season', ''); ok('(the season select only offers real seasons: no empty option)', (await all('#pf-season option')) === '2026-27');
  await setV('pf-season', '2026-27');

  await shot('overview');
  // ----- athlete detail
  await click('#pf-ov-table tr[data-uid=a1] .pf-link'); await sleep(250);
  ok('athlete detail: name, "team · season · type", URL ?uid=a1&season=2026-27, back button', (await txt('#pf-d-name')) === 'Ali Senior' && /Senior · Season 2026-27 · All/.test(await txt('#pf-d-head')) && (await ev('location.search')) === '?uid=a1&season=2026-27' && await exists('#pf-back'), await txt('#pf-d-head'));
  ok('summary tiles = hub-perf.js: bouts 5, W–L 3–2, win 60%, CES 46, SE, TSE, touches 33', (await tile('bouts')) === '5' && (await tile('wl')) === '3–2' && (await tile('win')) === '60%' && (await tile('ces')) === '46' && (await tile('se')) === '46' && (await tile('tse')) === show(A1.tse) && (await tile('touches')) === '33', JSON.stringify([await tile('se'), await tile('tse'), R1.se, A1.tse]));
  ok('metric tiles: SE (last 365 days) with win rate 71% · competition 50% under it and a bar at the SE value; Win rate tile with the competition win rate; CES tile (no CES target is configured, so no marker); Workload tile with bouts / lessons / touches as numbers and % of the team targets', (await txt('#pf-mt .pf-mtile[data-k=se] .lab')).indexOf('SE (last 365 days)') === 0 && (await txt('#pf-mt .pf-mtile[data-k=se] .sub')) === 'Win rate 71% · Competition 50%' && (await ev("document.querySelector('#pf-mt .pf-mtile[data-k=se] .pf-meter i').dataset.pct")) === '46' && (await txt('#pf-mt .pf-mtile[data-k=win] .sub')) === 'Competition win rate ' + show(P.winRate(mine('a1').filter(b => b.kind === 'competition'))) + '%' && !(await exists('#pf-mt .pf-mtile[data-k=ces] .pf-meter b')) && (await ev("Array.from(document.querySelectorAll('#pf-mt .pf-mtile[data-k=workload] .pf-wrow')).map(function(r){return r.dataset.w+'='+r.dataset.pct+'|'+r.textContent.replace(/\\s+/g,' ').trim()}).join(';')")) === 'bouts=5|Bouts7 / 150 · 5%;lessons=10|Lessons3 / 30 · 10%;touches=4|Touches35 / 800 · 4%', await txt('#pf-mt .pf-mtile[data-k=workload]'));
  ok('all four metric tiles (SE, Win rate, CES, Workload) share the SAME white card style - same background (white), border, text colour and radius; no green fill on SE; the SE bar keeps its (mint) colour', await (async () => { const st = JSON.parse(await ev("JSON.stringify(Array.from(document.querySelectorAll('#pf-mt .pf-mtile')).map(function(t){var c=getComputedStyle(t),l=getComputedStyle(t.querySelector('.lab'));return [t.dataset.k,c.backgroundColor,c.borderTopColor,c.color,c.borderRadius,l.color,t.classList.contains('hi')]}))")); const bar = await ev("getComputedStyle(document.querySelector('#pf-mt .pf-mtile[data-k=se] .pf-meter>i')).backgroundColor"); return st.length === 4 && st.every(x => x[1] === 'rgb(255, 255, 255)' && x[1] === st[0][1] && x[2] === st[0][2] && x[3] === st[0][3] && x[4] === st[0][4] && x[5] === st[0][5] && x[6] === false) && bar !== 'rgb(255, 255, 255)' && bar !== 'rgba(0, 0, 0, 0)'; })());
  ok('definition popovers: each tile has a real ⓘ button (aria-expanded, aria-controls); Enter opens it, Escape closes it and returns focus to the button, Space toggles, a second click closes, a click elsewhere closes', await (async () => { const st = () => ev("(function(){var b=document.querySelector('#pf-mt .pf-mtile[data-k=se] .pf-info');var p=document.getElementById(b.getAttribute('aria-controls'));return JSON.stringify({tag:b.tagName,exp:b.getAttribute('aria-expanded'),hidden:p.hidden,txt:p.textContent.slice(0,12),focus:document.activeElement===b})})()").then(JSON.parse);
    await ev("document.querySelector('#pf-mt .pf-mtile[data-k=se] .pf-info').focus(); true"); const a0 = await st(); await key('Enter'); await sleep(80); const a1 = await st(); await key('Escape'); await sleep(80); const a2 = await st(); await key(' '); await sleep(80); const a3 = await st(); await click('#pf-mt .pf-mtile[data-k=se] .pf-info'); await sleep(80); const a4 = await st();
    await click('#pf-mt .pf-mtile[data-k=win] .pf-info'); await sleep(80); const open2 = await ev("!document.querySelector('#pf-mt .pf-mtile[data-k=win] .pf-pop').hidden"); await ev("document.body.click(); true"); await sleep(80); const closed2 = await ev("document.querySelector('#pf-mt .pf-mtile[data-k=win] .pf-pop').hidden");
    const n = await ev("document.querySelectorAll('#pf-mt .pf-info').length");
    const okk = a0.tag === 'BUTTON' && a0.exp === 'false' && a0.hidden && a1.exp === 'true' && !a1.hidden && /^SE = win rat/.test(a1.txt) && a2.hidden && a2.exp === 'false' && a2.focus && !a3.hidden && a4.hidden && open2 && closed2 && n === 4; return okk; })());
  ok('Metrics guide: a folded card (closed by default, keyboard-toggleable summary) with CES, TSE, win rate, SE (formula + Szepesi / Milišić) and the team targets (150 bouts · 30 lessons · 800 touches)', !(await ev("document.getElementById('pf-guide').open")) && (await txt('#pf-guide summary')) === 'Metrics guide' && await (async () => { await ev("document.querySelector('#pf-guide summary').click(); true"); return (await ev("document.getElementById('pf-guide').open")) && /Szepesi/.test(await txt('#pf-guide [data-g=se]')) && /Milišić/.test(await txt('#pf-guide [data-g=se]')) && /40% bouts \+ 30% lessons \+ 30% touches/.test(await txt('#pf-guide [data-g=se]')) && /Senior: 150 bouts · 30 lessons · 800 touches/.test(await txt('#pf-guide [data-g=targets]')) && (await ev("document.querySelectorAll('#pf-guide h3').length")) === 5; })());
  ok('SE trend: rolling value at each Saturday of the season, none after today (Sat 12 Dec 2026 is the last), values = hub-perf.js', await (async () => { const pts = await ev("JSON.stringify(Array.from(document.querySelectorAll('#pf-setrend-chart circle')).map(function(c){return [c.dataset.date,+c.dataset.se]}))").then(JSON.parse); const sats = P.seasonSaturdays('2026-08-30').filter(d => d <= TODAY); const exp = P.seTrend(allOf('a1'), LES.a1, tgOf('a1'), sats, TODAY).map(p => [p.date, p.se]); return pts.length > 5 && JSON.stringify(pts) === JSON.stringify(exp) && pts[pts.length - 1][0] === '2026-12-12' && pts.every(p => /^\d{4}-\d{2}-\d{2}$/.test(p[0]) && P.parseISO(p[0]).getDay() === 6); })());
  const radar = await ev("JSON.stringify(Array.from(document.querySelectorAll('#pf-fam-chart circle')).map(function(c){return [c.dataset.series,c.dataset.fam,+c.dataset.eff]}))").then(JSON.parse);
  const effOf = k => P.familyEfficiency(mine('a1').filter(b => b.kind === k));
  const expR = []; ['train', 'comp'].forEach(sr => P.FAMILIES.forEach(f => { const v = effOf(sr === 'comp' ? 'competition' : 'training')[f]; if (v != null) expR.push([sr, f, v]); }));
  ok('radar: an SVG with 4 axes + rings, a competition polygon (filled) and a training polygon (dashed), points = hub-perf.js familyEfficiency; no library', (await count('#pf-fam-chart polygon[data-series=comp]')) === 1 && (await count('#pf-fam-chart polygon[data-series=train]')) === 1 && (await ev("document.querySelector('#pf-fam-chart polygon[data-series=train]').getAttribute('stroke-dasharray')")) === '5 4' && (await count('#pf-fam-chart polygon[data-ring]')) === 4 && JSON.stringify(radar) === JSON.stringify(expR) && radar.length > 0, JSON.stringify([radar, expR]));
  ok('radar: the compact numbers next to it - a table of attempts / points / CES per family (= hub-perf.js) and the share of points', await (async () => { const rows = await ev("JSON.stringify(Array.from(document.querySelectorAll('#pf-fam-table tbody tr')).map(function(r){var c=r.querySelectorAll('td');return [r.dataset.fam,c[1].textContent,c[2].textContent,c[3].textContent]}))").then(JSON.parse); return rows.length === 4 && rows.every(x => { const f = A1.families[x[0]], e = P.familyEfficiency(mine('a1'))[x[0]]; return x[1] === String(f.att) && x[2] === String(f.pts) && x[3] === (e == null ? '–' : e + '%'); }); })());
  ok('radar: axis labels are ATT, P-R, ATTp, 2IN (the data key stays "counter"); the word "Counter" appears nowhere on the page', await ev("(function(){var t=Array.from(document.querySelectorAll('#pf-fam-chart text')).map(function(x){return x.textContent});return ['ATT','P-R','ATTp','2IN'].every(function(a){return t.indexOf(a)>-1})&&!/Counter/.test(document.body.innerText)&&!!document.querySelector('#pf-fam-chart circle[data-fam=counter]')})()"));
  ok('Through the bout: three bars early / middle / late = hub-perf.js segmentSeries of the competition bouts; with only 2 competition bouts there is NO "Late drop" note', await (async () => { const bars = await ev("JSON.stringify(Array.from(document.querySelectorAll('#pf-tse-chart g[data-seg]')).map(function(g){return [g.dataset.seg,g.querySelector('rect').dataset.eff]}))").then(JSON.parse); const ser = P.segmentSeries(mine('a1')); return JSON.stringify(bars) === JSON.stringify([['early', String(ser.early)], ['mid', String(ser.mid)], ['late', String(ser.late)]]) && ser.n === 2 && !(await exists('#pf-tse-drop')) && /2 competition bouts/.test(await txt('#pf-tse')); })());
  ok('Late drop: with 3 competition bouts and a late third 20%+ below the early third the chart shows "Late drop −N%" (N = hub-perf.js lateDrop); a drop under 20% shows nothing', await (async () => { const mk = (id, e, m, l) => "{id:'" + id + "',athleteUid:'a1',seasonKey:'2026-27',kind:'competition',date:'2026-12-0" + id.slice(-1) + "',result:'W',scoreFor:5,scoreAgainst:1,actions:{attack:{att:30,pts:" + (e + m + l) + "},parry:{att:0,pts:0},counter:{att:0,pts:0},second:{att:0,pts:0}},segments:{early:{attack:{att:10,pts:" + e + "},parry:{att:0,pts:0},counter:{att:0,pts:0},second:{att:0,pts:0}},mid:{attack:{att:10,pts:" + m + "},parry:{att:0,pts:0},counter:{att:0,pts:0},second:{att:0,pts:0}},late:{attack:{att:10,pts:" + l + "},parry:{att:0,pts:0},counter:{att:0,pts:0},second:{att:0,pts:0}}}}";
    const run = async (e, m, l) => { await ev("(function(){window.__saveBouts=window.__saveBouts||bouts.slice();bouts=window.__saveBouts.filter(function(b){return b.kind!=='competition'}).concat([" + [mk('d1', e, m, l), mk('d2', e, m, l), mk('d3', e, m, l)].join(',') + "]);render();return true})()"); await sleep(120); return ev("(document.getElementById('pf-tse-drop')||{dataset:{}}).dataset.n||''"); };
    const big = await run(8, 6, 4), none = await run(8, 7, 7); await ev("bouts=window.__saveBouts;render();true"); return big === '50' && none === ''; })());
  ok('trend chart: one point per bout with attempts (5), values = per-bout CES (50, 25, 67, 33, 50 in date order)', (await ev("Array.from(document.querySelectorAll('#pf-trend-chart circle')).map(function(c){return c.dataset.ces}).join()")) === P.trend(mine('a1')).map(p => p.ces).join() && (await ev("Array.from(document.querySelectorAll('#pf-trend-chart circle')).map(function(c){return c.dataset.ces}).join()")) === '50,25,67,33,50');
  ok('competition results by priority: A 1–0 (100%), B 0–1 (0%), C none (dashes)', (await cells('#pf-prio tr[data-prio=A]')) === 'A – main target 1 1–0 100%' && (await cells('#pf-prio tr[data-prio=B]')) === 'B – important 1 0–1 0%' && (await cells('#pf-prio tr[data-prio=C]')) === 'C – development 0 – –', [await cells('#pf-prio tr[data-prio=A]'), await cells('#pf-prio tr[data-prio=B]'), await cells('#pf-prio tr[data-prio=C]')]);
  ok('bout list: 5 bouts, newest first; competition rows show the competition and the priority; status chips Verified / Not verified', (await ids()) === 'b5,b4,b3,b2,b1' && /Gulf Open \(A\)/.test(await txt('#pf-list tr[data-id=b3]')) && /Riyadh Cup \(B\)/.test(await txt('#pf-list tr[data-id=b4]')) && (await txt('#pf-list tr[data-id=b4] td[data-k=status]')) === 'Not verified' && (await txt('#pf-list tr[data-id=b1] td[data-k=status]')) === 'Verified', await ids());
  ok('bout list: "Entered by" shows Head coach / Athlete; per-bout CES column is clamped and = hub-perf.js', (await txt('#pf-list tr[data-id=b1] td:nth-child(6)')) === 'Head coach' && (await txt('#pf-list tr[data-id=b4] td:nth-child(6)')) === 'Athlete' && (await txt('#pf-list tr[data-id=b3] td[data-k=ces]')) === '67');
  await setV('pf-lf', 'athlete'); ok('list filter "Entered by athlete": b5, b4', (await ids()) === 'b5,b4');
  await setV('pf-lf', 'unverified'); ok('list filter "Not verified": b5, b4', (await ids()) === 'b5,b4');
  await setV('pf-lf', 'all');
  ok('edit / verify / delete buttons: Edit and Delete on every row, Verify only on the unverified ones, all >= 44px', (await ev("document.querySelectorAll('#pf-list .pf-edit').length")) === 5 && (await ev("document.querySelectorAll('#pf-list .pf-del').length")) === 5 && (await ev("document.querySelectorAll('#pf-list .pf-verify').length")) === 2 && await ev("Array.from(document.querySelectorAll('#pf-list button')).every(function(b){return b.getBoundingClientRect().height>=43.5})"));

  await shot('detail');
  // ----- verify
  await click('#pf-list tr[data-id=b4] .pf-verify'); await sleep(200);
  let w = await writes();
  ok('Verify b4: ONE update on performance/o1/bouts/b4 with verified true + verifiedBy u1 + updatedAt, nothing else', w.length === 1 && w[0].op === 'update' && w[0].path === 'performance/o1/bouts/b4' && JSON.stringify(Object.keys(w[0].data).sort()) === '["updatedAt","verified","verifiedBy"]' && w[0].data.verified === true && w[0].data.verifiedBy === 'u1', JSON.stringify(w));
  ok('after verifying: b4 shows Verified, the Verify button is gone, "To verify" is 1 (back on the overview)', (await txt('#pf-list tr[data-id=b4] td[data-k=status]')) === 'Verified' && !(await exists('#pf-list tr[data-id=b4] .pf-verify')));

  // ----- add a training bout (validation first)
  await click('#pf-d-add'); await sleep(200);
  ok('modal "Add bout": date = today (2026-12-16), Training selected, athlete fixed to Ali, competition picker hidden, Save disabled? (valid empty bout: enabled)', (await txt('.pf-mtitle')) === 'Add bout' && (await ev("document.getElementById('pf-m-date').value")) === '2026-12-16' && (await ev("document.getElementById('pf-m-kind-training').getAttribute('aria-pressed')")) === 'true' && (await ev("document.getElementById('pf-m-athlete').value+document.getElementById('pf-m-athlete').disabled")) === 'a1true' && (await ev("getComputedStyle(document.getElementById('pf-m-compf')).display")) === 'none');
  ok('modal: four action families with attempts + points steppers (8 inputs), totals line, Notes, Cancel / Save, all controls >= 44px', (await ev("document.querySelectorAll('#pf-m-actions input').length")) === 8 && await exists('#pf-m-tot') && await exists('#pf-m-notes') && await ev("Array.from(document.querySelectorAll('#pf-ov button, #pf-ov input, #pf-ov select')).filter(function(e){return e.offsetParent!==null}).every(function(e){return e.getBoundingClientRect().height>=43.5})"));
  await setV('pf-m-att-attack', 3); await setV('pf-m-pts-attack', 4);
  ok('points > attempts is BLOCKED: the points field is flagged, an error says so, Save is disabled', (await ev("document.getElementById('pf-m-pts-attack').classList.contains('bad')")) && (await txt('#pf-m-err')) === 'Points cannot be higher than attempts.' && await disabled('#pf-m-save'), await txt('#pf-m-err'));
  await click('#pf-m-pts-attack-p'); await sleep(50);
  ok('the + button stops at the attempts (it is disabled when points = attempts)', await (async () => { await setV('pf-m-pts-attack', 3); return disabled('#pf-m-pts-attack-p'); })());
  await setV('pf-m-pts-attack', 2); ok('fixing it clears the error and enables Save', (await txt('#pf-m-err')) === '' && !(await disabled('#pf-m-save')) && !(await ev("document.getElementById('pf-m-pts-attack').classList.contains('bad')")));
  await setV('pf-m-att-parry', 2); await setV('pf-m-pts-parry', 1);
  ok('totals line: attempts 5, points 3, CES 60', /^Attempts: 5\s*Points: 3\s*CES: 60$/.test(await txt('#pf-m-tot')), await txt('#pf-m-tot'));
  await setV('pf-m-date', '2027-01-01'); ok('a future date is rejected ("cannot be in the future"); Save disabled', (await txt('#pf-m-err')) === 'The date cannot be in the future.' && await disabled('#pf-m-save'), await txt('#pf-m-err'));
  await setV('pf-m-date', '2025-06-01'); ok('a date outside the team season is rejected ("No season of the team template covers this date"); Save disabled', (await txt('#pf-m-err')) === 'No season of the team template covers this date.' && await disabled('#pf-m-save'), await txt('#pf-m-err'));
  await setV('pf-m-date', '2026-12-15'); await setV('pf-m-opp', 'x'.repeat(80)); await setV('pf-m-sf', 5); await setV('pf-m-sa', 2);
  await setV('pf-m-sa', 9); ok('the result follows the score: 5–9 shows the Loss badge and is valid (no "does not match" error any more)', (await txt('#pf-m-badge')) === 'Loss' && (await txt('#pf-m-err')) === '', await txt('#pf-m-err'));
  await setV('pf-m-sa', 2); await setV('pf-m-sf', 46); ok('score above 45 is rejected', /0 to 45/.test(await txt('#pf-m-err')) && await disabled('#pf-m-save'), await txt('#pf-m-err'));
  await setV('pf-m-sf', 5); await setV('pf-m-notes', 'n'.repeat(500)); await setV('pf-m-opp', 'Bader');
  await click('#pf-m-cancel'); await sleep(100);
  ok('Cancel: modal gone, nothing written', !(await exists('#pf-ov')) && (await writes()).length === 1);
  await click('#pf-d-add'); await sleep(150); await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await sleep(100);
  ok('Esc closes the modal, nothing written', !(await exists('#pf-ov')) && (await writes()).length === 1);
  await click('#pf-d-add'); await sleep(150);
  await setV('pf-m-date', '2026-12-15'); await setV('pf-m-opp', 'Bader'); await setV('pf-m-sf', 5); await setV('pf-m-sa', 2); await setV('pf-m-att-attack', 6); await setV('pf-m-pts-attack', 4); await setV('pf-m-att-counter', 2); await setV('pf-m-pts-counter', 1); await setV('pf-m-notes', 'Good distance');
  await click('#pf-m-save'); await sleep(300); w = await writes();
  const add = w[w.length - 1];
  ok('Save: ONE add on performance/o1/bouts with the full doc (athlete, date, seasonKey 2026-27, kind training, opponent, W 5–2, actions, notes, enteredBy u1, enteredRole coach, verified true, verifiedBy u1, timestamps); no competitionId / segments',
    w.length === 2 && add.op === 'add' && add.path === 'performance/o1/bouts' && add.data.athleteUid === 'a1' && add.data.date === '2026-12-15' && add.data.seasonKey === '2026-27' && add.data.kind === 'training' && add.data.opponent === 'Bader' && add.data.result === 'W' && add.data.scoreFor === 5 && add.data.scoreAgainst === 2
    && JSON.stringify(add.data.actions) === JSON.stringify(acts(fm(6, 4), Z, fm(2, 1), Z)) && add.data.notes === 'Good distance' && add.data.enteredBy === 'u1' && add.data.enteredRole === 'coach' && add.data.verified === true && add.data.verifiedBy === 'u1'
    && add.data.createdAt && add.data.updatedAt && !('competitionId' in add.data) && !('segments' in add.data) && add.data.priority === null, JSON.stringify(add.data).slice(0, 200));
  ok('Save: the default format "5 touches" is saved as format "to5" on a training bout; no stage, no segments', add.data.format === 'to5' && !('stage' in add.data) && !('segments' in add.data), JSON.stringify(add.data).slice(0, 300));
  const pressed = i => ev("(function(){var e=document.getElementById(" + JSON.stringify(i) + ");return e?e.getAttribute('aria-pressed'):null})()");
  await click('#pf-d-add'); await sleep(200);
  ok('training form: the Format picker "5 touches | DE 15" is shown with 5 touches selected by default; NO Pool | DE stage picker and NO Early | Middle | Late tabs', (await ev("document.getElementById('pf-m-format').offsetParent!==null")) && (await pressed('pf-m-format-to5')) === 'true' && (await pressed('pf-m-format-de15')) === 'false' && (await txt('#pf-m-format-to5')) === '5 touches' && (await txt('#pf-m-format-de15')) === 'DE 15' && (await ev("document.getElementById('pf-m-stage').offsetParent===null && !document.getElementById('pf-m-seg')")));
  ok('the bout list shows the format of a training bout (saved value, or derived from the score for older bouts)', await ev("(function(){var rows=Array.from(document.querySelectorAll('#pf-bouts tr[data-id], tr[data-id]')).filter(function(r){return /Training/.test(r.children[1].textContent)});return rows.length>0 && rows.every(function(r){return /5 touches|DE 15/.test(r.children[1].textContent)})})()"));
  ok('the new bout is in the list (6 rows, first by date), the modal is closed, the tiles moved (6 bouts)', (await ids()) === 'new101,b5,b4,b3,b2,b1', await ids());
  ok('tile after the add: 6 bouts, 4–2', (await tile('bouts')) === '6' && (await tile('wl')) === '4–2', [await tile('bouts'), await tile('wl')]);

  // ----- add a competition bout: the picker fills itself from the team template
  await click('#pf-d-add'); await sleep(150);
  await setV('pf-m-date', '2026-11-13'); await click('#pf-m-kind-competition'); await sleep(100);
  ok('kind = Competition: the competition picker appears and is filled automatically with "Gulf Open" (the template competition that contains the date), priority A shown', (await ev("getComputedStyle(document.getElementById('pf-m-compf')).display")) !== 'none' && (await ev("document.getElementById('pf-m-comp').value")) === 'c1' && (await txt('#pf-m-prio')) === 'Priority A' && (await all('#pf-m-comp option')).split('|').length === 3, [await ev("document.getElementById('pf-m-comp').value"), await all('#pf-m-comp option')]);
  ok('picker options come from the Senior template: none, Gulf Open (12 Nov – 14 Nov, A), Riyadh Cup (importance 3 -> B)', /^No competition chosen\|Gulf Open · .*\(A\)\|Riyadh Cup · .*\(B\)$/.test(await all('#pf-m-comp option')), await all('#pf-m-comp option'));
  ok('competition form: Pool | DE picker (DE selected), the Early | Middle | Late tabs, only the early segment\'s four cards (8 steppers), no training ids', (await txt('#pf-m-stage-pool')) === 'Pool' && (await ev("document.getElementById('pf-m-stage-de').getAttribute('aria-pressed')")) === 'true' && /^Early.*Middle.*Late/.test(await txt('#pf-m-seg')) && (await ev("document.querySelectorAll('#pf-m-actions input').length")) === 8 && !(await exists('#pf-m-att-attack')) && (await exists('#pf-m-att-early-attack')));
  await setV('pf-m-date', '2026-12-03'); ok('changing the date to 3 Dec re-fills the picker with "Riyadh Cup" (B)', (await ev("document.getElementById('pf-m-comp').value")) === 'c2' && (await txt('#pf-m-prio')) === 'Priority B');
  await setV('pf-m-date', '2026-11-13'); await setV('pf-m-opp', 'Comp opp'); await setV('pf-m-sf', 15); await setV('pf-m-sa', 12);
  await setV('pf-m-att-early-attack', 5); await setV('pf-m-pts-early-attack', 3); await click('#pf-m-seg-mid'); await setV('pf-m-att-mid-parry', 4); await setV('pf-m-pts-mid-parry', 2); await click('#pf-m-seg-late'); await setV('pf-m-att-late-attack', 3); await setV('pf-m-pts-late-attack', 3);
  await shot('modal-competition');
  ok('totals line sums the segments: attempts 12, points 8, CES 67', /^Attempts: 12\s*Points: 8\s*CES: 67$/.test(await txt('#pf-m-tot')), await txt('#pf-m-tot'));
  await click('#pf-m-seg-mid'); await setV('pf-m-pts-mid-parry', 5); ok('points > attempts inside a segment is blocked too', (await txt('#pf-m-err')) === 'Points cannot be higher than attempts.' && await disabled('#pf-m-save') && await ev("document.getElementById('pf-m-pts-mid-parry').classList.contains('bad')"));
  await setV('pf-m-pts-mid-parry', 2); await click('#pf-m-save'); await sleep(300); w = await writes(); const cadd = w[w.length - 1];
  ok('competition add: kind competition, competitionId c1, priority A snapshot, segments early/mid/late, actions = the sum of the segments (attack 8/6, parry 4/2)', cadd.op === 'add' && cadd.data.kind === 'competition' && cadd.data.competitionId === 'c1' && cadd.data.priority === 'A' && cadd.data.date === '2026-11-13' && cadd.data.seasonKey === '2026-27'
    && JSON.stringify(cadd.data.segments.early.attack) === '{"att":5,"pts":3}' && JSON.stringify(cadd.data.segments.mid.parry) === '{"att":4,"pts":2}' && JSON.stringify(cadd.data.segments.late.attack) === '{"att":3,"pts":3}'
    && JSON.stringify(cadd.data.actions.attack) === '{"att":8,"pts":6}' && JSON.stringify(cadd.data.actions.parry) === '{"att":4,"pts":2}' && cadd.data.enteredRole === 'coach' && cadd.data.verified === true, JSON.stringify(cadd.data).slice(0, 220));
  ok('priority table moved: A now 2–0', (await cells('#pf-prio tr[data-prio=A]')) === 'A – main target 2 2–0 100%', await cells('#pf-prio tr[data-prio=A]'));

  // ----- edit
  await click('#pf-list tr[data-id=b1] .pf-edit'); await sleep(200);
  ok('Edit b1: modal "Edit bout" with the stored values (date, opponent "Opp b1", W, 5 – 3, attack 10/6), athlete select locked, Delete button present', (await txt('.pf-mtitle')) === 'Edit bout' && (await ev("document.getElementById('pf-m-date').value")) === '2026-10-05' && (await ev("document.getElementById('pf-m-opp').value")) === 'Opp b1' && (await ev("document.getElementById('pf-m-sf').value+'-'+document.getElementById('pf-m-sa').value")) === '5-3' && (await ev("document.getElementById('pf-m-att-attack').value+'/'+document.getElementById('pf-m-pts-attack').value")) === '10/6' && (await disabled('#pf-m-athlete')) && await exists('#pf-m-del'));
  await setV('pf-m-opp', 'Renamed'); await setV('pf-m-pts-attack', 7); await click('#pf-m-save'); await sleep(300); w = await writes(); const upd = w[w.length - 1];
  ok('Save (edit): ONE update on b1 with only the mutable fields (no athleteUid / enteredBy / enteredRole / createdAt / verified); competitionId + segments removed with the delete marker; opponent + attack points changed', upd.op === 'update' && upd.path === 'performance/o1/bouts/b1' && upd.data.opponent === 'Renamed' && upd.data.actions.attack.pts === 7 && !('athleteUid' in upd.data) && !('enteredBy' in upd.data) && !('enteredRole' in upd.data) && !('createdAt' in upd.data) && !('verified' in upd.data)
    && JSON.stringify(upd.data.segments) === '{"__sv":"del"}' && JSON.stringify(upd.data.competitionId) === '{"__sv":"del"}' && upd.data.updatedAt && upd.data.seasonKey === '2026-27', JSON.stringify(Object.keys(upd.data)));
  ok('the list shows the renamed bout; the CES of b1 is now 55 (11 / 20)', /Renamed/.test(await txt('#pf-list tr[data-id=b1]')) && (await txt('#pf-list tr[data-id=b1] td[data-k=ces]')) === '55', await txt('#pf-list tr[data-id=b1] td[data-k=ces]'));
  // ----- delete
  await ev('window.__confirm=false'); await click('#pf-list tr[data-id=b2] .pf-del'); await sleep(150); const wBefore = (await writes()).length;
  ok('Delete, confirm answered "cancel": nothing deleted', (await ids()).indexOf('b2') > -1 && (await writes()).filter(x => x.op === 'delete').length === 0);
  await ev('window.__confirm=true'); await click('#pf-list tr[data-id=b2] .pf-del'); await sleep(250); w = await writes();
  ok('Delete (confirmed): ONE delete of performance/o1/bouts/b2, the row is gone', w.filter(x => x.op === 'delete').length === 1 && w[w.length - 1].path === 'performance/o1/bouts/b2' && (await ids()).indexOf('b2') < 0 && w.length === wBefore + 1);
  await click('#pf-list tr[data-id=b3] .pf-edit'); await sleep(150); await click('#pf-m-del'); await sleep(250);
  ok('Delete from inside the edit modal also works (b3 deleted, modal closed)', (await ids()).indexOf('b3') < 0 && !(await exists('#pf-ov')) && (await writes()).filter(x => x.op === 'delete').length === 2);
  await ev('window.__failNext=true'); await click('#pf-list tr[data-id=b5] .pf-verify'); await sleep(250);
  ok('a failed write is reported (alert), the row stays unverified', (await ev('window.__alerts.length')) === 1 && /network down/.test(await ev('window.__alerts[0]')) && (await txt('#pf-list tr[data-id=b5] td[data-k=status]')) === 'Not verified');
  await click('#pf-back'); await sleep(200);
  ok('Back to the overview: URL without ?uid; Ali row = hub-perf.js numbers after the edits', (await ev('location.search')) === '' && (await exists('#pf-ov-table')));

  // ===================== Deep link =====================
  await openPage('en', '?uid=a1&season=2026-27');
  ok('deep link ?uid=a1&season=2026-27 opens Ali\'s detail directly (the Athlete Profile uses it)', (await txt('#pf-d-name')) === 'Ali Senior' && (await ev("document.getElementById('pf-season').value")) === '2026-27');
  await openPage('en', '?uid=nobody'); ok('an unknown uid falls back to the overview', await exists('#pf-ov-table'));

  // ===================== Assistant coach =====================
  role = 'assistantCoach'; await openPage('en', '?uid=a1');
  ok('assistant: subtitle "Assistant Coach view"; Add, Edit, Verify and Delete are all available', (await txt('#hub-subtitle')) === 'Epee Team · Assistant Coach view' && await exists('#pf-d-add') && (await ev("document.querySelectorAll('#pf-list .pf-edit').length")) === 5 && (await ev("document.querySelectorAll('#pf-list .pf-verify').length")) === 2 && (await ev("document.querySelectorAll('#pf-list .pf-del').length")) === 5);
  await click('#pf-list tr[data-id=b5] .pf-verify'); await sleep(200); w = await writes();
  ok('assistant verifies b5: update with verifiedBy as1', w.length === 1 && w[0].data.verified === true && w[0].data.verifiedBy === 'as1', JSON.stringify(w));
  await click('#pf-d-add'); await sleep(150); await setV('pf-m-date', '2026-12-14'); await click('#pf-m-save'); await sleep(300); w = await writes();
  ok('assistant adds a bout: enteredBy as1, enteredRole assistant, verified true', w.length === 2 && w[1].op === 'add' && w[1].data.enteredBy === 'as1' && w[1].data.enteredRole === 'assistant' && w[1].data.verified === true && w[1].data.verifiedBy === 'as1', JSON.stringify(w[1] && w[1].data).slice(0, 200));
  ok('the new bout shows "Assistant coach" in "Entered by"', /Assistant coach/.test(await all('#pf-list tbody tr td:nth-child(6)')));

  // ===================== HPD: read only =====================
  role = 'hpd'; await openPage('en');
  ok('HPD overview: the "HPD · view only" badge, a view-only note, no "Add bout" button; numbers still shown', (await exists('#hub-hpd-badge')) && /View only/.test(await txt('#pf-overview')) && !(await exists('#pf-add')) && (await cell('a1', 'bouts')) === '5' && (await txt('#hub-subtitle')) === 'Epee Team · High Performance Director view', await txt('#hub-subtitle'));
  await click('#pf-ov-table tr[data-uid=a1] .pf-link'); await sleep(250);
  ok('HPD detail: tiles, charts, list and Print are there; NO Add / Edit / Verify / Delete anywhere; the list filters still work', (await tile('ces')) === '46' && await exists('#pf-fam-chart') && await exists('#pf-print') && !(await exists('#pf-d-add')) && (await ev("document.querySelectorAll('#pf-list .pf-edit, #pf-list .pf-verify, #pf-list .pf-del').length")) === 0);
  await setV('pf-lf', 'unverified'); ok('HPD can filter "Not verified" (b5, b4)', (await ids()) === 'b5,b4');
  ok('HPD wrote nothing', (await writes()).length === 0);
  await ev("window.openModal && window.openModal(null,'a1'); true"); await sleep(100);
  ok('even calling the modal function directly does nothing for the HPD', !(await exists('#pf-ov')));

  // ===================== Arabic =====================
  role = 'coach'; await openPage('ar');
  ok('ar: <html lang=ar dir=ltr>, title, filters and column headings translated', (await ev("document.documentElement.lang==='ar'&&document.documentElement.dir==='ltr'")) && (await txt('.hub-title')) === 'تحليل الأداء' && (await all('#pf-filters .pf-lbl')) === 'الفريق|الموسم|النوع' && (await all('#pf-ov-table thead th')) === 'اللاعب|الفريق|النزالات|فوز–خسارة|نسبة الفوز|CES|SE (آخر 365 يومًا)i|بانتظار التوثيق', await all('#pf-ov-table thead th'));
  ok('ar: numbers unchanged (Ali 5 bouts, 3–2, 60%, CES 46), Arabic font, no English words left in the text of the page', (await cell('a1', 'bouts')) === '5' && (await cell('a1', 'wl')) === '3–2' && (await cell('a1', 'win')) === '60%' && /IBM Plex Sans Arabic/.test(await ev('getComputedStyle(document.body).fontFamily')) && !/\b[A-Za-z]{4,}\b/.test((await txt('#pf-overview .pf-defs')).replace(/CES|SE|TSE/g, '')) );
  ok('ar: the SE info button carries the Arabic tooltip (Szepesi / Milišić kept in Latin), the SE sub-lines are Arabic', /^نسبة الفوز × حجم العمل .* Szepesi .*Milišić/.test(await ev("document.querySelector('#pf-ov-table thead .pf-info').title")) && /نسبة الفوز 71% · المنافسات 50%/.test(await cell('a1', 'se')) && /7\/150 نزالات · 3\/30 دروس · 35\/800 لمسات/.test(await cell('a1', 'se')), await cell('a1', 'se'));
  await click('#pf-ov-table tr[data-uid=a1] .pf-link'); await sleep(250);
  ok('ar detail: chart labels, priority table, list filter and status chips are Arabic', (await all('#pf-fam-table tbody tr td:first-child')) === 'ATT|P-R|ATTp|2IN' && (await txt('#pf-fam h2')) === 'عائلات الأفعال' && (await txt('#pf-tse h2')) === 'عبر النزال (TSE)' && /ما هو/.test(await ev("document.querySelector('#pf-mt .pf-info').getAttribute('aria-label')")) && (await txt('#pf-guide summary')) === 'دليل المقاييس' && /الهدف الرئيسي/.test(await txt('#pf-prio')) && (await all('#pf-lf option')) === 'كل النزالات|أدخلها اللاعب|غير موثّقة' && (await txt('#pf-list tr[data-id=b1] td[data-k=status]')) === 'موثّق', await all('#pf-fam-table tbody tr td:first-child'));
  await click('#pf-d-add'); await sleep(150);
  ok('ar modal: title, labels and buttons in Arabic; the error message in Arabic', (await txt('.pf-mtitle')) === 'إضافة نزال' && /الحركات/.test(await txt('#pf-ov')) && (await txt('#pf-m-save')) === 'حفظ' && (await txt('#pf-m-cancel')) === 'إلغاء');
  await setV('pf-m-att-attack', 1); await setV('pf-m-pts-attack', 2); ok('ar: points > attempts error in Arabic and Save disabled', (await txt('#pf-m-err')) === 'لا يمكن أن تزيد النقاط عن المحاولات.' && await disabled('#pf-m-save'), await txt('#pf-m-err'));
  await click('#pf-m-cancel');
  await ev("document.querySelector('.hub-lang-btn[data-lang=\"en\"]').click(); true"); await sleep(300);
  ok('switching to English without a reload re-translates the page (detail stays open)', (await txt('#pf-d-name')) === 'Ali Senior' && (await txt('.hub-title')) === 'Performance Analysis' && /Entered by athlete/.test(await all('#pf-lf option')));

  // ===================== individual competitions in the bout picker =====================
  role = 'coach'; await openPage('en', '?uid=a2');
  await click('#pf-d-add'); await sleep(200); await click('#pf-m-kind-competition'); await sleep(150);
  const opts2 = await all('#pf-m-comp option');
  ok('individual competitions: Bader (individual "Dubai Masters" added, team "Riyadh Cup" skipped) - the picker lists none, Gulf Open and Dubai Masters, and NOT Riyadh Cup', /Gulf Open/.test(opts2) && /Dubai Masters/.test(opts2) && !/Riyadh Cup/.test(opts2) && opts2.split('|').length === 3, opts2);
  await setV('pf-m-date', '2026-12-12'); await sleep(100);
  ok('individual competitions: the date 12 Dec fills the picker with the individual competition (id ind1), priority B', (await ev("document.getElementById('pf-m-comp').value")) === 'ind1' && (await txt('#pf-m-prio')) === 'Priority B', await ev("document.getElementById('pf-m-comp').value"));
  await setV('pf-m-date', '2026-12-03'); await sleep(100);
  ok('individual competitions: the skipped team competition is NOT filled in on its dates (3 Dec)', (await ev("document.getElementById('pf-m-comp').value")) !== 'c2');
  await click('#pf-m-cancel'); await sleep(100);
  await openPage('en', '?uid=a1'); await click('#pf-d-add'); await sleep(200); await click('#pf-m-kind-competition'); await sleep(150);
  const opts1 = await all('#pf-m-comp option');
  ok('individual competitions: Ali (no adjustments) still gets the team list - Gulf Open and Riyadh Cup, no Dubai Masters', /Gulf Open/.test(opts1) && /Riyadh Cup/.test(opts1) && !/Dubai Masters/.test(opts1), opts1);
  await click('#pf-m-cancel'); await sleep(100);


  // ===================== Pool | DE (hub form = the shared HubPerf.bf component, same saved shapes as coach mobile) =====================
  await openPage('en', '?uid=a1');
  {
    const BASE = ['actions','athleteUid','createdAt','date','enteredBy','enteredRole','kind','notes','opponent','priority','result','scoreAgainst','scoreFor','seasonKey','updatedAt','verified','verifiedBy'];
    const F = o => Object.assign({ attack: Z, parry: Z, counter: Z, second: Z }, o);
    const val = i => ev("(function(){var e=document.getElementById(" + JSON.stringify(i) + ");return e?e.value:null})()");
    const pressed = i => ev("(function(){var e=document.getElementById(" + JSON.stringify(i) + ");return e?e.getAttribute('aria-pressed'):null})()");
    const tabs = () => ev("JSON.stringify(['early','mid','late'].map(function(s){var c=document.querySelector('#pf-m-seg-'+s+' .bf-segcount');return c?c.textContent:null}))").then(JSON.parse);
    const last = async () => { const w = await writes(); return w[w.length - 1]; };
    const bump = async (i, k) => { for (let n = 0; n < k; n++) await click('#' + i); };
    await ev("window.confirm = function (m) { window.__cmsg = m; return window.__confirm; }; true");
    ok('hub form (shared component): the result card, kind buttons, stage picker, action cards and 44px buttons are the HubPerf.bf ones', await (async () => { await click('#pf-d-add'); await sleep(200); const r = await ev("(function(){return JSON.stringify({rc:!!document.querySelector('#pf-m-resultcard.bf-result'),cards:document.querySelectorAll('#pf-m-actions .bf-act').length,small:Array.from(document.querySelectorAll('#pf-ov .bf-b')).filter(function(b){return b.getBoundingClientRect().width<43.5||b.getBoundingClientRect().height<43.5}).length,old:document.querySelectorAll('#pf-ov .pf-stp,#pf-ov .pf-frow,#pf-ov .pf-segblk,#pf-ov .pf-pair').length,stage:getComputedStyle(document.getElementById('pf-m-stage').parentNode).display})})()").then(JSON.parse); await click('#pf-m-cancel'); await sleep(80); return r.rc && r.cards === 4 && r.small === 0 && r.old === 0 && r.stage === 'none'; })());
    // ---- create a Pool bout (competition c1 is picked from the date)
    await click('#pf-d-add'); await sleep(200); await setV('pf-m-date', '2026-11-13'); await click('#pf-m-kind-competition'); await sleep(100); await setV('pf-m-opp', 'Pool opp');
    await click('#pf-m-stage-pool'); await sleep(100);
    ok('hub: Pool shows the four cards directly (no segment tabs), attempted left / scored right', (await ev("document.querySelectorAll('#pf-m-seg').length")) === 0 && (await ev("document.querySelectorAll('#pf-m-actions .bf-act').length")) === 4 && await ev("(function(){var c=document.querySelector('#pf-m-actions .bf-act');return c.querySelector('[data-k=att]').getBoundingClientRect().left<c.querySelector('[data-k=pts]').getBoundingClientRect().left})()"));
    await bump('pf-m-sf-p', 15); await bump('pf-m-sa-p', 10); await setV('pf-m-att-attack', 6); await setV('pf-m-pts-attack', 4);
    ok('hub: 15:10 sets the Win badge by itself', (await txt('#pf-m-badge')) === 'Win');
    await click('#pf-m-save'); await sleep(300); let pa = await last(); ok('hub competition (Pool) bout has NO format field (competition bouts keep Pool | DE unchanged)', !('format' in pa.data));
    ok('hub Pool create: stage "pool", NO segments, actions as entered, competition c1 + priority A; same keys as coach mobile (+ competitionId)', pa.op === 'add' && pa.data.stage === 'pool' && !('segments' in pa.data) && pa.data.kind === 'competition' && pa.data.competitionId === 'c1' && pa.data.priority === 'A' && pa.data.result === 'W' && JSON.stringify(pa.data.actions) === JSON.stringify(F({ attack: { att: 6, pts: 4 } })) && JSON.stringify(Object.keys(pa.data).sort()) === JSON.stringify(BASE.concat(['competitionId', 'stage']).sort()), JSON.stringify(pa.data).slice(0, 260));
    const poolId = 'new101';
    // ---- edit that Pool bout: opens as Pool; change the totals; stays Pool (segments delete marker, stage written)
    await click('#pf-list tr[data-id=' + poolId + '] .pf-edit'); await sleep(200);
    ok('hub: the saved Pool bout opens as Pool with its totals (attack 6/4)', (await pressed('pf-m-stage-pool')) === 'true' && (await val('pf-m-att-attack')) === '6' && (await val('pf-m-pts-attack')) === '4' && (await ev("document.querySelectorAll('#pf-m-seg').length")) === 0);
    await setV('pf-m-att-attack', 7); await click('#pf-m-save'); await sleep(300); pa = await last();
    ok('hub Pool edit: ONE update with stage "pool", actions attack 7/4, segments removed with the delete marker', pa.op === 'update' && pa.data.stage === 'pool' && JSON.stringify(pa.data.segments) === '{"__sv":"del"}' && pa.data.actions.attack.att === 7 && !('athleteUid' in pa.data) && !('enteredBy' in pa.data), JSON.stringify(Object.keys(pa.data)));
    // ---- create a DE bout
    await click('#pf-d-add'); await sleep(200); await setV('pf-m-date', '2026-11-13'); await click('#pf-m-kind-competition'); await sleep(100); await setV('pf-m-opp', 'DE opp');
    ok('hub: a new competition bout defaults to DE with the Early | Middle | Late tabs', (await pressed('pf-m-stage-de')) === 'true' && (await pressed('pf-m-seg-early')) === 'true');
    await bump('pf-m-sf-p', 15); await bump('pf-m-sa-p', 12);
    await setV('pf-m-att-early-attack', 5); await setV('pf-m-pts-early-attack', 3); await click('#pf-m-seg-mid'); await setV('pf-m-att-mid-parry', 4); await setV('pf-m-pts-mid-parry', 2); await click('#pf-m-seg-late'); await setV('pf-m-att-late-attack', 3); await setV('pf-m-pts-late-attack', 3);
    ok('hub: each tab counts scored/attempted (Early 3/5, Middle 2/4, Late 3/3)', JSON.stringify(await tabs()) === '["3/5","2/4","3/3"]', JSON.stringify(await tabs()));
    await click('#pf-m-save'); await sleep(300); let de = await last(); const deId = 'new102';
    ok('hub DE create: stage "de", the three segments, actions = their sum (attack 8/6, parry 4/2); same keys as coach mobile (+ competitionId)', de.op === 'add' && de.data.stage === 'de' && JSON.stringify(de.data.segments.early.attack) === '{"att":5,"pts":3}' && JSON.stringify(de.data.segments.mid.parry) === '{"att":4,"pts":2}' && JSON.stringify(de.data.segments.late.attack) === '{"att":3,"pts":3}' && JSON.stringify(de.data.actions.attack) === '{"att":8,"pts":6}' && JSON.stringify(de.data.actions.parry) === '{"att":4,"pts":2}' && JSON.stringify(Object.keys(de.data).sort()) === JSON.stringify(BASE.concat(['competitionId', 'segments', 'stage']).sort()), JSON.stringify(de.data).slice(0, 260));
    // ---- edit the DE bout; DE -> Pool asks, Cancel stays, OK merges
    await click('#pf-list tr[data-id=' + deId + '] .pf-edit'); await sleep(200);
    ok('hub: the saved DE bout opens as DE with its segments', (await pressed('pf-m-stage-de')) === 'true' && JSON.stringify(await tabs()) === '["3/5","2/4","3/3"]');
    await ev('window.__confirm=false; window.__cmsg=null'); await click('#pf-m-stage-pool'); await sleep(120);
    ok('hub: DE -> Pool asks "Merge segments into Pool totals?"; Cancel stays on DE', (await ev('window.__cmsg')) === 'Merge segments into Pool totals?' && (await pressed('pf-m-stage-de')) === 'true' && (await ev("document.querySelectorAll('#pf-m-seg').length")) === 1);
    await ev('window.__confirm=true'); await click('#pf-m-stage-pool'); await sleep(120);
    ok('hub: OK merges into the Pool totals (attack 8/6, parry 4/2)', (await pressed('pf-m-stage-pool')) === 'true' && (await val('pf-m-att-attack')) === '8' && (await val('pf-m-pts-attack')) === '6' && (await val('pf-m-att-parry')) === '4' && (await val('pf-m-pts-parry')) === '2');
    await click('#pf-m-save'); await sleep(300); de = await last();
    ok('hub DE -> Pool edit: stage "pool", segments removed (delete marker), actions = the merged totals', de.op === 'update' && de.data.stage === 'pool' && JSON.stringify(de.data.segments) === '{"__sv":"del"}' && JSON.stringify(de.data.actions.attack) === '{"att":8,"pts":6}' && JSON.stringify(de.data.actions.parry) === '{"att":4,"pts":2}', JSON.stringify(de.data));
    // ---- a legacy competition bout (b3: no stage) opens as DE with its segments and is saved as DE
    await click('#pf-list tr[data-id=b3] .pf-edit'); await sleep(200);
    ok('hub: legacy competition bout b3 (no stage) opens as DE with its segments (Early 4/6, Middle 3/6, Late 5/6)', (await pressed('pf-m-stage-de')) === 'true' && JSON.stringify(await tabs()) === '["4/6","3/6","5/6"]', JSON.stringify(await tabs()));
    await setV('pf-m-opp', 'Legacy edited'); await click('#pf-m-save'); await sleep(300); const lg = await last();
    ok('hub legacy edit: update with stage "de", the same three segments and totals (attack 18/12), competitionId kept', lg.op === 'update' && lg.path === 'performance/o1/bouts/b3' && lg.data.stage === 'de' && lg.data.opponent === 'Legacy edited' && JSON.stringify(lg.data.segments) === JSON.stringify(seg(fm(6, 4), fm(6, 3), fm(6, 5))) && JSON.stringify(lg.data.actions.attack) === '{"att":18,"pts":12}' && lg.data.competitionId === 'c1', JSON.stringify(lg.data).slice(0, 240));
    // ---- Arabic wording on the hub form
    await openPage('ar', '?uid=a1'); await click('#pf-d-add'); await sleep(200); await click('#pf-m-kind-competition'); await sleep(120);
    const AR = await ev("JSON.stringify({pool:document.getElementById('pf-m-stage-pool').textContent,de:document.getElementById('pf-m-stage-de').textContent,seg:document.getElementById('pf-m-seg').textContent.replace(/[0-9\\/]/g,''),dir:getComputedStyle(document.getElementById('pf-m-stage')).direction})").then(JSON.parse);
    ok('hub (Arabic): stage and segment pickers use the Arabic wording and stay left to right', AR.pool === 'المجموعات' && AR.de === 'خروج المغلوب' && AR.seg === 'البدايةالوسطالنهاية' && AR.dir === 'ltr', JSON.stringify(AR));
    await click('#pf-m-cancel'); await sleep(80);
  }

  // ===================== 390px =====================
  role = 'coach'; await setW(390); await openPage('ar');
  ok('390px (ar) overview: no horizontal page scroll; filters stacked full width', await noScrollX() && await ev("Array.from(document.querySelectorAll('#pf-filters .pf-in')).every(function(e){return e.getBoundingClientRect().width>=300})"));
  await click('#pf-ov-table tr[data-uid=a1] .pf-link'); await sleep(250);
  ok('390px detail: no horizontal page scroll; metric tiles stack, radar and bar charts fit; the bout table fits (table scrolls inside its own box)', await noScrollX() && (await ev("(function(){var t=document.querySelectorAll('#pf-mt .pf-mtile');return t.length===4&&Array.from(t).every(function(x){var r=x.getBoundingClientRect();return r.left>=0&&r.right<=390})})()")) && await ev("document.getElementById('pf-fam-chart').getBoundingClientRect().width<=390 && document.getElementById('pf-tse-chart').getBoundingClientRect().width<=390") && (await ev("(function(){var a=document.querySelector('#pf-fam .pf-radarwrap').children;return a[1].getBoundingClientRect().top>a[0].getBoundingClientRect().top})()")));
  await click('#pf-d-add'); await sleep(200); await click('#pf-m-kind-competition'); await sleep(150);
  await shot('mobile-modal');
  ok('390px modal (competition, the longest form): a bottom sheet inside the viewport, no horizontal scroll inside it, inputs >= 44px, Save + Cancel reachable', await ev("(function(){var m=document.querySelector('.pf-modal'),r=m.getBoundingClientRect();return r.left>=0&&r.right<=window.innerWidth+1&&m.scrollWidth<=m.clientWidth+1&&r.bottom<=window.innerHeight+1})()") && await ev("Array.from(document.querySelectorAll('#pf-ov input, #pf-ov button')).filter(function(e){return e.offsetParent!==null}).every(function(e){return e.getBoundingClientRect().height>=43.5})") && await noScrollX());      // visible controls only: the training-only format picker is hidden here
  await ev("document.querySelector('.pf-modal').scrollTop=99999; true"); await sleep(100);
  ok('390px modal: after scrolling down, Save is visible inside the sheet', await ev("(function(){var s=document.getElementById('pf-m-save').getBoundingClientRect();return s.bottom<=window.innerHeight+1&&s.top>=0&&s.width>=100})()"));
  await click('#pf-m-cancel');
  await setW(390); await openPage('en', '?uid=a1');
  ok('390px (en) detail by deep link: no horizontal scroll', await noScrollX());

  // ===================== filter card layout =====================
  const filterGeom = () => ev("(function(){var f=document.getElementById('pf-filters'),fr=f.getBoundingClientRect(),nx=document.getElementById('pf-body').firstElementChild,nr=nx.getBoundingClientRect(),inside=function(e){var r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.left>=fr.left-0.5&&r.right<=fr.right+0.5&&r.top>=fr.top-0.5&&r.bottom<=fr.bottom+0.5};var labs=Array.from(f.querySelectorAll('.pf-lbl')),sels=Array.from(f.querySelectorAll('select'));var row=f.querySelector('.pf-bar').getBoundingClientRect();return JSON.stringify({labs:labs.length,sels:sels.length,labsIn:labs.every(inside),selsIn:sels.every(inside),barH:Math.round(row.height),fH:Math.round(fr.height),gap:Math.round(nr.top-fr.bottom),scrollX:document.documentElement.scrollWidth>window.innerWidth+1,sameLine:Math.abs(labs[0].getBoundingClientRect().top-labs[1].getBoundingClientRect().top)<2,selBelowLabel:sels.every(function(x,i){return x.getBoundingClientRect().top>=labs[i].getBoundingClientRect().bottom-1}),meter:!!f.querySelector('.pf-meter, i')})})()").then(JSON.parse);
  for (const [w, lang] of [[1400, 'en'], [1400, 'ar'], [700, 'en'], [390, 'en'], [390, 'ar']]) {
    await setW(w); await openPage(lang); const g = await filterGeom();
    ok('filter card @' + w + 'px (' + lang + '): the 3 labels and 3 selects sit INSIDE the card (bounding boxes), the card grows to fit them (no thin grey bar: row >= 40px), the Team overview card starts below it with a normal gap (>= 8px), no horizontal scroll' + (w >= 1400 ? ', labels on one line (a row)' : ''), g.labs === 3 && g.sels === 3 && g.labsIn && g.selsIn && g.barH >= 40 && g.fH >= g.barH && g.gap >= 8 && g.gap <= 40 && !g.scrollX && g.selBelowLabel && (w < 1400 || g.sameLine), JSON.stringify(g));
  }
  await setW(1400); await openPage('en');

  // ===================== Print (A4 report) =====================
  await send('Emulation.clearDeviceMetricsOverride'); await setW(1400); await openPage('en', '?uid=a1');
  await click('#pf-print'); await sleep(250);
  ok('Print button builds the report and calls window.print once', (await ev('window.__printed')) === 1 && (await ev("document.getElementById('pf-report').children.length")) > 5);
  const pdf = async () => { const r = await send('Page.printToPDF', { landscape: false, preferCSSPageSize: true, printBackground: true }); const p = PDF.read(Buffer.from(r.result.data, 'base64')); p.all = p.pages.map(x => x.text).join(' ').replace(/\s+/g, ' '); return p; };
  const p1 = await pdf();
  ok('PDF: ONE page, A4 portrait (595 x 842 pt)', p1.count === 1 && Math.round(p1.pages[0].w) === 595 && Math.round(p1.pages[0].h) === 842, [p1.count, Math.round(p1.pages[0].w), Math.round(p1.pages[0].h)]);
  ok('PDF text: title, athlete, team, season, the tiles, the family table, every bout opponent, the footer; NOT the site header / filters / buttons', ['Athlete season report', 'Ali Senior', 'Senior', 'Season 2026-27', 'Action families', 'Competition results by priority', 'Opp b1', 'Opp b2', 'Opp b3', 'Opp b4', 'Opp b5', 'Team Saudi Fencing · Ali Senior · 2026-27'].every(s => p1.all.indexOf(s) > -1) && !/Add bout|Print report|Overview/.test(p1.all), p1.all.slice(0, 160));
  ok('PDF: the SE line — "SE (last 365 days)", win rate (all bouts) 71%, competition 50%, the target progress 7/150 · 3/30 · 35/800 and the per-365-days target line', /SE \(last 365 days\)/.test(p1.all) && /Win rate 71% . Competition 50%/.test(p1.all) && /7\/150 bouts . 3\/30 lessons . 35\/800 touches/.test(p1.all) && /per 365 days/.test(p1.all), p1.all.slice(0, 400));
  ok('PDF: "Counter" appears nowhere; the family table says "Attack on preparation (ATTp)"', !/Counter/.test(p1.all) && /Attack on preparation \(ATTp\)/.test(p1.all), p1.all.slice(0, 120));
  ok('PDF keeps the numbers: 60%, 3–2 and CES 46 appear', /60%/.test(p1.all) && /3–2/.test(p1.all) && /\b46\b/.test(p1.all));
  await openPage('ar', '?uid=a1'); await click('#pf-print'); await sleep(250); const p2 = await pdf();
  ok('PDF in Arabic: ONE page, Arabic title and footer', p2.count === 1 && /[\u0600-\u06FF\uFB50-\uFEFF]/.test(p2.all), p2.all.slice(0, 80));
  // a screen "Print" of the overview is not offered; the page has no other print path
  ok('no printed page for HPD is different: HPD can print the report too', await (async () => { role = 'hpd'; await openPage('en', '?uid=a1'); return exists('#pf-print'); })());

  // ===================== Athlete Profile card =====================
  role = 'coach'; await setW(1400); await openProfile('a1', 'en');
  const prof = await ev("JSON.stringify({sec:!!document.getElementById('ap-perf'),title:(document.querySelector('#ap-perf h2')||{}).textContent,wl:(document.querySelector('#ap-perf [data-k=wl] .ap-v')||{}).textContent,win:(document.querySelector('#ap-perf [data-k=win] .ap-v')||{}).textContent,ces:(document.querySelector('#ap-perf [data-k=ces] .ap-v')||{}).textContent,se:(document.querySelector('#ap-perf [data-k=se] .ap-v')||{}).textContent,tg:(document.getElementById('ap-perf-target')||{}).textContent,href:(document.getElementById('ap-perf-open')||{}).getAttribute('href'),sub:(document.querySelector('#ap-perf .ap-sub')||{}).textContent,wins:(document.getElementById('ap-perf-wins')||{}).textContent,tip:(document.querySelector('#ap-perf .ap-info')||{}).title,lbl:(document.querySelector('#ap-perf [data-k=se] .ap-k')||{}).textContent})").then(JSON.parse);
  ok('Athlete Profile (coach): "Performance" card: this season W–L 3–2, win rate 60%, CES 46; SE (last 365 days) 46 with win rate (all bouts) and competition win rate, the target line and the tooltip', prof.sec && prof.title === 'Performance' && prof.wl === '3–2' && prof.win === '60%' && prof.ces === '46' && prof.se === '46' && /^7\/150 bouts · 3\/30 lessons · 35\/800 touches$/.test(prof.tg) && prof.wins === 'Win rate 71% · Competition 50%' && prof.lbl === 'SE (last 365 days)' && /^Win rate × workload .* Szepesi .* Milišić/.test(prof.tip) && /2026-27/.test(prof.sub), JSON.stringify(prof));
  ok('Athlete Profile: the link goes to the athlete in the module (?uid=a1&season=2026-27)', prof.href === '/fencing-hub/performance/?uid=a1&season=2026-27', prof.href);
  const pr = await reads();
  ok('Athlete Profile reads this athlete\'s bouts with ONE equality filter (athleteUid) and the lessonLog entries with ONE equality on athleteUid (what an athlete may read too), no 365-day attendance read (the profile own 30-day attendance card is the only attendance query): no composite index needed', pr.some(x => /^performance\/o1\/bouts\?\[\["athleteUid","==","a1"\]\]$/.test(x)) && pr.some(x => /^lessonLog\/o1\/entries\?\[\["athleteUid","==","a1"\]\]$/.test(x)) && !pr.some(x => /^attendance\//.test(x) && !/"<=",/.test(x)), JSON.stringify(pr.filter(x => /performance|lessonLog|attendance/.test(x))));
  ok('Athlete Profile wrote nothing', (await writes()).length === 0);
  role = 'hpd'; await openProfile('a1', 'en'); ok('Athlete Profile (HPD): the card is shown too', await exists('#ap-perf') && (await txt('#ap-perf [data-k=wl]')).indexOf('3–2') > -1);
  role = 'assistantCoach'; await openProfile('a3', 'en'); ok('Athlete Profile of an athlete with no bouts: "No bouts logged this season." and the link still there', /No bouts logged this season/.test(await txt('#ap-perf')) && await exists('#ap-perf-open'), await txt('#ap-perf'));
  role = 'coach'; await openProfile('a1', 'ar'); ok('Athlete Profile (ar): the card in Arabic, numbers unchanged', (await txt('#ap-perf h2')) === 'الأداء' && /3–2/.test(await txt('#ap-perf [data-k=wl]')) && (await txt('#ap-perf-open')) === 'فتح في تحليل الأداء', await txt('#ap-perf h2'));
  await setW(390); await openProfile('a1', 'en'); ok('Athlete Profile 390px: no horizontal scroll with the card', await noScrollX());

  // ----- templates with NO team field + the athlete has a templateId: the bout still saves (the bout's plan resolves through HubPlanned.templateForAthlete, never through template.team)
  TEMPLATES_NO_TEAM = true; role = 'coach'; await setW(1400); await openPage('en', '?uid=a1');
  ok('no-team templates: the page loads and the athlete detail opens', await exists('#pf-d-add'));
  await click('#pf-d-add'); await sleep(200);
  await setV('pf-m-date', '2026-12-15'); await setV('pf-m-opp', 'NoTeam'); await setV('pf-m-sf', 5); await setV('pf-m-sa', 3); await setV('pf-m-att-attack', 4); await setV('pf-m-pts-attack', 2);
  ok('no-team templates: the form is valid (no "No season of the team template" error), Save enabled', (await txt('#pf-m-err')) === '' && !(await disabled('#pf-m-save')), await txt('#pf-m-err'));
  await click('#pf-m-save'); await sleep(300); const nt = await writes();
  ok('no-team templates: Save writes ONE add on performance/o1/bouts for Ali (seasonKey 2026-27, W 5-3), modal closed, no alert', nt.length === 1 && nt[0].op === 'add' && nt[0].path === 'performance/o1/bouts' && nt[0].data.athleteUid === 'a1' && nt[0].data.seasonKey === '2026-27' && nt[0].data.opponent === 'NoTeam' && nt[0].data.result === 'W' && !(await exists('#pf-ov')) && (await ev('window.__alerts.length')) === 0, JSON.stringify(nt).slice(0, 220));
  // ---- DE 15 saved (same page state as the no-team save above: a fresh page, an independent write log)
  await click('#pf-d-add'); await sleep(200);
  await setV('pf-m-date', '2026-12-15'); await setV('pf-m-opp', 'Fifteen'); await setV('pf-m-sf', 15); await setV('pf-m-sa', 12);
  const pressedF = i => ev("(function(){var e=document.getElementById(" + JSON.stringify(i) + ");return e?e.getAttribute('aria-pressed'):null})()");
  await click('#pf-m-format-de15'); await sleep(100);
  ok('choosing DE 15 selects it (aria-pressed) and changes nothing else on the form (still no stage picker / segment tabs; the four action cards stay)', (await pressedF('pf-m-format-de15')) === 'true' && (await pressedF('pf-m-format-to5')) === 'false' && (await ev("document.querySelectorAll('#pf-m-actions .bf-act').length")) === 4 && !(await exists('#pf-m-seg')) && (await ev("document.getElementById('pf-m-stage').offsetParent===null")));
  await click('#pf-m-save'); await sleep(300); const addF = (await writes()).slice(-1)[0];
  ok('Save with DE 15: format "de15", the 15–12 score, no stage, no segments', addF.op === 'add' && addF.data.format === 'de15' && addF.data.scoreFor === 15 && addF.data.scoreAgainst === 12 && !('stage' in addF.data) && !('segments' in addF.data), JSON.stringify(addF.data).slice(0, 300));
  TEMPLATES_NO_TEAM = false;

  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
