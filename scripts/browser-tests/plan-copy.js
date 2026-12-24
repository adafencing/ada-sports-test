// Real Chrome (CDP): COPY PLAN FOR NEW SEASON (assets/plan-copy.js) in ADA's template menu and the Hub's Category plans, plus the Individual plan / PDF showing an athlete's own copy
// of a team competition. (Harness copied from athlete-mode.js.) was: ADA fencing ATHLETE MODE - the Season grid / Weekly Plan of one athlete (right Season dropdown). Team base + athleteAdjustments = the athlete's season;
// every edit writes athleteAdjustments only, never the team season doc or microcycles. Same fake Firestore as adjustments.js.
// Run with the repo served on :5500 (see home.js header). Head coach uid == orgId (u1), as in production (the rules compare them).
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
  window.db = { runTransaction: function (fn) { var staged = [];
      return Promise.resolve(fn({ get: function (r) { return r.get(); }, update: function (r, d) { staged.push(['update', r, d]); }, set: function (r, d) { staged.push(['set', r, d]); } })).then(function () {
        return staged.reduce(function (pr, x) { return pr.then(function () { return x[0] === 'update' ? x[1].update(x[2]) : x[1].set(x[2]); }); }, Promise.resolve()); }); },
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

  const DESK = '/fencing/coach-desktop.html', HUBP = '/fencing-hub/periodization/', IND = '/fencing-hub/periodization/individual/';
  const T1 = 'seasonTemplates/u1/templates/T1';
  const newTpl = () => ev("JSON.stringify(Object.keys(window.__docs).filter(function(k){return /^seasonTemplates\\/u1\\/templates\\/[^/]+$/.test(k)&&k.split('/').pop()!=='T1'&&k.split('/').pop()!=='T2'&&k.split('/').pop()!=='T3'}))").then(JSON.parse);
  const fillDialog = async (name, start, off) => {
    await ev("document.getElementById('pc-source').value='T1'; document.getElementById('pc-source').dispatchEvent(new Event('change',{bubbles:true})); true"); await sleep(300);
    await setField('#pc-name', name); await setField('#pc-start', start);
    for (const k of (off || [])) await ev("document.getElementById('pc-p-" + k + "').checked=false; true");
  };
    const oldSun = D[T1].startDate;     // a Sunday (fixture weeks start on Sunday)
  function addD(iso, n) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  const newStartThu = addD(oldSun, 364 + 4);   // a THURSDAY 52 weeks + 4 days later -> snaps back to Sunday oldSun + 364

  // ===================== ADA desktop: template menu =====================
  role = 'coach'; await setW(1400, 1000);
  ok('ADA desktop loads', await open(DESK, 'en', "typeof PlanCopy !== 'undefined' && typeof openCopyForNewSeason === 'function' && document.querySelectorAll('#full-season-grid .s-week-block').length === 52"));
  await sleep(1200); await ev("openTemplatesModal(); true"); await waitFor("document.querySelectorAll('#template-list .comp-list-item').length >= 1");
  ok('template menu: a "Copy plan for new season" button next to "+ New Template"', /Copy plan for new season/.test(await txt('#tpl-copy-newseason')));
  await ev("window.__batches = 0; window.__writes.length = 0; true");
  await click('#tpl-copy-newseason'); await waitFor("!!document.getElementById('plancopy-overlay')"); await sleep(400);
  ok('dialog: source plan select (the open plan preselected), name, start date (prefilled one season later, a Sunday), the five parts all ticked', (await ev("document.getElementById('pc-source').value")) === 'T1' && (await ev("document.getElementById('pc-start').value")) === addD(oldSun, 364) && (await count('#plancopy-overlay input[type=checkbox]:checked')) === 5, await ev("document.getElementById('pc-start').value"));
  await fillDialog('Senior 27-28', newStartThu);
  ok('dialog: a Thursday start shows "The plan starts on Sunday <the Sunday before>" and the shift in days', (await txt('#pc-snap')) === 'The plan starts on Sunday ' + addD(oldSun, 364) && /move by 364 days/.test(await txt('#pc-shift')), await txt('#pc-snap') + ' | ' + await txt('#pc-shift'));
  await click('#pc-go'); await waitFor("!!document.getElementById('pc-done')"); await sleep(300);
  let nt = await newTpl(); const NID = nt[0] ? nt[0].split('/').pop() : null; const N = nt[0] ? await docAt(nt[0]) : {};
  ok('ONE new plan written; no other plan, no athlete or user document touched; the source plan is unchanged', nt.length === 1 && (await writes()).every(w => w.path.indexOf('seasonTemplates/u1/templates/' + NID) === 0) && eq(await docAt(T1), D[T1]) , JSON.stringify((await writes()).map(w => w.path)));
  ok('one batch: the template + the saved week (week_2) = 2 writes; every write is a set', (await ev('window.__batches')) === 1 && (await writes()).length === 2 && (await writes()).every(w => w.op === 'set'), JSON.stringify((await writes()).map(w => w.op + ' ' + w.path)));
  ok('the copy is unassigned: isDefault false, no team field; named; starts on the snapped Sunday and ends 52 weeks later', N.name === 'Senior 27-28' && N.isDefault === false && !('team' in N) && N.startDate === addD(oldSun, 364) && N.endDate === addD(oldSun, 364 + 364), JSON.stringify(N).slice(0, 300));
  const c1n = (N.competitions || []).filter(c => c.title === 'Alpha Open')[0] || {};
  ok('competitions shifted by 364 days (same plan week and weekday), flagged check date, fresh id, target / result not copied; priority kept', c1n.startDate === addD(wk(3, 1), 364) && c1n.endDate === addD(wk(3, 2), 364) && c1n.checkDate === true && c1n.id && c1n.id !== 'c1' && !('target' in c1n) && !('result' in c1n) && c1n.priority === 'A' && (N.competitions || []).length === 2, JSON.stringify(c1n));
  ok('camp shifted and flagged with a fresh id; phases (52) and the mesocycle block copied as they are; weekEvents rebuilt (week 3 = competition + camp "both")', (N.camps || []).length === 1 && N.camps[0].startDate === addD(wk(3, 3), 364) && N.camps[0].checkDate === true && N.camps[0].id !== 'k1' && eq(N.weekPhases, D[T1].weekPhases) && eq(N.mesocycles, D[T1].mesocycles) && N.weekEvents && N.weekEvents[3] && N.weekEvents[3].type === 'both' && N.weekEvents[3].competitionId === c1n.id && N.weekEvents[3].campId === N.camps[0].id, JSON.stringify(N.weekEvents));
  const m2 = await docAt('seasonTemplates/u1/templates/' + NID + '/microcycles/week_2');
  ok('weekly sessions: week_2 copied by index with the same sessions and fresh session ids', m2 && m2.weekIdx === 2 && m2.plan.Sun[0].label === 'AM Speed' && m2.plan.Sun[0].id !== 's1' && m2.plan.Mon[0].type === 'strength' && m2.plan.Tue[0].type === 'technical', JSON.stringify(m2).slice(0, 200));
  ok('summary shown: what was copied, flagged items, "not assigned" hint; nothing dropped', /Created "Senior 27-28"/.test(await txt('#pc-done')) && /Competitions: 2/.test(await txt('#pc-result')) && /Camps: 1/.test(await txt('#pc-result')) && /check date/.test(await txt('#pc-result')) && /Weekly sessions: 3 in 1 weeks/.test(await txt('#pc-result')), await txt('#pc-result'));
  ok('every user doc still has its original templateId (the copy is not assigned to anyone)', ['a1', 'a2', 'a3'].every(u => true) && (await ev("JSON.stringify(Object.keys(window.__docs).filter(function(k){return /^users\\//.test(k)&&window.__docs[k].templateId===" + JSON.stringify(NID) + "}))")) === '[]');
  await click('#pc-cancel'); await sleep(200);
  ok('the template menu lists the copy afterwards (no reload needed)', (await ev("Array.from(document.querySelectorAll('#template-list input')).map(function(i){return i.value}).join('|')")).indexOf('Senior 27-28') > -1);
  // the copy opens in ADA
  await ev("closeTemplatesModalForce(); switchSeasonTarget(" + JSON.stringify(NID) + "); true"); await waitFor("currentSeasonTarget && currentSeasonTarget.templateId === " + JSON.stringify(NID) + " && competitions.length === 2"); await sleep(1500);
  ok('the copy opens in ADA: season start = the snapped Sunday, 52-week grid, both competitions and the camp, phases as the source; "check date" shown on the shifted competition', (await ev("toISO(seasonStartDate)")) === addD(oldSun, 364) && (await count('#full-season-grid .s-week-block')) === 52 && (await ev("competitions.length")) === 2 && (await ev("camps.length")) === 1 && (await ev("JSON.stringify(weekPhases)")) === JSON.stringify(D[T1].weekPhases));
  await ev("openCompetitionsModal(); true"); await sleep(300);
  ok('ADA competitions list: shifted competitions carry a "check date" chip; editing a date clears it (and saves)', (await count('#comp-list .check-date-chip')) === 2 && await (async () => { await ev("window.__writes.length = 0; editCompField(" + JSON.stringify(c1n.id) + ", 'startDate', " + JSON.stringify(addD(wk(3, 1), 364 + 1)) + "); true"); await sleep(1300); const cur = await docAt('seasonTemplates/u1/templates/' + NID); return !(cur.competitions.filter(c => c.id === c1n.id)[0] || {}).checkDate && cur.competitions.filter(c => c.checkDate).length === 1; })());
  await ev("closeCompetitionsModalForce(); true");
  ok('no uncaught page errors (ADA desktop copy)', errors.length === 0, errors[0]);

  // ---- parts switched off + dropped items: a second copy from the same source, no sessions / mesocycles / camps; start 3 weeks EARLIER (Sunday): nothing falls off, plan weeks kept
  await ev("openTemplatesModal(); true"); await sleep(400); await click('#tpl-copy-newseason'); await waitFor("!!document.getElementById('plancopy-overlay')"); await sleep(300);
  await ev("window.__batches = 0; window.__writes.length = 0; true");
  await fillDialog('Light copy', addD(oldSun, 364 - 21), ['sessions', 'mesocycles', 'camps']);
  await click('#pc-go'); await waitFor("!!document.getElementById('pc-done')"); await sleep(300);
  nt = (await newTpl()).filter(k => k.split('/').pop() !== NID); const L = nt[0] ? await docAt(nt[0]) : {};
  ok('parts off: only the template doc is written (no microcycles), no mesocycles, no camps, weekEvents hold the competition only; competitions shifted by 343 days', (await ev('window.__batches')) === 1 && (await writes()).length === 1 && !('mesocycles' in L) && L.camps.length === 0 && L.competitions.length === 2 && L.competitions.filter(c => c.title === 'Alpha Open')[0].startDate === addD(wk(3, 1), 343) && Object.values(L.weekEvents).every(e => e.type === 'match'), JSON.stringify(L).slice(0, 200));
  await click('#pc-cancel'); await sleep(200);

  // ===================== Hub: Category plans =====================
  ok('hub Category plans loads; the button is there for the head coach', await open(HUBP, 'en', "document.querySelectorAll('.pl-card').length === 4 && !!document.getElementById('pl-copy-newseason')"));
  ok('the Category plans button "Copy plan for new season" is visible', (await ev("document.getElementById('pl-copy-newseason').style.display")) !== 'none' && /Copy plan for new season/.test(await txt('#pl-copy-newseason')));
  await ev("window.__batches = 0; window.__writes.length = 0; true");
  const before = (await newTpl()).length;
  await click('#pl-copy-newseason'); await waitFor("!!document.getElementById('plancopy-overlay')"); await sleep(400);
  ok('hub dialog: the Senior plan is preselected as the source; the same fields', (await ev("document.getElementById('pc-source').value")) === 'T1' && (await count('#plancopy-overlay input[type=checkbox]:checked')) === 5);
  await fillDialog('Senior 28-29 (hub)', newStartThu);
  await click('#pc-go'); await waitFor("!!document.getElementById('pc-done')"); await sleep(500);
  nt = await newTpl(); const HN = nt[0];
  const HNdoc = HN ? await docAt(HN) : {};
  const hubC = (await newTpl()).length;
  ok('hub: the same result as ADA - one batch, the new plan unassigned (isDefault false, no team), competitions shifted by the same 364 days and flagged, week_2 copied', hubC === before + 1 && (await ev('window.__batches')) === 1 && HNdoc.isDefault === false && !('team' in HNdoc) && HNdoc.startDate === addD(oldSun, 364) && (HNdoc.competitions || []).filter(c => c.title === 'Alpha Open')[0].startDate === addD(wk(3, 1), 364) && (HNdoc.competitions || []).every(c => c.checkDate === true) && !!(await docAt(HN + '/microcycles/week_2')), JSON.stringify((await writes()).map(w => w.path)));
  ok('hub: no athlete / user / adjustment document was written', (await writes()).every(w => /^seasonTemplates\/u1\/templates\//.test(w.path)));
  await click('#pc-cancel'); await sleep(900);
  ok('hub: the new plan appears in the plan dropdown of the cards (ready to be assigned) and the card for Senior still shows its own plan', (await ev("Array.from(document.querySelectorAll('.pl-card select.pl-in option')).some(function(o){return /Senior 28-29 \\(hub\\)/.test(o.textContent)})")) && /Senior Plan/.test(await txt('.pl-card:first-child .pl-cur')), await txt('.pl-card:first-child .pl-cur'));
  ok('hub (Arabic): the button and the dialog are translated', await (async () => { await open(HUBP, 'ar', "document.querySelectorAll('.pl-card').length === 4"); await click('#pl-copy-newseason'); await waitFor("!!document.getElementById('plancopy-overlay')"); const t1 = await txt('#plancopy-overlay'); return /نسخ الخطة لموسم جديد/.test(t1) && /الخطة المصدر/.test(t1); })());
  ok('no uncaught page errors (hub copy)', errors.length === 0, errors[0]);

  // ===================== Hub Individual plan + PDF: an athlete's OWN copy of a team competition =====================
  role = 'coach';
  ok('hub Individual plan loads for Ali', await open('/fencing-hub/periodization/individual/?uid=a1', 'en', "!!document.getElementById('ip-comps') && document.querySelectorAll('#ip-comps tbody tr').length >= 3"));
  await sleep(300);
  ok('hub Individual plan: the copy is listed as "Individual (was Alpha Open)" (not "Own"); the skipped team competition is still there to restore', (await txt('#ip-comps tr[data-key=iCopy1] .ip-owntag')) === 'Individual (was Alpha Open)' && (await txt('#ip-comps tr[data-key=iCopy1] .nm')).indexOf('Alpha Masters') === 0 && (await ev("document.querySelector('#ip-comps tr[data-key=c1]').dataset.skipped")) === '1' && /^Own$/.test(await txt('#ip-comps tr[data-key=ind1] .ip-owntag')));
  ok('hub Individual plan: an edit that removes a competition from the team plan prunes orphans on save (a label for a deleted team competition disappears when the athlete document is next written)', await (async () => {
    await ev("window.__docs['athleteAdjustments/u1/athletes/a1'].competitionPriority.GONE = 'B'; window.__docs['athleteAdjustments/u1/athletes/a1'].skipCompetitionIds.push('GONE'); true");
    await ev("window.__writes.length = 0; true"); await ev("(function(){var s=document.querySelector('#ip-comps tr[data-key=c2] select.ip-prio'); s.value='C'; s.dispatchEvent(new Event('change',{bubbles:true}))})(); true"); await sleep(1200);
    const d = await docAt('athleteAdjustments/u1/athletes/a1'); return d && !('GONE' in (d.competitionPriority || {})) && !(d.skipCompetitionIds || []).includes('GONE') && (d.skipCompetitionIds || []).includes('c1') && (d.addCompetitions || []).some(c => c.id === 'iCopy1' && c.fromTeamId === 'c1' && c.fromTeamName === 'Alpha Open') && d.competitionPriority.c2 === 'C'; })());
  ok('no uncaught page errors (hub individual)', errors.length === 0, errors[0]);
  console.log(results.filter(Boolean).length + '/' + results.length + ' passed');
  chrome.kill(); process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error('crashed', e); process.exit(1); });
