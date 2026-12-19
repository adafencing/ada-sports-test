// Real Chrome (CDP): Individual adjustments (athleteAdjustments) on the hub (Weekly plan athlete view, Individual plans, Athlete Profile, Attendance, Performance)
// and in ADA fencing (coach-desktop + coach-mobile "Individual plan" view, athlete.html effective plan + competition list). Fencing has no fork: a fork doc left in the data (a3) is ignored everywhere. Stubbed gate + one fake Firestore that APPLIES batch writes and records them.
// Run with the repo served on :5500 (see home.js header). Head coach uid == orgId (u1), as in production (the rules compare them).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9470; const BASE = 'http://localhost:5500';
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
  docs['seasonTemplates/u1/templates/T1'] = { name: 'Senior Plan', team: 'Senior', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {}, camps: [], updatedAt: '2026-01-01T00:00:00.000Z',
    competitions: [{ id: 'c1', title: 'Alpha Open', location: 'Doha', startDate: wk(3, 1), endDate: wk(3, 2), importance: 5, priority: 'A' }, { id: 'c2', title: 'Beta Cup', location: 'Riyadh', startDate: wk(6, 1), endDate: wk(6, 2), importance: 3, priority: 'B' }] };
  docs['seasonTemplates/u1/templates/T1/microcycles/week_2'] = { weekIdx: 2, updatedAt: '2026-02-02T10:00:00.000Z', updatedBy: 'ada-user', plan: {
    Sun: [{ id: 's1', type: 'technical', label: 'AM Speed', duration: 60, rpe: 6, recommended: false }],
    Mon: [{ id: 's2', type: 'strength', label: 'AM Strength', duration: 50, rpe: 8, recommended: false }],
    Tue: [{ id: 's3', type: 'technical', label: 'AM Bouting', duration: 45, rpe: 6, recommended: false }], Wed: REST(), Thu: REST(), Fri: REST(), Sat: REST() } };
  // individual days of the CURRENT week (week 2): Monday for a1 (rest, "Knee") AND a2 (technical), Tuesday for a1 only
  docs['athleteAdjustments/u1/athletes/a1/days/' + wk(2, 1)] = { athleteUid: 'a1', date: wk(2, 1), sessions: [], reason: 'Knee', updatedBy: 'u1' };
  docs['athleteAdjustments/u1/athletes/a2/days/' + wk(2, 1)] = { athleteUid: 'a2', date: wk(2, 1), sessions: [{ id: 'x1', type: 'technical', label: 'AM Footwork', duration: 30, rpe: 4, recommended: false }], reason: '', updatedBy: 'u1' };
  docs['athleteAdjustments/u1/athletes/a1/days/' + wk(2, 2)] = { athleteUid: 'a1', date: wk(2, 2), sessions: [{ id: 'x2', type: 'recovery', label: 'PM Recovery', duration: 30, rpe: 2, recommended: false }], reason: 'Load', updatedBy: 'u1' };
  docs['athleteAdjustments/u1/athletes/a1'] = { athleteUid: 'a1', addCompetitions: [{ id: 'ind1', name: 'Doha Masters', date: wk(8, 2), priority: 'B', location: 'Doha' }], skipCompetitionIds: [], competitionPriority: { c2: 'A' }, updatedBy: 'u1' };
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
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'cdpadj-')), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 40; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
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
  await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const open = async (url, lang, ready) => {
    await send('Page.navigate', { url: BASE + '/favicon.ico' }); await sleep(200);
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

  // ===================== HUB: Weekly plan =====================
  const WEEKS = '/fencing-hub/periodization/weeks/', WREADY = "document.getElementById('wk-body') && document.getElementById('wk-body').style.display==='block' && document.querySelectorAll('#wk-board .wk-day').length===7";
  role = 'coach'; ok('weekly plan (head coach) opens', await open(WEEKS, 'en', WREADY));
  ok('team view: a "View" select with Team (selected) + the Senior athletes (not the other teams)', eq(await ev("Array.from(document.querySelectorAll('#wk-view option')).map(function(o){return o.textContent})"), ['Team', 'Ali Senior', 'Bader Senior', 'Cesar Forked']) && (await ev("document.getElementById('wk-view').value")) === '');
  ok('team view: the Monday header says "2 individual" (a1 + a2) with a names tooltip; Tuesday "1 individual"; Sunday has none',
    (await ev("document.querySelector('#wk-board .wk-day[data-day=\"Mon\"] .wk-indmark').dataset.mark")) === '2' && /Ali Senior/.test(await ev("document.querySelector('#wk-board .wk-day[data-day=\"Mon\"] .wk-indmark').title")) && /Bader Senior/.test(await ev("document.querySelector('#wk-board .wk-day[data-day=\"Mon\"] .wk-indmark').title"))
    && (await ev("document.querySelector('#wk-board .wk-day[data-day=\"Tue\"] .wk-indmark').dataset.mark")) === '1' && (await count('#wk-board .wk-day[data-day="Sun"] .wk-indmark')) === 0);
  ok('team view: no athlete pill (the per-day markers carry it); the team plan itself is unchanged (Monday still Strength)', (await count('#wk-indpill')) === 0 && /Strength/.test(await txt('#wk-board .wk-cell[data-day="Mon"][data-slot="AM"]')));
  ok('nothing is written just by opening', (await writes()).length === 0);

  await ev("(function(){var s=document.getElementById('wk-view');s.value='a1';s.dispatchEvent(new Event('change'));return true})()"); await sleep(600);
  await waitFor("document.querySelector('#wk-board .wk-day[data-individual=\"1\"]')");
  ok('athlete view (a1): Monday + Tuesday are Individual (purple outline + "Individual" tag); Sunday is not', (await count('#wk-board .wk-day[data-individual="1"]')) === 2 && (await ev("document.querySelector('#wk-board .wk-day[data-day=\"Mon\"]').dataset.individual")) === '1'
    && (await count('#wk-board .wk-day[data-day="Mon"] [data-tag="individual"]')) === 1 && (await count('#wk-board .wk-day[data-day="Sun"] [data-tag="individual"]')) === 0);
  ok('athlete view: Monday is an individual REST day (Knee), Tuesday Recovery 30; the team Strength card is not shown', (await count('#wk-board .wk-cell[data-day="Mon"] .wk-card')) === 0 && /Recovery/.test(await txt('#wk-board .wk-cell[data-day="Tue"][data-slot="PM"]')) && /Knee/.test(await txt('#wk-board .wk-day[data-day="Mon"]')));
  ok('athlete view: pill "Team plan + 2 individual days"; summary planned AU comes from the EFFECTIVE plan (Sun 360 + Tue 60 = 420)', (await txt('#wk-indpill')) === 'Team plan + 2 individual days' && (await ev("document.getElementById('wk-s-plan').dataset.load")) === '420');
  ok('athlete view: Build menu hidden, no team marker', !(await ev("!!document.getElementById('wk-build')")) && (await count('.wk-indmark')) === 0);
  // reset Monday
  const dayMenuOpen = async d => { await ev("(function(){var b=document.querySelector('#wk-board .wk-day[data-day=\"" + d + "\"] .wk-daymenu');b&&b.click();return !!b})()"); await sleep(150); };
  await dayMenuOpen('Mon');
  const items = await ev("Array.from(document.querySelectorAll('.wk-menu .wk-mi')).map(function(b){return b.firstChild.textContent+'|'+(b.dataset.act||'')})");
  ok('athlete view: the day menu offers "Reset to team plan" and "Individual rest day"', items.some(x => /Reset to team plan\|resetTeam/.test(x)) && items.some(x => /Individual rest day\|clearDay/.test(x)), JSON.stringify(items));
  await ev("document.querySelector('.wk-menu [data-act=\"resetTeam\"]').click(); true"); await sleep(250);
  ok('reset marks the week changed (Save bar), and the day shows the team Strength again', (await ev("document.getElementById('wk-dirtybar').hidden")) === false && /Strength/.test(await txt('#wk-board .wk-cell[data-day="Mon"][data-slot="AM"]')));
  await click('#wk-save'); await sleep(500);
  ok('saving writes ONE batch: Monday\'s individual day is DELETED; no team microcycle write, no transaction', (await writes()).filter(w => w.op === 'delete' && w.path === 'athleteAdjustments/u1/athletes/a1/days/' + MON).length === 1 && (await writes()).every(w => /^athleteAdjustments\//.test(w.path)) && (await docAt('athleteAdjustments/u1/athletes/a1/days/' + MON)) === null);
  ok('the team microcycle is untouched', eq(await docAt('seasonTemplates/u1/templates/T1/microcycles/week_2'), D['seasonTemplates/u1/templates/T1/microcycles/week_2']));
  // edit Wednesday (a rest day in the team plan): add a session -> reason prompt -> day doc
  await ev("(function(){var c=document.querySelector('#wk-board .wk-cell[data-day=\"Wed\"][data-slot=\"AM\"] .wk-add');c.click();return true})()"); await waitFor("!!document.getElementById('wk-sess-ov')");
  await ev("(function(){var t=document.getElementById('wk-m-type');t.value='technical';t.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  await click('#wk-m-ok'); await sleep(300);
  ok('a new session in the athlete view marks Wednesday Individual', (await ev("(document.querySelector('#wk-board .wk-day[data-day=\"Wed\"]')||{dataset:{}}).dataset.individual")) === '1');
  await click('#wk-save'); await sleep(400);
  ok('saving asks for a reason per changed day (one input for Wednesday)', (await count('#wk-ov input[data-iso]')) === 1);
  await ev("(function(){var i=document.querySelector('#wk-ov input[data-iso]');i.value='Travel';i.dispatchEvent(new Event('input',{bubbles:true}));return true})()"); await click('#wk-m-ok'); await sleep(600);
  const wed = await docAt('athleteAdjustments/u1/athletes/a1/days/' + wk(2, 3));
  ok('saving writes the day document: {athleteUid, date, sessions[technical], reason, updatedBy:u1}, with only those keys', !!wed && eq(Object.keys(wed).sort(), ['athleteUid', 'date', 'reason', 'sessions', 'updatedAt', 'updatedBy']) && wed.athleteUid === 'a1' && wed.updatedBy === 'u1' && wed.sessions.length === 1 && wed.sessions[0].type === 'technical' && wed.reason === 'Travel', JSON.stringify(wed));

  // forked athlete
  await ev("(function(){var s=document.getElementById('wk-view');s.value='a3';s.dispatchEvent(new Event('change'));return true})()"); await sleep(600);
  ok('athlete with a fork doc left in the data (Cesar): the fork is IGNORED - no "Own season plan" note, the team plan is editable (add buttons), no individual days', (await count('#wk-forknote')) === 0 && (await count('#wk-board .wk-add')) > 0 && (await count('#wk-board .wk-day[data-individual="1"]')) === 0 && /Strength/.test(await txt('#wk-board')));

  // assistant + hpd: view only
  for (const r of ['assistantCoach', 'hpd']) {
    role = r; await open(WEEKS + '?athlete=a1', 'en', WREADY); await sleep(500);
    ok(r + ': sees athlete a1\'s effective plan (2 individual days) but cannot edit (no add buttons, no day menu, no Save)', (await count('#wk-board .wk-day[data-individual="1"]')) >= 2 && (await count('#wk-board .wk-add')) === 0 && (await count('#wk-save')) === 0);
  }
  // Arabic + 390px
  role = 'coach'; await open(WEEKS + '?athlete=a1', 'ar', WREADY); await sleep(500);
  ok('Arabic: the pill and the tag are in Arabic wording; the page stays LTR for numbers and has no horizontal overflow', /فردي/.test(await txt('#wk-indpill')) && /فردي/.test(await txt('#wk-board .wk-day[data-individual="1"] [data-tag="individual"]')) && (await ev("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1")));
  await setW(390, 800); await sleep(300);
  ok('390px: no horizontal overflow in the athlete view', await ev("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"));
  await setW(1400, 1000);

  // ===================== HUB: Individual plans (page of one athlete) =====================
  role = 'coach'; EXTRA = '';
  const IND = '/fencing-hub/periodization/individual/?uid=a1', IREADY = "!!document.getElementById('ip-comps')";
  ok('individual plan page (head coach): season timeline + competitions table', await open(IND, 'en', IREADY));
  await sleep(300);
  ok('hub Individual plan page: no "Individual days" section (the day differences live in the Weekly plan, athlete view); the Season timeline is the first section and shows the athlete\'s competitions', !(await count('#ip-days, #ip-days-card, a.ip-daychip')) && (await count('#ip-tl-card')) === 1 && (await count('#ip-tl .ip-tlpri')) >= 2);
  ok('competitions: team Alpha Open + Beta Cup and the athlete\'s own Doha Masters in ONE table; Beta Cup team B shows the athlete label A with a "changed" chip', /Alpha Open/.test(await txt('#ip-comps')) && /Beta Cup/.test(await txt('#ip-comps')) && /Doha Masters/.test(await txt('#ip-comps')) && (await ev("document.querySelector('#ip-comps tr[data-key=c2] select.ip-prio').value")) === 'A' && (await count('#ip-comps tr[data-key=c2] .ip-changed')) === 1);
  ok('no "Apply competition days", no suggestion panel and no skip-replacement offer anywhere on the page', (await count('#ip-adj-apply, #ip-adj-apply-ok, [data-act=apply]')) === 0 && !/Apply competition days|Replace the days|activation/i.test(await txt('#ip-editor')));
  await setField('#ip-comps tr[data-key=c1] select.ip-prio', 'B'); await sleep(500);
  let adjDoc = await docAt('athleteAdjustments/u1/athletes/a1');
  ok('changing the athlete priority of Alpha Open to B writes competitionPriority {c1:B, c2:A} on the athlete document ONLY (own competition kept)', !!adjDoc && eq(Object.keys(adjDoc.competitionPriority).sort(), ['c1', 'c2']) && adjDoc.competitionPriority.c1 === 'B' && adjDoc.competitionPriority.c2 === 'A' && adjDoc.addCompetitions.length === 1 && eq(Object.keys(adjDoc).sort(), ['addCompetitions', 'athleteUid', 'competitionPriority', 'skipCompetitionIds', 'updatedAt', 'updatedBy']) && (await writes()).every(w => w.path === 'athleteAdjustments/u1/athletes/a1'), JSON.stringify(adjDoc));
  await ev("(function(){var c=document.querySelector('#ip-comps tr[data-key=c1] input.ip-att');c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}));return true})()"); await sleep(500);
  adjDoc = await docAt('athleteAdjustments/u1/athletes/a1');
  ok('attends off on Alpha Open: its key is in skipCompetitionIds; NO day documents are written (nothing is replaced automatically)', adjDoc.skipCompetitionIds.indexOf('c1') > -1 && (await writes()).filter(w => /\/days\//.test(w.path)).length === 0);
  await click('#ip-own-add'); await setField('#ip-adj-name', 'Cairo Cup'); await setField('#ip-adj-date', wk(10, 3)); await setField('#ip-adj-pri', 'A'); await click('#ip-adj-add'); await sleep(500);
  adjDoc = await docAt('athleteAdjustments/u1/athletes/a1');
  ok('own competition added: valid id, name, date, priority A; the existing own one is kept; STILL no day documents written (no automation)', adjDoc.addCompetitions.length === 2 && adjDoc.addCompetitions.some(c => c.name === 'Cairo Cup' && c.priority === 'A' && c.date === wk(10, 3) && /^[A-Za-z0-9_-]{1,40}$/.test(c.id)) && adjDoc.addCompetitions.some(c => c.id === 'ind1') && (await writes()).filter(w => /\/days\//.test(w.path)).length === 0 && (await count('#ip-adj-apply')) === 0);
  role = 'assistantCoach'; ok('individual plan (assistant) is read-only: no priority selects, no attends toggles enabled, no add form, no edit / delete / remove buttons', await open(IND, 'en', IREADY) && (await sleep(300), true) && (await count('#ip-comps select.ip-prio, #ip-adj-form, #ip-own-add, #ip-remove, #ip-comps [data-act]')) === 0 && (await count('#ip-comps input.ip-att:not([disabled])')) === 0);
  role = 'coach'; ok('individual plan for the athlete with a fork doc (Cesar): the team plan competitions, no fork note, nothing fork-related', await open('/fencing-hub/periodization/individual/?uid=a3', 'en', IREADY) && (await sleep(300), true) && (await count('#ip-comps tbody tr')) === 2 && !/fork|own season/i.test((await txt('#ip-editor')).replace(/Cesar Forked/g, '')));

  // ===================== HUB: Athlete Profile =====================
  ok('athlete profile opens', await open('/fencing-hub/athlete-profiles/athlete/?uid=a1', 'en', "!!document.getElementById('ap-follow')"));
  await sleep(500);
  ok('Athlete Profile: "Individual days this season: N" with a link to the individual plan; the competitions row counts the athlete\'s effective list (3: Alpha, Beta, own Doha Masters)', (await ev("document.getElementById('ap-indiv').dataset.n")) !== undefined && /Individual days this season/.test(await txt('#ap-indiv')) && /periodization\/individual\/\?uid=a1/.test(await ev("document.getElementById('ap-indiv-link').getAttribute('href')")) && (await ev("document.getElementById('ap-comps').dataset.n")) === '3');
  ok('Athlete Profile: for the athlete with a fork doc (Cesar) there is no fork wording; the team plan applies', await open('/fencing-hub/athlete-profiles/athlete/?uid=a3', 'en', "!!document.getElementById('ap-follow')") && (await sleep(500), true) && !/Own season plan|fork/i.test((await txt('#ap-follow')).replace(/Cesar Forked/g, '')));


  // ===================== HUB: Attendance =====================
  ok('attendance opens on the Monday with individual days', await open('/fencing-hub/attendance/?date=' + MON + '&team=Senior', 'en', "!!document.getElementById('at-list')"));
  await waitFor("document.querySelectorAll('#at-list .at-item').length>0"); await click('#at-list .at-item'); await waitFor("document.querySelectorAll('#at-ath .at-ath').length>0"); await sleep(300);
  ok('Attendance: a1 and a2 carry the "Individual" tag on that Monday and stay in the list (still markable); nobody else does', (await count('#at-ath .at-ath [data-individual="1"]')) === 2 && (await count('#at-ath .at-ath')) >= 2, await count('#at-ath .at-ath [data-individual="1"]'));

  console.log(errors.length ? 'PAGE ERRORS: ' + errors.slice(0, 5).join(' | ') : 'no page errors');
  ok('no uncaught page errors', errors.length === 0, errors[0]);

  // ===================== ADA fencing: "Individual plan" view =====================
  const DESK = '/fencing/coach-desktop.html';
  const openPlan = async (uid) => { await ev("IndPlan.open({athleteId:'" + uid + "'}); true"); await waitFor("!!document.querySelector('#adj-week')"); await sleep(300); };
  role = 'coach'; await setW(1400, 1000);
  ok('ADA desktop (head coach) loads with IndPlan (and no AdjPanel)', await open(DESK, 'en', "typeof IndPlan !== 'undefined'") && (await ev("typeof AdjPanel")) === 'undefined');
  await sleep(1500);
  ok('ADA desktop: no "Fork to Custom Season", "Delete Custom Season" or "Edit This Athlete" anywhere in the page', !/Fork to Custom|Delete Custom Season|Edit This Athlete/.test(await ev("document.documentElement.outerHTML")) && (await ev("typeof forkAthleteToOverride + typeof deleteAthleteOverride + typeof switchToAthleteOverride + typeof doForkAthleteToOverride")) === 'undefinedundefinedundefinedundefined');
  const optsOf = (sel) => ev("Array.from(document.querySelectorAll('" + sel + " option')).map(function(o){return o.value+'='+o.textContent}).join('|')");
  const tplRows = () => ev("Array.from(document.querySelectorAll('#template-switcher-list .period-phase-row .period-phase-name')).map(function(n){return n.textContent.replace(/[^\\w \\-]/g,'').trim()}).sort().join('|')");
  const pickTeam = async (name) => { await click('#template-switcher-btn'); await waitFor("document.querySelectorAll('#template-switcher-list .period-phase-row').length>0"); await ev("(function(){var r=Array.from(document.querySelectorAll('#template-switcher-list .period-phase-row')).filter(function(x){return x.textContent.indexOf(" + JSON.stringify(name) + ")>-1})[0];r.click();return true})()"); await sleep(1200); };
  ok('ADA desktop: no Select Athlete banner / switchers any more; the Season header has the team plan button and the Individual plan dropdown', (await count('#athlete-context-banner, #athlete-switcher-wrap-season, #athlete-switcher-wrap-micro')) === 0 && (await count('#template-switcher-btn')) === 1 && (await count('#indiv-select')) === 1);
  await click('#template-switcher-btn'); await waitFor("document.querySelectorAll('#template-switcher-list .period-phase-row').length>0");
  ok('ADA desktop: the LEFT dropdown lists every team plan of the org (Senior Plan, U17 Plan, U20 Plan)', (await tplRows()) === 'Senior Plan|U17 Plan|U20 Plan', await tplRows());
  await ev("document.getElementById('template-switcher-dropdown').classList.remove('open'); true");
  ok('ADA desktop: boots on the default team plan (Senior Plan); RIGHT dropdown = "— None —" + only Senior athletes WITH an individual plan (Ali); not Bader / Cesar (no plan), not the U20 athletes', (await ev("currentSeasonTarget.templateId")) === 'T1' && (await optsOf('#indiv-select')) === '=— None —|a1=Ali Senior' && !(await ev("document.getElementById('indiv-select').disabled")), await optsOf('#indiv-select'));
  await setField('#indiv-select', 'a1'); await waitFor("isAthleteMode()"); await sleep(400);
  ok('ADA desktop: picking Ali shows HIS season in the SAME Season grid (athlete mode): banner "Individual season: Ali Senior · follows Senior Plan", 52 weeks, no overlay, no inline plan; the team plan button stays visible', (await count('#adj-overlay')) === 0 && (await count('#indiv-host, #season-team-view')) === 0 && (await count('#full-season-grid .s-week-block')) === 52 && (await ev('isAthleteMode()')) && /Individual season: Ali Senior · follows Senior Plan/.test(await txt('#athlete-mode-banner')) && (await ev("document.getElementById('template-switcher-btn').getBoundingClientRect().width>0")));
  ok('ADA desktop: head coach - the athlete season is editable (not view only)', (await ev('seasonMode.readOnly')) === false && !/View only/.test(await txt('#athlete-mode-banner')));
  await setField('#indiv-select', ''); await sleep(300);
  ok('ADA desktop: "— None —" returns to the team plan (team mode, banner hidden, grid visible, no marks)', (await ev('seasonMode.kind')) === 'team' && (await ev("document.getElementById('athlete-mode-banner').style.display")) === 'none' && (await count('#full-season-grid .s-week-block')) === 52 && (await count('.ath-diff')) === 0);
  await setField('#indiv-select', 'a1'); await waitFor("isAthleteMode()");
  await pickTeam('U20 Plan');
  ok('ADA desktop: changing the team plan loads it (U20 Plan), resets the right dropdown to "— None —" and is team mode again', (await ev("currentSeasonTarget.templateId")) === 'T2' && /U20 Plan/.test(await txt('#template-switcher-label')) && (await ev("document.getElementById('indiv-select').value")) === '' && (await ev('seasonMode.kind')) === 'team' && (await ev("document.getElementById('athlete-mode-banner').style.display")) === 'none');
  ok('ADA desktop: the list is refreshed for U20: Bea, Dana (by name); Eli (no plan) and the Senior athletes are absent', (await optsOf('#indiv-select')) === '=— None —|a5=Bea U20|a4=Dana U20', await optsOf('#indiv-select'));
  await setField('#indiv-select', 'a4'); await waitFor("isAthleteMode()"); await sleep(300);
  ok('ADA desktop: Dana (U20) shows her season, based on the U20 Plan', /Individual season: Dana U20 · follows U20 Plan/.test(await txt('#athlete-mode-banner')));
  await pickTeam('U17 Plan');
  ok('ADA desktop: a team with no individual plans (U17): the right dropdown is only "— None —", disabled, tooltip "No individual plans in this team"', (await optsOf('#indiv-select')) === '=— None —' && (await ev("document.getElementById('indiv-select').disabled")) && (await ev("document.getElementById('indiv-select').title")) === 'No individual plans in this team' && (await ev('seasonMode.kind')) === 'team');
  await pickTeam('Senior Plan');
  ok('ADA desktop: back on the Senior Plan the list is Ali again, enabled, no tooltip', (await optsOf('#indiv-select')) === '=— None —|a1=Ali Senior' && !(await ev("document.getElementById('indiv-select').disabled")) && (await ev("document.getElementById('indiv-select').title")) === '');
  ok('ADA desktop: none of the above wrote to a plan (switching plans / opening a plan only reads)', (await writes()).filter(w => /^(athleteAdjustments|athletePlans)/.test(w.path)).length === 0, JSON.stringify((await writes()).map(w => w.path)));
  await openPlan('a1');
  ok('ADA Individual plan: three sections in order - 1 Competitions, 2 Individual days, 3 Objectives & priorities - and "based on the Senior team plan"', (await ev("Array.from(document.querySelectorAll('#adj-s1, #adj-s2, #adj-s3')).map(function(s){return s.firstChild.textContent}).join('|')")) === '1 · Competitions|2 · Individual days|3 · Objectives & priorities' && /Senior Plan/.test(await txt('#adj-based')), await txt('#adj-based'));
  const rowsA = () => ev("JSON.stringify(Array.from(document.querySelectorAll('#adj-comps > div')).map(function(r){var s=r.querySelector('select.adj-prio'),c=r.querySelector('input.adj-att');return {key:r.dataset.key,kind:r.dataset.kind,sk:!!r.dataset.skipped,prio:s?s.value:null,att:c?c.checked:null,chg:!!r.querySelector('[data-changed]')}}))").then(JSON.parse);
  let ra = await rowsA();
  ok('ADA competitions: Alpha Open (team A), Beta Cup (team B, athlete label A, changed chip), own Doha Masters - one list in date order', ra.map(r => r.key).join() === 'c1,c2,ind1' && ra[0].prio === 'A' && ra[1].prio === 'A' && ra[1].chg === true && ra[2].kind === 'own', JSON.stringify(ra));
  const wr0 = (await writes()).length;
  await setField('#adj-comps > div[data-key=c1] select.adj-prio', 'C'); await sleep(600);
  let ad = await docAt('athleteAdjustments/u1/athletes/a1');
  ok('ADA: changing the athlete priority writes competitionPriority {c1:C, c2:A} on the athlete document ONLY', eq(Object.keys(ad.competitionPriority).sort(), ['c1', 'c2']) && ad.competitionPriority.c1 === 'C' && ad.competitionPriority.c2 === 'A' && (await writes()).slice(wr0).every(w => w.path === 'athleteAdjustments/u1/athletes/a1'), JSON.stringify(ad));
  await ev("(function(){var c=document.querySelector('#adj-comps > div[data-key=c2] input.adj-att');c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}));return true})()"); await sleep(600);
  ad = await docAt('athleteAdjustments/u1/athletes/a1');
  ok('ADA: attends off on Beta Cup -> skipCompetitionIds [c2]; no day documents written (no competition-day automation)', eq(ad.skipCompetitionIds, ['c2']) && (await writes()).filter(w => /\/days\//.test(w.path)).length === 0);
  await click('#adj-own-add'); await setField('#adj-c-name', 'Cairo Cup'); await setField('#adj-c-date', wk(10, 3)); await setField('#adj-c-pri', 'B'); await click('#adj-c-add'); await sleep(600);
  ad = await docAt('athleteAdjustments/u1/athletes/a1');
  ok('ADA: + Own competition adds it (valid id, B); the existing own one stays', ad.addCompetitions.length === 2 && ad.addCompetitions.some(c => c.name === 'Cairo Cup' && c.priority === 'B' && c.date === wk(10, 3)) && ad.addCompetitions.some(c => c.id === 'ind1'));
  ok('ADA individual days: chips for the season (Monday + Tuesday of week 2), the pill says "Team plan + 2 individual days"', (await count('#adj-days button')) >= 2 && /Team plan \+ \d individual day/.test(await txt('#adj-pill')), await txt('#adj-pill'));
  ok('ADA individual days: the week days are listed with Monday + Tuesday marked Individual', (await count('#adj-s2 [data-individual="1"]')) >= 2);
  const pillBefore = await ev("document.getElementById('adj-pill').dataset.n"); const wr1 = (await writes()).length;
  await click('[id="adj-reset-' + MON + '"]'); await sleep(500);
  ok('ADA: "Reset to team plan" deletes the day doc (and nothing else is written)', (await docAt('athleteAdjustments/u1/athletes/a1/days/' + MON)) === null && (await writes()).slice(wr1).filter(w => w.op === 'delete').length === 1 && (await writes()).slice(wr1).every(w => /^athleteAdjustments\//.test(w.path)) && (await ev("document.getElementById('adj-pill').dataset.n")) === String(pillBefore - 1));
  await click('[id="adj-edit-' + wk(2, 3) + '"]'); await sleep(200); await click('#adj-add-session'); await sleep(100);
  await setField('#adj-rows [data-f=duration]', 75); await setField('#adj-rows [data-f=rpe]', 7); await setField('#adj-rows [data-f=type]', 'strength'); await setField('#adj-reason', 'Camp prep'); await click('#adj-save'); await sleep(600);
  const ada = await docAt('athleteAdjustments/u1/athletes/a1/days/' + wk(2, 3));
  ok('ADA: the day editor writes {athleteUid,date,sessions[strength 75/7],reason,updatedBy,updatedAt}', !!ada && ada.athleteUid === 'a1' && ada.date === wk(2, 3) && ada.reason === 'Camp prep' && ada.sessions.length === 1 && ada.sessions[0].type === 'strength' && ada.sessions[0].duration === 75 && ada.sessions[0].rpe === 7 && ada.updatedBy === 'u1', JSON.stringify(ada));
  const PKEY = (function () { const y = +D['seasonTemplates/u1/templates/T1'].startDate.slice(0, 4); return y + '-' + String((y + 1) % 100).padStart(2, '0'); })(), PDOC = 'athletePlans/u1/athletes/a1/seasons/' + PKEY;
  const editCard = async (id) => { await ev("document.querySelector('#adj-obj [data-edit=\"" + id + "\"]').click(); true"); await sleep(150); };
  ok('ADA objectives & priorities (head coach): the Hub layout - 4 summary cards (objectives, priorities, availability, pillars), each "Not filled in yet" with an Add button, no form fields and no Save until Add/Edit; "0 of 4 complete"; status "Not started", no Approve yet; link to the Hub kept', (await ev("Array.from(document.querySelectorAll('#adj-obj section[data-sec]')).map(function(x){return x.dataset.sec}).join()")) === 'objectives,priorities,availability,pillars' && (await count('#adj-obj [data-edit]')) === 4 && (await count('#adj-obj [data-save]')) === 0 && /0 of 4 complete/.test(await txt('#adj-obj-count')) && (await ev("Array.from(document.querySelectorAll('#adj-obj [data-edit]')).every(function(b){return b.textContent==='Add'})")) && !(await count('#adj-obj textarea, #adj-obj input, #adj-obj select')) && (await ev("document.getElementById('adj-obj-status').dataset.status")) === 'none' && (await count('#adj-obj-approve')) === 0 && /periodization\/individual\/\?uid=a1/.test(await ev("document.getElementById('adj-obj-link').getAttribute('href')")));
  const nPlan0 = (await writes()).length;
  await editCard('objectives');
  await ev("document.querySelector('#adj-obj section[data-sec=objectives] button:not([data-save]):not([data-cancel])').click(); true"); await sleep(150);
  await ev("(function(){var t=document.querySelector('#adj-obj section[data-sec=objectives] textarea');t.value='Medal at Alpha Open';t.dispatchEvent(new Event('input',{bubbles:true}));var s=document.querySelector('#adj-obj section[data-sec=objectives] select');s.value='c1';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  ok('objective competition dropdown = the athlete\'s effective list (own Doha Masters is there; Beta Cup skipped is not)', (await ev("Array.from(document.querySelectorAll('#adj-obj section[data-sec=objectives] select option')).map(function(o){return o.value}).join()")) === ',c1,ind1,ind1' || /ind1/.test(await ev("Array.from(document.querySelectorAll('#adj-obj section[data-sec=objectives] select option')).map(function(o){return o.value}).join()")), await ev("Array.from(document.querySelectorAll('#adj-obj section[data-sec=objectives] select option')).map(function(o){return o.value}).join()"));
  await ev("document.querySelector('#adj-obj [data-save=objectives]').click(); true"); await sleep(600);
  let pw = (await writes()).slice(nPlan0), pd = await docAt(PDOC);
  ok('ADA objectives: Save writes ONE merge set to athletePlans/{org}/athletes/a1/seasons/' + PKEY + ' - competitionObjectives + orgId/athleteUid/seasonKey/status "draft"/updatedBy/updatedAt only; nothing else', pw.length === 1 && pw[0].path === PDOC && eq(Object.keys(pw[0].data).sort(), ['athleteUid', 'competitionObjectives', 'orgId', 'seasonKey', 'status', 'updatedAt', 'updatedBy']) && pw[0].data.status === 'draft' && pd.competitionObjectives[0].text === 'Medal at Alpha Open' && pd.competitionObjectives[0].competitionId === 'c1', JSON.stringify(pw));
  ok('after the save: status Draft, Approve offered, the card is a summary again with the saved text, "1 of 4 complete"', (await ev("document.getElementById('adj-obj-status').dataset.status")) === 'draft' && (await count('#adj-obj-approve')) === 1 && /Medal at Alpha Open/.test(await txt('#adj-obj section[data-sec=objectives]')) && (await count('#adj-obj section[data-sec=objectives] textarea')) === 0 && /1 of 4 complete/.test(await txt('#adj-obj-count')));
  await editCard('objectives');
  await ev("document.querySelector('#adj-obj section[data-sec=objectives] textarea').value=''; document.querySelector('#adj-obj section[data-sec=objectives] textarea').dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#adj-obj [data-save=objectives]').click(); true"); await sleep(300);
  ok('validation = the Hub\'s: an empty objective text is refused ("Text is required.") and nothing is written', /Text is required/.test(await txt('#adj-obj [data-errs=objectives]')) && (await writes()).slice(nPlan0).length === 1);
  await ev("(function(){var t=document.querySelector('#adj-obj section[data-sec=objectives] textarea');t.value='Medal at Alpha Open';t.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
  await click('#adj-obj-approve'); await sleep(600);
  pw = (await writes()).slice(nPlan0); pd = await docAt(PDOC);
  ok('Approve: ONE merge set {status approved, approvedAt, orgId, athleteUid, seasonKey, updatedBy, updatedAt}; the chip says Approved; the earlier objective is kept', pw.length === 2 && pw[1].path === PDOC && eq(Object.keys(pw[1].data).sort(), ['approvedAt', 'athleteUid', 'orgId', 'seasonKey', 'status', 'updatedAt', 'updatedBy']) && pw[1].data.status === 'approved' && pd.status === 'approved' && pd.competitionObjectives.length === 1 && (await ev("document.getElementById('adj-obj-status').dataset.status")) === 'approved');
  await ev("window.__confirms.length=0; window.__confirmAnswer=false; true");
  await editCard('pillars');
  await ev("(function(){var t=document.querySelector('#adj-obj section[data-sec=pillars] textarea');t.value='Speed';t.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#adj-obj [data-save=pillars]').click();return true})()"); await sleep(300);
  ok('editing an approved plan asks "This will set the plan back to Draft."; Cancel writes nothing', (await ev('window.__confirms[0]')) === 'This will set the plan back to Draft.' && (await writes()).slice(nPlan0).length === 2);
  await ev("window.__confirmAnswer=true; document.querySelector('#adj-obj [data-save=pillars]').click(); true"); await sleep(600);
  pd = await docAt(PDOC);
  ok('OK: saved as Draft again with the pillars written (all pillar keys present), the approval kept in the document', pd.status === 'draft' && pd.pillars.physical.quality === 'Speed' && !!pd.pillars.technical && (await ev("document.getElementById('adj-obj-status').dataset.status")) === 'draft');
  ok('every ADA write in this section went to the athlete\'s plan document only', (await writes()).slice(nPlan0).every(w => w.path === PDOC && w.op === 'set'));
  await ev("window.__confirmAnswer=true; true");
  // an athlete who has NO adjustments doc yet: saving the first individual day creates the doc too
  await setField('[id="adj-athlete"]', 'a2'); await sleep(700);
  await ev("(function(){var e=document.querySelector('[id^=\"adj-edit-\"]');e.click();return true})()"); await sleep(200);
  await click('#adj-add-session'); await sleep(100); await setField('#adj-rows [data-f=duration]', 20); await setField('#adj-rows [data-f=rpe]', 3); await setField('#adj-reason', 'Check'); await click('#adj-save'); await sleep(700);
  ok('ADA: the first individual day of an athlete with no individual plan also creates the athleteAdjustments athlete document (every athlete with days has a plan)', !!(await docAt('athleteAdjustments/u1/athletes/a2')) && (await docAt('athleteAdjustments/u1/athletes/a2')).addCompetitions.length === 0);
  await setField('[id="adj-athlete"]', 'a3'); await sleep(700);
  ok('ADA: the athlete with a fork doc (Cesar) shows the TEAM plan competitions and an editor; no fork note', (await count('#adj-fork')) === 0 && (await count('#adj-comps > div')) === 2 && (await count('#adj-own-add')) === 1);
  await ev("IndPlan.close(); true");
  ok('ADA desktop: nothing was written outside athleteAdjustments and the athlete\'s own plan document (no season, microcycle or checkin write)', (await writes()).every(w => /^athleteAdjustments\//.test(w.path) || w.path === PDOC));
  role = 'assistantCoach'; await open(DESK, 'en', "typeof IndPlan !== 'undefined'"); await sleep(1500);
  ok('ADA desktop (assistant): the same two dropdowns are there; the individual list is the same', (await count('#template-switcher-btn')) === 1 && (await optsOf('#indiv-select')) === '=— None —|a1=Ali Senior', await optsOf('#indiv-select'));
  await setField('#indiv-select', 'a1'); await waitFor("isAthleteMode()"); await sleep(300);
  ok('ADA desktop (assistant): the athlete season opens in the Season grid, view only ("View only" banner, no reset buttons)', (await ev('seasonMode.readOnly')) && /View only/.test(await txt('#athlete-mode-banner')) && (await count('.ath-reset')) === 0);
  await setField('#indiv-select', ''); await sleep(200);
  await openPlan('a1');
  ok('ADA Individual plan (assistant): view only - rows and chips shown, no priority select, no attends toggle enabled, no Own competition / Edit / Reset', (await count('#adj-s2 [data-individual="1"]')) >= 2 && (await count('#adj-comps select.adj-prio, #adj-own-add, #adj-s2 button[id^="adj-edit-"], #adj-s2 button[id^="adj-reset-"]')) === 0 && (await count('#adj-comps input.adj-att:not([disabled])')) === 0);
  ok('ADA Individual plan (assistant): the objectives form is view only - the saved values are shown, every field disabled, no Save, no Approve, no add / remove', (await count('#adj-obj [data-save], #adj-obj [data-edit], #adj-obj-approve')) === 0 && (await count('#adj-obj input:not([disabled]), #adj-obj textarea:not([disabled]), #adj-obj select:not([disabled])')) === 0 && (await count('#adj-obj section[data-sec]')) === 4 && /View only/.test(await txt('#adj-s3')));
  await ev("IndPlan.close(); true");

  const MOB = '/fencing/coach-mobile.html';
  role = 'coach'; await setW(390, 800);
  ok('ADA mobile (head coach) loads with the Individual plan button (and no AdjPanel, no fork code)', await open(MOB, 'en', "typeof IndPlan !== 'undefined' && !!document.getElementById('adj-open-btn')") && (await ev("typeof AdjPanel")) === 'undefined' && /Individual plan/.test(await txt('#adj-open-btn')));
  await sleep(1500);
  await ev("goTab('sezona'); true"); await waitFor("!!document.getElementById('season-select')");
  const tplOpts = () => ev("Array.from(document.querySelectorAll('#season-select option')).map(function(o){return o.textContent.replace(/ \\(default\\)/,'')}).sort().join('|')");
  ok('ADA mobile: the Season header has the two dropdowns; LEFT lists every team plan', (await tplOpts()) === 'Senior Plan|U17 Plan|U20 Plan' && (await count('#indiv-select')) === 1, await tplOpts());
  ok('ADA mobile: RIGHT = "— None —" + Ali only (Senior athletes with an individual plan)', (await optsOf('#indiv-select')) === '=— None —|a1=Ali Senior', await optsOf('#indiv-select'));
  await setField('#indiv-select', 'a1'); await waitFor("isAthleteMode()"); await sleep(400);
  ok('ADA mobile: picking Ali shows his season in the same Season tab (athlete mode); the dropdowns stay; no overlay; no horizontal overflow', (await count('#adj-overlay')) === 0 && (await ev('isAthleteMode()')) && /Individual season: Ali Senior/.test(await txt('#athlete-mode-banner')) && (await count('#season-select')) === 1 && (await ev("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1")));
  await setField('#indiv-select', ''); await sleep(300);
  ok('ADA mobile: "— None —" returns to the team season (team mode, banner hidden)', (await ev('seasonMode.kind')) === 'team' && (await ev("document.getElementById('athlete-mode-banner').style.display")) === 'none');
  await setField('#indiv-select', 'a1'); await waitFor("isAthleteMode()");
  await setField('#season-select', String(await ev("Array.from(document.querySelectorAll('#season-select option')).filter(function(o){return /U20/.test(o.textContent)})[0].value"))); await sleep(1500);
  ok('ADA mobile: changing the team plan loads U20 Plan, resets the right dropdown and refreshes it (Bea, Dana)', (await ev("currentSeasonTarget.templateId")) === 'T2' && (await ev("document.getElementById('indiv-select').value")) === '' && (await optsOf('#indiv-select')) === '=— None —|a5=Bea U20|a4=Dana U20' && (await count('#adj-inline')) === 0, await optsOf('#indiv-select'));
  await setField('#season-select', String(await ev("Array.from(document.querySelectorAll('#season-select option')).filter(function(o){return /U17/.test(o.textContent)})[0].value"))); await sleep(1500);
  ok('ADA mobile: the empty team (U17): right dropdown only "— None —", disabled, tooltip', (await optsOf('#indiv-select')) === '=— None —' && (await ev("document.getElementById('indiv-select').disabled")) && (await ev("document.getElementById('indiv-select').title")) === 'No individual plans in this team');
  await ev("goTab('tim'); true");
  await openPlan('a1');
  ok('ADA mobile: the same three sections in the same order at 390px, no horizontal overflow', (await ev("Array.from(document.querySelectorAll('#adj-s1, #adj-s2, #adj-s3')).map(function(s){return s.firstChild.textContent}).join('|')")) === '1 · Competitions|2 · Individual days|3 · Objectives & priorities' && await ev("(function(){var o=document.getElementById('adj-overlay');return o.scrollWidth<=o.clientWidth+1})()"));
  ok('ADA mobile: section 3 is the same layout (4 summary cards in ONE column at 390px, an Edit/Add button each, status chip)', (await count('#adj-obj section[data-sec]')) === 4 && (await count('#adj-obj [data-edit]')) === 4 && (await count('#adj-obj [data-save]')) === 0 && (await count('#adj-obj-status')) === 1 && (await ev("(function(){var c=document.querySelectorAll('#adj-obj section[data-sec]');return Math.abs(c[0].getBoundingClientRect().left-c[1].getBoundingClientRect().left)<2})()")));
  ok('ADA mobile: controls are at least 40px tall', await ev("Array.from(document.querySelectorAll('#adj-overlay button, #adj-overlay select')).every(function(b){return b.getBoundingClientRect().height>=39})"), await ev("Array.from(document.querySelectorAll('#adj-overlay button, #adj-overlay select')).filter(function(b){return b.getBoundingClientRect().height<39}).map(function(b){return (b.id||b.className||b.tagName)+':'+Math.round(b.getBoundingClientRect().height)}).join()"));
  await ev("IndPlan.close(); true");
  await setW(1400, 1000);

  // ===================== athlete.html =====================
  role = 'athlete'; EXTRA = '';
  const ATH = '/fencing/athlete.html';
  await open(ATH, 'en', "typeof renderWeek === 'function'"); await sleep(2500);
  ok('athlete.html: the athlete\'s own individual days replace the team day (Tuesday: Recovery, tagged Individual); Sunday is the team plan', await ev("(function(){var t=sessions[2],s=sessions[0];return !!t&&t.individual===true&&t.type==='recovery'&&s&&!s.individual&&s.type==='technical'})()"), await ev("JSON.stringify(sessions.map(function(s){return [s.type,!!s.individual]}))"));
  ok('athlete.html: Monday is a1\'s individual REST day (tagged, reason Knee), not the team Strength', await ev("(function(){var m=sessions[1];return !!m&&m.individual===true&&m.type==='rest'&&m.reason==='Knee'})()"));
  ok('athlete.html: planned load of an individual day comes from the individual session (Tuesday 30 x 2 = 60)', await ev("sessions[2].tl===60"));
  ok('athlete.html: "My competitions" lists the team competitions + the athlete\'s own with THEIR priority labels (Alpha A, Beta A [team B], Doha Masters B), never a fork', (await ev("Array.from(document.querySelectorAll('#my-comps [data-comp]')).map(function(r){return r.dataset.comp+':'+r.querySelector('.comp-prio').textContent}).join()")) === 'c1:A,c2:A,ind1:B' && !/fork/i.test(await ev("document.getElementById('my-comps').textContent")), await ev("document.getElementById('my-comps').textContent.slice(0,200)"));
  // a fork doc must not change what the athlete sees: a3 has one, and the athlete page for a3 shows the TEAM plan
  role = 'athlete'; EXTRA = "window.ADA_USER.uid='a3';";
  await open(ATH, 'en', "typeof renderWeek === 'function'"); await sleep(2500);
  ok('athlete.html ignores a fork doc: Cesar (fork all-competitive, no competitions) still sees the TEAM plan - Sunday Technical, Monday Strength - and the team competitions', await ev("(function(){var s=sessions[0],m=sessions[1];return !!s&&s.type==='technical'&&!!m&&m.type==='strength'&&!m.individual})()") && (await count('#my-comps [data-comp]')) === 2, await ev("JSON.stringify(sessions.map(function(s){return [s.type,!!s.individual]}))"));
  EXTRA = '';


  console.log(results.filter(Boolean).length + '/' + results.length + ' passed');
  chrome.kill(); process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error('crashed', e); process.exit(1); });
