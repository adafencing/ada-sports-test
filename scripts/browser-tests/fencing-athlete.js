// Real Chrome (CDP): the redesigned Fencing athlete app (fencing/athlete.html): four tabs (Today | Plan | Performance | Me), the morning check, the recovery ring,
// the training report, the Sun-Sat plan, the Performance tab (CES gauge, win rate, two-colour radar, log a bout) and Arabic. Stubbed gate + one fake Firestore that records writes.
// The write payloads of the morning check, the session log and the injury report are compared with scripts/fixtures/fencing-athlete-writes.json, recorded from the PRE-redesign page.
//   Normal run : served by scripts/run-tests.js (HUB_BASE); run by hand it starts its own static server on :5611.
//   Re-record  : OLD_ATHLETE=<path to the old athlete.html> node scripts/browser-tests/fencing-athlete.js --record   (starts its own static server; overwrites the fixture)
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os'); const http = require('http');
const { frozenClockSource } = require('./frozen-clock');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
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
  window.db = { collection: function (c) { return mkcol(c); }, batch: function () { var ops = []; return { set: function (r, d, o) { ops.push(function () { return r.set(d, o); }); }, update: function (r, d) { ops.push(function () { return r.update(d); }); }, commit: function () { return ops.reduce(function (pr, f) { return pr.then(f); }, Promise.resolve()); } }; } };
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
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'cdpfa-')), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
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
  await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: frozenClockSource() });
  const ATH = '/fencing/athlete.html';
  const READY = "typeof renderWeek === 'function' && window._planLoaded !== undefined && document.querySelectorAll('#t-sessions .sess').length > 0";
  const open = async (lang, ready) => {
    await send('Page.navigate', { url: BASE + (srv ? '/__blank' : '/favicon.ico') }); await waitFor("location.protocol==='http:' && document.readyState!=='loading'", 8000); await sleep(150);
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
  ok('the check-in payload is IDENTICAL to the one the pre-redesign page wrote (same fields, same score, same restHR)', cw.length === 1 && eq(cw[0], REC.check), JSON.stringify(cw[0]) + ' vs ' + JSON.stringify(REC.check));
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
  ok('the session-log payload is IDENTICAL to the one the pre-redesign page wrote (same keys, name, tl, ids, exercises)', lw.length === 1 && eq(lw[0], REC.log), JSON.stringify(lw[0]) + ' vs ' + JSON.stringify(REC.log));
  ok('after saving, the row reads "Rated · RPE 7" and the report closes', !(await vis('#sheet-report')) && /Rated · RPE 7/.test(await txt('#t-sessions .sess[data-idx="0"]')));
  // second session of the day: append mode
  await ev("window.__writes=[]; true");
  await click('#t-sessions .sess[data-idx="1"] button[data-act="rate"]'); await sleep(300);
  await ev("_planFormRpe=4;_planFormDur=35;renderReport();true"); await click('#rp-save'); await sleep(500);
  const aw = (await writes()).filter(w => w.path === SESSDOC);
  ok('the second session of the day is appended; payload IDENTICAL to the pre-redesign append write', aw.length === 1 && eq(aw[0], REC.append), JSON.stringify(aw[0]) + ' vs ' + JSON.stringify(REC.append));
  // edit + delete
  await click('#t-sessions .sess[data-idx="1"] button[data-act="edit"]'); await sleep(500);
  ok('tapping "Rated · RPE n" reopens the report on the logged values with a delete link', (await vis('#sheet-report')) && (await vis('#rp-del')) && (await txt('#rp-big')) === '4 · Moderate' && (await txt('#pf-dur')) === '35', [await vis('#sheet-report'), await vis('#rp-del'), await txt('#rp-big'), await txt('#pf-dur')].join(' | '));
  await click('.sh-x[onclick="cancelPlanForm()"]');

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
  ok('week navigation: prev / next change the week (Sunday-Saturday label)', await ev("(function(){var a=document.getElementById('plan-week-label').textContent;shiftWeek(1);var b=document.getElementById('plan-week-label').textContent;shiftWeek(-1);return a!==b&&document.getElementById('plan-week-label').textContent===a})()"));
  ok('My competitions: the effective list with the athlete\'s OWN A/B/C priority (Beta Cup is A for this athlete) and the individual competition tagged', (await count('#my-comps [data-comp]')) === 3 && /Individual/.test(await txt('#my-comps [data-comp="ind1"]')) && (await txt('#my-comps [data-comp="c2"] .comp-prio')) === 'A' && (await txt('#my-comps [data-comp="c1"] .comp-prio')) === 'A');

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
  ok('"Log a bout" opens the bout sheet with the hub\'s fields (date, type, opponent, result, score, actions, notes)', (await vis('#sheet-bout')) && (await count('#pf-m-date, #pf-m-kind, #pf-m-opp, #pf-m-result, #pf-m-sf, #pf-m-sa, #pf-m-notes')) === 7 && (await count('#pf-m-actions .frow')) === 4);
  await ev("(function(){var o=document.getElementById('pf-m-opp');o.value='Zed';o.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
  await click('#pf-m-res-W'); for (let i = 0; i < 5; i++) await click('#pf-m-sf-p'); for (let i = 0; i < 3; i++) await click('#pf-m-sa-p');
  for (let i = 0; i < 4; i++) { await click('#pf-m-att-attack-p'); } await click('#pf-m-pts-attack-p'); await click('#pf-m-pts-attack-p');
  ok('the form is valid and Save is enabled', !(await ev("document.getElementById('bt-save').disabled")), await txt('#pf-m-err'));
  await click('#bt-save'); await sleep(500);
  const bw = (await writes()).filter(w => w.op === 'add' && /^performance\/u1\/bouts\//.test(w.path))[0];
  ok('a new bout is created with enteredRole "athlete", enteredBy a1, verified false, verifiedBy null, athleteUid a1', !!bw && bw.data.enteredRole === 'athlete' && bw.data.enteredBy === 'a1' && bw.data.verified === false && bw.data.verifiedBy === null && bw.data.athleteUid === 'a1', JSON.stringify(bw));
  ok('the bout carries date, seasonKey, kind, result, scores and the action counts (attack 4 attempts, 2 points)', !!bw && bw.data.kind === 'training' && bw.data.result === 'W' && bw.data.scoreFor === 5 && bw.data.scoreAgainst === 3 && bw.data.opponent === 'Zed' && bw.data.actions.attack.att === 4 && bw.data.actions.attack.pts === 2 && bw.data.seasonKey === await ev('window.__fx.key'));
  ok('the new bout appears as "Pending check" with an edit button', (await count('#pf-recent .bout[data-verified="0"] [data-edit]')) >= 2);
  // edit while unverified; locked when verified
  const nid = bw.path.split('/').pop();
  await click('#pf-recent .bout[data-bout="' + nid + '"] [data-edit]'); await sleep(300);
  ok('editing an unverified bout opens the sheet on its values with a Delete button', (await vis('#sheet-bout')) && (await ev("document.getElementById('pf-m-opp').value")) === 'Zed' && (await vis('#bt-del')));
  await click('#bt-save'); await sleep(400);
  const up = (await writes()).filter(w => w.op === 'update' && w.path === bw.path)[0];
  ok('the edit is an update that does not touch the verification fields', !!up && !('verified' in up.data) && !('verifiedBy' in up.data) && !('enteredRole' in up.data) && !('athleteUid' in up.data), JSON.stringify(up));
  await ev("window.__docs['" + bw.path + "'].verified=true; window.__docs['" + bw.path + "'].verifiedBy='u1'; _loadingBouts=false; loadBouts(); true"); await sleep(400);
  ok('once verified: "Verified" and no edit button; openBout refuses to open it', (await txt('#pf-recent .bout[data-bout="' + nid + '"] .st')) === 'Verified' && !(await count('#pf-recent .bout[data-bout="' + nid + '"] [data-edit]')) && await ev("(function(){openBout('" + nid + "');return !document.getElementById('sheet-bout').classList.contains('open')})()"));

  // ---- Me ----
  await click('#tab-me'); await sleep(400);
  ok('Me content order: Profile card, [Link to coach], Sign out, Delete account link; nothing else', eq(await ev("Array.from(document.querySelectorAll('#v-me > *')).map(function(e){return e.id||'card'})"), ['card', 'me-link', 'me-signout', 'me-delete']));
  ok('Me: "Link to coach" is hidden because the athlete is linked, shown again when not linked, and opens the invite-code modal', !(await vis('#me-link')) && await ev("(function(){var c=window.ADA_USER.coachId;window.ADA_USER.coachId=null;renderMe();var shown=document.getElementById('me-link').offsetHeight>0;document.getElementById('me-link').click();var open=document.getElementById('clb-modal').classList.contains('open');closeCoachLinkModal();window.ADA_USER.coachId=c;renderMe();return shown&&open})()"));
  ok('Me: removed - injury history, language card, Polar, install app, check history (no elements, no functions)', !(await count('#me-inj, #me-hist, #me-polar-st, #set-polar-btn, #me-polar-review, #me-install, #me-install-msg, .langbig, #polar-modal, #gender-modal, #polar-banner')) && await ev("['installApp','renderHistory','loadInjuries','connectPolar','openPolarModal','loadPolarPendingMatches','checkPolarRedirectResult'].every(function(f){return typeof window[f]==='undefined'})"));
  ok('the language switch is still in the header on every tab', await ev("['today','plan','perf','me'].every(function(t){goTab(t);var b=document.querySelector('.ah .hub-lang');return b.getBoundingClientRect().width>0&&b.querySelectorAll('button').length===2})") && (await ev("goTab('me'); true")));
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
  const ALLOWED = /^(EN|ATT|P-R|ATTp|2IN|CES|RPE|AM|PM|BPM|bpm|kg|IBM|ADA|Team Saudi Fencing|Ali Senior|Alpha Open|Beta Cup|Doha Masters|Doha|Cairo|Karim|Omar|Zed|ali@x|Head Coach|Alpha|Open|Beta|Cup|Masters|Ali|Footwork|Bouting|Speed|Strength|Blades|English|Senior|Tactical|Technical)$/;
  const latin = () => ev("(function(){var out=[];var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);var n;while(n=w.nextNode()){var p=n.parentElement;if(!p||/^(SCRIPT|STYLE|OPTION)$/.test(p.tagName))continue;var r=p.getBoundingClientRect();if(!r.width||!r.height)continue;var s=getComputedStyle(p);if(s.visibility==='hidden'||s.display==='none')continue;var x=n.nodeValue.replace(/\\s+/g,' ').trim();if(/[A-Za-z]{2,}/.test(x))out.push(x)}return out})()");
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
  ok('390px AR: opens', await open('ar'));
  await sleep(500);
  for (const tab of ['today', 'plan', 'perf', 'me']) { await click('#tab-' + tab); await sleep(300); ok('390px AR: no horizontal scroll on ' + tab, await noScrollX()); }
  ok('390px AR: no layout mirroring (dir ltr, tab order unchanged)', (await ev("document.documentElement.dir")) === 'ltr' && (await ev("Array.from(document.querySelectorAll('.tabbar .tab')).map(function(b){return b.id}).join()")) === 'tab-today,tab-plan,tab-perf,tab-me');

  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  const f = results.filter(x => !x).length + (real.length ? 1 : 0); console.log((results.length - results.filter(x => !x).length) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
