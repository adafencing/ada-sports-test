// Real Chrome (CDP): template choice: Season / Mesocycle (both views), Weekly plan open the team's DEFAULT template (Attendance no longer reads plans: two fixed sessions a day) (HubPlanned.pickTemplate); the Home mesocycle comment link opens that block with a stubbed gate + fake Firestore and a fake Firestore (transactions, range queries) that records every write.
// Run with the repo served on :5500 (see home.js header for the serve config).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9463; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 260))); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- fixture: dates relative to today. Week index 10 (W11) is the current week; the season starts on a Sunday 70-76 days ago ----
function buildFixture() {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 70);
  var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - t0.getDay());   // the Sunday on or before (fencing weeks start on Sunday)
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
  docs['users/a4'] = { name: 'Dina Junior', role: 'athlete', orgId: 'o1', team: 'U20', programme: 'Reserve' };
  function blocks(codes, size) { return codes.map(function (c, i) { return { id: 'm' + i, code: c, phase: i === 0 ? 'prep' : i === 1 ? 'phys' : 'comp', startWeek: i * size, endWeek: i * size + size - 1, objective: '', notes: '' }; }); }
  function plan(label, type) { return { Sun: [{ id: 'x1', type: type, label: label, duration: 60, rpe: 6, recommended: false }], Mon: REST(), Tue: REST(), Wed: REST(), Thu: REST(), Fri: REST(), Sat: REST() }; }
  var base = { team: 'Senior', startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {}, competitions: [], camps: [], updatedAt: '2026-01-01T00:00:00.000Z' };
  // TWO Senior plans: the DEFAULT is "Zeta Plan" - it is NOT first by name ("Alpha Plan" sorts first). The old planOf() would have shown Alpha.
  docs['seasonTemplates/o1/templates/TA'] = Object.assign({}, base, { name: 'Alpha Plan', isDefault: false, mesocycles: blocks(['AL-1', 'AL-2', 'AL-3'], 5) });
  docs['seasonTemplates/o1/templates/TZ'] = Object.assign({}, base, { name: 'Zeta Plan', isDefault: true, mesocycles: blocks(['ZE-1', 'ZE-2', 'ZE-3'], 10) });
  docs['seasonTemplates/o1/templates/T2'] = { name: 'U20 Plan', team: 'U20', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'prep'; }), competitions: [], camps: [] };
  // the SAME week saved in both Senior plans, with different sessions
  docs['seasonTemplates/o1/templates/TA/microcycles/week_11'] = { weekIdx: 11, updatedAt: '2026-02-02T10:00:00.000Z', updatedBy: 'ada-user', plan: plan('AM Alpha drill', 'technical') };
  docs['seasonTemplates/o1/templates/TZ/microcycles/week_11'] = { weekIdx: 11, updatedAt: '2026-02-02T10:00:00.000Z', updatedBy: 'ada-user', plan: plan('PM Zeta strength', 'strength') };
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
      add: function (d) { var id = 'cm' + (window.__auto = (window.__auto || 0) + 1) + Date.now().toString(36); window.__writes.push({ op: 'add', path: p + '/' + id, data: JSON.parse(JSON.stringify(d)) }); window.__docs[p + '/' + id] = JSON.parse(JSON.stringify(d)); return Promise.resolve({ id: id }); },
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
const FX = buildFixture(), D = FX.docs, wk = FX.wk;
const CW = 10, DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TODAY_KEY = DAYS[new Date().getDay()];
const D9 = 'seasonTemplates/o1/templates/T1/microcycles/week_9', D10 = 'seasonTemplates/o1/templates/T1/microcycles/week_10', D11 = 'seasonTemplates/o1/templates/T1/microcycles/week_11';
const dayLoadOf = arr => arr.filter(s => s.type !== 'rest').reduce((t, s) => t + s.duration * s.rpe, 0);

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpcal-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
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
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(120); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const setW = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h || 900, deviceScaleFactor: 1, mobile: w < 600 });
  const txt = sel => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");return e?e.textContent.replace(/\\s+/g,' ').trim():null})()");
  const click = sel => ev("document.querySelector(" + JSON.stringify(sel) + ").click(); true");
  const where = () => ev('location.pathname + location.search + location.hash');
  const eq2 = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const SEASON = '/fencing-hub/periodization/season/', MESO = '/fencing-hub/periodization/mesocycle/', WEEKS = '/fencing-hub/periodization/weeks/', ATT = '/fencing-hub/attendance/', HOME = '/fencing-hub/';
  async function open(url, ready, o) {
    o = o || {};
    await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(200);
    await ev("localStorage.setItem('hub.lang','en'); localStorage.setItem('ts:periodization:seasonCategory','Senior'); localStorage.removeItem('ts:periodization:weeklyWeek'); localStorage.removeItem('ada:fencing:seasonView'); localStorage.removeItem('ada:fencing:mesoView'); " + (o.view ? "localStorage.setItem('" + o.view[0] + "','" + o.view[1] + "'); " : "") + "true");
    await send('Page.navigate', { url: BASE + url }); await sleep(400);
    return waitFor(ready, 20000);
  }
  const FX = buildFixture(), wkd = FX.wk, DAY = wkd(11, 0);
  const SEASON_TL = "document.querySelectorAll('a.sx-wk').length===52", SEASON_CAL = "document.querySelectorAll('a.sc-d').length>300";
  const MESO_TL = "document.querySelectorAll('.ms-card').length>0", MESO_CAL = "document.querySelectorAll('.mc-row').length>0";
  const WEEKS_READY = "document.querySelectorAll('#wk-board .wk-day').length===7";
  const codes = sel => ev("Array.from(document.querySelectorAll(" + JSON.stringify(sel) + ")).map(function(x){return x.dataset.meso||x.textContent}).join(' ')");
  role = 'coach';

  // ---- Season, Timeline
  await open(SEASON, SEASON_TL);
  const mt = await txt('#sx-mesotable');
  ok('season Timeline: the team default "Zeta Plan" (NOT first by name) is open - its mesocycles ZE-1..3, none of Alpha\'s', /ZE-1/.test(mt) && /ZE-3/.test(mt) && !/AL-\d/.test(mt), mt.slice(0, 80));
  ok('season Timeline: the comment target is the default template (season = TZ)', (await ev('cmTarget().id')) === 'TZ' && (await ev('cmTarget().type')) === 'season');
  // ---- Season, Calendar
  await open(SEASON, SEASON_CAL, { view: ['ada:fencing:seasonView', 'calendar'] });
  const sm = await codes('a.sc-d[data-meso]');
  ok('season Calendar: the same template - mesocycle starts ZE-1, ZE-2, ZE-3 (no Alpha)', sm === 'ZE-1 ZE-2 ZE-3', sm);
  ok('season Calendar: the comment target is TZ', (await ev('cmTarget().id')) === 'TZ');
  // ---- Mesocycle, Timeline
  await open(MESO + '?cat=Senior', MESO_TL);
  const st = await txt('#ms-strip');
  ok('mesocycle Timeline: the block strip lists ZE-1..3 (the default template), not Alpha\'s', /ZE-1/.test(st) && /ZE-3/.test(st) && !/AL-\d/.test(st), st.slice(0, 80));
  ok('mesocycle Timeline: the comment target follows the default template (TZ_meso_<n>)', /^TZ_meso_\d+$/.test(await ev('cmTarget().id')));
  // ---- Mesocycle, Calendar
  await open(MESO + '?cat=Senior', MESO_CAL, { view: ['ada:fencing:mesoView', 'calendar'] });
  ok('mesocycle Calendar: the block shown is a ZE block and its comment target is TZ_meso_<n>', /^ZE-\d$/.test(await txt('#mc-head h2')) && /^TZ_meso_\d+$/.test(await ev('cmTarget().id')), await txt('#mc-head h2'));
  await open(MESO + '?cat=Senior&block=m1', MESO_CAL, { view: ['ada:fencing:mesoView', 'calendar'] });
  // week 12 (index 11) is in ZE-2 (weeks 10-19): its saved Sunday is the ZETA session, not the Alpha one
  const sun = await ev("(function(){var c=document.querySelector('.mc-day[data-date=\"" + DAY + "\"]');return c?c.textContent:null})()");
  ok('mesocycle Calendar: the saved week 12 of the default plan shows "PM Zeta strength" and not "AM Alpha drill"', !!sun && /PM Zeta strength/.test(sun) && !/Alpha/.test(sun), sun);
  // ---- Weekly plan
  await open(WEEKS + '?cat=Senior#week-12', WEEKS_READY);
  ok('weekly plan: the same default template (tpl.id = TZ), the saved Zeta session', (await ev('tpl.id')) === 'TZ' && /Zeta strength/.test(await txt('#wk-board')) && !/Alpha/.test(await txt('#wk-board')));
  // ---- Attendance does NOT read the plan any more: two fixed sessions a day, no HubPlanned on the page, whatever the default template says
  await open(ATT + '?date=' + DAY + '&team=Senior', "!!document.getElementById('at-sess') && document.querySelectorAll('#at-sess .at-sc').length>0");
  await sleep(600);
  ok('attendance: independent of the template - Training 1 + Training 2 only (not the default plan\'s Zeta S&C, not Alpha\'s Fencing), and the page does not even load HubPlanned', eq2(await ev("Array.from(document.querySelectorAll('#at-sess .at-sc')).map(function(c){return c.textContent})"), ['Training 1', 'Training 2']) && (await ev("typeof HubPlanned")) === 'undefined', await txt('#at-sess'));
  // ---- Home: "Open comments" for a mesocycle comment opens the Mesocycle page on that block
  EXTRA = { 'hpdComments/o1/comments/m1': { targetType: 'mesocycle', targetId: 'TZ_meso_2', text: 'Block 3 looks heavy', authorUid: 'hp1', authorRole: 'hpd', parentId: null, resolved: false, createdAt: '2026-12-10T09:00:00.000Z', updatedAt: '2026-12-10T09:00:00.000Z' } };
  await open(HOME, "!!document.querySelector('#hub-cm-home .hub-cm-open')");
  ok('home: the mesocycle comment\'s link carries the category and the block (?cat=Senior&block=2)', (await ev("document.querySelector('#hub-cm-home .hub-cm-open').getAttribute('href')")) === MESO + '?cat=Senior&block=2');
  await click('#hub-cm-home .hub-cm-open'); await waitFor(MESO_TL);
  ok('home: opening it lands on the Mesocycle page, on the third block (ZE-3) of the default template, with the comment target TZ_meso_2', (await where()) === MESO + '?cat=Senior&block=2' && (await ev('cmTarget().id')) === 'TZ_meso_2' && /ZE-3/.test(await txt('#ms-block h2, #ms-block .ms-code, #ms-head')), await where());
  // an id or a code still wins over the index
  await open(MESO + '?cat=Senior&block=ZE-2', MESO_TL);
  ok('mesocycle: ?block=<code> still works (ZE-2 = index 1)', (await ev('cmTarget().id')) === 'TZ_meso_1');

  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the pages', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
