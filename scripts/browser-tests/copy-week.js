// Real Chrome (CDP): ONE selected plan per page (Season <-> Weekly Plan on desktop, Season tab <-> Training tab on coach mobile) and "Copy week to..." (head coach only):
// the target week is the target plan's week with the SAME calendar dates (its own season start), replace confirm / cancel, outside-season skip, the concurrent-edit guard.
// Harness copied from plan-copy.js (same fake Firestore). Run with the repo served on :5500.
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9473; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 300))); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function buildFixture() {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14);
  var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - t0.getDay());           // the Sunday on/before: season week 0 (fencing weeks start on Sunday)
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  var phases = []; for (var i = 0; i < 52; i++) phases.push(i < 20 ? 'prep' : 'comp');
  var REST = function () { return [{ id: 'rest', type: 'rest', duration: 0, rpe: 0, label: '', recommended: true }]; };
  var docs = {};
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'u1', assignedAthletes: null };
  docs['users/u2'] = { name: 'Assistant', role: 'assistantCoach', orgId: 'u1' };
  docs['users/u3'] = { name: 'Director', role: 'hpd', orgId: 'u1' };
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'u1', team: 'Senior' };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'u1', team: 'Senior' };
  docs['users/a3'] = { name: 'Cesar Forked', role: 'athlete', orgId: 'u1', team: 'Senior' };
  docs['athleteSeasonOverrides/a3'] = { weekPhases: phases, startDate: wk(0), endDate: wk(52), competitions: [] };
  docs['seasonTemplates/u1/templates/T1'] = { name: 'Senior Plan', team: 'Senior', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {}, camps: [{ id: 'k1', title: 'Camp A', type: 'national', location: 'Jeddah', startDate: wk(3, 3), endDate: wk(3, 5) }], mesocycles: [{ id: 'm1', startWeek: 0, endWeek: 9, objective: 'Base' }], updatedAt: '2026-01-01T00:00:00.000Z',
    competitions: [{ id: 'c1', title: 'Alpha Open', location: 'Doha', startDate: wk(3, 1), endDate: wk(3, 2), importance: 5, priority: 'A', target: 'Top 8', result: 'Final' }, { id: 'c2', title: 'Beta Cup', location: 'Riyadh', startDate: wk(6, 1), endDate: wk(6, 2), importance: 3, priority: 'B' }] };
  docs['seasonTemplates/u1/templates/T1/microcycles/week_2'] = { weekIdx: 2, updatedAt: '2026-02-02T10:00:00.000Z', updatedBy: 'ada-user', plan: {
    Sun: [{ id: 's1', type: 'technical', label: 'AM Speed', duration: 60, rpe: 6, recommended: false }],
    Mon: [{ id: 's2', type: 'strength', label: 'AM Strength', duration: 50, rpe: 8, recommended: false }],
    Tue: [{ id: 's3', type: 'technical', label: 'AM Bouting', duration: 45, rpe: 6, recommended: false }], Wed: REST(), Thu: REST(), Fri: REST(), Sat: REST() } };
  // individual days of the CURRENT week (week 2): Monday for a1 (rest, "Knee") AND a2 (technical), Tuesday for a1 only
  docs['athleteAdjustments/u1/athletes/a1/days/' + wk(2, 1)] = { athleteUid: 'a1', date: wk(2, 1), sessions: [], reason: 'Knee', updatedBy: 'u1' };
  docs['athleteAdjustments/u1/athletes/a2/days/' + wk(2, 1)] = { athleteUid: 'a2', date: wk(2, 1), sessions: [{ id: 'x1', type: 'technical', label: 'AM Footwork', duration: 30, rpe: 4, recommended: false }], reason: '', updatedBy: 'u1' };
  docs['athleteAdjustments/u1/athletes/a1/days/' + wk(2, 2)] = { athleteUid: 'a1', date: wk(2, 2), sessions: [{ id: 'x2', type: 'recovery', label: 'PM Recovery', duration: 30, rpe: 2, recommended: false }], reason: 'Load', updatedBy: 'u1' };
  docs['athleteAdjustments/u1/athletes/a1'] = { athleteUid: 'a1', addCompetitions: [{ id: 'ind1', name: 'Doha Masters', date: wk(8, 2), priority: 'B', location: 'Doha' }], skipCompetitionIds: [], competitionPriority: { c2: 'A' }, updatedBy: 'u1' };
  docs['athleteAdjustments/u1/athletes/a1'].addCompetitions.push({ id: 'iCopy1', name: 'Alpha Masters', date: wk(3, 1), endDate: wk(3, 2), priority: 'A', location: 'Doha', fromTeamId: 'c1', fromTeamName: 'Alpha Open' }); docs['athleteAdjustments/u1/athletes/a1'].skipCompetitionIds = ['c1'];
  docs['users/a1'].templateId = 'T1';
  // a second and a third team plan: U20 (two athletes WITH an individual plan, one without) and U17 (nobody with one)
  docs['seasonTemplates/u1/templates/T2'] = { name: 'U20 Plan', team: 'U20', isDefault: false, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {}, camps: [], competitions: [], updatedAt: '2026-01-01T00:00:00.000Z' };
  docs['seasonTemplates/u1/templates/T3'] = { name: 'U17 Plan', team: 'U17', isDefault: false, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {}, camps: [], competitions: [], updatedAt: '2026-01-01T00:00:00.000Z' };
  docs['users/a4'] = { name: 'Dana U20', role: 'athlete', orgId: 'u1', team: 'U20', templateId: 'T2' };
  docs['users/a5'] = { name: 'Bea U20', role: 'athlete', orgId: 'u1', team: 'U20', templateId: 'T2' };
  docs['users/a6'] = { name: 'Eli U20', role: 'athlete', orgId: 'u1', team: 'U20', templateId: 'T2' };      // U20, NO individual plan
  docs['athleteAdjustments/u1/athletes/a4'] = { athleteUid: 'a4', addCompetitions: [], skipCompetitionIds: [], competitionPriority: {}, updatedBy: 'u1' };
  docs['athleteAdjustments/u1/athletes/a5'] = { athleteUid: 'a5', addCompetitions: [], skipCompetitionIds: [], competitionPriority: {}, updatedBy: 'u1' };
  docs['seasonTemplates/u1/templates/T2'].startDate = wk(-5, 3);      // a WEDNESDAY 5 weeks earlier: its week index for today's week is 2 + 5 = 7 (the anchor snaps back to its Sunday)
  docs['seasonTemplates/u1/templates/T3/microcycles/week_2'] = { weekIdx: 2, updatedAt: '2026-02-03T10:00:00.000Z', updatedBy: 'ada-user', plan: { Sun: [{ id: 'old1', type: 'recovery', label: 'Old plan', duration: 20, rpe: 2, recommended: false }], Mon: REST(), Tue: REST(), Wed: REST(), Thu: REST(), Fri: REST(), Sat: REST() } };
  docs['seasonTemplates/u1/templates/T4'] = { name: 'Old Plan', team: 'U14', isDefault: false, startDate: wk(-60), endDate: wk(-8), weekPhases: phases, weekEvents: {}, camps: [], competitions: [], updatedAt: '2026-01-01T00:00:00.000Z' };   // its season ended: today is past its week 52
  return { docs: docs, wk: wk, phases: phases };
}
const UIDS = { coach: 'u1', assistantCoach: 'u2', hpd: 'u3', athlete: 'a1' };
const FAKE_GATE = (role, extra) => `
(function () {
  var buildFixture = ${buildFixture.toString()};
  var FX = buildFixture();
  window.__docs = JSON.parse(JSON.stringify(FX.docs));
  window.__writes = []; window.__confirms = []; window.__confirmAnswer = true; window.__deny = {};
  window.confirm = function (m) { window.__confirms.push(m); return window.__confirmAnswer; };
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function snap(p, data) { return { id: p.split('/').pop(), exists: !!data, ref: mkdoc(p), data: function () { return clone(data); } }; }
  function direct(prefix) { return Object.keys(window.__docs).filter(function (k) { return k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0; }); }
  function stamp(d) { var o = clone(d); Object.keys(o).forEach(function (k) { if (o[k] && o[k].__sv) o[k] = '2026-12-18T00:00:00.000Z'; }); return o; }
  function applySet(p, d, o) { window.__docs[p] = (o && o.merge) ? Object.assign({}, window.__docs[p] || {}, stamp(d)) : stamp(d); }
  function mkdoc(p) { return { path: p, id: p.split('/').pop(), collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { if (window.__deny[p.split('/')[0]]) return Promise.reject({ code: 'permission-denied', message: 'denied' }); return Promise.resolve(snap(p, window.__docs[p] || null)); },
    set: function (d, o) { window.__writes.push({ op: 'set', path: p, data: stamp(d) }); applySet(p, d, o); return Promise.resolve(); },
    update: function (d) { window.__writes.push({ op: 'update', path: p, data: stamp(d) }); window.__docs[p] = Object.assign({}, window.__docs[p] || {}, stamp(d)); return Promise.resolve(); },
    delete: function () { window.__writes.push({ op: 'delete', path: p }); delete window.__docs[p]; return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + (id || ('auto' + (window.__auto = (window.__auto || 0) + 1)))); },
      add: function (d) { var id = 'auto' + (window.__auto = (window.__auto || 0) + 1); window.__writes.push({ op: 'add', path: p + '/' + id }); window.__docs[p + '/' + id] = stamp(d); return Promise.resolve(); },
      where: function (f, op, v) { return mkcol(p, wheres.concat([[f, op, v]])); }, orderBy: function () { return q; }, limit: function () { return q; },
      get: function () { if (window.__deny[p.split('/')[0]]) return Promise.reject({ code: 'permission-denied', message: 'denied' });
        var keys = direct(p).filter(function (k) { var x = window.__docs[k]; return wheres.every(function (w) { var a = x[w[0]]; return w[1] === '==' ? a === w[2] : w[1] === '>=' ? a >= w[2] : w[1] === '<=' ? a <= w[2] : true; }); });
        var docs = keys.map(function (k) { return snap(k, window.__docs[k]); }); return Promise.resolve({ docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }); } };
    return q; }
  window.firebase = window.firebase || {}; window.firebase.firestore = window.firebase.firestore || {}; window.firebase.firestore.FieldValue = { serverTimestamp: function () { return { __sv: true }; } };
  window.db = { runTransaction: function (fn) { var staged = [], out;
      return Promise.resolve(fn({ get: function (r) { return r.get(); }, update: function (r, d) { staged.push(['update', r, d]); }, set: function (r, d, o) { staged.push(['set', r, d, o]); } })).then(function (res) { out = res; 
        return staged.reduce(function (pr, x) { return pr.then(function () { return x[0] === 'update' ? x[1].update(x[2]) : x[1].set(x[2], x[3]); }); }, Promise.resolve()); }).then(function () { return out; }); },
    collection: function (c) { return mkcol(c); },
    batch: function () { var ops = []; window.__batches = (window.__batches || 0) + 1; return { set: function (r, d, o) { ops.push(function () { return r.set(d, o); }); }, update: function (r, d) { ops.push(function () { return r.update(d); }); }, delete: function (r) { ops.push(function () { return r.delete(); }); },
      commit: function () { if (window.__failBatch) return Promise.reject({ code: 'permission-denied', message: 'denied' }); return ops.reduce(function (pr, f) { return pr.then(f); }, Promise.resolve()); } }; } };
  window.ADA_USER = { uid: '${UIDS[role]}', role: '${role === 'athlete' ? 'athlete' : role}', orgId: 'u1', name: 'User', email: 'c@x', discipline: 'fencing', assignedAthletes: null, coachId: 'u1' };
  ${extra || ''}
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

const FX = buildFixture(), wk = FX.wk, D = FX.docs;
const MON = wk(2, 1), TUE = wk(2, 2), SUN = wk(2, 0);

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpath-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {}; let role = 'coach'; let EXTRA = ''; const errors = [];
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data);
    if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
    if (m.method === 'Fetch.requestPaused') { const u = m.params.request.url;
      if (/auth-gate\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(FAKE_GATE(role, EXTRA)).toString('base64') });
      else if (/pwa-register|\/sw\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 404, body: '' });
      else send('Fetch.continueRequest', { requestId: m.params.requestId }); }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval failed'); return r.result.result.value; };
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(120); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const open = async (url, lang, ready) => {
    await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(200);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); localStorage.setItem('ts:periodization:seasonCategory','Senior'); localStorage.removeItem('ts:periodization:weeklyWeek'); true");
    await send('Page.navigate', { url: BASE + url }); await sleep(500);
    return waitFor(ready);
  };
  const txt = sel => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");return e?e.textContent.replace(/\\s+/g,' ').trim():null})()");
  const click = sel => ev("document.querySelector(" + JSON.stringify(sel) + ").click(); true");
  const count = sel => ev("document.querySelectorAll(" + JSON.stringify(sel) + ").length");
  const setField = (sel, v) => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");e.value=" + JSON.stringify(String(v)) + ";e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const docAt = p => ev('JSON.stringify(window.__docs[' + JSON.stringify(p) + '] || null)').then(JSON.parse);
  const setW = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h || 900, deviceScaleFactor: 1, mobile: w < 600 });
  await setW(1400, 1000);

  const DESK = '/fencing/coach-desktop.html', MOB = '/fencing/coach-mobile.html';
  const TP = (id) => 'seasonTemplates/u1/templates/' + id, MC = (id, w) => TP(id) + '/microcycles/week_' + w;
  const addD = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const wkWrites = async () => (await writes()).filter(w => /microcycles\/week_/.test(w.path));
  const toastTxt = () => ev("(document.getElementById('copyto-toast')||document.getElementById('cw-toast')||{}).textContent||''");
  const dmy = (iso) => new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const SRC2 = D[TP('T1') + '/microcycles/week_2'].plan, CUR = 2;       // the saved source week of the current plan

  // ===================== desktop =====================
  role = 'coach';
  ok('desktop loads on the Senior plan', await open(DESK, 'en', "typeof openCopyWeekToModal === 'function' && document.querySelectorAll('#full-season-grid .s-week-block').length === 52 && !!currentSeasonTarget && microPlansLoaded"));
  await sleep(1500);
  const planOf = () => ev("JSON.stringify({season:document.getElementById('template-switcher-label').textContent,micro:document.getElementById('micro-plan-select').value,microTxt:(document.getElementById('micro-plan-select').selectedOptions[0]||{}).textContent,cur:currentSeasonTarget.templateId})").then(JSON.parse);
  let p = await planOf();
  ok('Season label and Weekly Plan select show the SAME plan at start (Senior)', p.cur === 'T1' && p.micro === 'T1' && /^Senior Plan/.test(p.season), JSON.stringify(p));
  ok('the Weekly Plan select lists every plan by name', (await count('#micro-plan-select option')) === 4);
  await ev("switchSeasonTarget('T3'); true"); await waitFor("currentSeasonTarget.templateId==='T3' && microPlansLoaded"); await sleep(600);
  p = await planOf();
  ok('Season -> Weekly Plan: switching the plan on the Season page switches the Weekly Plan select too', p.cur === 'T3' && p.micro === 'T3' && /^U17 Plan/.test(p.season), JSON.stringify(p));
  await ev("(function(){var s=document.getElementById('micro-plan-select');s.value='T2';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()"); await waitFor("currentSeasonTarget.templateId==='T2'"); await sleep(800);
  p = await planOf();
  ok('Weekly Plan -> Season: switching on the Weekly Plan page switches the Season page (label + target)', p.cur === 'T2' && p.micro === 'T2' && /^U20 Plan/.test(p.season), JSON.stringify(p));
  const indSel = () => ev("JSON.stringify({a:document.getElementById('indiv-select').value,b:document.getElementById('micro-indiv-select').value,n:document.getElementById('micro-indiv-select').options.length,ath:isAthleteMode()})").then(JSON.parse);
  await waitFor("document.getElementById('micro-indiv-select').options.length > 1");
  let is = await indSel();
  ok('the athlete lists of both pages are the same (U20: Dana + Bea have an individual plan)', is.n === 3 && is.a === '' && is.b === '', JSON.stringify(is));
  await ev("(function(){var s=document.getElementById('micro-indiv-select');s.value='a4';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()"); await waitFor("isAthleteMode()"); await sleep(500);
  is = await indSel();
  ok('Weekly Plan -> Season: picking an athlete on the Weekly Plan selects the same athlete on the Season page (athlete mode)', is.a === 'a4' && is.b === 'a4' && is.ath === true, JSON.stringify(is));
  ok('the copy action is not offered in an athlete (individual) view', (await ev("copyWeekToAllowed()")) === false && (await ev("document.getElementById('micro-copyto-btn').style.display")) === 'none');
  await ev("(function(){var s=document.getElementById('indiv-select');s.value='';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()"); await waitFor("!isAthleteMode()"); await sleep(300);
  is = await indSel();
  ok('Season -> Weekly Plan: back to the team plan on the Season page clears the Weekly Plan select', is.a === '' && is.b === '' && is.ath === false, JSON.stringify(is));

  // copy: Senior week 3 (the current week) -> other plans
  await ev("switchSeasonTarget('T1'); true"); await waitFor("currentSeasonTarget.templateId==='T1' && microPlansLoaded"); await sleep(600);
  await ev("switchModule('micro', document.getElementById('nav-micro')); true"); await sleep(500);
  const srcStart = await ev("cwSourceStart()");
  ok('the source is the current week W3 (Sunday ' + srcStart + ') and the head coach sees "Copy week to…"', (await ev("currentMicroWeek")) === CUR && srcStart === wk(CUR, 0) && (await ev("document.getElementById('micro-copyto-btn').style.display")) !== 'none');
  await click('#micro-copyto-btn'); await waitFor("document.querySelectorAll('#copyto-list input').length > 0");
  ok('the dialog lists every OTHER plan by name (not Senior)', eq(await ev("JSON.stringify(Array.from(document.querySelectorAll('#copyto-list label')).map(function(l){return l.textContent}))").then(JSON.parse), ['Old Plan', 'U17 Plan', 'U20 Plan']));
  const tick = (names) => ev("(function(){Array.from(document.querySelectorAll('#copyto-list input')).forEach(function(c){c.checked=" + JSON.stringify(names) + ".indexOf(c.dataset.name)>-1});return true})()");
  // one plan, target week NOT saved: U20 (season start 5 weeks earlier -> W8) written directly, no confirm
  await ev("window.__writes.length = 0; window.__confirms.length = 0; true");
  await tick(['U20 Plan']); await click('#copyto-go'); await waitFor("(document.getElementById('copyto-toast')||{}).textContent");
  let ww = await wkWrites(), d20 = await docAt(MC('T2', 7));
  ok('one plan: U20 (different season start) -> its week 8 (same dates), written directly: no confirm, one write, toast "Copied to U20 Plan W8"', ww.length === 1 && ww[0].path === MC('T2', 7) && (await ev('window.__confirms.length')) === 0 && /^Copied to U20 Plan W8$/.test(await toastTxt()), JSON.stringify(ww.map(w => w.path)) + ' ' + await toastTxt());
  const sameDates = await ev("(function(){var t=HubPlanned.copyWeekMap('" + srcStart + "',{startDate:'" + D[TP('T2')].startDate + "'});return JSON.stringify(t)})()").then(JSON.parse);
  ok('the target week holds the SAME calendar dates as the source week (Sunday-Saturday), found with the target\'s own season start - not the same week number', sameDates.w === 7 && sameDates.from === srcStart && sameDates.to === addD(srcStart, 6), JSON.stringify(sameDates));
  const sess = (pl) => Object.keys(pl).map(k => k + ':' + pl[k].filter(x => x.type !== 'rest').map(x => [x.type, x.label, x.duration, x.rpe].join('/')).join('|'));
  ok('copied week: same day of week, same type / title / duration / RPE, new ids, no "recommended" flag, rest days kept as rest', d20 && eq(sess(d20.plan), sess(SRC2)) && Object.keys(d20.plan).every(k => d20.plan[k].every(x => x.recommended === false)) && ['s1', 's2', 's3'].every(i => !JSON.stringify(d20.plan).includes('"' + i + '"')) && d20.weekIdx === 7 && ['Wed', 'Thu', 'Fri', 'Sat'].every(k => d20.plan[k].length === 1 && d20.plan[k][0].type === 'rest'), JSON.stringify(sess(d20 ? d20.plan : {})));
  ok('the source week and every individual day are untouched: nothing but microcycles of the target was written', eq(await docAt(MC('T1', 2)), D[MC('T1', 2)]) && ww.every(w => !/athleteAdjustments|T1\//.test(w.path)));
  // two plans: U17 (week 3 SAVED -> confirm) + U20 (week 8 saved now -> confirm)
  await ev("window.__writes.length = 0; window.__confirms.length = 0; window.__confirmAnswer = true; true");
  await click('#micro-copyto-btn'); await waitFor("document.querySelectorAll('#copyto-list input').length > 0");
  await tick(['U17 Plan', 'U20 Plan']); await click('#copyto-go'); await waitFor("/Copied to/.test((document.getElementById('copyto-toast')||{}).textContent)"); await sleep(200);
  ww = await wkWrites(); const cf = await ev("JSON.stringify(window.__confirms)").then(JSON.parse);
  ok('two plans: both saved weeks asked first - "Replace U17 Plan week 3 (' + dmy(wk(CUR, 0)) + ' – ' + dmy(wk(CUR, 6)) + ')?" - then both written; toast "Copied to U17 Plan W3, U20 Plan W8"', cf.length === 2 && cf[0] === 'Replace U17 Plan week 3 (' + dmy(wk(CUR, 0)) + ' – ' + dmy(wk(CUR, 6)) + ')?' && /^Replace U20 Plan week 8/.test(cf[1]) && eq(ww.map(w => w.path), [MC('T3', 2), MC('T2', 7)]) && /^Copied to U17 Plan W3, U20 Plan W8$/.test(await toastTxt()), JSON.stringify(cf) + ' ' + await toastTxt());
  ok('the replaced week now holds the Senior sessions (the old recovery session is gone)', eq(sess((await docAt(MC('T3', 2))).plan), sess(SRC2)));
  // cancel
  await ev("window.__docs['" + MC('T3', 2) + "'].plan.Sun = [{id:'keep',type:'recovery',label:'Keep me',duration:20,rpe:2,recommended:false}]; window.__writes.length = 0; window.__confirms.length = 0; window.__confirmAnswer = false; true");
  await click('#micro-copyto-btn'); await waitFor("document.querySelectorAll('#copyto-list input').length > 0");
  await tick(['U17 Plan']); await click('#copyto-go'); await waitFor("/Skipped/.test((document.getElementById('copyto-toast')||{}).textContent)"); await sleep(200);
  ok('cancel: the confirm is asked once, nothing is written, the existing week is kept, toast says it was skipped', (await ev('window.__confirms.length')) === 1 && (await wkWrites()).length === 0 && (await docAt(MC('T3', 2))).plan.Sun[0].id === 'keep' && /Skipped: U17 Plan \(not replaced\)/.test(await toastTxt()), await toastTxt());
  // outside season
  await ev("window.__writes.length = 0; window.__confirms.length = 0; window.__confirmAnswer = true; true");
  await click('#micro-copyto-btn'); await waitFor("document.querySelectorAll('#copyto-list input').length > 0");
  await tick(['Old Plan']); await click('#copyto-go'); await waitFor("/Skipped/.test((document.getElementById('copyto-toast')||{}).textContent)"); await sleep(200);
  ok('outside the target season: skipped with a message, no confirm, no write', (await wkWrites()).length === 0 && (await ev('window.__confirms.length')) === 0 && /Skipped: Old Plan \(week is outside its season\)/.test(await toastTxt()), await toastTxt());
  // an UNSAVED source week = the recommended week as shown (week 5 has no microcycle)
  await ev("currentMicroWeek = 5; renderMicro(); window.__writes.length = 0; true");
  const shown = await ev("JSON.stringify(getMicroPlan(5))").then(JSON.parse);
  await click('#micro-copyto-btn'); await waitFor("document.querySelectorAll('#copyto-list input').length > 0");
  await tick(['U17 Plan']); await click('#copyto-go'); await waitFor("/Copied to/.test((document.getElementById('copyto-toast')||{}).textContent)"); await sleep(200);
  const d17 = await docAt(MC('T3', 5));
  ok('an unsaved source week copies the recommended sessions as shown, saved as real sessions (week 6 of U17, same dates)', d17 && eq(sess(d17.plan), sess(shown)) && Object.keys(d17.plan).every(k => d17.plan[k].every(x => x.recommended === false)) && /^Copied to U17 Plan W6$/.test(await toastTxt()), JSON.stringify(sess(d17 ? d17.plan : {})) + ' / ' + JSON.stringify(sess(shown)));
  // the guard: the target week changes between the confirm and the write -> nothing is overwritten
  await ev("currentMicroWeek = 2; renderMicro(); window.__writes.length = 0; window.__confirms.length = 0; window.confirm = function () { window.__docs['" + MC('T3', 2) + "'].updatedAt = '2099-01-01T00:00:00.000Z'; return true; }; true");
  await click('#micro-copyto-btn'); await waitFor("document.querySelectorAll('#copyto-list input').length > 0");
  await tick(['U17 Plan']); await click('#copyto-go'); await waitFor("/Skipped/.test((document.getElementById('copyto-toast')||{}).textContent)"); await sleep(200);
  ok('guarded: a target week saved elsewhere meanwhile is NOT overwritten (skipped as "changed elsewhere")', (await wkWrites()).length === 0 && (await docAt(MC('T3', 2))).plan.Sun[0].id === 'keep' && /Skipped: U17 Plan \(changed elsewhere/.test(await toastTxt()), await toastTxt());
  ok('no uncaught page errors (desktop)', errors.length === 0, errors[0]);

  // assistant coach / HPD: no action
  for (const r of ['assistantCoach', 'hpd']) {
    role = r; ok('desktop (' + r + ') loads', await open(DESK, 'en', "typeof openCopyWeekToModal === 'function' && microPlansLoaded && !!currentSeasonTarget")); await sleep(1200);
    await ev("switchModule('micro', document.getElementById('nav-micro')); true"); await sleep(500);
    ok('desktop (' + r + '): the "Copy week to…" action is hidden and refused', (await ev("document.getElementById('micro-copyto-btn').style.display")) === 'none' && (await ev("copyWeekToAllowed()")) === false);
    await ev("window.__writes.length = 0; openCopyWeekToModal(); true"); await sleep(300);
    ok('desktop (' + r + '): calling it directly opens nothing and writes nothing', (await ev("document.getElementById('copyto-overlay').style.display")) === 'none' && (await wkWrites()).length === 0);
  }

  // ===================== coach mobile =====================
  role = 'coach'; await setW(390, 844);
  const TAB_KEY = await (async () => { const h = fs.readFileSync(path.join(__dirname, '..', '..', 'fencing', 'coach-mobile.html'), 'utf8'); return (h.match(/TAB_KEY\s*=\s*'([^']+)'/) || [])[1]; })();
  const openMob = async (lang, tab) => { await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(200);
    await ev("localStorage.setItem('hub.lang','" + lang + "'); localStorage.setItem('" + TAB_KEY + "','" + tab + "'); true"); await send('Page.navigate', { url: BASE + MOB }); await sleep(500);
    const r = await waitFor("typeof appReady !== 'undefined' && appReady && !!currentSeasonTarget && !!document.getElementById('m-planbar')", 25000); await sleep(600); return r; };
  ok('coach mobile opens on the Senior plan at app start (Training tab)', await openMob('en', 'training') && (await ev("currentSeasonTarget.templateId")) === 'T1');
  await waitFor("!!document.getElementById('season-select') && document.querySelectorAll('#tr-root .td-day').length === 7");
  const mp = () => ev("JSON.stringify({tpl:currentSeasonTarget.templateId,sel:document.getElementById('season-select').selectedOptions[0].textContent,tab:curTab})").then(JSON.parse);
  const pickMob = async (i) => { await ev("(function(){var s=document.getElementById('season-select');s.value='" + i + "';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()"); await sleep(1200); };
  const idxOf = async (name) => ev("seasonTemplatesList.map(function(t){return t.name}).indexOf(" + JSON.stringify(name) + ")");
  await pickMob(await idxOf('U17 Plan'));
  ok('Training -> Season: the plan picked on the Training tab is the one the Season tab shows (one shared target)', (await mp()).tpl === 'T3' && await (async () => { await ev("goTab('season'); true"); await sleep(900); const m = await mp(); return m.tab === 'season' && m.tpl === 'T3' && /^U17 Plan/.test(m.sel); })(), JSON.stringify(await mp()));
  await pickMob(await idxOf('U20 Plan'));
  ok('Season -> Training: the plan picked on the Season tab is the one the Training tab shows', (await mp()).tpl === 'T2' && await (async () => { await ev("goTab('training'); true"); await sleep(900); const m = await mp(); return m.tab === 'training' && m.tpl === 'T2' && /^U20 Plan/.test(m.sel); })(), JSON.stringify(await mp()));
  ok('(an individual athlete picked on one tab stays selected on the other)', await (async () => { await waitFor("document.getElementById('indiv-select').options.length > 1"); await ev("(function(){var s=document.getElementById('indiv-select');s.value='a4';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()"); await waitFor("isAthleteMode()"); await ev("goTab('season'); true"); await sleep(900); const a = await ev("document.getElementById('indiv-select').value"); await ev("goTab('training'); true"); await sleep(700); const b = await ev("document.getElementById('indiv-select').value + '|' + isAthleteMode() + '|' + !!document.getElementById('wn-more')"); return a === 'a4' && b === 'a4|true|false'; })());
  await ev("(function(){var s=document.getElementById('indiv-select');s.value='';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()"); await waitFor("!isAthleteMode()"); await sleep(400);
  await pickMob(await idxOf('Senior Plan'));
  await ev("goTab('training'); true"); await sleep(800);
  ok('head coach: a "⋯" button sits next to the week header', (await count('#tr-root .td-nav #wn-more')) === 1);
  const mobWeek = await ev("JSON.stringify({w:getWeekIdxForDate(getWeekDates()[0]),d:getWeekDates()[0]})").then(JSON.parse);
  ok('mobile: the week on screen is W3 (the saved source week)', mobWeek.w === CUR && mobWeek.d === wk(CUR, 0));
  const mTick = (names) => ev("(function(){Array.from(document.querySelectorAll('#cw-list input')).forEach(function(c){c.checked=" + JSON.stringify(names) + ".indexOf(c.dataset.name)>-1});return true})()");
  const mOpen = async () => { await click('#wn-more'); await waitFor("document.querySelectorAll('#cw-list input').length > 0"); };
  await ev("window.__writes.length = 0; window.__confirms.length = 0; window.__confirmAnswer = true; window.__docs['" + MC('T3', 2) + "'] = JSON.parse(" + JSON.stringify(JSON.stringify(D[MC('T3', 2)])) + "); delete window.__docs['" + MC('T2', 7) + "']; true");
  await mOpen();
  ok('mobile: the sheet lists the other plans by name', eq(await ev("JSON.stringify(Array.from(document.querySelectorAll('#cw-list label')).map(function(l){return l.textContent}))").then(JSON.parse), ['Old Plan', 'U17 Plan', 'U20 Plan']));
  await mTick(['U20 Plan']); await click('#cw-go'); await waitFor("/Copied/.test((document.getElementById('cw-toast')||{}).textContent)"); await sleep(200);
  ww = await wkWrites();
  ok('mobile, one plan: U20 -> its W8 (same dates), no confirm, "Copied to U20 Plan W8"', eq(ww.map(w => w.path), [MC('T2', 7)]) && (await ev('window.__confirms.length')) === 0 && /^Copied to U20 Plan W8$/.test(await toastTxt()) && eq(sess((await docAt(MC('T2', 7))).plan), sess(SRC2)), JSON.stringify(ww.map(w => w.path)) + await toastTxt());
  await ev("window.__writes.length = 0; window.__confirms.length = 0; true");
  await mOpen(); await mTick(['U17 Plan', 'U20 Plan']); await click('#cw-go'); await waitFor("/Copied/.test((document.getElementById('cw-toast')||{}).textContent)"); await sleep(200);
  ok('mobile, two plans: both saved weeks asked, both written, "Copied to U17 Plan W3, U20 Plan W8"', (await ev('window.__confirms.length')) === 2 && /^Replace U17 Plan week 3 \(/.test(await ev('window.__confirms[0]')) && eq((await wkWrites()).map(w => w.path), [MC('T3', 2), MC('T2', 7)]) && /^Copied to U17 Plan W3, U20 Plan W8$/.test(await toastTxt()), await toastTxt());
  await ev("window.__docs['" + MC('T3', 2) + "'].plan.Sun = [{id:'keep',type:'recovery',label:'Keep me',duration:20,rpe:2,recommended:false}]; window.__writes.length = 0; window.__confirms.length = 0; window.__confirmAnswer = false; true");
  await mOpen(); await mTick(['U17 Plan']); await click('#cw-go'); await waitFor("/Skipped/.test((document.getElementById('cw-toast')||{}).textContent)"); await sleep(200);
  ok('mobile, cancel: nothing written, the existing week is kept', (await wkWrites()).length === 0 && (await docAt(MC('T3', 2))).plan.Sun[0].id === 'keep' && /Skipped: U17 Plan \(not replaced\)/.test(await toastTxt()), await toastTxt());
  await ev("window.__confirmAnswer = true; window.__confirms.length = 0; true");
  await mOpen(); await mTick(['Old Plan']); await click('#cw-go'); await waitFor("/Skipped/.test((document.getElementById('cw-toast')||{}).textContent)"); await sleep(200);
  ok('mobile, outside the target season: skipped with a message, nothing written', (await wkWrites()).length === 0 && /Skipped: Old Plan \(week is outside its season\)/.test(await toastTxt()), await toastTxt());
  // mobile, a RECOMMENDED week: go to a week with no microcycle (the next one after the saved one is unsaved in the fixture)
  await ev("window.__writes.length = 0; window.__confirms.length = 0; true");
  await click('#wn-next'); await sleep(500);
  const mw = await ev("getWeekIdxForDate(getWeekDates()[0])"); const shownDays = await ev("JSON.stringify(Object.keys(sessions).filter(function(d){return d>='" + wk(CUR + 1, 0) + "'&&d<='" + wk(CUR + 1, 6) + "'}).sort().map(function(d){return sessions[d].map(function(s){return [s.type,s.name,s.dur,s.rpe].join('/')}).join('|')}))").then(JSON.parse);
  await mOpen(); await mTick(['U17 Plan']); await click('#cw-go'); await waitFor("/Copied/.test((document.getElementById('cw-toast')||{}).textContent)"); await sleep(200);
  const dm = await docAt(MC('T3', 3)); const savedDays = dm ? Object.keys(dm.plan).filter(k => dm.plan[k].some(x => x.type !== 'rest')).map(k => dm.plan[k].filter(x => x.type !== 'rest').map(x => [x.type, x.label, x.duration, x.rpe].join('/')).join('|')) : null;
  ok('mobile, a recommended (unsaved) week copies the sessions as shown on screen', mw === CUR + 1 && dm && savedDays.length === shownDays.length && savedDays.every(x => shownDays.includes(x)) && /^Copied to U17 Plan W4$/.test(await toastTxt()), JSON.stringify([mw, savedDays, shownDays]));
  ok('mobile: the individual days and the source week were never written', (await writes()).every(w => !/athleteAdjustments|T1\//.test(w.path)));
  await openMob('ar', 'training'); await waitFor("!!document.getElementById('wn-more')");
  ok('mobile (Arabic): the sheet, the replace question and the toast are translated', await (async () => { await ev("window.__confirms.length = 0; window.__confirmAnswer = true; true"); await mOpen(); const ttl = await ev("document.getElementById('sheet-title').textContent"); await mTick(['U17 Plan']); await click('#cw-go'); await waitFor("/[\\u0600-\\u06FF]/.test((document.getElementById('cw-toast')||{}).textContent)"); const t = await toastTxt(); return ttl === 'نسخ الأسبوع إلى…' && /^تم النسخ إلى U17 Plan W/.test(t); })(), await toastTxt());
  for (const r of ['assistantCoach', 'hpd']) {
    role = r; await openMob('en', 'training'); await sleep(500);
    ok('mobile (' + r + '): no "⋯" button, and the function refuses', (await count('#wn-more')) === 0 && (await ev("copyWeekAllowed()")) === false);
  }
  ok('no uncaught page errors (mobile)', errors.length === 0, errors[0]);
  console.log(results.filter(Boolean).length + '/' + results.length + ' passed');
  chrome.kill(); process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error('crashed', e); process.exit(1); });
