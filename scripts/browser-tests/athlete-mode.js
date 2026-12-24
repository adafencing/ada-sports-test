// Real Chrome (CDP): ADA fencing ATHLETE MODE - the Season grid / Weekly Plan of one athlete (right Season dropdown). Team base + athleteAdjustments = the athlete's season;
// every edit writes athleteAdjustments only, never the team season doc or microcycles. Same fake Firestore as adjustments.js.
// Run with the repo served on :5500 (see home.js header). Head coach uid == orgId (u1), as in production (the rules compare them).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9472; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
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

  const DESK = '/fencing/coach-desktop.html', MOB = '/fencing/coach-mobile.html';
  const T1 = 'seasonTemplates/u1/templates/T1', A1 = 'athleteAdjustments/u1/athletes/a1';
  const SEASON_KEY = null;
  const reset = () => ev('window.__writes.length = 0; true');
  const wr = () => writes();
  const teamWrites = ws => ws.filter(w => /^seasonTemplates|^seasons\//.test(w.path));
  const athWrites = ws => ws.filter(w => /^athleteAdjustments/.test(w.path));
  const paint = async (phase, w) => { await ev("enterPaintMode('" + phase + "'); onWeekClick({ stopPropagation: function () {} }, " + w + "); exitPaintMode(); true"); };
  const inAth = (uid) => ev("isAthleteMode() && seasonMode.uid === '" + uid + "'");
  const pickAth = async (uid) => { await ev("var s=document.getElementById('indiv-select'); s.value='" + uid + "'; indivPick('" + uid + "'); true"); await waitFor("isAthleteMode() && seasonMode.uid==='" + uid + "'"); await sleep(300); };
  const noneAth = async () => { await ev("var s=document.getElementById('indiv-select'); s.value=''; indivPick(''); true"); await waitFor("!isAthleteMode()"); await sleep(300); };
  const startDate = D[T1].startDate;

  // ===================== desktop, head coach: team mode first (regression) =====================
  role = 'coach'; await setW(1400, 1000);
  ok('desktop (head coach) loads', await open(DESK, 'en', "typeof IndPlan !== 'undefined' && typeof seasonMode !== 'undefined' && document.querySelectorAll('#full-season-grid .s-week-block').length === 52"));
  await sleep(1500);
  const P0 = await ev('JSON.stringify(weekPhases)');
  ok('team mode: mode is "team", no athlete banner, no athlete marks, grid has 52 weeks, 2 competitions (Alpha A, Beta B)', (await ev('seasonMode.kind')) === 'team' && (await ev("document.getElementById('athlete-mode-banner').style.display")) === 'none' && (await count('.ath-diff, .ath-reset')) === 0 && (await ev('competitions.length')) === 2 && (await ev("JSON.stringify(competitions.map(function(c){return c.priority}))")) === '["A","B"]');
  await reset(); await paint('prep', 30); await sleep(1300);
  let w = await wr(), tw = teamWrites(w);
  ok('team mode: painting a phase autosaves ONE write to the TEAM season doc (weekPhases[30] = prep, competitions, camps, weekEvents) and nothing to athleteAdjustments', tw.length === 1 && tw[0].path === T1 && tw[0].data.weekPhases[30] === 'prep' && Array.isArray(tw[0].data.competitions) && athWrites(w).length === 0, JSON.stringify(w.map(x => x.path)));
  await reset(); await paint('comp', 30); await sleep(1300);
  ok('team mode: painting it back restores the team doc (weekPhases equals the original)', JSON.stringify((await docAt(T1)).weekPhases) === JSON.stringify(D[T1].weekPhases));
  await reset();
  await ev("navigateToMicro(2); true"); await waitFor("document.getElementById('mod-micro').classList.contains('active') && document.querySelectorAll('#mc-week-grid > *').length === 7"); await sleep(400);
  ok('team mode: Weekly Plan shows the TEAM week (Mon strength, Tue technical; the individual days of a1 are not applied); no athlete banner', (await ev("getMicroPlan(2).Mon[0].type")) === 'strength' && (await ev("getMicroPlan(2).Tue[0].type")) === 'technical' && (await ev("document.getElementById('micro-athlete-banner').style.display")) === 'none' && (await count('#mc-week-grid .ath-diff')) === 0);
  await ev("microPlans[2].Wed = [{ id: 'tw1', type: 'technical', label: 'AM Team Wed', duration: 40, rpe: 5, recommended: false }]; autoSaveMicro(2); true"); await sleep(900);
  w = await wr(); tw = teamWrites(w);
  ok('team mode: a Weekly Plan save writes microcycles/week_2 of the TEAM plan only (guarded transaction)', tw.length === 1 && tw[0].path === T1 + '/microcycles/week_2' && tw[0].data.plan.Wed[0].label === 'AM Team Wed' && athWrites(w).length === 0, JSON.stringify(w.map(x => x.path)));
  await ev("microPlans[2].Wed = " + JSON.stringify(D[T1 + '/microcycles/week_2'].plan.Wed) + "; autoSaveMicro(2); true"); await sleep(900);
  await ev("navigateBackToSeason(); true"); await sleep(1500);

  // ===================== athlete mode =====================
  const pend0 = await ev('!!_autoSaveSeasonTimer'); await reset();
  await pickAth('a1');
  w = await wr();
  ok('entering athlete mode writes nothing of the athlete\'s: at most the team\'s own pending autosave (the existing flush-before-switch, unchanged team state)', athWrites(w).length === 0 && w.every(x => x.path === T1 && JSON.stringify(x.data.weekPhases) === P0 && x.data.competitions.length === 2), JSON.stringify(w).slice(0, 300));
  ok('athlete mode: banner "Individual season: Ali Senior · follows Senior Plan", mode flag, the SAME grid (52 weeks), the team phases (no override yet)', (await ev("document.getElementById('athlete-mode-banner').style.display")) === 'flex' && /Individual season: Ali Senior · follows Senior Plan/.test(await txt('#ath-line')) && (await count('#full-season-grid .s-week-block')) === 52 && (await ev('JSON.stringify(weekPhases)')) === P0 && (await count('#full-season-grid [data-ath-diff="phase"]')) === 0);
  ok('athlete mode: the team base + changes - Alpha Open A (as team), Beta Cup shows the athlete label A (team B: marked "priority"), own Doha Masters B (marked "own"); 3 competitions in the grid', (await ev("JSON.stringify(competitions.map(function(c){return c.title+':'+c.priority}))")) === '["Alpha Open:A","Beta Cup:A","Doha Masters:B"]' && (await count('#full-season-grid [data-ath-diff="priority"]')) === 1 && (await count('#full-season-grid [data-ath-diff="own"]')) === 1);
  ok('athlete mode: team camps/events untouched in the grid; mesocycle headers (phase groups) come from the effective phases', (await count('#full-season-grid > div > div:first-child > div')) >= 2);
  // --- phases
  await reset(); await paint('prep', 30); await sleep(1300);
  w = await wr(); let aw = athWrites(w), ad = await docAt(A1);
  ok('phases: painting week 31 writes the athlete document ONLY - phaseOverrides {"30":"prep","_start":<team start>} - and keeps own competition, priority label', aw.length === 1 && aw[0].path === A1 && eq(ad.phaseOverrides, { '30': 'prep', _start: startDate }) && ad.addCompetitions.length === 1 && ad.competitionPriority.c2 === 'A' && teamWrites(w).length === 0, JSON.stringify(w.map(x => x.path)));
  ok('phases: the changed week is marked (purple) with a reset control; the grid shows prep there; the effective phase list differs from the team in exactly that week', (await count('#full-season-grid [data-ath-diff="phase"]')) === 1 && (await count('#full-season-grid .ath-reset')) >= 1 && (await ev("weekPhases[30]")) === 'prep');
  // --- team edits still reach unchanged weeks
  await ev("window.__docs[" + JSON.stringify(T1) + "].weekPhases[5] = 'phys'; window.__docs[" + JSON.stringify(T1) + "].weekPhases[30] = 'trans'; true");
  await noneAth(); await pickAth('a1');
  ok('linked to the team: a later team edit (week 6 -> phys) shows in the athlete\'s unchanged week; the athlete\'s own change (week 31 -> prep) stays', (await ev("weekPhases[5]")) === 'phys' && (await ev("weekPhases[30]")) === 'prep');
  await ev("window.__docs[" + JSON.stringify(T1) + "].weekPhases[5] = " + JSON.stringify(D[T1].weekPhases[5]) + "; window.__docs[" + JSON.stringify(T1) + "].weekPhases[30] = " + JSON.stringify(D[T1].weekPhases[30]) + "; true");
  await noneAth(); await pickAth('a1');
  await reset();
  await click('#full-season-grid [data-ath-diff="phase"] .ath-reset'); await sleep(1300);
  ad = await docAt(A1);
  ok('reset to team (phase): the override is removed from the document (no phaseOverrides at all); team doc untouched', !('phaseOverrides' in ad) && (await ev("weekPhases[30]")) === D[T1].weekPhases[30] && teamWrites(await wr()).length === 0);
  // --- competitions
  await reset();
  await ev("openCompetitionsModal(); true"); await sleep(200); await ev("editCompPrio('c1','C'); true"); await sleep(1300);
  ad = await docAt(A1);
  ok('competitions: changing the priority of a TEAM competition -> competitionPriority {c1:C, c2:A}; the team competition itself unchanged', ad.competitionPriority.c1 === 'C' && ad.competitionPriority.c2 === 'A' && teamWrites(await wr()).length === 0 && (await count('#full-season-grid [data-ath-diff="priority"]')) === 2, JSON.stringify(ad) + (await count('#full-season-grid [data-ath-diff="priority"]')));
  await reset(); await ev("athResetPrio('c1'); true"); await sleep(1300);
  ad = await docAt(A1);
  ok('reset to team (priority): c1 label removed again', !('c1' in ad.competitionPriority) && ad.competitionPriority.c2 === 'A');
  await sleep(100);
  ok('competitions modal: a TEAM competition\'s name / place / dates are editable now (an edit makes it the athlete\'s own copy); an own one is editable; the priority pills and the target select stay', (await ev("Array.from(document.querySelectorAll('#comp-edit-c1 input')).every(function(i){return !i.disabled})")) && (await ev("Array.from(document.querySelectorAll('#comp-edit-ind1 input')).every(function(i){return !i.disabled})")) && (await count('#comp-edit-c1 select')) === 1 && (await count('#comp-edit-c1 .comp-imp-pill')) === 3);
  // --- fork: editing the name of a team competition = the athlete's OWN copy (fromTeamId), the team id skipped, target moved; then "Back to team version"
  await reset(); await ev("editCompField('c1', 'title', 'Alpha Masters'); true"); await sleep(1300);
  ad = await docAt(A1); const fk = (ad.addCompetitions || []).filter(c => c.name === 'Alpha Masters')[0] || {};
  ok('fork (desktop): the edit writes the athlete document only: an own copy {name Alpha Masters, same dates / place / priority A, fromTeamId c1, fromTeamName Alpha Open}, c1 in skipCompetitionIds, the team target moved to the copy, the old own competition kept; the team doc is untouched', !!fk.id && fk.id !== 'c1' && fk.fromTeamId === 'c1' && fk.fromTeamName === 'Alpha Open' && fk.date === wk(3, 1) && fk.endDate === wk(3, 2) && fk.location === 'Doha' && fk.priority === 'A' && (ad.skipCompetitionIds || []).includes('c1') && ad.competitionResults && ad.competitionResults[fk.id] && ad.competitionResults[fk.id].target === 'Top 8' && (ad.addCompetitions || []).some(c => c.id === 'ind1') && teamWrites(await wr()).length === 0, JSON.stringify(ad));
  ok('fork (desktop): the list shows the copy with "Individual (was Alpha Open)", the note "Now individual — no longer follows team changes" and a "Back to team version" button; c1 is NOT listed as removed (no Restore for it); the typed name is kept', (await txt('#comp-item-' + fk.id + ' [data-ath-forked]')) === 'Individual (was Alpha Open)' && (await txt('#comp-edit-' + fk.id + ' .ath-fork-note')) === 'Now individual \u2014 no longer follows team changes' && (await count('#comp-edit-' + fk.id + ' [data-back-team]')) === 1 && (await count('#ath-skipped [data-restore="c1"]')) === 0 && (await ev("competitions.filter(function(c){return c.title==='Alpha Masters'}).length")) === 1 && (await ev("competitions.filter(function(c){return c.id==='c1'}).length")) === 0);
  await reset(); await ev("editCompField(" + JSON.stringify(fk.id) + ", 'startDate', " + JSON.stringify(wk(3, 2)) + "); true"); await sleep(1300);
  ad = await docAt(A1); const fk2 = (ad.addCompetitions || []).filter(c => c.id === fk.id)[0] || {};
  ok('fork (desktop): later edits go to the copy (a new start date), not to the team competition', fk2.date === wk(3, 2) && teamWrites(await wr()).length === 0);
  await reset(); await click('#comp-edit-' + fk.id + ' [data-back-team]'); await sleep(1300);
  ad = await docAt(A1);
  ok('back to team version (desktop): the copy is gone, c1 is no longer skipped, the team name / dates are back, nothing but the athlete document written, the team target equal to the team\'s is not stored as an own one', !(ad.addCompetitions || []).some(c => c.name === 'Alpha Masters') && !(ad.skipCompetitionIds || []).includes('c1') && (ad.addCompetitions || []).some(c => c.id === 'ind1') && !(ad.competitionResults && ad.competitionResults[fk.id]) && !(ad.competitionResults && ad.competitionResults.c1 && ad.competitionResults.c1.target) && (await ev("competitions.some(function(c){return c.id==='c1' && c.title==='Alpha Open' && !c.fromTeamId})")) && teamWrites(await wr()).length === 0, JSON.stringify(ad));
  await ev("closeCompetitionsModalForce(); true");
  await reset(); await ev("deleteCompetition('c2'); true"); await sleep(1300);
  ad = await docAt(A1);
  ok('competitions: removing a TEAM competition -> skipCompetitionIds [c2] (its label is dropped); the team plan keeps it; banner lists it as removed with Restore', eq(ad.skipCompetitionIds, ['c2']) && !('c2' in ad.competitionPriority) && teamWrites(await wr()).length === 0 && (await count('#ath-skipped [data-restore="c2"]')) === 1 && (await ev("competitions.length")) === 2);
  await reset(); await click('#ath-skipped [data-restore="c2"]'); await sleep(1300);
  ad = await docAt(A1);
  ok('restore: the team competition is back (skipCompetitionIds empty)', eq(ad.skipCompetitionIds, []) && (await ev("competitions.length")) === 3);
  await reset();
  await ev("document.getElementById('comp-title').value='Cairo Cup'; document.getElementById('comp-location').value='Cairo'; document.getElementById('comp-start').value=" + JSON.stringify(wk(10, 1)) + "; document.getElementById('comp-end').value=" + JSON.stringify(wk(10, 2)) + "; document.getElementById('comp-priority').value='C'; document.getElementById('comp-target').value='Top 8'; addCompetition(); true"); await sleep(1300);
  ad = await docAt(A1); const cairo = (ad.addCompetitions || []).filter(c => c.name === 'Cairo Cup')[0];
  ok('competitions: a new competition -> addCompetitions (name, date, endDate, priority C, location) + its target in competitionResults; the existing own one stays; nothing in the team doc', !!cairo && cairo.date === wk(10, 1) && cairo.endDate === wk(10, 2) && cairo.priority === 'C' && cairo.location === 'Cairo' && ad.addCompetitions.length === 2 && ad.competitionResults[cairo.id].target === 'Top 8' && teamWrites(await wr()).length === 0, JSON.stringify(ad));
  await reset(); await ev("editCompField(" + JSON.stringify(cairo.id) + ", 'title', 'Cairo Open'); true"); await sleep(1300);
  ad = await docAt(A1);
  ok('competitions: editing an own competition updates it in addCompetitions', ad.addCompetitions.filter(c => c.id === cairo.id)[0].name === 'Cairo Open');
  await reset(); await ev("deleteCompetition(" + JSON.stringify(cairo.id) + "); true"); await sleep(1300);
  ad = await docAt(A1);
  ok('competitions: deleting an own competition removes it (and its result entry)', ad.addCompetitions.length === 1 && !(cairo.id in (ad.competitionResults || {})) && !(ad.skipCompetitionIds || []).includes(cairo.id));
  // --- results
  await reset();
  await ev("openCompResultModal('c1'); document.getElementById('cr-placement').value='Top 4'; document.getElementById('cr-notes').value='Strong pool'; saveCompResult(); true"); await sleep(1300);
  ad = await docAt(A1);
  ok('target / result / notes: -> competitionResults.c1 {target, result Top 4, notes}; the result cell is NOT marked; the team competition keeps its own result Final (never copied)', eq(ad.competitionResults.c1, { target: '', result: 'Top 4', notes: 'Strong pool' }) && (await count('#full-season-grid [data-ath-diff="result"], #full-season-grid .s-result-cell.ath-diff, #full-season-grid .s-result-cell .ath-reset')) === 0 && (await docAt(T1)).competitions[0].result === 'Final' && (await docAt(T1)).competitions[0].target === 'Top 8' && teamWrites(await wr()).length === 0);
  await ev("editCompField('c1','target','Top 8'); true"); await sleep(1300);
  ad = await docAt(A1);
  ok('target (modal) joins the same entry: {target Top 8, result Top 4, notes}', eq(ad.competitionResults.c1, { target: 'Top 8', result: 'Top 4', notes: 'Strong pool' }));
  // --- the reset button never covers the label of a changed Target / Result cell (bounding boxes)
  const PROBE = "(function(sel){var r=function(n){var b=n.getBoundingClientRect();return {l:b.left,t:b.top,r:b.right,b:b.bottom}};var x=function(a,b){return !(a.r<=b.l+0.5||b.r<=a.l+0.5||a.b<=b.t+0.5||b.b<=a.t+0.5)};\nvar cell=document.querySelector(sel);if(!cell)return JSON.stringify({err:'no cell'});var rb=cell.querySelector('.ath-reset');if(!rb)return JSON.stringify({err:'no reset'});\nvar out={reset:r(rb),cell:r(cell),labels:[]};var bad=[];var walk=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT);var tn;while(tn=walk.nextNode()){if(!tn.textContent.trim()||rb.contains(tn))continue;var rg=document.createRange();rg.selectNodeContents(tn);Array.prototype.forEach.call(rg.getClientRects(),function(q){var L={l:q.left,t:q.top,r:q.right,b:q.bottom};out.labels.push(L);if(x(L,out.reset))bad.push('overlap');})}\nvar c=out.cell;out.insideCell=out.reset.l>=c.l-0.5&&out.reset.r<=c.r+0.5&&out.reset.t>=c.t-0.5&&out.reset.b<=c.b+0.5;out.topRight=(c.r-out.reset.r)<=4&&(out.reset.t-c.t)<=4;out.labelsInCell=out.labels.every(function(L){return L.l>=c.l-0.5&&L.r<=c.r+0.5&&L.t>=c.t-0.5&&L.b<=c.b+0.5});out.overlap=bad.length;out.text=cell.textContent;return JSON.stringify(out)})";
  await ev("openCompResultModal('c1'); document.getElementById('cr-placement').value='Round 128'; saveCompResult(); true"); await sleep(1300);
  ok('desktop: a Result cell is never marked - no purple outline, no reset button, no own-box; it keeps the team-mode achieved/missed/unrated colouring (Round 128 vs the team target Top 8 = missed)', (await ev("(function(){var c=document.querySelector('#full-season-grid .s-result-cell.missed');return !!c && !c.classList.contains('ath-diff') && !c.classList.contains('ath-own') && !c.querySelector('.ath-reset') && c.getAttribute('data-ath-diff')===null && /Round 128/.test(c.textContent) && getComputedStyle(c).outlineStyle==='none'})()")) && (await count('#full-season-grid .s-result-cell.ath-diff, #full-season-grid .s-result-cell .ath-reset, #full-season-grid .s-result-cell.ath-own')) === 0);
  await ev("editCompPrio('c1','C'); true"); await sleep(1300);
  { const o = JSON.parse(await ev(PROBE + "('#full-season-grid .s-imp-cell.ath-diff[data-ath-diff=\"priority\"]')"));
    ok('desktop: a changed Priority cell - reset at the top-right corner inside the cell, no overlap with the letter', !o.err && o.insideCell && o.topRight && o.overlap === 0 && o.labelsInCell, JSON.stringify(o)); }
  await ev("athResetPrio('c1'); true"); await sleep(1300);
  await reset();
  await ev("openCompResultModal('c1'); document.getElementById('cr-notes').value=" + JSON.stringify('x'.repeat(1001)) + "; saveCompResult(); true"); await sleep(1300);
  ok('notes over 1000 characters are refused client-side: toast, nothing written', (await wr()).length === 0 && /1000/.test(await ev("document.getElementById('save-error-msg').textContent")));
  await ev("openCompResultModal('c1'); document.getElementById('cr-notes').value='Strong pool'; saveCompResult(); true"); await sleep(1300);
  await reset(); await ev("crActiveCompId='c1'; deleteCompResult(); editCompField('c1','target',''); true"); await sleep(1300);
  ad = await docAt(A1);
  ok('clearing the result through the normal result edit (delete) + clearing the target: the entry is gone', !('c1' in (ad.competitionResults || {})));
  // --- individual target: the team target is a greyed fallback; own target / result are the athlete's own
  await reset(); await ev("renderCompetitionsList(); true");
  ok('target fallback: no own target -> c.target is empty, the team target Top 8 is the fallback (shown greyed "Team: Top 8" in the list and as the empty option "Team: T8 - Top 8"); the team result Final is NOT inherited', (await ev("competitions[0].target")) === '' && (await ev("competitions[0].teamTarget")) === 'Top 8' && !(await ev("competitions[0].result")) && (await ev("document.querySelector('#comp-item-c1 .comp-meta .ath-team-tgt').textContent")) === 'Team: Top 8' && (await ev("(function(){var s=document.querySelector('#comp-edit-c1 select');return s.options[0].textContent+'|'+s.value+'|'+s.style.color})()")) === 'Team: T8 – Top 8||rgb(156, 163, 175)' && (await ev("document.querySelector('#full-season-grid .s-result-cell').textContent.trim()")) === '+ Result', await ev("document.querySelector('#comp-item-c1 .comp-meta').innerHTML"));
  await ev("editCompField('c1','target','Final'); true"); await sleep(1300);
  ad = await docAt(A1);
  ok('own target Final: stored in competitionResults.c1 {target Final, result "", notes ""}; shown normally (no grey) with the purple "changed" mark; team doc untouched (target Top 8, result Final)', eq(ad.competitionResults.c1, { target: 'Final', result: '', notes: '' }) && (await ev("document.querySelectorAll('#comp-item-c1 .comp-meta .ath-chg').length")) === 1 && (await ev("document.querySelectorAll('#comp-item-c1 .comp-meta .ath-team-tgt').length")) === 0 && (await ev("document.querySelector('#comp-edit-c1 select').value")) === 'Final' && teamWrites(await wr()).length === 0 && (await docAt(T1)).competitions[0].target === 'Top 8' && (await docAt(T1)).competitions[0].result === 'Final');
  await ev("editCompField('c1','target',''); true"); await sleep(1300);
  ad = await docAt(A1);
  ok('own target cleared: the entry is removed (nothing of its own left) and the greyed team target shows again; the team competition is still unchanged', !('c1' in (ad.competitionResults || {})) && (await ev("document.querySelector('#comp-item-c1 .comp-meta .ath-team-tgt').textContent")) === 'Team: Top 8' && (await ev("document.querySelectorAll('#comp-item-c1 .comp-meta .ath-chg').length")) === 0 && (await docAt(T1)).competitions[0].target === 'Top 8');
  await reset();
  await ev("openCompResultModal('c1'); document.getElementById('cr-placement').value='Top 4'; saveCompResult(); true"); await sleep(1300);
  ad = await docAt(A1);
  ok('own result only: entry {target "", result Top 4}; the target still falls back to the team target (Team: Top 8)', eq(ad.competitionResults.c1, { target: '', result: 'Top 4', notes: '' }) && (await ev("competitions[0].teamTarget")) === 'Top 8' && (await ev("competitions[0].target")) === '');
  await reset(); await ev("crActiveCompId='c1'; deleteCompResult(); true"); await sleep(1300);
  // --- weekly plan
  await reset();
  await ev("navigateToMicro(2); true"); await waitFor("document.getElementById('mod-micro').classList.contains('active') && document.querySelectorAll('#mc-week-grid > *').length === 7"); await sleep(500);
  ok('weekly: opening a week in athlete mode shows THAT athlete\'s week - team Sunday, a1\'s individual Monday (rest) and Tuesday (recovery); purple on the two individual days; micro banner with the name', (await ev("getMicroPlan(2).Sun[0].type")) === 'technical' && (await ev("getMicroPlan(2).Mon[0].type")) === 'rest' && (await ev("getMicroPlan(2).Tue[0].type")) === 'recovery' && (await count('#mc-week-grid .ath-diff')) === 2 && /Ali Senior/.test(await txt('#ath-micro-line')) && (await ev("document.getElementById('micro-athlete-banner').style.display")) === 'flex');
  ok('weekly: reported load uses only this athlete\'s check-ins (roster filter = a1)', await ev("athRoster().every(function(a){return a.id==='a1'})"));
  ok('weekly: nothing written by just viewing', (await wr()).length === 0);
  await ev("microPlans[2].Wed = [{ id: 'iw1', type: 'technical', label: 'AM Footwork', duration: 40, rpe: 5, recommended: false }]; autoSaveMicro(2); true"); await sleep(900);
  w = await wr(); const WED = wk(2, 3);
  ok('weekly: a session change writes days/' + WED + ' of THIS athlete only (no microcycle, no team doc); the unchanged days (Sun, Mon, Tue) are not rewritten', w.length === 1 && w[0].path === A1 + '/days/' + WED && w[0].data.sessions[0].label === 'AM Footwork' && w[0].data.athleteUid === 'a1' && w[0].data.date === WED && teamWrites(w).length === 0, JSON.stringify(w.map(x => x.path)));
  await reset();
  await ev("microPlans[2].Wed = athBaseWeek(2).Wed; autoSaveMicro(2); true"); await sleep(900);
  w = await wr();
  ok('weekly: setting the day back to the team\'s deletes the day document (and only that)', w.length === 1 && w[0].op === 'delete' && w[0].path === A1 + '/days/' + WED && (await docAt(A1 + '/days/' + WED)) === null, JSON.stringify(w));
  await reset();
  await ev("(function(){ var st = JSON.parse(JSON.stringify(microPlans[2])); st.Thu = [{ id: 'thu', type: 'strength', label: 'AM Lift', duration: 50, rpe: 7, recommended: false }]; microPlans[2] = st; autoSaveMicro(2); return true })()"); await sleep(900);
  w = await wr();
  ok('weekly: a changed Thursday writes only Thursday; the team microcycle week_2 is untouched in the fake DB', w.length === 1 && w[0].path === A1 + '/days/' + wk(2, 4) && teamWrites(w).length === 0, JSON.stringify(w.map(x => x.path)));
  await ev("microPlans[2].Thu = athBaseWeek(2).Thu; autoSaveMicro(2); true"); await sleep(900);
  ok('weekly: guardedMicroWrite refuses in athlete mode (safety net)', await ev("guardedMicroWrite(2, function(){return {}}).then(function(){return false}, function(){return true})"));
  await ev("navigateBackToSeason(); true"); await sleep(300);
  // --- phases + weekly: a week with an overridden phase shows the pattern of the athlete's phase, written nowhere until edited
  // --- leaving athlete mode
  await noneAth();
  ok('"— None —": back to the team plan - team phases, the 2 team competitions, the team week (Mon strength); banner hidden; no marks', (await ev('JSON.stringify(weekPhases)')) === P0 && (await ev('competitions.length')) === 2 && (await ev("getMicroPlan(2).Mon[0].type")) === 'strength' && (await ev("document.getElementById('athlete-mode-banner').style.display")) === 'none' && (await count('.ath-diff')) === 0, (await ev('competitions.length + getMicroPlan(2).Mon[0].type + seasonMode.kind')) + ' ' + (await ev('weekPhases.map(function(p,i){return p===' + JSON.stringify(JSON.parse(P0)) + '[i]?-1:i}).filter(function(x){return x>=0}).join()')));
  // --- the target-switch flush: a pending athlete edit goes to the athlete, never the team doc
  await reset(); await pickAth('a1'); await ev("athNotice = athNotice; true");
  await paint('prep', 40);
  await ev("document.getElementById('template-switcher-btn').click(); true"); await waitFor("document.querySelectorAll('#template-switcher-list .period-phase-row').length>0");
  await ev("(function(){var r=Array.from(document.querySelectorAll('#template-switcher-list .period-phase-row')).filter(function(x){return x.textContent.indexOf('U20 Plan')>-1})[0];r.click();return true})()"); await sleep(1800);
  w = await wr();
  ok('team switch while an athlete edit is pending: the edit is flushed to the ATHLETE document (phaseOverrides[40]); the team docs of Senior and U20 are not written; the mode is team again', athWrites(w).length === 1 && w[0].path === A1 && (await docAt(A1)).phaseOverrides['40'] === 'prep' && teamWrites(w).length === 0 && (await ev("seasonMode.kind")) === 'team' && (await ev("currentSeasonTarget.templateId")) === 'T2');
  // back to Senior and clean up the override
  await ev("document.getElementById('template-switcher-btn').click(); true"); await waitFor("document.querySelectorAll('#template-switcher-list .period-phase-row').length>0");
  await ev("(function(){var r=Array.from(document.querySelectorAll('#template-switcher-list .period-phase-row')).filter(function(x){return x.textContent.indexOf('Senior Plan')>-1})[0];r.click();return true})()"); await sleep(1500);
  await pickAth('a1'); await reset(); await ev("athResetPhase(40); true"); await sleep(1300);
  ok('(clean-up) the override of week 41 is reset', !('phaseOverrides' in (await docAt(A1))));
  // --- start-date warning
  await ev("window.__docs[" + JSON.stringify(A1) + "].phaseOverrides = { '12': 'prep', _start: '2020-01-05' }; true");
  await noneAth(); await pickAth('a1');
  ok('the team start date moved: a warning is shown (not remapped - week 13 keeps its override)', (await count('#ath-start-warn')) === 1 && (await ev("weekPhases[12]")) === 'prep');
  await ev("delete window.__docs[" + JSON.stringify(A1) + "].phaseOverrides; true"); await noneAth();
  // --- pages errors
  ok('no uncaught page errors (desktop head coach)', errors.length === 0, errors[0]);

  // ===================== desktop, assistant: view only =====================
  role = 'assistantCoach';
  await open(DESK, 'en', "typeof seasonMode !== 'undefined' && document.querySelectorAll('#full-season-grid .s-week-block').length === 52"); await sleep(1500);
  await reset(); await pickAth('a1');
  ok('assistant: sees the athlete\'s season (same grid, marks) with a "View only" banner; no reset buttons, no Restore, no "Week to team"', (await ev('seasonMode.readOnly')) && /View only/.test(await txt('#athlete-mode-banner')) && (await count('.ath-reset')) === 0 && (await count('#ath-skipped [data-restore]')) === 0 && (await count('#full-season-grid [data-ath-diff="priority"]')) === 1);
  await ev("enterPaintMode('prep'); true"); const ap = await ev('activePaintPhase');
  ok('assistant: the paint tool, new competition, result, session editor and phase recommendation are blocked (toast), nothing written', ap === null && (await ev("(function(){var n=competitions.length; addCompetition(); openCompResultModal('c1'); saveCompResult(); applyTemplate(); openSessEditor(2,'Wed',null); return n===competitions.length})()")) && (await wr()).length === 0 && (await count('#sess-editor-overlay.open, #sess-editor-overlay[style*="flex"]')) === 0);
  await ev("navigateToMicro(2); true"); await waitFor("document.getElementById('mod-micro').classList.contains('active')"); await sleep(400);
  ok('assistant: the Weekly Plan shows a1\'s week (view only); the save path writes nothing', (await ev("getMicroPlan(2).Mon[0].type")) === 'rest' && (await ev("microPlans[2].Wed=[{id:'q',type:'technical',label:'x',duration:30,rpe:3,recommended:false}]; autoSaveMicro(2); true")) && (await sleep(900), (await wr()).length === 0) && /View only/.test(await txt('#micro-athlete-banner')));
  ok('no uncaught page errors (desktop assistant)', errors.length === 0, errors[0]);

  // ===================== mobile (390px) =====================
  const mReady = "typeof IndPlan !== 'undefined' && typeof seasonMode !== 'undefined' && !!document.getElementById('week-strip')";
  const mPick = async uid => { await ev("window.__alerts = window.__alerts || []; window.alert = function (m) { window.__alerts.push(String(m)); }; var s=document.getElementById('indiv-select'); s.value='" + uid + "'; indivPick('" + uid + "'); true"); await waitFor("isAthleteMode() && seasonMode.uid==='" + uid + "'"); await sleep(400); };
  const mNone = async () => { await ev("var s=document.getElementById('indiv-select'); s.value=''; indivPick(''); true"); await waitFor("!isAthleteMode()"); await sleep(400); };
  const alerts = () => ev('JSON.stringify(window.__alerts || [])').then(JSON.parse);
  role = 'coach'; await setW(390, 800); errors.length = 0;
  ok('mobile (head coach) loads', await open(MOB, 'en', mReady));
  await sleep(1500);
  await ev("window.__alerts = []; window.alert = function (m) { window.__alerts.push(String(m)); }; goTab('sezona'); true"); await waitFor("!!document.getElementById('season-select') && !!document.getElementById('indiv-select')");
  const MP0 = await ev('JSON.stringify(weekPhases)');
  ok('mobile team mode: no banner, no marks; right dropdown = "— None —" + Ali', (await ev("seasonMode.kind")) === 'team' && (await count('.ath-diff, .ath-reset')) === 0 && (await ev("document.getElementById('athlete-mode-banner').style.display")) === 'none' && (await ev("Array.from(document.querySelectorAll('#indiv-select option')).map(function(o){return o.value+'='+o.textContent}).join('|')")) === '=— None —|a1=Ali Senior');
  await reset();
  await ev("enterPhaseEditMode(); activePhasePaint = 'prep'; toggleWeekSelect(30); applyPhaseToSelected(); savePhaseMap(); true"); await sleep(700);
  w = await wr(); tw = teamWrites(w);
  ok('mobile team mode: painting + Save writes ONE write to the TEAM season doc (weekPhases[30] = prep) and nothing to athleteAdjustments', tw.length === 1 && tw[0].path === T1 && tw[0].data.weekPhases[30] === 'prep' && athWrites(w).length === 0, JSON.stringify(w.map(x => x.path)));
  await reset();
  await ev("enterPhaseEditMode(); activePhasePaint = 'comp'; toggleWeekSelect(30); applyPhaseToSelected(); savePhaseMap(); true"); await sleep(700);
  await reset();
  await ev("saveSessionToFirestore(" + JSON.stringify(wk(2, 3)) + ", { type: 'technical', name: 'Team Wed', dur: 40, rpe: 5, note: '', exercises: [], weekIdx: 2, dayKey: 'Wed' }, true); true"); await sleep(900);
  w = await wr();
  ok('mobile team mode: a session save writes microcycles/week_2 of the TEAM plan (transaction) and nothing to athleteAdjustments', teamWrites(w).length === 1 && teamWrites(w)[0].path === T1 + '/microcycles/week_2' && athWrites(w).length === 0, JSON.stringify(w.map(x => x.path)));
  await ev("window.__docs[" + JSON.stringify(T1 + '/microcycles/week_2') + "] = " + JSON.stringify(D[T1 + '/microcycles/week_2']) + "; true");
  // enter athlete mode (clean reload so the team state is the original)
  await open(MOB, 'en', mReady); await sleep(1500);
  await ev("window.__alerts = []; window.alert = function (m) { window.__alerts.push(String(m)); }; goTab('sezona'); true"); await waitFor("!!document.getElementById('indiv-select')");
  await reset(); await mPick('a1'); w = await wr();
  ok('mobile: entering athlete mode writes nothing; banner "Individual season: Ali Senior · follows Senior Plan"; the same week list (52 weeks); marks: priority/own on Beta Cup + Doha Masters weeks', w.length === 0 && /Individual season: Ali Senior · follows Senior Plan/.test(await txt('#athlete-mode-banner')) && (await count('#sezona-content .tl-week')) === 52 && (await count('#sezona-content [data-ath-diff="comp"]')) === 1 && (await count('#sezona-content [data-ath-diff="own"]')) === 1, JSON.stringify(w.map(x => x.path)));
  ok('mobile: effective competitions Alpha A, Beta A (team B), Doha Masters B; phases are the team phases', (await ev("JSON.stringify(competitions.map(function(c){return c.title+':'+c.priority}))")) === '["Alpha Open:A","Beta Cup:A","Doha Masters:B"]' && (await ev('JSON.stringify(weekPhases)')) === JSON.stringify(D[T1].weekPhases));
  await reset();
  await ev("enterPhaseEditMode(); activePhasePaint = 'prep'; toggleWeekSelect(30); applyPhaseToSelected(); savePhaseMap(); true"); await sleep(800);
  w = await wr(); let mad = await docAt(A1);
  ok('mobile phases: painting week 31 + Save writes the athlete document ONLY - phaseOverrides {"30":"prep","_start"} - own competition and priority label kept', athWrites(w).length >= 1 && w.every(x => x.path === A1) && eq(mad.phaseOverrides, { '30': 'prep', _start: startDate }) && mad.addCompetitions.length === 1 && mad.competitionPriority.c2 === 'A' && teamWrites(w).length === 0, JSON.stringify(w.map(x => x.path)));
  ok('mobile phases: the changed week is marked with a reset control', (await count('#sezona-content [data-ath-diff="phase"] .ath-reset')) === 1);
  await reset(); await click('#sezona-content [data-ath-diff="phase"] .ath-reset'); await sleep(800);
  mad = await docAt(A1);
  ok('mobile reset to team (phase): override removed', !('phaseOverrides' in mad) && teamWrites(await wr()).length === 0);
  await reset(); await ev("openCompetitionsModal(); editCompPrioMob('c1', 'C'); true"); await sleep(800);
  mad = await docAt(A1);
  ok('mobile competitions: priority of a TEAM competition -> competitionPriority {c1:C, c2:A}; team doc untouched', mad.competitionPriority.c1 === 'C' && mad.competitionPriority.c2 === 'A' && teamWrites(await wr()).length === 0);
  ok('mobile competitions: a TEAM competition\'s name / place / dates are editable now (an edit makes it the athlete\'s own copy); own competition editable; reset button present', (await ev("Array.from(document.querySelectorAll('#comp-edit-mob-c1 input')).every(function(i){return !i.disabled})")) && (await ev("Array.from(document.querySelectorAll('#comp-edit-mob-ind1 input')).every(function(i){return !i.disabled})")) && (await count('[data-reset-comp="c1"]')) === 1);
  await reset(); await ev("editCompFieldMob('c1', 'title', 'Alpha Masters'); true"); await sleep(1000);
  mad = await docAt(A1); const mfk = (mad.addCompetitions || []).filter(c => c.name === 'Alpha Masters')[0] || {};
  ok('fork (mobile): an own copy {Alpha Masters, same dates / place / priority, fromTeamId c1, fromTeamName Alpha Open}, c1 skipped, the team target moved to the copy; the other own competition kept; team doc untouched', !!mfk.id && mfk.id !== 'c1' && mfk.fromTeamId === 'c1' && mfk.fromTeamName === 'Alpha Open' && mfk.date === wk(3, 1) && mfk.location === 'Doha' && (mad.skipCompetitionIds || []).includes('c1') && mad.competitionResults && mad.competitionResults[mfk.id] && mad.competitionResults[mfk.id].target === 'Top 8' && (mad.addCompetitions || []).some(c => c.id === 'ind1') && teamWrites(await wr()).length === 0, JSON.stringify(mad));
  ok('fork (mobile): the list shows "Individual (was Alpha Open)", the note and a Back button; c1 is not listed as removed', (await txt('[data-ath-forked]')) === 'Individual (was Alpha Open)' && /Now individual \u2014 no longer follows team changes/.test(await txt('#comp-edit-mob-' + mfk.id + ' .ath-fork-note')) && (await count('#comp-edit-mob-' + mfk.id + ' [data-back-team]')) === 1 && (await count('#ath-skipped [data-restore="c1"]')) === 0);
  // result / notes of a competition from the list (athlete mode)
  await reset(); await click('#comp-edit-mob-' + mfk.id + ' [data-comp-result]'); await sleep(200);
  ok('mobile competitions: every competition panel in athlete mode has a result / notes button; it opens the result sheet for THAT competition', (await ev("document.getElementById('cr-sheet').classList.contains('open')")) && (await txt('#cr-sheet-title')) === 'Alpha Masters');
  await ev("document.getElementById('cr-placement').value='Round 16'; document.getElementById('cr-notes').value='Lost in the 16'; saveCompResultMobile(); true"); await sleep(1000);
  mad = await docAt(A1);
  ok('mobile result / notes: saved to the athlete document under the copy (target Top 8, result Round 16, notes); the team doc is untouched', mad.competitionResults[mfk.id] && mad.competitionResults[mfk.id].result === 'Round 16' && mad.competitionResults[mfk.id].notes === 'Lost in the 16' && mad.competitionResults[mfk.id].target === 'Top 8' && teamWrites(await wr()).length === 0, JSON.stringify(mad.competitionResults));
  await reset(); await click('#comp-edit-mob-' + mfk.id + ' [data-back-team]'); await sleep(1000);
  mad = await docAt(A1);
  ok('back to team version (mobile): the copy is gone, c1 is back (not skipped) and the result / notes moved to c1 (competitionResults.c1 = Round 16 + notes, no own target), own competition kept', !(mad.addCompetitions || []).some(c => c.name === 'Alpha Masters') && !(mad.skipCompetitionIds || []).includes('c1') && mad.competitionResults.c1 && mad.competitionResults.c1.result === 'Round 16' && mad.competitionResults.c1.notes === 'Lost in the 16' && !mad.competitionResults.c1.target && (mad.addCompetitions || []).some(c => c.id === 'ind1') && teamWrites(await wr()).length === 0, JSON.stringify(mad));
  await reset(); await ev("editCompFieldMob('c1', 'title', 'Alpha Open'); true"); await sleep(700);
  await click('[data-back-team]'); await sleep(900); mad = await docAt(A1);
  ok('mobile: after the second round trip: no own copy, c1 not skipped, the result kept on c1', !(mad.addCompetitions || []).some(c => c.fromTeamId) && !(mad.skipCompetitionIds || []).includes('c1') && mad.competitionResults.c1.result === 'Round 16', JSON.stringify(mad));
  await reset(); await click('[data-reset-comp="c1"]'); await sleep(800);
  mad = await docAt(A1);
  ok('mobile reset to team (competition): c1 priority label removed', !('c1' in mad.competitionPriority) && mad.competitionPriority.c2 === 'A');
  await reset(); await ev("deleteCompetition('c2'); true"); await sleep(800);
  mad = await docAt(A1);
  ok('mobile competitions: removing a TEAM competition -> skipCompetitionIds [c2]; banner lists it with Restore; team untouched', eq(mad.skipCompetitionIds, ['c2']) && (await count('#ath-skipped [data-restore="c2"]')) === 1 && teamWrites(await wr()).length === 0);
  await reset(); await click('#ath-skipped [data-restore="c2"]'); await sleep(800);
  ok('mobile restore: c2 back', eq((await docAt(A1)).skipCompetitionIds, []));
  await reset();
  await ev("document.getElementById('comp-title').value='Cairo Cup'; document.getElementById('comp-location').value='Cairo'; document.getElementById('comp-start').value=" + JSON.stringify(wk(10, 1)) + "; document.getElementById('comp-end').value=" + JSON.stringify(wk(10, 2)) + "; document.getElementById('comp-priority').value='C'; document.getElementById('comp-target').value='Top 8'; addCompetition(); true"); await sleep(800);
  mad = await docAt(A1); const mcairo = (mad.addCompetitions || []).filter(c => c.name === 'Cairo Cup')[0];
  ok('mobile competitions: a new competition -> addCompetitions (date/endDate from the form, priority C) + target in competitionResults; nothing in the team doc', !!mcairo && mcairo.date === wk(10, 1) && mcairo.endDate === wk(10, 2) && mcairo.priority === 'C' && mad.competitionResults[mcairo.id].target === 'Top 8' && teamWrites(await wr()).length === 0, JSON.stringify(mad));
  await reset(); await ev("deleteCompetition(" + JSON.stringify(mcairo.id) + "); true"); await sleep(800);
  mad = await docAt(A1);
  ok('mobile competitions: deleting an own competition removes it and its result entry', mad.addCompetitions.length === 1 && !(mcairo.id in (mad.competitionResults || {})));
  await reset();
  await ev("crActiveCompId = 'c1'; openCompResultSheet(); document.getElementById('cr-placement').value = 'Top 4'; document.getElementById('cr-notes').value = 'Strong pool'; saveCompResultMobile(); true"); await sleep(800);
  mad = await docAt(A1);
  ok('mobile results: -> competitionResults.c1 {target "", result Top 4, notes}; team doc has no result', eq(mad.competitionResults.c1, { target: '', result: 'Top 4', notes: 'Strong pool' }) && teamWrites(await wr()).length === 0);
  await reset();
  await ev("crActiveCompId = 'c1'; openCompResultSheet(); document.getElementById('cr-notes').value = " + JSON.stringify('x'.repeat(1001)) + "; saveCompResultMobile(); true"); await sleep(800);
  ok('mobile results: notes over 1000 characters refused (notice, nothing written)', (await wr()).length === 0 && (await alerts()).some(a => /1000/.test(a)));
  await ev("crActiveCompId = 'c1'; openCompResultSheet(); document.getElementById('cr-notes').value = 'Strong pool'; saveCompResultMobile(); true"); await sleep(500);
  // --- mobile: the reset button on a changed week row never covers its labels / event dots (bounding boxes, 390px)
  await reset(); await ev("crActiveCompId = 'c1'; openCompResultSheet(); document.getElementById('cr-placement').value = 'Round 128'; saveCompResultMobile(); true"); await sleep(800); await ev("goTab('sezona'); true"); await sleep(500);
  ok('mobile: a result alone never marks the week row (no outline, no reset) - results are always the athlete\'s own', (await count('#sezona-content .tl-week.ath-diff[data-ath-diff="comp"]')) === 0);
  await ev("editCompFieldMob('c1','target','Final'); goTab('sezona'); true"); await sleep(800);
  { const o = JSON.parse(await ev(PROBE + "('#sezona-content .tl-week.ath-diff[data-ath-diff=\"comp\"]')"));
    const row = await ev("(function(){var r=document.querySelector('#sezona-content .tl-week.ath-diff[data-ath-diff=\"comp\"]'),b=r.querySelector('.ath-reset').getBoundingClientRect(),ev=r.querySelector('.tl-wevents').getBoundingClientRect();return JSON.stringify({evOverlap:!(ev.right<=b.left||b.right<=ev.left||ev.bottom<=b.top||b.bottom<=ev.top),w:window.innerWidth,over:document.documentElement.scrollWidth>document.documentElement.clientWidth+1})})()").then(JSON.parse);
    ok('mobile 390px: the reset button of a changed week sits at the row\'s top-right corner; no label, date or event dot overlaps it; the row keeps its purple outline; no horizontal overflow', !o.err && o.insideCell && o.topRight && o.overlap === 0 && o.labelsInCell && !row.evOverlap && !row.over && row.w === 390 && (await ev("getComputedStyle(document.querySelector('#sezona-content .tl-week.ath-diff[data-ath-diff=\"comp\"]')).outlineColor")) === 'rgb(124, 58, 237)', JSON.stringify([o, row])); }
  // --- individual target (mobile): greyed team fallback, own target stored in competitionResults
  await reset(); await ev("athResetComp('c1'); crActiveCompId = 'c1'; openCompResultSheet(); document.getElementById('cr-placement').value = ''; document.getElementById('cr-notes').value = ''; saveCompResultMobile(); true"); await sleep(800); await reset(); await ev("renderCompetitionsList(); true");
  ok('mobile target fallback: no own target -> empty target, team target Top 8 as the fallback ("Team: Top 8" greyed in the list, empty option "Team: T8 – Top 8"); the team result Final is not inherited', (await ev("competitions[0].target")) === '' && (await ev("competitions[0].teamTarget")) === 'Top 8' && !(await ev("competitions[0].result")) && (await ev("document.querySelectorAll('#comp-list .ath-team-tgt, #comp-list-mob .ath-team-tgt').length || document.querySelectorAll('.ath-team-tgt').length")) >= 1 && (await ev("(function(){var s=document.querySelector('#comp-edit-mob-c1 select');return s.options[0].textContent+'|'+s.value+'|'+s.style.color})()")) === 'Team: T8 – Top 8||rgb(156, 163, 175)');
  await ev("editCompFieldMob('c1','target','Final'); true"); await sleep(800);
  mad = await docAt(A1);
  ok('mobile own target Final: stored in competitionResults.c1 {Final, "", ""}; shown normally with the "changed" mark; team doc untouched', eq(mad.competitionResults.c1, { target: 'Final', result: '', notes: '' }) && (await ev("document.querySelectorAll('#comp-edit-mob-c1').length")) === 1 && (await ev("document.querySelectorAll('.ath-chg').length")) >= 1 && teamWrites(await wr()).length === 0 && (await docAt(T1)).competitions[0].target === 'Top 8' && (await docAt(T1)).competitions[0].result === 'Final');
  await ev("editCompFieldMob('c1','target',''); true"); await sleep(800);
  mad = await docAt(A1);
  ok('mobile own target cleared: the entry is gone and the greyed team target shows again', !('c1' in (mad.competitionResults || {})) && (await ev("document.querySelectorAll('.ath-team-tgt').length")) >= 1 && (await ev("document.querySelectorAll('.ath-chg').length")) === 0);
  await reset();
  // weekly
  await reset(); await ev("goTab('nedeljni'); true"); await sleep(600);
  ok('mobile weekly: this week (week 3) shows Ali\'s week - team Sunday technical, Monday none (individual rest), Tuesday recovery; purple on the two individual days; banner with the name', (await ev("sessions[" + JSON.stringify(wk(2, 0)) + "][0].type")) === 'technical' && (await ev("!sessions[" + JSON.stringify(wk(2, 1)) + "]")) && (await ev("sessions[" + JSON.stringify(wk(2, 2)) + "][0].type")) === 'recovery' && (await count('#week-strip .ath-diff')) === 2 && /Ali Senior/.test(await txt('#micro-athlete-banner')));
  ok('mobile weekly: nothing written by viewing', (await wr()).length === 0);
  await ev("sessions[" + JSON.stringify(wk(2, 3)) + "] = [{ name: 'Footwork', type: 'technical', dur: 40, rpe: 5, note: '', exercises: [], status: 'published', weekIdx: 2, dayKey: 'Wed' }]; saveSessionToFirestore(" + JSON.stringify(wk(2, 3)) + ", sessions[" + JSON.stringify(wk(2, 3)) + "][0], true); true"); await sleep(900);
  w = await wr();
  ok('mobile weekly: a session save writes days/' + wk(2, 3) + ' of THIS athlete only (no microcycle, no team doc)', w.length === 1 && w[0].path === A1 + '/days/' + wk(2, 3) && w[0].data.sessions[0].label === 'Footwork' && w[0].data.athleteUid === 'a1' && teamWrites(w).length === 0, JSON.stringify(w.map(x => x.path)));
  await reset(); await ev("editingISO = " + JSON.stringify(wk(2, 3)) + "; deleteSession(); true"); await sleep(900);
  w = await wr();
  ok('mobile weekly: deleting that session (back to the team\'s empty day) deletes the day document', w.length === 1 && w[0].op === 'delete' && w[0].path === A1 + '/days/' + wk(2, 3));
  await reset(); await ev("editingISO = " + JSON.stringify(wk(2, 1)) + "; sessions[editingISO] = [{ name: 'Lift', type: 'strength', dur: 45, rpe: 7, note: '', exercises: [], status: 'published', weekIdx: 2, dayKey: 'Mon' }]; saveSessionToFirestore(editingISO, sessions[editingISO][0], true); true"); await sleep(900);
  w = await wr();
  ok('mobile weekly: editing a day that already has an individual day updates that day only (reason "Knee" kept)', w.length === 1 && w[0].path === A1 + '/days/' + wk(2, 1) && w[0].data.reason === 'Knee' && w[0].data.sessions[0].label === 'Lift');
  await reset(); await ev("sessions[" + JSON.stringify(wk(2, 1)) + "] = []; delete sessions[" + JSON.stringify(wk(2, 1)) + "]; saveSessionToFirestore(" + JSON.stringify(wk(2, 1)) + ", null); true"); await sleep(900);
  ok('mobile weekly: guardedness - team microcycle week_2 never written during any of the above', teamWrites(await wr()).length === 0 && teamWrites(w).length === 0);
  ok('mobile: no horizontal overflow at 390px in athlete mode', await ev("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"));
  await ev("goTab('sezona'); true"); await sleep(300); await mNone();
  ok('mobile "— None —": back to the team plan (team phases, 2 competitions, banner hidden, no marks)', (await ev('JSON.stringify(weekPhases)')) === JSON.stringify(D[T1].weekPhases) && (await ev('competitions.length')) === 2 && (await ev("document.getElementById('athlete-mode-banner').style.display")) === 'none' && (await count('.ath-diff')) === 0);
  ok('no uncaught page errors (mobile head coach)', errors.length === 0, errors[0]);
  // assistant
  role = 'assistantCoach'; errors.length = 0;
  await open(MOB, 'en', mReady); await sleep(1500);
  await ev("goTab('sezona'); true"); await waitFor("!!document.getElementById('indiv-select')");
  await reset(); await mPick('a1');
  ok('mobile assistant: sees the athlete\'s season (same marks) with a "View only" banner; no reset buttons / Restore', (await ev('seasonMode.readOnly')) && /View only/.test(await txt('#athlete-mode-banner')) && (await count('.ath-reset')) === 0 && (await count('#ath-skipped [data-restore]')) === 0 && (await count('#sezona-content [data-ath-diff="comp"]')) === 1);
  await ev("enterPhaseEditMode(); addCompetition(); crActiveCompId = 'c1'; saveCompResultMobile(); editCompPrioMob('c1', 'C'); deleteCompetition('c2'); sessions[" + JSON.stringify(wk(2, 3)) + "] = [{ name: 'x', type: 'technical', dur: 30, rpe: 3, note: '', exercises: [], status: 'published', weekIdx: 2, dayKey: 'Wed' }]; publishSession(); deleteSession(); true"); await sleep(900);
  ok('mobile assistant: every edit entry point is blocked (notice) and nothing is written', (await wr()).length === 0 && (await ev("phaseEditMode")) === false && (await alerts()).some(a => /View only/.test(a)));
  ok('no uncaught page errors (mobile assistant)', errors.length === 0, errors[0]);

  console.log(results.filter(Boolean).length + '/' + results.length + ' passed');
  chrome.kill(); process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error('crashed', e); process.exit(1); });
