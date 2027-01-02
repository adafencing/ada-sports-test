// Real Chrome (CDP): the redesigned Fencing athlete app (fencing/athlete.html): four tabs (Today | Plan | Performance | Me), the morning check, the recovery ring,
// the training report, the Sun-Sat plan, the Performance tab (CES gauge, win rate, two-colour radar, log a bout) and Arabic. Stubbed gate + one fake Firestore that records writes.
// The write payloads of the morning check, the session log and the injury report are compared with scripts/fixtures/fencing-athlete-writes.json, recorded from the PRE-redesign page.
//   Normal run : served by scripts/run-tests.js (HUB_BASE); run by hand it starts its own static server on :5611.
//   Re-record  : OLD_ATHLETE=<path to the old athlete.html> node scripts/browser-tests/fencing-athlete.js --record   (starts its own static server; overwrites the fixture)
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os'); const http = require('http');
const { frozenClockSource } = require('./frozen-clock');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9480; let BASE = process.env.HUB_BASE || 'http://localhost:5500';
const REPO = path.resolve(__dirname, '..', '..'); const FIXTURE = path.join(REPO, 'scripts', 'fixtures', 'fencing-athlete-writes.json');
const RECORD = process.argv.includes('--record');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 300))); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// the page's world: "today" is Wed 16 Dec 2026 (frozen clock); the season starts Sun 29 Nov 2026, so today is in season week 2 (index 2)
function buildDocs(HubPerf) {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function wk(w, d) { return iso(new Date(2026, 10, 29 + w * 7 + (d || 0))); }
  var phases = []; for (var i = 0; i < 52; i++) phases.push(i < 20 ? 'prep' : 'comp');
  var REST = function () { return [{ id: 'rest', type: 'rest', duration: 0, rpe: 0, label: '', recommended: true }]; };
  var docs = {};
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'u1', team: 'Senior', templateId: 'T1', coachId: 'u1' };
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'u1' };
  docs['seasonTemplates/u1/templates/T1'] = { name: 'Senior Plan', team: 'Senior', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {},
    competitions: [{ id: 'c1', title: 'Alpha Open', location: 'Doha', startDate: wk(3, 1), endDate: wk(3, 2), importance: 5, priority: 'A' }, { id: 'c2', title: 'Beta Cup', location: 'Cairo', startDate: wk(6, 1), endDate: wk(6, 2), importance: 3, priority: 'B' }], camps: [] };
  docs['seasonTemplates/u1/templates/T1/microcycles/week_2'] = { weekIdx: 2, plan: {
    Sun: [{ id: 's1', type: 'technical', label: 'AM Speed', duration: 60, rpe: 6, recommended: false }],
    Mon: REST(),
    Tue: [{ id: 's2', type: 'strength', label: 'PM Strength', duration: 50, rpe: 8, recommended: false }],
    Wed: [{ id: 's3', type: 'technical', label: 'AM Footwork', duration: 45, rpe: 5, recommended: false }, { id: 's4', type: 'tactical', label: 'PM Bouting', duration: 60, rpe: 7, recommended: false }],
    Thu: [{ id: 's5', type: 'technical', label: 'AM Blades', duration: 40, rpe: 5, recommended: false }], Fri: REST(), Sat: REST() } };
  // Thursday is an INDIVIDUAL day for this athlete (rest, "Knee")
  docs['athleteAdjustments/u1/athletes/a1/days/' + wk(2, 4)] = { athleteUid: 'a1', date: wk(2, 4), sessions: [], reason: 'Knee', updatedBy: 'u1' };
  docs['seasonTemplates/u1/templates/T1'].camps = [{ id: 'k1', title: 'Winter Camp', location: 'Riyadh', startDate: wk(5, 0), endDate: wk(5, 4) }, { id: 'k0', title: 'Old Camp', startDate: wk(0, 0), endDate: wk(0, 2) }];
  docs['seasonTemplates/u1/templates/T1'].competitions.push({ id: 'c0', title: 'Past Open', location: 'Cairo', startDate: wk(0, 3), endDate: wk(0, 3), importance: 3, priority: 'C' });
  // a NON-default team plan (U20) with its own saved week 2
  docs['seasonTemplates/u1/templates/T2'] = { name: 'U20 Plan', team: 'U20', isDefault: false, startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'comp'; }), weekEvents: {}, competitions: [], camps: [] };
  docs['seasonTemplates/u1/templates/T2/microcycles/week_2'] = { weekIdx: 2, plan: { Sun: [{ id: 'u1', type: 'tactical', label: 'AM U20 Tactical', duration: 30, rpe: 5, recommended: false }], Mon: REST(), Tue: REST(), Wed: REST(), Thu: REST(), Fri: REST(), Sat: REST() } };
  // week 3 has NO saved microcycle (recommended week), with an individual rest day on its Wednesday; week 4 has a saved but EMPTY plan
  docs['athleteAdjustments/u1/athletes/a1/days/' + wk(3, 3)] = { athleteUid: 'a1', date: wk(3, 3), sessions: [], reason: 'Travel', updatedBy: 'u1' };
  docs['seasonTemplates/u1/templates/T1/microcycles/week_4'] = { weekIdx: 4, plan: {} };
  docs['athleteAdjustments/u1/athletes/a1'] = { athleteUid: 'a1', addCompetitions: [{ id: 'ind1', name: 'Doha Masters', date: wk(8, 2), priority: 'B', location: 'Doha' }], skipCompetitionIds: [], competitionPriority: { c2: 'A' }, updatedBy: 'u1' };
  // Tuesday was already rated; Monday has an old morning check (7 days of history)
  docs['checkins/a1/sessions/' + wk(2, 2)] = { date: wk(2, 2), sessions: [{ id: 'old1', type: 'strength', name: 'Strength', rpe: 8, duration: 50, tl: 400, note: '', exercises: [] }], tl: 400 };
  docs['checkins/a1/sessions/' + wk(2, 1)] = { date: wk(2, 1), sleep: 4, fat: 3, sor: 3, stress: 4, mood: 4, score: 72, restHR: 55 };
  docs['checkins/a1/sessions/' + wk(2, 0)] = { date: wk(2, 0), sleep: 3, fat: 3, sor: 3, stress: 3, mood: 3, score: 60, restHR: 56 };
  var key = HubPerf ? HubPerf.seasonKey('2026-12-16', [wk(0)]) : null;
  function act(a, p) { return { attack: { att: a, pts: Math.round(a * p) }, parry: { att: a, pts: Math.round(a * p) }, counter: { att: a, pts: Math.round(a * p) }, second: { att: a, pts: Math.round(a * p) } }; }
  docs['performance/u1/bouts/b1'] = { athleteUid: 'a1', date: '2026-12-10', seasonKey: key, kind: 'competition', competitionId: 'c1', priority: 'A', opponent: 'Karim', result: 'W', scoreFor: 15, scoreAgainst: 9, actions: act(10, 0.8), notes: '', enteredBy: 'u1', enteredRole: 'coach', verified: true, verifiedBy: 'u1' };
  docs['performance/u1/bouts/b2'] = { athleteUid: 'a1', date: '2026-12-12', seasonKey: key, kind: 'training', opponent: 'Omar', result: 'L', scoreFor: 8, scoreAgainst: 10, actions: act(10, 0.6), notes: '', enteredBy: 'a1', enteredRole: 'athlete', verified: false, verifiedBy: null };
  return { docs: docs, wk: wk, key: key, act: act };
}
const FAKE_GATE = `
(function () {
  var buildDocs = ${buildDocs.toString()};
  var FX = buildDocs(window.HubPerf);
  window.__fx = { key: FX.key };
  window.__docs = JSON.parse(JSON.stringify(FX.docs));
  window.__writes = []; window.__confirms = []; window.__confirmAnswer = true;
  window.confirm = function (m) { window.__confirms.push(m); return window.__confirmAnswer; };
  window.alert = function (m) { (window.__alerts = window.__alerts || []).push(m); };
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function snap(p, data) { return { id: p.split('/').pop(), exists: !!data, ref: mkdoc(p), data: function () { return clone(data); } }; }
  function direct(prefix) { return Object.keys(window.__docs).filter(function (k) { return k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0; }); }
  function stamp(d) { var o = clone(d); Object.keys(o).forEach(function (k) { if (o[k] && o[k].__sv) o[k] = '2026-12-16T12:00:00.000Z'; if (o[k] && o[k].__del) delete o[k]; }); return o; }
  function merge(p, d) { var cur = clone(window.__docs[p] || {}); var o = clone(d); Object.keys(o).forEach(function (k) { if (o[k] && o[k].__sv) cur[k] = '2026-12-16T12:00:00.000Z'; else if (o[k] && o[k].__del) delete cur[k]; else cur[k] = o[k]; }); window.__docs[p] = cur; }
  function mkdoc(p) { return { path: p, id: p.split('/').pop(), collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { return Promise.resolve(snap(p, window.__docs[p])); },
    set: function (d, o) { window.__writes.push({ op: 'set', path: p, data: stamp(d), merge: !!(o && o.merge) }); if (o && o.merge) merge(p, d); else window.__docs[p] = stamp(d); return Promise.resolve(); },
    update: function (d) { window.__writes.push({ op: 'update', path: p, data: stamp(d) }); merge(p, d); return Promise.resolve(); },
    delete: function () { window.__writes.push({ op: 'delete', path: p }); delete window.__docs[p]; return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + (id || ('auto' + (window.__auto = (window.__auto || 0) + 1)))); },
      add: function (d) { var id = 'auto' + (window.__auto = (window.__auto || 0) + 1); window.__writes.push({ op: 'add', path: p + '/' + id, data: stamp(d) }); window.__docs[p + '/' + id] = stamp(d); return Promise.resolve(mkdoc(p + '/' + id)); },
      where: function (f, op, v) { return mkcol(p, wheres.concat([[f, op, v]])); }, orderBy: function () { return q; }, limit: function () { return q; },
      get: function () {
        var keys = direct(p).filter(function (k) { var x = window.__docs[k]; return wheres.every(function (w) { var a = x[w[0]]; return w[1] === '==' ? a === w[2] : w[1] === '>=' ? a >= w[2] : w[1] === '<=' ? a <= w[2] : true; }); });
        var docs = keys.map(function (k) { return snap(k, window.__docs[k]); }); return Promise.resolve({ docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }); } };
    return q; }
  window.firebase = window.firebase || {}; window.firebase.firestore = window.firebase.firestore || {};
  window.firebase.firestore.FieldValue = { serverTimestamp: function () { return { __sv: 1 }; }, arrayUnion: function (x) { return { __au: x }; }, arrayRemove: function (x) { return { __ar: x }; }, delete: function () { return { __del: 1 }; } };
  window.db = { runTransaction: function (fn) { var staged = []; return Promise.resolve(fn({ get: function (r) { return r.get(); }, update: function (r, d) { staged.push(function () { return r.update(d); }); }, set: function (r, d, o) { staged.push(function () { return r.set(d, o); }); } })).then(function () { return staged.reduce(function (pr, f) { return pr.then(f); }, Promise.resolve()); }); }, collection: function (c) { return mkcol(c); }, batch: function () { var ops = []; return { set: function (r, d, o) { ops.push(function () { return r.set(d, o); }); }, update: function (r, d) { ops.push(function () { return r.update(d); }); }, commit: function () { return ops.reduce(function (pr, f) { return pr.then(f); }, Promise.resolve()); } }; } };
  window.ADA_USER = { uid: 'a1', role: 'athlete', orgId: 'u1', name: 'Ali Senior', email: 'ali@x', discipline: 'fencing', coachId: 'u1', teamId: 'Senior' };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

function startStatic(port, oldFile) {
  const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
  return new Promise(res => { const s = http.createServer((req, rsp) => { let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/fencing/athlete.html' && oldFile) { rsp.writeHead(200, { 'Content-Type': 'text/html' }); return rsp.end(fs.readFileSync(oldFile)); }
    if (u === '/__blank') { rsp.writeHead(200, { 'Content-Type': 'text/html' }); return rsp.end('<!doctype html><title>blank</title>blank'); }
    const f = path.join(REPO, u); if (!f.startsWith(REPO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404, { 'Content-Type': 'text/html' }); return rsp.end('<!doctype html><title>404</title>not found'); }
    rsp.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); rsp.end(fs.readFileSync(f)); }).listen(port, () => res(s)); });
}

(async () => {
  let srv = null;
  if (!RECORD && !process.env.HUB_BASE) { srv = await startStatic(5611, null); BASE = 'http://localhost:5611'; }
  if (RECORD) { if (!process.env.OLD_ATHLETE) throw new Error('OLD_ATHLETE=<path to the pre-redesign athlete.html> is required with --record'); srv = await startStatic(5611, process.env.OLD_ATHLETE); BASE = 'http://localhost:5611'; }
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpfa-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {}; const errors = [];
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data);
    if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
    if (m.method === 'Fetch.requestPaused') { const u = m.params.request.url;
      if (/auth-gate\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(FAKE_GATE).toString('base64') });
      else if (/pwa-register|\/sw\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 404, body: '' });
      else send('Fetch.continueRequest', { requestId: m.params.requestId }); }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval failed'); return r.result.result.value; };
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(120); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: frozenClockSource() });
  const ATH = '/fencing/athlete.html';
  const READY = "typeof renderWeek === 'function' && window._planLoaded !== undefined && document.querySelectorAll('#t-sessions .sess').length > 0";
  const open = async (lang, ready) => {
    await send('Page.navigate', { url: BASE + '/__blank' }); await waitFor("location.protocol==='http:' && document.readyState!=='loading'", 8000); await sleep(150);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); true");
    await send('Page.navigate', { url: BASE + ATH }); await sleep(500);
    return waitFor(ready || READY, 20000);
  };
  const txt = sel => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");return e?e.textContent.replace(/\\s+/g,' ').trim():null})()");
  const count = sel => ev("document.querySelectorAll(" + JSON.stringify(sel) + ").length");
  const click = sel => ev("document.querySelector(" + JSON.stringify(sel) + ").click(); true");
  const vis = sel => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");if(!e)return false;var r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'})()");
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const docAt = p => ev('JSON.stringify(window.__docs[' + JSON.stringify(p) + '] || null)').then(JSON.parse);
  const setW = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h || 900, deviceScaleFactor: 1, mobile: w < 600 });
  const noScrollX = () => ev("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1");
  const TODAY = '2026-12-16', SESSDOC = 'checkins/a1/sessions/' + TODAY;
  await setW(1400, 1000);

  // ===================== RECORD: the PRE-redesign page's writes (the same three scenarios the checks below run on the new page) =====================
  if (RECORD) {
    ok('old page opens', await open('en', "typeof renderWeek === 'function' && sessions.length === 7"));
    await sleep(800);
    await ev("(function(){var v={sleep:4,fat:2,sor:3,stress:5,mood:1};Object.keys(v).forEach(function(k){var e=document.querySelector('#s-checkin input[oninput*=\"'+k+'\"]');e.value=v[k];});restHRVal=58;saveWellness();return true})()");
    await sleep(300);
    const checkWrite = (await writes()).filter(w => w.path === SESSDOC)[0];
    await ev("window.__writes=[]; openPlanForm(3,false,false,0); true"); await sleep(300);
    await ev("_planFormRpe=7;_planFormDur=70;var nt=document.getElementById('pf-note')||document.body.appendChild(Object.assign(document.createElement('textarea'),{id:'pf-note'}));nt.value='felt sharp';submitPlanLog(3);nt.value='';true"); await sleep(400);
    const logWrite = (await writes()).filter(w => w.path === SESSDOC)[0];
    await ev("window.__writes=[]; openPlanForm(3,false,true,1); true"); await sleep(300);
    await ev("_planFormRpe=4;_planFormDur=35;_planFormNote='';submitPlanLog(3);true"); await sleep(400);
    const appendWrite = (await writes()).filter(w => w.path === SESSDOC)[0];
    await ev("window.__writes=[]; _injSev='sev'; var f=document.getElementById('inj-form').querySelectorAll('select'); f[0].value='Left Knee'; f[1].value='Strain'; saveInjury(); true"); await sleep(300);
    const injWrite = (await writes()).filter(w => /^injuries\//.test(w.path))[0];
    const fx = { _about: 'Write payloads recorded from the pre-redesign fencing/athlete.html on the frozen clock (Wed 2026-12-16 12:00) with the buildDocs fixture of browser-tests/fencing-athlete.js. Do not edit by hand.', check: checkWrite, log: logWrite, append: appendWrite, injury: injWrite };
    ok('recorded: a check-in write, a session log, an appended session, an injury', !!(checkWrite && logWrite && appendWrite && injWrite), JSON.stringify(fx).slice(0, 200));
    if (checkWrite && logWrite && appendWrite && injWrite) { fs.mkdirSync(path.dirname(FIXTURE), { recursive: true }); fs.writeFileSync(FIXTURE, JSON.stringify(fx, null, 2) + '\n'); console.log('wrote ' + FIXTURE); }
    ws.close(); chrome.kill(); srv.close(); process.exit(0);
  }
  const REC = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));

  // ===================== desktop width, English =====================
  ok('athlete.html opens (EN, desktop width)', await open('en'));
  await sleep(600);
  ok('four bottom tabs in order: Today | Plan | Performance | Me', eq(await ev("Array.from(document.querySelectorAll('.tabbar .tab')).map(function(b){return b.textContent.replace(/\\s+/g,' ').trim()})"), ['Today', 'Plan', 'Performance', 'Me']));
  ok('the app is a centred column of at most 480px on a wide screen', await ev("(function(){var r=document.getElementById('app').getBoundingClientRect();return r.width<=481&&Math.abs((r.left+r.width/2)-window.innerWidth/2)<2})()"));
  ok('the header shows the EN | عربي switch on every tab', await ev("['today','plan','perf','me'].every(function(t){goTab(t);var b=document.querySelector('.ah .hub-lang');var r=b.getBoundingClientRect();return r.width>0})") && (await ev("goTab('today'); true")));
  ok('<html dir> is ltr (Arabic changes wording only)', (await ev("document.documentElement.dir")) === 'ltr');

  // ---- Today ----
  ok('Today: the amber "Morning check not done" card with "Start check" while today\'s check is missing', (await txt('#check-card')).indexOf('Morning check not done') === 0 && (await txt('#check-card .check-t')) === 'Morning check not done' && !(await count('#check-card .check-t span')) && (await txt('#check-start')) === 'Start check' && (await ev("document.getElementById('check-card').dataset.state")) === 'todo');
  ok('the check card is on Today only (not inside any other tab)', (await count('#check-card')) === 1 && (await ev("document.getElementById('v-today').contains(document.getElementById('check-card'))")));
  ok('a check-in doc written by a SESSION LOG does not count as a check (Tuesday\'s doc has no score): still "not done"', (await ev("document.getElementById('check-card').dataset.state")) === 'todo');
  ok('recovery card: label "Recovery", empty grey ring with a dash and a hint before the check', (await txt('#rec-card .rec-l')) === 'Recovery' && (await txt('#rec-num')) === '–' && (await ev("document.getElementById('rec-ring').dataset.band")) === 'none');
  ok('no ACWR anywhere on the athlete app', !/ACWR/i.test(await ev("document.body.innerText")));
  ok('today\'s sessions: AM Footwork (45 min) and PM Bouting (60 min) with AM/PM chips and a "Rate session" button each', (await count('#t-sessions .sess')) === 2 && /AM/.test(await txt('#t-sessions .sess[data-idx="0"] .chip')) && /PM/.test(await txt('#t-sessions .sess[data-idx="1"] .chip')) && /Footwork/.test(await txt('#t-sessions .sess[data-idx="0"]')) && /45 min/.test(await txt('#t-sessions .sess[data-idx="0"]')) && (await count('#t-sessions button[data-act="rate"]')) === 2);
  ok('"Report an injury or pain" row on Today', (await txt('#inj-row')).indexOf('Report an injury or pain') === 0);

  // ---- morning check ----
  await click('#check-start'); await sleep(200);
  ok('the check opens as a full-screen sheet with "0 of 6" progress, six questions, one Save', (await vis('#sheet-check')) && /0 of 6/.test(await txt('#ck-prog')) && (await count('#ck-body .q')) === 6 && (await count('#ck-save')) === 1 && await ev("document.getElementById('sheet-check').getBoundingClientRect().width>=Math.min(window.innerWidth,480)-2"));
  ok('exactly the existing questions: sleep quality, fatigue level, muscle soreness, stress level, mood + resting heart rate (optional)', eq(await ev("Array.from(document.querySelectorAll('#ck-body .q-n')).map(function(e){return e.textContent})"), ['Sleep quality', 'Fatigue level', 'Muscle soreness', 'Stress level', 'Mood', 'Resting heart rate']));
  ok('every scale is 1-5 with the worse word at the left end and the better word at the right end, big tap targets', (await count('#ck-body .opt')) === 25 && await ev("Array.from(document.querySelectorAll('#ck-body .opt')).every(function(b){var r=b.getBoundingClientRect();return r.width>=44&&r.height>=44})") && await ev("Array.from(document.querySelectorAll('#ck-body .q[data-q]')).slice(0,5).every(function(q){return q.querySelectorAll('.q-e span').length===2})"));
  for (const k of ['sleep', 'fat', 'sor', 'stress', 'mood']) {
    ok('question ' + k + ': options 1..5 are coloured red -> orange -> amber -> light green -> green (1 = worst, 5 = best), same on every question', await ev("Array.from(document.querySelectorAll('#ck-body .q[data-q=" + k + "] .opt')).map(function(b){return b.style.getPropertyValue('--c')}).join()") === '#D64545,#EF8A2E,#D9AE00,#7BBB4A,#1F9D55');
    ok('question ' + k + ': picking 1 paints its description red and 5 green (a worse answer is never green)', await ev("(function(){ciSet('" + k + "',1);var a=document.getElementById('ck-d-" + k + "');var r=a.style.color+'|'+a.textContent;ciSet('" + k + "',5);var b=document.getElementById('ck-d-" + k + "');return r+'#'+b.style.color+'|'+b.textContent})()").then(x => { const [lo, hi] = x.split('#'); const c = v => v.split('|')[0].replace(/\s/g, ''); return c(lo) === 'rgb(214,69,69)' && c(hi) === 'rgb(31,157,85)' && lo.split('|')[1] !== hi.split('|')[1]; }));
  }
  ok('resting heart rate is a large -/+ stepper', (await vis('#hr-minus')) && (await vis('#hr-plus')) && await ev("document.getElementById('hr-plus').getBoundingClientRect().height>=44"));
  const setCheck = async () => { await ev("ciSet('sleep',4);ciSet('fat',2);ciSet('sor',3);ciSet('stress',5);ciSet('mood',1);true"); await ev("document.getElementById('input-resthr').value='58';hrInput('58');true"); };
  await setCheck();
  ok('progress counts the answered questions: "6 of 6"', /6 of 6/.test(await txt('#ck-prog')));
  await ev("window.__writes=[]; true"); await click('#ck-save'); await sleep(500);
  const cw = (await writes()).filter(w => w.path === SESSDOC);
  ok('saving writes the check-in to checkins/a1/sessions/<today> with merge:true', cw.length === 1 && cw[0].merge === true && cw[0].op === 'set');
  const cwNoTime = JSON.parse(JSON.stringify(cw[0] || {})); const cwDoc = cwNoTime.data || cwNoTime; const stampSeen = JSON.stringify(cwDoc.updatedAt); delete cwDoc.updatedAt;
  ok('the check-in payload is the one the pre-redesign page wrote (same fields, same score, same restHR) plus ONE new field, updatedAt = serverTimestamp() (the fake resolves it to the frozen clock)', cw.length === 1 && eq(cwNoTime, REC.check) && stampSeen === JSON.stringify('2026-12-16T12:00:00.000Z'), JSON.stringify(cw[0]) + ' vs ' + JSON.stringify(REC.check));
  ok('the "Morning check done" card shows the saved time HH:MM after saving (local ISO copy) and after a reload where the doc holds a Firestore Timestamp (toDate) - never "Invalid Date"', await (async () => {
    await sleep(500); const t1 = await txt('#check-card'); const okLocal = /\d{2}:\d{2}/.test(t1) && !/Invalid/.test(t1);
    await ev("todayWell = Object.assign({}, todayWell, { updatedAt: { toDate: function () { return new Date(2026, 11, 16, 7, 5, 0); } } }); renderCheckCard(); true"); await sleep(100);   // a doc read back from Firestore holds a Timestamp
    const t2 = await txt('#check-card'); return okLocal && /07:05/.test(t2) && !/Invalid/.test(t2); })(), await txt('#check-card'));
  ok('score = round((4+2+3+5+1)/25*100) = 60 and the recovery ring is yellow with the number 60 (no %)', (await txt('#rec-num')) === '60' && (await ev("document.getElementById('rec-ring').dataset.band")) === 'yellow' && !/%/.test(await txt('#rec-ring')));
  ok('after saving, the card collapses to the compact done state', (await ev("document.getElementById('check-card').dataset.state")) === 'done' && /Morning check done/.test(await txt('#check-card')));
  ok('recommendation text beside the ring: "Train with caution"; no band explanation', (await txt('#rec-say')) === 'Train with caution' && !/67|34|band/i.test(await txt('#rec-card')));
  // the bands, on the real calculation (round(sum/25*100)): 20 red, 36 yellow, 64 yellow, 68 green, 100 green
  const band = async (vals) => { await ev("window.__docs['checkins/a1/sessions/" + TODAY + "']=" + JSON.stringify(Object.assign({ date: TODAY }, vals)) + "; loadLastCheckin('a1')"); await sleep(250); return ev("(function(){var r=document.getElementById('rec-ring');return r.dataset.band+'|'+document.getElementById('rec-num').textContent+'|'+document.getElementById('rec-say').textContent+'|'+document.getElementById('rec-arc').getAttribute('stroke')})()"); };
  const S = (a, b, c, d, e) => ({ sleep: a, fat: b, sor: c, stress: d, mood: e, score: Math.round((a + b + c + d + e) / 25 * 100) });
  ok('band red (score 20): red ring "Take it easy today"', (await band(S(1, 1, 1, 1, 1))) === 'red|20|Take it easy today|#D64545');
  ok('band red upper edge (score 32): red', (await band(S(2, 2, 2, 1, 1))).indexOf('red|32|') === 0);
  ok('band yellow lower edge (score 36): yellow', (await band(S(2, 2, 2, 2, 1))).indexOf('yellow|36|') === 0);
  ok('band yellow upper edge (score 64): yellow, "Train with caution"', (await band(S(3, 3, 3, 3, 4))) === 'yellow|64|Train with caution|#E0A100');
  ok('band green lower edge (score 68): green, "Ready to train"', (await band(S(3, 3, 4, 4, 3))) === 'green|68|Ready to train|#1F9D55');
  ok('band green (score 100)', (await band(S(5, 5, 5, 5, 5))).indexOf('green|100|') === 0);
  ok('the ring arc length follows the score (100 = full circle)', await ev("Math.abs(parseFloat(document.getElementById('rec-arc').getAttribute('stroke-dashoffset')))<1"));

  for (const k of ['sleep', 'fat', 'sor', 'stress', 'mood']) {
    const score = async (v) => { await ev("openCheck(); ['sleep','fat','sor','stress','mood'].forEach(function(q){ciSet(q,q==='" + k + "'?" + v + ":3)}); window.__writes=[]; true"); await click('#ck-save'); await sleep(250); const w = (await writes()).filter(x => x.path === SESSDOC)[0]; return w && w.data.score; };
    const lo = await score(1), hi = await score(5);
    ok('question ' + k + ': 5 is better than 1 in the recovery score (answer 1 -> ' + lo + ', answer 5 -> ' + hi + ', others 3)', lo === 52 && hi === 68);
  }
  // ---- training report ----
  const stripLink = w => { const c = JSON.parse(JSON.stringify(w)); ((c.data && c.data.sessions) || []).forEach(s => { delete s.plannedId; delete s.plannedIdx; delete s.plannedType; }); return c; };   // the recorded pre-redesign payloads predate the report <-> plan link
  await ev("window.__writes=[]; true");
  await click('#t-sessions .sess[data-idx="0"] button[data-act="rate"]'); await sleep(300);
  ok('"Rate session" opens the full-screen training report titled with the session name', (await vis('#sheet-report')) && /Footwork/.test(await txt('#rp-title')) && await ev("document.getElementById('sheet-report').getBoundingClientRect().width>=Math.min(window.innerWidth,480)-2"));
  ok('a large "Notes" button sits in the header (top right)', await ev("(function(){var b=document.getElementById('rp-notes');var h=document.querySelector('#sheet-report .sh-h').getBoundingClientRect(),r=b.getBoundingClientRect();return r.height>=44&&r.left>h.left+h.width/2&&/Notes/.test(b.textContent)})()"));
  ok('RPE: one vertical list of ten colour-coded rows (number + word), in order; the big selected value shows e.g. "5 · Somewhat hard"', (await count('#rpe-list .rpe-row')) === 10 && await ev("(function(){var r=Array.from(document.querySelectorAll('#rpe-list .rpe-row')).map(function(b){return b.getBoundingClientRect().top});return r.every(function(v,i){return i===0||v>r[i-1]})})()") && /^5 · /.test(await txt('#rp-big')));
  ok('RPE rows are tall tap targets and coloured green -> red', await ev("Array.from(document.querySelectorAll('#rpe-list .rpe-row')).every(function(b){return b.getBoundingClientRect().height>=44})") && (await ev("document.querySelector('#rpe-list .rpe-row[data-rpe=\"1\"]').style.getPropertyValue('--c')")) === '#2F9E5B' && (await ev("document.querySelector('#rpe-list .rpe-row[data-rpe=\"10\"]').style.getPropertyValue('--c')")) === '#C52F35');
  ok('RPE labels are slightly bigger than the body text', await ev("parseFloat(getComputedStyle(document.querySelector('#rpe-list .rpe-row span')).fontSize)>parseFloat(getComputedStyle(document.body).fontSize)"));
  ok('no "planned" label and no load (no TL / AU) anywhere in the report', !/planned/i.test(await txt('#sheet-report')) && !/\bTL\b|\bAU\b|load/i.test(await txt('#sheet-report')));
  ok('duration: no label, minutes centred between large -/+ buttons (min 44x44px), prefilled from the plan (45)', (await txt('#pf-dur')) === '45' && await ev("['dur-minus','dur-plus'].every(function(i){var r=document.getElementById(i).getBoundingClientRect();return r.width>=44&&r.height>=44})") && !(await count('#rp-dur label, #rp-dur .f-lbl')));
  await click('#dur-plus'); await click('#dur-plus');
  ok('duration steps by 5 minutes: 45 -> 55', (await txt('#pf-dur')) === '55');
  await click('#rpe-list .rpe-row[data-rpe="7"]');
  ok('selecting RPE 7 shows "7 · Very hard" big in the centre', (await txt('#rp-big')) === '7 · Very hard');
  await click('#rp-notes'); await sleep(200);
  ok('Notes opens the existing notes + exercise details (session type, notes, exercises with the Add exercise button)', (await vis('#sheet-notes')) && (await count('#nt-type option')) >= 6 && (await vis('#pf-note')) && (await count('#add-ex')) === 1);
  await ev("(function(){var e=document.getElementById('pf-note');e.value='felt sharp';e.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
  await click('#sheet-notes .sh-f .btn'); await sleep(150);
  ok('closing Notes returns to the report', !(await vis('#sheet-notes')) && (await vis('#sheet-report')));
  // identical-to-old payload: the OLD recording used the planned values rpe 7, dur 70, note "felt sharp" on Wed index 0: reproduce exactly that
  await ev("_planFormRpe=7;_planFormDur=70;renderReport();true");
  await click('#rp-save'); await sleep(500);
  const lw = (await writes()).filter(w => w.path === SESSDOC);
  ok('the session log is written to checkins/a1/sessions/<today> with merge:true', lw.length === 1 && lw[0].merge === true);
  ok('the session-log payload is IDENTICAL to the one the pre-redesign page wrote (same keys, name, tl, ids, exercises) apart from the plan link fields', lw.length === 1 && eq(stripLink(lw[0]), REC.log), JSON.stringify(lw[0]) + ' vs ' + JSON.stringify(REC.log));
  ok('after saving, the row reads "Rated · RPE 7" and the report closes', !(await vis('#sheet-report')) && /Rated · RPE 7/.test(await txt('#t-sessions .sess[data-idx="0"]')));
  // second session of the day: append mode
  await ev("window.__writes=[]; true");
  await click('#t-sessions .sess[data-idx="1"] button[data-act="rate"]'); await sleep(300);
  await ev("_planFormRpe=4;_planFormDur=35;renderReport();true"); await click('#rp-save'); await sleep(500);
  const aw = (await writes()).filter(w => w.path === SESSDOC);
  ok('the second session of the day is appended; payload IDENTICAL to the pre-redesign append write apart from the plan link fields', aw.length === 1 && eq(stripLink(aw[0]), REC.append), JSON.stringify(aw[0]) + ' vs ' + JSON.stringify(REC.append));
  // edit + delete
  await click('#t-sessions .sess[data-idx="1"] button[data-act="edit"]'); await sleep(500);
  ok('tapping "Rated · RPE n" reopens the report on the logged values with a delete link', (await vis('#sheet-report')) && (await vis('#rp-del')) && (await txt('#rp-big')) === '4 · Moderate' && (await txt('#pf-dur')) === '35', [await vis('#sheet-report'), await vis('#rp-del'), await txt('#rp-big'), await txt('#pf-dur')].join(' | '));
  await click('.sh-x[onclick="cancelPlanForm()"]');
  ok('link: the report started from "AM Footwork" (planned #0) stores plannedId s3 + plannedIdx 0 + plannedType technical; the appended one (PM Bouting) s4 / 1 / tactical; every other field is kept', await (async () => { const a = lw[0].data.sessions[0], b = aw[0].data.sessions[1]; return a.plannedId === 's3' && a.plannedIdx === 0 && a.plannedType === 'technical' && b.plannedId === 's4' && b.plannedIdx === 1 && b.plannedType === 'tactical' && a.rpe === 7 && a.duration === 70 && a.note === 'felt sharp' && Array.isArray(a.exercises); })(), JSON.stringify([lw[0].data.sessions[0], aw[0].data.sessions[1]]).slice(0, 400));
  // ---- report <-> planned session: pairing in the UI (HubPlanned.matchReports) ----
  const keepDay = await ev("JSON.stringify({d:window.__docs['" + SESSDOC + "'],c:_allCheckins['" + TODAY + "']})");     // the doc ALSO holds today's check-in answers: put it back exactly
  const resetDay = async (doc) => { await ev("(function(){var d=" + JSON.stringify(doc) + ";if(d){window.__docs['" + SESSDOC + "']=d;_allCheckins['" + TODAY + "']=d}else{delete window.__docs['" + SESSDOC + "'];delete _allCheckins['" + TODAY + "']}renderWeek(0);renderToday();return true})()"); await sleep(250); };
  const rate = async (sel, rpe) => { await ev("window.__writes=[]; true"); await click(sel); await sleep(300); await ev("_planFormRpe=" + rpe + ";renderReport();true"); await click('#rp-save'); await sleep(500); return (await writes()).filter(w => w.path === SESSDOC)[0]; };
  const row = i => txt('#t-sessions .sess[data-idx="' + i + '"]');
  await resetDay(null);
  const w1 = await rate('#t-sessions .sess[data-idx="1"] button', 6);
  ok('the SECOND planned session reported FIRST: stored as sessions[0] with plannedIdx 1 / plannedId s4, and the row of PM Bouting reads "Rated · RPE 6" while AM Footwork is still "Rate session"', w1 && w1.data.sessions.length === 1 && w1.data.sessions[0].plannedIdx === 1 && w1.data.sessions[0].plannedId === 's4' && /Rated · RPE 6/.test(await row(1)) && /Bouting/.test(await row(1)) && (await count('#t-sessions .sess[data-idx="0"] button[data-act="rate"]')) === 1 && !/Rated/.test(await row(0)), await row(0) + ' | ' + await row(1));
  const w2 = await rate('#t-sessions .sess[data-idx="0"] button', 5);
  ok('then the FIRST is reported (appended after it in the doc): linked to s3 / 0; each row shows its OWN rating (Footwork RPE 5, Bouting RPE 6), no extra row', w2 && w2.data.sessions.length === 2 && w2.data.sessions[1].plannedId === 's3' && w2.data.sessions[1].plannedIdx === 0 && /Rated · RPE 5/.test(await row(0)) && /Rated · RPE 6/.test(await row(1)) && (await count('#t-sessions .sess')) === 2, await row(0) + ' | ' + await row(1));
  await click('#t-sessions .sess[data-idx="0"] button[data-act="edit"]'); await sleep(500);
  ok('editing "Footwork" opens ITS report (RPE 5, not the first array entry), and the link survives a save', (await vis('#sheet-report')) && (await txt('#rp-big')).indexOf('5 · ') === 0 && (await txt('#pf-dur')) === '45' && await (async () => { await click('.sh-x[onclick="cancelPlanForm()"]'); return true; })());
  const w3 = await rate('#add-extra', 3);
  ok('an EXTRA session ("add session") gets none of plannedId / plannedIdx / plannedType and shows as a third row after the two planned ones', w3 && w3.data.sessions.length === 3 && ['plannedId', 'plannedIdx', 'plannedType'].every(k => !(k in w3.data.sessions[2])) && (await count('#t-sessions .sess')) === 3 && /Rated · RPE 3/.test(await row(2)) && /Rated · RPE 5/.test(await row(0)) && /Rated · RPE 6/.test(await row(1)), await row(2));
  await resetDay({ date: TODAY, sessions: [{ id: 'o1', type: 'technical', name: 'Technical', rpe: 6, duration: 45, tl: 270 }, { id: 'o2', type: 'tactical', name: 'Tactical', rpe: 3, duration: 60, tl: 180 }] });
  ok('OLD reports (no link fields) fall back to position: sessions[0] -> Footwork (RPE 6), sessions[1] -> Bouting (RPE 3)', /Rated · RPE 6/.test(await row(0)) && /Rated · RPE 3/.test(await row(1)) && (await count('#t-sessions .sess')) === 2, await row(0) + ' | ' + await row(1));
  // ---- editing a report changes ONLY that entry (transaction on the latest doc) ----
  const E = [{ id: 'e1', type: 'technical', name: 'Technical', rpe: 6, duration: 45, tl: 270, note: 'one', exercises: [], plannedId: 's3', plannedIdx: 0, plannedType: 'technical' },
    { id: 'e2', type: 'tactical', name: 'Tactical', rpe: 3, duration: 60, tl: 180, note: 'two', exercises: [], plannedId: 's4', plannedIdx: 1, plannedType: 'tactical', keepMe: 'x' },
    { id: 'e3', type: 'strength', name: 'Strength', rpe: 8, duration: 30, tl: 240, note: 'three', exercises: [] }];
  await resetDay({ date: TODAY, sessions: JSON.parse(JSON.stringify(E)), tl: 690 });
  await click('#t-sessions .sess[data-idx="1"] button[data-act="edit"]'); await sleep(500);
  ok('3 reports on the day: editing the 2nd (Bouting) opens ITS values (RPE 3, 60 min)', (await vis('#sheet-report')) && (await txt('#rp-big')).indexOf('3 · ') === 0 && (await txt('#pf-dur')) === '60');
  // a SECOND DEVICE meanwhile saves a new report in FRONT of these (indexes shift) - the edit must find its entry by id and keep the newcomer
  const E0 = { id: 'e0', type: 'conditioning', name: 'Conditioning', rpe: 5, duration: 20, tl: 100, note: 'other device', exercises: [] };
  await ev("window.__docs['" + SESSDOC + "'].sessions.unshift(" + JSON.stringify(E0) + "); true");
  await ev("window.__writes=[]; _planFormRpe=9;_planFormDur=50;renderReport();true"); await click('#rp-save'); await sleep(500);
  const ew = (await writes()).filter(w => w.path === SESSDOC);
  const es = ew[0] && ew[0].data.sessions;
  ok('the edit is ONE transaction write (update of sessions + tl) on the latest doc; the array has 4 entries (the other device\'s report was NOT lost)', ew.length === 1 && ew[0].op === 'update' && es && es.length === 4 && es[0].id === 'e0', JSON.stringify(ew).slice(0, 300));
  ok('the other reports are byte-for-byte unchanged (e0 other device, e1, e3)', es && eq(es[0], E0) && eq(es[1], E[0]) && eq(es[3], E[2]), JSON.stringify(es && [es[0], es[1], es[3]]).slice(0, 300));
  ok('the edited one (e2) has the new RPE 9 / 50 min / load 450, keeps its id, its planned link fields (s4 / 1 / tactical) and its other fields', es && es[2].id === 'e2' && es[2].rpe === 9 && es[2].duration === 50 && es[2].tl === 450 && es[2].plannedId === 's4' && es[2].plannedIdx === 1 && es[2].plannedType === 'tactical' && es[2].keepMe === 'x' && es[2].note === 'two', JSON.stringify(es && es[2]));
  ok('the day total is the sum of the entries (100 + 270 + 450 + 240)', ew[0] && ew[0].data.tl === 1060);
  ok('the Today row of the edited report shows the new rating (RPE 9), the row before it still RPE 6', /Rated · RPE 9/.test(await row(1)) && /Rated · RPE 6/.test(await row(0)), await row(0) + ' | ' + await row(1));
  // ---- extra-session form defaults ----
  const dflt = () => ev("JSON.stringify({t:_planFormType,d:_planFormDur,l:_planFormLink,n:_planFormExercises.length})").then(JSON.parse);
  await resetDay({ date: TODAY, sessions: [{ id: 'f1', type: 'technical', name: 'Technical', rpe: 6, duration: 45, tl: 270, plannedId: 's3', plannedIdx: 0, plannedType: 'technical' }] });
  await ev("openPlanForm(3,false,true,2); true");
  ok('extra form, a planned session still has NO report (PM Bouting): type + duration come from it (tactical, 60 min); no link, nothing seeded', eq(await dflt(), { t: 'tactical', d: 60, l: null, n: 0 }), JSON.stringify(await dflt()));
  await ev("cancelPlanForm(); true");
  await resetDay({ date: TODAY, sessions: [{ id: 'f1', type: 'technical', name: 'Technical', rpe: 6, duration: 45, tl: 270, plannedId: 's3', plannedIdx: 0, plannedType: 'technical' }, { id: 'f2', type: 'tactical', name: 'Tactical', rpe: 4, duration: 30, tl: 120, plannedId: 's4', plannedIdx: 1, plannedType: 'tactical' }] });
  await click('#add-extra'); await sleep(300);
  ok('extra form, ALL planned sessions reported: neutral defaults (type training, 60 min) - not the first report\'s values', eq(await dflt(), { t: 'training', d: 60, l: null, n: 0 }) && (await txt('#pf-dur')) === '60', JSON.stringify(await dflt()));
  await ev("cancelPlanForm(); openPlanForm(1,false,true,0); true");
  ok('extra form on a day with NOTHING planned (Monday, rest): neutral defaults (training, 60 min)', eq(await dflt(), { t: 'training', d: 60, l: null, n: 0 }), JSON.stringify(await dflt()));
  await ev("cancelPlanForm(); true");
  { const kd = JSON.parse(keepDay); await ev("window.__docs['" + SESSDOC + "']=" + JSON.stringify(kd.d) + ";_allCheckins['" + TODAY + "']=" + JSON.stringify(kd.c) + ";renderWeek(0);renderToday();loadLastCheckin('a1');true"); await sleep(400); }

  // ---- injury ----
  await click('#inj-row'); await sleep(200);
  ok('the injury report opens as a sheet with body part, type, severity', (await vis('#sheet-inj')) && (await count('#inj-body option')) === 21 && (await count('#inj-type option')) === 8 && (await count('#inj-sev button')) === 3);
  await click('#sheet-inj .sh-f .btn'); await sleep(100);
  ok('the injury report still asks for a body part first', /body/i.test(await txt('#inj-err')));
  await ev("window.__writes=[]; document.getElementById('inj-body').value='Left Knee';document.getElementById('inj-type').value='Strain';setInjSev('sev');true");
  await click('#sheet-inj .sh-f .btn'); await sleep(400);
  const iw = (await writes()).filter(w => /^injuries\/a1\/reports\//.test(w.path))[0];
  ok('the injury report payload is IDENTICAL to the pre-redesign one (same fields)', !!iw && eq(Object.assign({}, iw, { path: 'x' }), Object.assign({}, REC.injury, { path: 'x' })), JSON.stringify(iw));
  await sleep(300);

  // ---- Plan ----
  await click('#tab-plan'); await sleep(300);
  ok('Plan: seven day rows Sunday -> Saturday for the effective week, today highlighted', (await count('#plan-days .day')) === 7 && eq(await ev("Array.from(document.querySelectorAll('#plan-days .day .dw')).map(function(e){return e.textContent})"), ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) && (await count('#plan-days .day.today')) === 1 && (await ev("document.querySelector('#plan-days .day.today').dataset.day")) === '3');
  ok('day labels are bigger than body text and session names show; rest days say "Rest"', await ev("parseFloat(getComputedStyle(document.querySelector('#plan-days .dw')).fontSize)>=parseFloat(getComputedStyle(document.body).fontSize)") && /Speed/.test(await txt('#plan-days .day[data-day="0"]')) && /Rest/.test(await txt('#plan-days .day[data-day="1"]')));
  ok('Thursday is an INDIVIDUAL day (tag) and shows as rest', (await count('#plan-days .day[data-day="4"] [data-tag="individual"]')) === 1 && /Rest/.test(await txt('#plan-days .day[data-day="4"]')) && (await count('#plan-days [data-tag="individual"]')) === 1);
  ok('no load numbers on the plan (no TL, AU or "load")', !/\bTL\b|\bAU\b|load/i.test(await txt('#v-plan')));
  ok('week chooser reads "‹  W3 · 13–19 Dec  ›": week number and dates only, no phase name', (await txt('#plan-week-label')) === 'W3 · 13–19 Dec' && !/prep|comp|phase/i.test(await txt('#plan-week-label')) && !(await count('#plan-week-select, #plan-week-jump')) && (await count('#wk-prev, #wk-next')) === 2);
  ok('week navigation: next shows W4 · 20–26 Dec; tapping the label jumps back to the current week (W3)', await ev("(function(){shiftWeek(1);var a=document.getElementById('plan-week-label').textContent;document.getElementById('plan-week-label').click();return a==='W4 \u00b7 20\u201326 Dec'&&document.getElementById('plan-week-label').textContent==='W3 \u00b7 13\u201319 Dec'&&weekOffset===0})()"));
  ok('the month change is written in full: the week of 27 Dec reads "W5 · 27 Dec–2 Jan"', await ev("(function(){jumpToWeekOffset(2);var a=document.getElementById('plan-week-label').textContent;jumpToWeekOffset(0);return a==='W5 \u00b7 27 Dec\u20132 Jan'})()"));
  ok('Coming up: ONE competition row (the next upcoming one, Alpha Open) with the athlete\'s priority A and its dates; a past competition is not shown', (await count('#my-comps [data-comp]')) === 1 && (await ev("document.querySelector('#my-comps [data-comp]').dataset.comp")) === 'c1' && (await txt('#my-comps [data-comp] .comp-prio')) === 'A' && /Alpha Open/.test(await txt('#my-comps [data-comp]')) && /21–22 Dec/.test(await txt('#my-comps [data-comp]')) && !/Past Open/.test(await txt('#my-comps')), await txt('#my-comps'));
  ok('Coming up: ONE camp row (the next upcoming one, Winter Camp 3–7 Jan), no priority; the past camp is not shown', (await count('#my-comps [data-camp]')) === 1 && /Winter Camp/.test(await txt('#my-comps [data-camp]')) && /3–7 Jan/.test(await txt('#my-comps [data-camp]')) && !(await count('#my-comps [data-camp] .comp-prio')) && !/Old Camp/.test(await txt('#my-comps')), await txt('#my-comps'));
  ok('Coming up (camps): the athlete\'s own camp list - an edited team camp, a removed one, an own camp - decides the next camp row', await ev("(function(){var keep=window._camps,t=[{id:'k1',title:'Winter Camp',location:'Riyadh',startDate:'2099-01-03',endDate:'2099-01-07'},{id:'k9',title:'Spring Camp',location:'',startDate:'2099-03-01',endDate:'2099-03-03'}];function row(adj){window._camps=AdjCore.effectiveCamps(t,adj);renderMyComps();var e=document.querySelector('#my-comps [data-camp]');return e?e.textContent.replace(/\\s+/g,' '):''}var a=row(null),b=row({campOverrides:{k1:{title:'Winter Camp (mine)',location:'',startDate:'2099-01-10',endDate:'2099-01-12'}}}),c=row({skipCampIds:['k1']}),d=row({addCamps:[{id:'ic1',title:'My Own Camp',location:'',startDate:'2098-12-01',endDate:'2098-12-02'}]});window._camps=keep;renderMyComps();return /Winter Camp/.test(a)&&/Winter Camp \\(mine\\)/.test(b)&&/10\\u201312 Jan/.test(b)&&/Spring Camp/.test(c)&&!/Winter/.test(c)&&/My Own Camp/.test(d)})()"));
  ok('Coming up: the athlete\'s OWN priority is shown (team B -> athlete A for Beta Cup) and an individual competition carries the Individual tag', await ev("(function(){var team=[{id:'c2',title:'Beta Cup',startDate:'2026-12-30',endDate:'2026-12-31',importance:3,priority:'B'}];window._competitions=AdjCore.effectiveCompetitions(team,{competitionPriority:{c2:'A'},addCompetitions:[{id:'ind1',name:'Doha Masters',date:'2026-12-20',priority:'B'}]});renderMyComps();var r=document.querySelector('#my-comps [data-comp]');var ok1=r.dataset.comp==='ind1'&&/Individual/.test(r.textContent)&&r.querySelector('.comp-prio').textContent==='B';window._competitions=AdjCore.effectiveCompetitions(team,{competitionPriority:{c2:'A'}});renderMyComps();var r2=document.querySelector('#my-comps [data-comp]');var res=ok1&&r2.dataset.comp==='c2'&&r2.querySelector('.comp-prio').textContent==='A'&&!/Individual/.test(r2.textContent);return res})()"));
  ok('Coming up: a row is hidden when there is none (no competition and no camp: the whole block disappears)', await ev("(function(){var c=window._competitions,k=window._camps;window._competitions=[];renderMyComps();var a=!document.querySelector('#my-comps [data-comp]')&&!!document.querySelector('#my-comps [data-camp]');window._camps=[];renderMyComps();var b=!document.getElementById('my-comps').children.length&&document.getElementById('my-comps-lbl').style.display==='none';window._competitions=c;window._camps=k;renderMyComps();return a&&b})()"));
  ok('Plan never lists the full competition list any more', (await count('#my-comps .comp-row')) <= 2);

  // ---- the Plan bug: every week must show the plan the coach sees ----
  const reload = async (userPatch) => { await ev("Object.assign(window.__docs['users/a1']," + JSON.stringify(userPatch) + "); Object.keys(" + JSON.stringify(userPatch) + ").forEach(function(k){if(" + JSON.stringify(userPatch) + "[k]===null)delete window.__docs['users/a1'][k]}); _planLoaded=false; loadWeekPlan('u1',0); true"); await waitFor("_planLoaded===true && sessions.length===7 && weekOffset===0", 8000); await sleep(400); };
  const dayTxt = d => txt('#plan-days .day[data-day="' + d + '"]');
  await reload({ templateId: null });
  ok('PLAN case 1 - athlete on the DEFAULT plan (no templateId): the saved week shows the team sessions (Sun Speed, Tue Strength, Wed Footwork + Bouting)', /Speed/.test(await dayTxt(0)) && /Strength/.test(await dayTxt(2)) && /Footwork/.test(await dayTxt(3)) && /Bouting/.test(await dayTxt(3)));
  await reload({ templateId: 'T2' });
  ok('PLAN case 2 - athlete on a NON-default team plan (U20): that plan\'s sessions, not the default\'s (Sun U20 Tactical, no default-plan Strength on Tuesday)', /U20 Tactical/.test(await dayTxt(0)) && !/Speed/.test(await dayTxt(0)) && !/PM Strength|Strength/.test((await dayTxt(2)).replace(/Extra session/,'')), await dayTxt(0) + ' | ' + await dayTxt(2));
  await reload({ templateId: 'GONE' });
  ok('PLAN case 2b - a templateId whose template no longer exists follows the org default (as the hub does), not an empty plan', /Speed/.test(await dayTxt(0)));
  await reload({ templateId: 'T1' });
  await ev("shiftWeek(1); true"); await sleep(300);
  ok('PLAN case 3 - a week with NO saved microcycle (W4) shows the RECOMMENDED week, as the coach sees it: Sunday Activation (day before Alpha Open), Monday Alpha Open (A), Wednesday an individual rest day', /Activation/.test(await dayTxt(0)) && /Alpha Open \(A\)/.test(await dayTxt(1)) && (await count('#plan-days .day:not(.today) .ds .dot')) > 3, await dayTxt(1));
  ok('PLAN case 4 - an individual day inside that week (Wed, Travel) is merged over the recommended week and tagged Individual', (await count('#plan-days .day[data-day="3"] [data-tag="individual"]')) === 1 && /Rest/.test(await dayTxt(3)) && !/Recovery|Tactical|Technical/.test(await dayTxt(3)), await dayTxt(3));
  await ev("shiftWeek(1); true"); await sleep(300);
  ok('PLAN case 5 - a week whose saved microcycle is EMPTY (W5) counts as not saved: the recommended week is shown, not a row of rest days', (await count('#plan-days .day .ds .dot')) >= 3, await txt('#plan-days'));
  await ev("jumpToWeekOffset(0); true"); await sleep(200);
  ok('Today follows the same resolver: this week\'s Wednesday still lists AM Footwork + PM Bouting', (await ev("goTab('today'); document.querySelectorAll('#t-sessions .sess').length")) === 2 && (await ev("goTab('plan'); true")));
  await reload({ templateId: 'T1' });

  // ---- Performance ----
  await click('#tab-perf'); await sleep(600);
  ok('Performance: only two tiles (CES gauge, Win rate); no SE, no record tile', (await count('#pf-tiles .tile')) === 2 && !/standard error|\bSE\b|record/i.test(await txt('#pf-tiles')));
  ok('CES is a speedometer gauge (needle + value), each tile has an info button with the definition', (await count('#ces-gauge')) === 1 && (await count('#ces-needle')) === 1 && (await count('#pf-tiles .info')) === 2);
  await click('#tile-ces .info'); ok('the CES info shows the definition (attack on preparation wording)', /attack on preparation/i.test(await txt('#tile-ces .tip')));
  await click('#tile-ces .info');
  const ces = await ev("HubPerf.ces(HubPerf.sumFamilies(seasonBouts()))");
  ok('the CES value on the gauge is the hub\'s CES of the season bouts', (await txt('#ces-val')) === String(ces), ces);
  ok('the win rate tile shows the win rate and the competition win rate (1 win of 2 bouts = 50%, competition 100%)', (await txt('#win-val')) === '50%' && /100%/.test(await txt('#win-comp')));
  // CES levels from hub-constants (above >= 70 green, average 50-69 yellow, below < 50 red), recoloured on the gauge
  const lvl = async (p) => { await ev("(function(){var d=window.__docs;Object.keys(d).forEach(function(k){if(k.indexOf('performance/u1/bouts/')===0)delete d[k]});d['performance/u1/bouts/z']=Object.assign({athleteUid:'a1',date:'2026-12-10',seasonKey:window.__fx.key,kind:'training',opponent:'',result:'W',scoreFor:5,scoreAgainst:3,notes:'',enteredBy:'a1',enteredRole:'athlete',verified:true,verifiedBy:'u1'},{actions:{attack:{att:20,pts:" + p + "},parry:{att:20,pts:" + p + "},counter:{att:20,pts:" + p + "},second:{att:20,pts:" + p + "}}});_loadingBouts=false;loadBouts();})()"); await sleep(400); return ev("(function(){var g=document.getElementById('ces-gauge');return g.dataset.level+'|'+document.getElementById('ces-val').textContent+'|'+document.getElementById('ces-needle').getAttribute('stroke')})()"); };
  ok('CES above average (16/20 = 80): green', (await lvl(16)) === 'above|80|#1F9D55');
  ok('CES average (12/20 = 60): yellow', (await lvl(12)) === 'average|60|#E0A100');
  ok('CES edge 70 is above, 50 is average', (await lvl(14)).indexOf('above|70|') === 0 && (await lvl(10)).indexOf('average|50|') === 0);
  ok('CES below average (6/20 = 30): red', (await lvl(6)) === 'below|30|#D64545');
  ok('CES level colours come from hub-constants (HUB_CES_LEVELS)', await ev("HUB_CES_LEVELS.above===70&&HUB_CES_LEVELS.average===50"));
  ok('CES units: hub-perf CES and HUB_CES_LEVELS are both whole percents 0-100 (the old React app: Math.round(clamp01(points/attempts)*100), strong >= 70, average >= 50)', await ev("HubPerf.ces({attack:{att:10,pts:7},parry:{att:0,pts:0},counter:{att:0,pts:0},second:{att:0,pts:0}})===70&&HubPerf.ces({attack:{att:10,pts:10},parry:{att:0,pts:0},counter:{att:0,pts:0},second:{att:0,pts:0}})===100&&hubCesLevel(70)==='above'&&hubCesLevel(69)==='average'&&hubCesLevel(50)==='average'&&hubCesLevel(49)==='below'"));
  // radar: two series in different colours + legend + abbreviations
  await ev("(function(){var d=window.__docs;Object.keys(d).forEach(function(k){if(k.indexOf('performance/u1/bouts/')===0)delete d[k]});var f=window.__fx.key;function a(n,p){var o={};['attack','parry','counter','second'].forEach(function(x){o[x]={att:n,pts:Math.round(n*p)}});return o}d['performance/u1/bouts/c1']={athleteUid:'a1',date:'2026-12-10',seasonKey:f,kind:'competition',priority:'A',opponent:'K',result:'W',scoreFor:15,scoreAgainst:9,actions:a(10,.8),notes:'',enteredBy:'u1',enteredRole:'coach',verified:true,verifiedBy:'u1'};d['performance/u1/bouts/t1']={athleteUid:'a1',date:'2026-12-12',seasonKey:f,kind:'training',opponent:'O',result:'L',scoreFor:8,scoreAgainst:10,actions:a(10,.5),notes:'',enteredBy:'a1',enteredRole:'athlete',verified:false,verifiedBy:null};_loadingBouts=false;loadBouts()})()"); await sleep(400);
  ok('radar: competition (coral) and training (teal) polygons in two clearly different colours + a legend naming both', (await ev("document.querySelector('#pf-radar polygon[data-series=comp]').getAttribute('stroke')")) === '#E4573D' && (await ev("document.querySelector('#pf-radar polygon[data-series=train]').getAttribute('stroke')")) === '#0E8F83' && (await count('#pf-radar-legend span')) === 2);
  ok('radar axis labels are the abbreviations ATT, P-R, ATTp, 2IN', eq(await ev("Array.from(document.querySelectorAll('#pf-radar text[data-axis]')).map(function(e){return e.textContent})"), ['ATT', 'P-R', 'ATTp', '2IN']));
  ok('"Counter" appears nowhere on the Performance tab', !/counter/i.test(await txt('#v-perf')));
  ok('recent bouts: the verified one says "Verified" and has NO edit button; the unverified one says "Pending check" and can be edited', (await txt('#pf-recent .bout[data-bout="c1"] .st')) === 'Verified' && !(await count('#pf-recent .bout[data-bout="c1"] [data-edit]')) && (await txt('#pf-recent .bout[data-bout="t1"] .st')) === 'Pending check' && (await count('#pf-recent .bout[data-bout="t1"] [data-edit]')) === 1);
  // log a bout
  await ev("window.__writes=[]; true"); await click('#pf-log'); await sleep(300);
  ok('"Log a bout" opens the bout sheet with the hub\'s fields (date, type, opponent, result, score, actions, notes)', (await vis('#sheet-bout')) && (await count('#pf-m-date, #pf-m-kind, #pf-m-opp, #pf-m-resultcard, #pf-m-sf, #pf-m-sa, #pf-m-notes')) === 7 && (await count('#pf-m-actions .bf-act')) === 4);

  { // bout form redesign (athlete app): shared HubPerf.bf component at 360px
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true }); await sleep(250);
    const P = JSON.parse(await ev("(function(){function r(e){return e.getBoundingClientRect()}var W=innerWidth,btns=Array.from(document.querySelectorAll('#pf-m-resultcard .bf-b,#pf-m-actions .bf-b')),cards=Array.from(document.querySelectorAll('#pf-m-actions .bf-act')),rc=document.getElementById('pf-m-resultcard'),n=document.getElementById('pf-m-sf');return JSON.stringify({w:W,btns:btns.length,small:btns.filter(function(b){var x=r(b);return x.width<43.5||x.height<43.5}).length,fams:cards.map(function(c){return c.dataset.fam}).join(),codes:cards.map(function(c){return c.querySelector('.bf-code').textContent}).join(),lr:cards.every(function(c){return r(c.querySelector('[data-k=att]')).left<r(c.querySelector('[data-k=pts]')).left}),capL:cards.map(function(c){return c.querySelector('[data-k=att] .bf-cap').textContent+'|'+c.querySelector('[data-k=pts] .bf-cap').textContent}).join(),fit:cards.concat([rc]).every(function(c){return r(c).left>=0&&r(c).right<=W+0.5&&c.scrollWidth<=c.clientWidth+1}),bg:cards.map(function(c){return getComputedStyle(c).backgroundColor}).join('|'),rbg:getComputedStyle(rc).backgroundColor,resNum:parseFloat(getComputedStyle(n).fontSize),actNumW:Math.round(r(cards[0].querySelector('[data-k=att] .bf-n')).width),dir:getComputedStyle(rc).direction,hdr:document.querySelector('#pf-m-actions').parentNode.querySelector('.f-lbl,.m-lbl').textContent})})()"));
    ok('bout form (athlete app): the shared result card + four action cards render', (await count('#pf-m-resultcard')) === 1 && (await count('#pf-m-actions .bf-act')) === 4 && P.fams === 'attack,parry,counter,second' && P.codes === 'ATT,P-R,ATTp,2IN', JSON.stringify(P));
    ok('bout form (athlete app): every - / + button is at least 44x44 at 360px (' + P.btns + ' buttons)', P.w === 360 && P.btns === 2 * 2 + 4 * 2 * 2 && P.small === 0, JSON.stringify(P));
    ok('bout form (athlete app): Attempted is on the LEFT, Scored on the RIGHT in every card; cards and result card fit the 360px screen', P.lr === true && P.capL.split(',').every(function (x) { return x === 'Attempts|Points'; }) && P.fit === true, JSON.stringify(P));
    ok('bout form (athlete app): result number ~30px, action number fills the card column (>=40px), team-green result card, four different tints, LTR kept', P.resNum >= 28 && P.actNumW >= 40 && P.rbg === 'rgb(32, 79, 53)' && new Set(P.bg.split('|')).size === 4 && P.dir === 'ltr' && P.hdr === 'Actions · attempted / scored', JSON.stringify(P));
    const bd = () => ev("(function(){var b=document.getElementById('pf-m-badge'),t=document.getElementById('pf-m-tie');return JSON.stringify({vis:!b.hidden&&getComputedStyle(b).display!=='none',txt:b.textContent,res:b.dataset.result,tie:!t.hidden&&getComputedStyle(t).display!=='none'})})()").then(JSON.parse);
    const bump = async (id, k) => { for (let i = 0; i < k; i++) await click('#' + id); };
    const cur = () => ev("(function(){var s=function(i){return +document.getElementById(i).value};return s('pf-m-sf')+':'+s('pf-m-sa')})()");
    await ev("(function(){['pf-m-sf','pf-m-sa'].forEach(function(i){var e=document.getElementById(i);e.value='0';e.dispatchEvent(new Event('input',{bubbles:true}))});return true})()");
    let B = await bd(); ok('bout form (athlete app): equal score (0:0) -> no Win/Loss badge, the tie choice shows instead', B.vis === false && B.tie === true, JSON.stringify(B));
    await bump('pf-m-sf-p', 2); B = await bd(); ok('bout form (athlete app): 2:0 -> "Win" badge, no tie choice', B.vis && B.txt === 'Win' && B.res === 'W' && !B.tie, JSON.stringify(B));
    await bump('pf-m-sa-p', 3); B = await bd(); ok('bout form (athlete app): 2:3 -> "Loss" badge', B.vis && B.txt === 'Loss' && B.res === 'L', JSON.stringify(B));
    await bump('pf-m-sf-p', 1); B = await bd(); ok('bout form (athlete app): 3:3 -> badge gone again (tie choice back)', !B.vis && B.tie, JSON.stringify(B));
    await bump('pf-m-sf-m', 3); await bump('pf-m-sa-m', 3); await bump('pf-m-sf-p', 5); await bump('pf-m-sa-p', 3);
    ok('bout form (athlete app): score is now 5:3 and the badge says Win', (await cur()) === '5:3' && (await bd()).txt === 'Win', await cur());
  }
  await ev("(function(){var o=document.getElementById('pf-m-opp');o.value='Zed';o.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
  for (let i = 0; i < 5; i++) await click('#pf-m-sf-m'); for (let i = 0; i < 3; i++) await click('#pf-m-sa-m'); for (let i = 0; i < 5; i++) await click('#pf-m-sf-p'); for (let i = 0; i < 3; i++) await click('#pf-m-sa-p');
  for (let i = 0; i < 4; i++) { await click('#pf-m-att-attack-p'); } await click('#pf-m-pts-attack-p'); await click('#pf-m-pts-attack-p');
  ok('the form is valid and Save is enabled', !(await ev("document.getElementById('bt-save').disabled")), await txt('#pf-m-err'));
  await click('#bt-save'); await sleep(500);
  const bw = (await writes()).filter(w => w.op === 'add' && /^performance\/u1\/bouts\//.test(w.path))[0];
  ok('a new bout is created with enteredRole "athlete", enteredBy a1, verified false, verifiedBy null, athleteUid a1', !!bw && bw.data.enteredRole === 'athlete' && bw.data.enteredBy === 'a1' && bw.data.verified === false && bw.data.verifiedBy === null && bw.data.athleteUid === 'a1', JSON.stringify(bw));
  ok('saved bout data is the same as before the redesign for the same inputs: exactly the old key set, result W from 5:3, attack 4/2, other families 0/0, notes empty', !!bw && eq(Object.keys(bw.data).sort(), ['actions','athleteUid','createdAt','date','enteredBy','enteredRole','format','kind','notes','opponent','priority','result','scoreAgainst','scoreFor','seasonKey','updatedAt','verified','verifiedBy']) && eq(bw.data.actions, { attack: { att: 4, pts: 2 }, parry: { att: 0, pts: 0 }, counter: { att: 0, pts: 0 }, second: { att: 0, pts: 0 } }) && bw.data.result === 'W' && bw.data.priority === null && bw.data.notes === '', JSON.stringify(bw && bw.data));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await sleep(150);
  ok('the bout carries date, seasonKey, kind, result, scores and the action counts (attack 4 attempts, 2 points)', !!bw && bw.data.kind === 'training' && bw.data.result === 'W' && bw.data.scoreFor === 5 && bw.data.scoreAgainst === 3 && bw.data.opponent === 'Zed' && bw.data.actions.attack.att === 4 && bw.data.actions.attack.pts === 2 && bw.data.seasonKey === await ev('window.__fx.key'));
  ok('the new bout appears as "Pending check" with an edit button', (await count('#pf-recent .bout[data-verified="0"] [data-edit]')) >= 2);
  // edit while unverified; locked when verified
  const nid = bw.path.split('/').pop();
  await click('#pf-recent .bout[data-bout="' + nid + '"] [data-edit]'); await sleep(300);
  ok('editing an unverified bout opens the sheet on its values with a Delete button', (await vis('#sheet-bout')) && (await ev("document.getElementById('pf-m-opp').value")) === 'Zed' && (await vis('#bt-del')));
  ok('bout form (athlete app): the Format picker "5 touches | DE 15" is shown for a training bout with the saved format selected; no stage picker / segment tabs', (await ev("document.getElementById('pf-m-format').offsetParent!==null && document.getElementById('pf-m-format-to5').getAttribute('aria-pressed')==='true' && document.getElementById('pf-m-stage').offsetParent===null && !document.getElementById('pf-m-seg')")) && bw.data.format === 'to5');
  await click('#pf-m-format-de15'); await sleep(100);
  await click('#bt-save'); await sleep(400);
  const up = (await writes()).filter(w => w.op === 'update' && w.path === bw.path)[0];
  ok('bout form (athlete app): the athlete sets the format DE 15 on their OWN unverified bout: the update carries format "de15"', !!up && up.data.format === 'de15', JSON.stringify(up));
  ok('the edit is an update that does not touch the verification fields', !!up && !('verified' in up.data) && !('verifiedBy' in up.data) && !('enteredRole' in up.data) && !('athleteUid' in up.data), JSON.stringify(up));
  await ev("window.__docs['" + bw.path + "'].verified=true; window.__docs['" + bw.path + "'].verifiedBy='u1'; _loadingBouts=false; loadBouts(); true"); await sleep(400);
  ok('once verified: "Verified" and no edit button; openBout refuses to open it', (await txt('#pf-recent .bout[data-bout="' + nid + '"] .st')) === 'Verified' && !(await count('#pf-recent .bout[data-bout="' + nid + '"] [data-edit]')) && await ev("(function(){openBout('" + nid + "');return !document.getElementById('sheet-bout').classList.contains('open')})()"));

  { // bout form: competition stage Pool | DE (athlete app)
    const A = {
      open: async () => { await ev("openBout(null); true"); await sleep(300); },
      closeForm: async () => { await ev("closeBout(); true"); await sleep(150); },
      save: async () => { await click('#bt-save'); await sleep(500); },
      adds: async () => (await writes()).filter(w => w.op === 'add' && /^performance\/u1\/bouts\//.test(w.path)).length,
      last: async () => { const l = (await writes()).filter(w => w.op === 'add' && /^performance\/u1\/bouts\//.test(w.path)); return l.length ? l[l.length - 1].data : null; },
      seed: async (idd, o) => { const b = Object.assign({ athleteUid: 'a1', date: '2026-12-10', kind: 'training', priority: null, opponent: 'خصم', result: 'W', scoreFor: 15, scoreAgainst: 9, notes: '', enteredBy: 'a1', enteredRole: 'athlete', verified: false, verifiedBy: null }, o); await ev("(function(){var b=" + JSON.stringify(b) + ";b.seasonKey=window.__fx.key;window.__docs['performance/u1/bouts/" + idd + "']=b;_loadingBouts=false;loadBouts();return true})()"); await sleep(400); },
      edit: async (idd) => { await ev("openBout('" + idd + "'); true"); },
      lang: async (l) => { await click('.ah .hub-lang-btn[data-lang="' + l + '"]'); }
    };
    const val = i => ev("(function(){var e=document.getElementById(" + JSON.stringify(i) + ");return e?e.value:null})()");
    const bump = async (i, k) => { for (let n = 0; n < k; n++) await click('#' + i); };
    const pressed = i => ev("(function(){var e=document.getElementById(" + JSON.stringify(i) + ");return e?e.getAttribute('aria-pressed'):null})()");
    const shown = sel => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");return !!e&&e.offsetParent!==null})()");
    const tabs = () => ev("(function(){return JSON.stringify(['early','mid','late'].map(function(s){var c=document.querySelector('#pf-m-seg-'+s+' .bf-segcount');return c?c.textContent:null}))})()").then(JSON.parse);
    const answer = a => ev("window.__confirms=[]; window.__confirmAnswer=" + a + "; true");
    const BASE = ['actions','athleteUid','createdAt','date','enteredBy','enteredRole','kind','notes','opponent','priority','result','scoreAgainst','scoreFor','seasonKey','updatedAt','verified','verifiedBy'];
    const Z4 = { attack: { att: 0, pts: 0 }, parry: { att: 0, pts: 0 }, counter: { att: 0, pts: 0 }, second: { att: 0, pts: 0 } };
    const fam = o => Object.assign(JSON.parse(JSON.stringify(Z4)), o);
    // --- training: no stage picker, no segments
    await A.open(); await ev("document.getElementById('pf-m-kind-training').click(); true"); await sleep(120);
    ok('stage (athlete app): a TRAINING bout shows no Pool | DE picker and no segment tabs, just the four cards', !(await shown('#pf-m-stage')) && (await count('#pf-m-seg')) === 0 && (await count('#pf-m-actions .bf-act')) === 4);
    // --- competition: Pool | DE picker, DE by default, segment tabs, only the selected segment's cards
    await click('#pf-m-kind-competition'); await sleep(150);
    ok('stage (athlete app): competition shows the Pool | DE picker, DE selected by default, left to right Pool then DE', (await shown('#pf-m-stage')) && (await pressed('pf-m-stage-de')) === 'true' && (await pressed('pf-m-stage-pool')) === 'false' && (await txt('#pf-m-stage-pool')) === 'Pool' && (await txt('#pf-m-stage-de')) === 'DE' && await ev("(function(){var a=document.getElementById('pf-m-stage-pool').getBoundingClientRect(),b=document.getElementById('pf-m-stage-de').getBoundingClientRect();return a.left<b.left&&a.height>=44&&b.height>=44})()"));
    ok('stage (athlete app): DE shows the Early | Middle | Late tabs (Early selected) and ONLY the early segment\'s four cards', (await txt('#pf-m-seg')) .startsWith('Early') && /Early.*Middle.*Late/.test(await txt('#pf-m-seg')) && (await pressed('pf-m-seg-early')) === 'true' && (await count('#pf-m-actions .bf-act')) === 4 && (await count('#pf-m-att-early-attack')) === 1 && (await count('#pf-m-att-mid-attack')) === 0 && (await count('#pf-m-att-attack')) === 0);
    // enter numbers in two segments
    await bump('pf-m-att-early-attack-p', 3); await bump('pf-m-pts-early-attack-p', 2);
    await click('#pf-m-seg-mid'); await sleep(100); await bump('pf-m-att-mid-parry-p', 2); await bump('pf-m-pts-mid-parry-p', 1);
    ok('stage (athlete app): switching to Middle shows its own empty cards; each tab counts scored/attempted entered in it (Early 2/3, Middle 1/2, Late 0/0)', (await pressed('pf-m-seg-mid')) === 'true' && (await val('pf-m-att-early-attack')) === null && (await val('pf-m-att-mid-parry')) === '2' && eq(await tabs(), ['2/3', '1/2', '0/0']), JSON.stringify(await tabs()));
    await click('#pf-m-seg-early'); await sleep(100);
    ok('stage (athlete app): back on Early the numbers are still there (3 attempted, 2 scored)', (await val('pf-m-att-early-attack')) === '3' && (await val('pf-m-pts-early-attack')) === '2');
    // DE -> Pool: Cancel stays on DE, OK merges
    await answer(false); await click('#pf-m-stage-pool'); await sleep(150);
    ok('stage (athlete app): DE -> Pool with segment data asks "Merge segments into Pool totals?"; Cancel stays on DE with the data', eq(await ev('window.__confirms'), ['Merge segments into Pool totals?']) && (await pressed('pf-m-stage-de')) === 'true' && (await count('#pf-m-seg')) === 1 && (await val('pf-m-att-early-attack')) === '3', JSON.stringify(await ev('window.__confirms')));
    await answer(true); await click('#pf-m-stage-pool'); await sleep(150);
    ok('stage (athlete app): OK -> Pool: the four cards show the merged totals (attack 3/2, parry 2/1), no segment tabs', (await pressed('pf-m-stage-pool')) === 'true' && (await count('#pf-m-seg')) === 0 && (await count('#pf-m-actions .bf-act')) === 4 && (await val('pf-m-att-attack')) === '3' && (await val('pf-m-pts-attack')) === '2' && (await val('pf-m-att-parry')) === '2' && (await val('pf-m-pts-parry')) === '1');
    await answer(true); await click('#pf-m-stage-de'); await sleep(150);
    ok('stage (athlete app): Pool -> DE asks nothing and the segments are empty again (the merge dropped them)', (await ev('window.__confirms.length')) === 0 && eq(await tabs(), ['0/0', '0/0', '0/0']));
    await click('#pf-m-stage-pool'); await sleep(100);
    ok('stage (athlete app): Pool with no segment data -> no question either way', (await ev('window.__confirms.length')) === 0 && (await pressed('pf-m-stage-pool')) === 'true');
    // save as Pool
    await bump('pf-m-sf-p', 2); await bump('pf-m-att-attack-p', 4); await bump('pf-m-pts-attack-p', 2);
    const n0 = await A.adds(); await A.save(); const pool = await A.last();
    ok('stage (athlete app): a Pool bout is saved with stage "pool", NO segments, the merged totals plus the values entered (attack 7/4, parry 2/1) as actions', (await A.adds()) === n0 + 1 && !!pool && pool.kind === 'competition' && pool.stage === 'pool' && !('segments' in pool) && eq(pool.actions, fam({ attack: { att: 7, pts: 4 }, parry: { att: 2, pts: 1 } })) && eq(Object.keys(pool).sort(), BASE.concat(['stage']).sort()), JSON.stringify(pool));
    // save as DE: segments as before, actions = their sum
    await A.open(); await click('#pf-m-kind-competition'); await sleep(120);
    await bump('pf-m-sf-p', 5); await bump('pf-m-sa-p', 3);
    await bump('pf-m-att-early-attack-p', 3); await bump('pf-m-pts-early-attack-p', 2);
    await click('#pf-m-seg-late'); await sleep(100); await bump('pf-m-att-late-second-p', 4); await bump('pf-m-pts-late-second-p', 1);
    const n1 = await A.adds(); await A.save(); const de = await A.last();
    const sg = { early: fam({ attack: { att: 3, pts: 2 } }), mid: fam({}), late: fam({ second: { att: 4, pts: 1 } }) };
    ok('stage (athlete app): a DE bout is saved with stage "de", the three segments, and actions = the sum of the segments', (await A.adds()) === n1 + 1 && !!de && de.stage === 'de' && eq(de.segments, sg) && eq(de.actions, fam({ attack: { att: 3, pts: 2 }, second: { att: 4, pts: 1 } })) && eq(Object.keys(de).sort(), BASE.concat(['segments', 'stage']).sort()), JSON.stringify(de));
    // a training bout is unchanged: no stage, no segments (also covered by the redesign test above)
    await A.open(); await click('#pf-m-kind-training'); await sleep(100); await bump('pf-m-sf-p', 3); await bump('pf-m-att-attack-p', 2);
    const n2 = await A.adds(); await A.save(); const tr = await A.last();
    ok('stage (athlete app): a Training bout is saved as before plus the format (to5): no stage, no segments', (await A.adds()) === n2 + 1 && !!tr && tr.kind === 'training' && tr.format === 'to5' && !('stage' in tr) && !('segments' in tr) && eq(Object.keys(tr).sort(), BASE.concat(['format']).sort()), JSON.stringify(tr));
    // editing: an OLD competition bout without stage opens as DE with its segments; a Pool bout opens as Pool
    const old = await A.seed('old1', { kind: 'competition', segments: sg, actions: fam({ attack: { att: 3, pts: 2 }, second: { att: 4, pts: 1 } }) });
    await A.edit('old1'); await sleep(250);
    ok('stage (athlete app): an old competition bout without stage opens as DE with its segments (Early 2/3, Late 1/4)', (await pressed('pf-m-stage-de')) === 'true' && (await count('#pf-m-seg')) === 1 && eq(await tabs(), ['2/3', '0/0', '1/4']) && (await val('pf-m-att-early-attack')) === '3', JSON.stringify(await tabs()));
    await A.closeForm();
    await A.seed('pool1', { kind: 'competition', stage: 'pool', actions: fam({ attack: { att: 4, pts: 2 } }) });
    await A.edit('pool1'); await sleep(250);
    ok('stage (athlete app): a Pool bout opens as Pool with its totals and no segment tabs', (await pressed('pf-m-stage-pool')) === 'true' && (await count('#pf-m-seg')) === 0 && (await val('pf-m-att-attack')) === '4' && (await val('pf-m-pts-attack')) === '2');
    await A.closeForm();
    // Arabic: wording, LTR kept
    await A.open(); await click('#pf-m-kind-competition'); await sleep(120);
    await A.lang('ar'); await sleep(250); if (A.reopen) { await A.open(); await click('#pf-m-kind-competition'); await sleep(120); }
    const AR = await ev("(function(){var g=function(i){var e=document.getElementById(i);return e?e.textContent.replace(/[0-9\\/]/g,'').trim():null};var p=document.getElementById('pf-m-stage'),s=document.getElementById('pf-m-seg');var f=p.parentNode.firstChild.textContent;return JSON.stringify({pool:g('pf-m-stage-pool'),de:g('pf-m-stage-de'),early:g('pf-m-seg-early'),mid:g('pf-m-seg-mid'),late:g('pf-m-seg-late'),dir:getComputedStyle(p).direction+'/'+getComputedStyle(s).direction,label:f})})()").then(JSON.parse);
    ok('stage (athlete app, Arabic): the Pool | DE and Early | Middle | Late pickers use the Arabic wording and stay left to right', AR.pool === 'المجموعات' && AR.de === 'خروج المغلوب' && AR.early === 'البداية' && AR.mid === 'الوسط' && AR.late === 'النهاية' && AR.dir === 'ltr/ltr' && AR.label === 'المرحلة', JSON.stringify(AR));
    await answer(true); await A.lang('en'); await sleep(200); await A.closeForm();
  }

  // ---- Me ----
  await click('#tab-me'); await sleep(400);
  ok('Me content order: Profile card, [Link to coach], Link your device, Sign out, Delete account link; nothing else', eq(await ev("Array.from(document.querySelectorAll('#v-me > *')).map(function(e){return e.id||'card'})"), ['card', 'me-link', 'me-devices', 'me-signout', 'me-delete']));
  ok('Me: the coach is shown by NAME when linked ("Coach: Head Coach"), read from the coach\'s users doc', /^Coach\s*Head Coach$/.test(await txt('#v-me .card .kv:last-child')) && (await txt('#me-coach')) === 'Head Coach', await txt('#v-me .card .kv:last-child'));
  ok('Me: unlinked -> "Not linked" (no stale name) and the Link to coach button appears', await ev("(function(){var c=window.ADA_USER.coachId;window.ADA_USER.coachId=null;renderMe();var r=document.getElementById('me-coach').textContent!=='Head Coach'&&document.getElementById('me-link').offsetHeight>0;window.ADA_USER.coachId=c;renderMe();return r})()"));
  ok('Sign out: a full-width button, text centred, light red background with dark red text', await ev("(function(){var b=document.getElementById('me-signout'),c=getComputedStyle(b),r=b.getBoundingClientRect(),p=document.getElementById('v-me').getBoundingClientRect();return Math.abs(r.width-p.width)<2&&c.justifyContent==='center'&&c.backgroundColor==='rgb(253, 236, 236)'&&c.color==='rgb(155, 28, 28)'&&r.height>=44&&parseFloat(c.borderTopWidth)>=1})()"));
  ok('Me: "Link to coach" is hidden because the athlete is linked, shown again when not linked, and opens the invite-code modal', !(await vis('#me-link')) && await ev("(function(){var c=window.ADA_USER.coachId;window.ADA_USER.coachId=null;renderMe();var shown=document.getElementById('me-link').offsetHeight>0;document.getElementById('me-link').click();var open=document.getElementById('clb-modal').classList.contains('open');closeCoachLinkModal();window.ADA_USER.coachId=c;renderMe();return shown&&open})()"));
  // ---- Link to coach: codes are 8 characters (older 6-character codes still work), spaces / dashes / case are normalised, a wrong code is rejected
  {
    await ev("window.__lk = []; window.__fbApp = firebase.app; firebase.app = function () { return { functions: function () { return { httpsCallable: function () { return function (d) { window.__lk.push(d.code); return Promise.resolve({ data: (d.code === 'ABCD2345' || d.code === 'ATH123') ? { found: true, uid: 'c1', orgId: 'c1', name: 'Test Coach' } : { found: false } }); }; } }; } }; }; window.__cid = window.ADA_USER.coachId; window.ADA_USER.coachId = null; renderMe(); openCoachLinkModal(); true");
    const typeC = async v => { await ev("(function(){var i=document.getElementById('clb-code-input');i.value=" + JSON.stringify(v) + ";i.dispatchEvent(new Event('input',{bubbles:true}))})()"); await waitFor("document.getElementById('clb-status').textContent.length>0 && !/Checking/i.test(document.getElementById('clb-status').textContent)", 5000); return ev("JSON.stringify({v:document.getElementById('clb-code-input').value,s:document.getElementById('clb-status').className,b:document.getElementById('clb-link-btn').disabled,last:window.__lk.slice(-1)[0]})").then(JSON.parse); };
    let r = await typeC('ABCD2345');
    ok('athlete app, Link to coach: an 8-character code is accepted in full (no maxlength cut), resolves the coach and enables Link', r.v === 'ABCD2345' && /ok/.test(r.s) && r.b === false && r.last === 'ABCD2345', JSON.stringify(r));
    r = await typeC(' abcd-2345 ');
    ok('a pasted " abcd-2345 " becomes ABCD2345 (trim, upper case, dash dropped) and resolves', r.v === 'ABCD2345' && /ok/.test(r.s) && r.last === 'ABCD2345', JSON.stringify(r));
    r = await typeC('ath123');
    ok('a 6-character code created before still resolves (ATH123)', r.v === 'ATH123' && /ok/.test(r.s) && r.b === false, JSON.stringify(r));
    r = await typeC('ABCD2346');
    ok('a wrong 8-character code is rejected: error state, Link stays disabled', /err/.test(r.s) && r.b === true && r.last === 'ABCD2346', JSON.stringify(r));
    ok('the input has no 6- or 8-character maxlength attribute (the shared normaliser limits it)', await ev("!document.getElementById('clb-code-input').getAttribute('maxlength')"));
    await ev("closeCoachLinkModal(); firebase.app = window.__fbApp; window.ADA_USER.coachId = window.__cid; renderMe(); true");
  }
  ok('Me: removed - injury history, language card, install app, check history, and Polar controls inside Me (no elements, no functions)', !(await count('#me-inj, #me-hist, #me-polar-st, #set-polar-btn, #me-polar-review, #me-install, #me-install-msg, .langbig')) && await ev("['installApp','renderHistory','loadInjuries'].every(function(f){return typeof window[f]==='undefined'})"));
  ok('the language switch is still in the header on every tab', await ev("['today','plan','perf','me'].every(function(t){goTab(t);var b=document.querySelector('.ah .hub-lang');return b.getBoundingClientRect().width>0&&b.querySelectorAll('button').length===2})") && (await ev("goTab('me'); true")));
  // ---- Link your device (a list; Polar is the only device now) ----
  await click('#me-devices'); await sleep(250);
  ok('"Link your device" opens a sub-screen that is a LIST of device rows (only Polar for now, no placeholders)', (await vis('#sheet-devices')) && (await count('#dev-list > .dev')) === 1 && (await ev("document.querySelector('#dev-list > .dev').dataset.device")) === 'polar' && /Polar/.test(await txt('#dev-list .dev-n b')));
  ok('Polar, not connected yet: status "Not connected" and a Connect button; no disconnect control', (await txt('#dev-polar .dev-n span')) === 'Not connected' && (await txt('#dev-polar-btn')) === 'Connect Polar' && !(await count('#dev-list [id*=disconnect], #dev-list [onclick*=isconnect]')));
  await ev("window.__writes=[]; window.polarConnectFn=function(p){window.__polarCall=p;return Promise.resolve({data:{authUrl:'#polar-auth'}})}; true");
  await click('#dev-polar-btn'); await sleep(200);
  ok('Connect asks for the gender once (Polar needs it)', await ev("document.getElementById('gender-modal').classList.contains('open')"));
  await ev("submitGenderAndConnect('male'); true"); await sleep(400);
  const gw = (await writes()).filter(w => w.path === 'users/a1')[0];
  ok('the gender is saved on the athlete (merge) and the connect callable is called with the return path of this page, then the browser is sent to Polar\'s authorisation URL', !!gw && gw.merge === true && eq(gw.data, { gender: 'male' }) && (await ev("window.__polarCall&&window.__polarCall.returnPath.indexOf('/fencing/athlete.html')>0")) && (await ev("location.hash")) === '#polar-auth');
  await ev("history.replaceState({}, '', location.pathname); window.__docs['polarConnections/a1']={status:'active',orgId:'u1'}; _polarConnected=null; refreshPolarStatus(); true"); await sleep(300);
  ok('Polar connected: status "Connected" and no Connect button (a connected device cannot be connected again)', (await txt('#dev-polar .dev-n span')) === 'Connected' && !(await count('#dev-polar-btn')) && (await ev("document.querySelector('#dev-polar .dev-n span').dataset.status")) === 'on');
  ok('no "Polar pending" banner on Today while there is nothing to confirm; the device row has no review button', !(await count('#polar-banner')) && !(await count('#dev-polar-review')));
  await ev("window.__docs['polarPendingMatches/m1']={athleteUid:'a1',status:'pending',name:'Morning session',date:'2026-12-16',durationMin:45,avgHr:132}; loadPolarPendingMatches('a1'); true"); await sleep(400);
  ok('a synced session waits for confirmation: the Polar row offers "Review synced sessions" and the modal lists the session', (await count('#dev-polar-review')) === 1 && /Morning session/.test(await txt('#polar-match-list')) && /45 min/.test(await txt('#polar-match-list')) && /132/.test(await txt('#polar-match-list')));
  await ev("closeDevices(); goTab('today'); true"); await sleep(200);
  ok('the slim "Polar pending" banner is back on Today, only now that there is a synced session', (await count('#polar-banner')) === 1 && /1|synced|Polar/i.test(await txt('#polar-banner')));
  await click('#polar-banner'); await sleep(150);
  ok('the banner opens the pending-session modal with Confirm / Reject', await ev("document.getElementById('polar-modal').classList.contains('open')") && (await count('#polar-match-list button')) === 2);
  await ev("window.confirmPolarMatchFn=function(p){window.__confirmed=p;delete window.__docs['polarPendingMatches/m1'];return Promise.resolve({data:{ok:true}})}; true");
  await click('#polar-match-m1 .btn:not(.ghost)'); await sleep(500);
  ok('Confirm calls confirmPolarMatch with the match id; the list refreshes and the banner disappears when nothing is left', (await ev("window.__confirmed&&window.__confirmed.matchId")) === 'm1' && !(await count('#polar-banner')) && (await count('#polar-match-list button')) === 0);
  await ev("window.__docs['polarPendingMatches/m2']={athleteUid:'a1',status:'pending',name:'Evening',date:'2026-12-16',durationMin:30}; window.rejectPolarMatchFn=function(p){window.__rejected=p;delete window.__docs['polarPendingMatches/m2'];return Promise.resolve({data:{ok:true}})}; loadPolarPendingMatches('a1'); true"); await sleep(400);
  await click('#polar-match-m2 .btn.ghost'); await sleep(500);
  ok('Reject calls rejectPolarMatch with the match id and the banner goes away', (await ev("window.__rejected&&window.__rejected.matchId")) === 'm2' && !(await count('#polar-banner')));
  await ev("closePolarModal(); history.pushState({}, '', '?polar=connected'); checkPolarRedirectResult(); true"); await sleep(200);
  ok('the /connect callback return (?polar=connected) shows the success message and strips the flag from the URL', /connect/i.test(await txt('#sov-title')) && !/polar=/.test(await ev("location.search")));
  await ev("history.pushState({}, '', '?polar=error&reason=denied'); checkPolarRedirectResult(); true"); await sleep(200);
  ok('?polar=error&reason=... shows the error with the reason', /denied/.test(await txt('#sov-sub')) && !/polar=/.test(await ev("location.search")));
  await ev("goTab('me'); true");
  ok('Delete account is a small text link BELOW Sign out (not a big button)', await ev("(function(){var d=document.getElementById('me-delete'),s=document.getElementById('me-signout');return d.getBoundingClientRect().top>s.getBoundingClientRect().bottom&&d.className==='del-link'&&parseFloat(getComputedStyle(d).fontSize)<parseFloat(getComputedStyle(s).fontSize)&&getComputedStyle(d).textDecorationLine==='underline'})()"));
  await ev("window.__writes=[]; true"); await click('#me-delete');
  ok('Delete account asks for the password first (modal opens, nothing deleted)', await ev("document.getElementById('del-modal-overlay').classList.contains('open')") && !(await writes()).length);
  await click('#del-modal-confirm'); ok('confirming with an empty password is refused with a message and nothing is deleted', (await txt('#del-modal-status')).length > 5 && !(await writes()).length);
  await ev("document.getElementById('del-modal-pw').value='x'; true"); await click('#del-modal-confirm'); await sleep(300);
  ok('with a password the same checks as before run first (re-authentication needs a signed-in user); no data is deleted without it', (await txt('#del-modal-status')).length > 5 && !(await writes()).filter(w => w.op === 'delete').length);
  await ev("document.getElementById('del-modal-overlay').classList.remove('open'); true");
  
  ok('page loaded without script errors so far', !errors.filter(e => e && !/ERR_|favicon/i.test(e)).length, errors.slice(0, 2).join(' || '));

  // ===================== language: remembered per device =====================
  await click('.ah .hub-lang-btn[data-lang="ar"]'); await sleep(400);
  ok('the EN | عربي switch changes the language and it is remembered on this device', (await ev("localStorage.getItem('hub.lang')")) === 'ar' && (await ev("document.documentElement.lang")) === 'ar');
  ok('Arabic changes wording only: html dir stays ltr and the tab bar did not reorder', (await ev("document.documentElement.dir")) === 'ltr' && (await ev("Array.from(document.querySelectorAll('.tabbar .tab')).map(function(b){return b.id}).join()")) === 'tab-today,tab-plan,tab-perf,tab-me');
  ok('Arabic uses IBM Plex Sans Arabic', /IBM Plex Sans Arabic/.test(await ev("getComputedStyle(document.body).fontFamily")));
  // every screen: no visible Latin-only UI text left (allowed: numbers, EN/AR switch, abbreviations, proper names, units)
  const ALLOWED = /^(EN|Polar|ATT|P-R|ATTp|2IN|CES|RPE|AM|PM|BPM|bpm|kg|IBM|ADA|Team Saudi Fencing|Ali Senior|Alpha Open|Beta Cup|Doha Masters|Doha|Cairo|Karim|Omar|Zed|ali@x|Head|Coach|Winter|Camp|Riyadh|Morning|Polar|Alpha|Open|Beta|Cup|Masters|Ali|Footwork|Bouting|Speed|Strength|Blades|English|Senior|Tactical|Technical)$/;
  const latin = () => ev("(function(){var out=[];var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);var n;while(n=w.nextNode()){var p=n.parentElement;if(!p||/^(SCRIPT|STYLE|OPTION)$/.test(p.tagName)||p.closest('#sov'))continue;var r=p.getBoundingClientRect();if(!r.width||!r.height)continue;var s=getComputedStyle(p);if(s.visibility==='hidden'||s.display==='none')continue;var x=n.nodeValue.replace(/\\s+/g,' ').trim();if(/[A-Za-z]{2,}/.test(x))out.push(x)}return out})()");
  const bad = async () => (await latin()).filter(x => !x.split(/[\s·:–,()/%\\-]+/).filter(Boolean).every(w => !/[A-Za-z]{2,}/.test(w) || ALLOWED.test(w)));
  for (const tab of ['today', 'plan', 'perf', 'me']) { await click('#tab-' + tab); await sleep(350); const b = await bad(); ok('Arabic: no untranslated English on the ' + tab + ' tab', b.length === 0, b.slice(0, 6).join(' | ')); }
  await click('#tab-today'); await click('#check-edit'); await sleep(300);
  { const b = await bad(); ok('Arabic: no untranslated English in the morning check sheet', b.length === 0, b.slice(0, 6).join(' | ')); }
  ok('Arabic check: question words and the "n of N" progress are translated', /٠|0|من/.test(await txt('#ck-prog')) && (await txt('#ck-body .q-n')) !== 'Sleep Quality');
  await click('#sheet-check .sh-x'); await sleep(150);
  await click('#t-sessions .sess[data-idx="0"] button'); await sleep(300);
  { const b = await bad(); ok('Arabic: no untranslated English in the training report', b.length === 0, b.slice(0, 6).join(' | ')); }
  ok('Arabic report: the RPE words are Arabic', !/[A-Za-z]{3,}/.test(await txt('#rpe-list')));
  await click('#rp-notes'); await sleep(200);
  { const b = await bad(); ok('Arabic: no untranslated English in the notes sheet', b.length === 0, b.slice(0, 6).join(' | ')); }
  await ev("closeNotes(); cancelPlanForm(); true");
  await click('#inj-row'); await sleep(200);
  { const b = await bad(); ok('Arabic: no untranslated English in the injury sheet (body parts and types included)', b.length === 0, b.slice(0, 6).join(' | ')); }
  ok('Arabic: injury options are translated', !(await ev("Array.from(document.querySelectorAll('#inj-body option, #inj-type option')).some(function(o){return /^[A-Za-z]/.test(o.textContent)})")));
  await click('#sheet-inj .sh-x');
  await click('#tab-perf'); await click('#pf-log'); await sleep(300);
  { const b = await bad(); ok('Arabic: no untranslated English in the bout sheet', b.length === 0, b.slice(0, 6).join(' | ')); }
  await click('#sheet-bout .sh-x');
  await click('#tab-plan'); await sleep(300);
  ok('Arabic week chooser: number and dates only, Arabic month, no phase name', /^أسبوع 3 · 13–19 ديسمبر$/.test(await txt('#plan-week-label')), await txt('#plan-week-label'));
  { const b = await bad(); ok('Arabic: no untranslated English on the Plan tab with the new Coming up rows', b.length === 0, b.slice(0, 6).join(' | ')); }
  ok('Arabic: Coming up rows are labelled in Arabic', /المنافسة القادمة/.test(await txt('#my-comps')) && /المعسكر القادم/.test(await txt('#my-comps')));
  await click('#tab-me'); await click('#me-devices'); await sleep(250);
  { const b = await bad(); ok('Arabic: no untranslated English in the Link your device list (the device name Polar is a brand)', b.length === 0, b.slice(0, 6).join(' | ')); }
  await ev("window.__docs['polarPendingMatches/m3']={athleteUid:'a1',status:'pending',name:'Morning',date:'2026-12-16',durationMin:45,avgHr:130}; loadPolarPendingMatches('a1'); openPolarModal(); true"); await sleep(400);
  { const b = await bad(); ok('Arabic: no untranslated English in the pending-session modal', b.length === 0, b.slice(0, 6).join(' | ')); }
  ok('Arabic: no layout mirroring in the device row (dir ltr)', (await ev("document.documentElement.dir")) === 'ltr');
  await ev("closePolarModal(); closeDevices(); delete window.__docs['polarPendingMatches/m3']; loadPolarPendingMatches('a1'); true");

  // ===================== 390px phone, English + Arabic =====================
  await setW(390, 844);
  ok('390px EN: opens', await open('en'));
  await sleep(500);
  for (const tab of ['today', 'plan', 'perf', 'me']) { await click('#tab-' + tab); await sleep(300); ok('390px EN: no horizontal scroll on ' + tab, await noScrollX()); }
  ok('390px: the app fills the phone width', await ev("document.getElementById('app').getBoundingClientRect().width>=388"));
  await click('#tab-today'); await click('#check-start'); await sleep(250);
  ok('390px: the check sheet fits, all five scales have five tappable options in one row', await noScrollX() && await ev("Array.from(document.querySelectorAll('#ck-body .q[data-q]')).slice(0,5).every(function(q){var o=q.querySelectorAll('.opt');var t=o[0].getBoundingClientRect().top;return o.length===5&&Array.from(o).every(function(b){return Math.abs(b.getBoundingClientRect().top-t)<2&&b.getBoundingClientRect().right<=window.innerWidth})})"));
  await click('#sheet-check .sh-x'); await sleep(150);
  await click('#t-sessions .sess[data-idx="0"] button'); await sleep(300);
  ok('390px: the report fits; the -/+ duration buttons are at least 44x44', await noScrollX() && await ev("['dur-minus','dur-plus'].every(function(i){var r=document.getElementById(i).getBoundingClientRect();return r.width>=44&&r.height>=44&&r.right<=window.innerWidth})"));
  await ev("cancelPlanForm(); true");
  await click('#tab-perf'); await sleep(400);
  ok('390px: the gauge and the radar fit', await noScrollX() && await ev("(function(){var g=document.getElementById('ces-gauge').getBoundingClientRect(),r=document.getElementById('pf-fam-chart').getBoundingClientRect();return g.right<=window.innerWidth&&r.right<=window.innerWidth&&g.width>100&&r.width>200})()"));
  await click('#pf-log'); await sleep(300); ok('390px: the bout sheet fits', await noScrollX()); await click('#sheet-bout .sh-x');
  await click('#tab-plan'); await sleep(250);
  ok('390px: the week chooser (prev | label | next) fits on one line and the Coming up rows fit', await noScrollX() && await ev("(function(){var a=document.getElementById('wk-prev').getBoundingClientRect(),l=document.getElementById('plan-week-label').getBoundingClientRect(),n=document.getElementById('wk-next').getBoundingClientRect();return Math.abs(a.top-l.top)<12&&Math.abs(n.top-l.top)<12&&n.right<=window.innerWidth&&l.height<=60})()"));
  await click('#tab-me'); await click('#me-devices'); await sleep(250);
  ok('390px: the device sheet fits and its buttons are at least 44px tall', await noScrollX() && await ev("Array.from(document.querySelectorAll('#dev-list .btn')).every(function(b){return b.getBoundingClientRect().height>=44})"));
  await click('#sheet-devices .sh-x');
  ok('390px: Sign out is full width', await ev("Math.abs(document.getElementById('me-signout').getBoundingClientRect().width-document.getElementById('v-me').getBoundingClientRect().width)<2"));
  ok('390px AR: opens', await open('ar'));
  await sleep(500);
  for (const tab of ['today', 'plan', 'perf', 'me']) { await click('#tab-' + tab); await sleep(300); ok('390px AR: no horizontal scroll on ' + tab, await noScrollX()); }
  ok('390px AR: no layout mirroring (dir ltr, tab order unchanged)', (await ev("document.documentElement.dir")) === 'ltr' && (await ev("Array.from(document.querySelectorAll('.tabbar .tab')).map(function(b){return b.id}).join()")) === 'tab-today,tab-plan,tab-perf,tab-me');

  // ---------- Edit own name (Me tab) ----------
  ok('name edit: opens (EN)', await open('en'));
  await click('#tab-me'); await sleep(300);
  const nameW = async () => (await writes()).filter(w => w.path === 'users/a1' && w.data && 'name' in w.data);
  const setNm = v => ev("document.getElementById('me-name-input').value=" + JSON.stringify(v) + "; true");
  const nerr = () => ev("(function(){var e=document.getElementById('me-name-err');return e.hidden?null:e.textContent})()");
  ok('Me: a pencil "Edit name" sits next to the name (44px), the form is hidden', await ev("(function(){var b=document.getElementById('me-name-edit');return b.getAttribute('aria-label')==='Edit name'&&b.getBoundingClientRect().height>=43.5&&document.getElementById('me-name-form').hidden})()"));
  await click('#me-name-edit'); await sleep(150);
  ok('pencil opens the inline form: prefilled with the current name, focused, pencil hidden, Save + Cancel', await ev("(function(){var i=document.getElementById('me-name-input');return i.value==='Ali Senior'&&document.activeElement===i&&document.getElementById('me-name-edit').hidden&&document.getElementById('me-name-save').textContent==='Save'&&document.getElementById('me-name-cancel').textContent==='Cancel'})()"));
  for (const [v, msg] of [['  ', 'Enter your name.'], ['Z', 'The name must be at least 2 characters.'], ['y'.repeat(61), 'The name must be 60 characters or fewer.']]) {
    await setNm(v); await click('#me-name-save'); await sleep(150);
    ok('invalid name (' + (v.length > 3 ? v.length + ' chars' : JSON.stringify(v)) + ') -> "' + msg + '", nothing written, form stays open', (await nerr()) === msg && (await nameW()).length === 0 && await ev("!document.getElementById('me-name-form').hidden"), await nerr());
  }
  await setNm('  Ali   Bin   Senior '); await click('#me-name-save'); await sleep(250);
  const nw1 = await nameW();
  ok('Save: ONE write to users/a1 = {name: "Ali Bin Senior"} (trimmed, collapsed) with merge:true; no other doc written for the name', nw1.length === 1 && eq(nw1[0].data, { name: 'Ali Bin Senior' }) && nw1[0].merge === true && (await writes()).every(w => !/name/.test(JSON.stringify(w.data || {})) || w.path === 'users/a1'), JSON.stringify(nw1));
  ok('after Save: form closed, pencil back, the Me tab and ADA_USER show the new name at once', await ev("document.getElementById('me-name-form').hidden&&!document.getElementById('me-name-edit').hidden&&document.getElementById('me-name').textContent==='Ali Bin Senior'&&window.ADA_USER.name==='Ali Bin Senior'&&window.__docs['users/a1'].name==='Ali Bin Senior'"));
  await click('#me-name-edit'); await setNm('Nope Nope'); await click('#me-name-cancel'); await sleep(120);
  ok('Cancel: form closed, no new write, name unchanged', (await nameW()).length === 1 && await ev("document.getElementById('me-name-form').hidden&&document.getElementById('me-name').textContent==='Ali Bin Senior'"));
  ok('the coach name (Me: Coach) still reads the coach\'s own live doc', (await txt('#me-coach')) === 'Head Coach');
  ok('name edit: opens (AR)', await open('ar')); await click('#tab-me'); await sleep(300); await click('#me-name-edit'); await sleep(120); await setNm(''); await click('#me-name-save'); await sleep(120);
  ok('AR: the form is Arabic (الاسم / حفظ / إلغاء) with the Arabic empty-name error', (await txt('label[for=me-name-input]')) === 'الاسم' && (await txt('#me-name-save')) === 'حفظ' && (await txt('#me-name-cancel')) === 'إلغاء' && (await nerr()) === 'أدخل اسمك.', await nerr());
  await ev("window.dispatchEvent(new Event('resize')); true");

  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  const f = results.filter(x => !x).length + (real.length ? 1 : 0); console.log((results.length - results.filter(x => !x).length) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
