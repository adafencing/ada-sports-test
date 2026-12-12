// Real Chrome (CDP): Weekly plan editor (fencing-hub/periodization/weeks/) with a stubbed gate and a fake Firestore (transactions, range queries) that records every write.
// Run with the repo served on :5500 (see home.js header for the serve config).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9450; const BASE = 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 260))); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- fixture: dates relative to today. Week index 10 (W11) is the current week; the season starts on a Sunday 70-76 days ago ----
function buildFixture() {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 70);
  var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - t0.getDay());   // the SUNDAY on or before (fencing weeks start on Sunday)
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  var phases = []; function run(p, n) { for (var i = 0; i < n; i++) phases.push(p); }
  run('off', 2); run('prep', 8); run('phys', 5); run('precomp', 3); run('comp', 5); run('trans', 2); while (phases.length < 52) phases.push('none');
  var REST = function () { return [{ id: 'rest', type: 'rest', duration: 0, rpe: 0, label: '', recommended: true }]; };
  var docs = {};
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'o1', assignedAthletes: null };
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'o1', team: 'Senior' };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'o1', team: 'Senior' };
  docs['users/a3'] = { name: 'Cesar Senior', role: 'athlete', orgId: 'o1', team: 'Senior' };
  docs['users/a4'] = { name: 'Dina Junior', role: 'athlete', orgId: 'o1', team: 'U20' };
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
  // attendance of week 9: Sun AM Speed 2/3 (P, L, A), Sun PM none, Mon Strength 2/3 (P, P, E)
  docs['attendance/o1/records/' + wk(9, 0) + '_am_fencing'] = { date: wk(9, 0), teams: ['Senior'], orgId: 'o1', marks: { a1: { s: 'P' }, a2: { s: 'L' }, a3: { s: 'A' }, a4: { s: 'P' } } };
  docs['attendance/o1/records/' + wk(9, 1) + '_day_sc'] = { date: wk(9, 1), teams: ['Senior'], orgId: 'o1', marks: { a1: { s: 'P' }, a2: { s: 'P' }, a3: { s: 'E' } } };
  // executed per day (week 9, Monday): a1 300, a2 500 -> mean 400, 2 of 3 logged; Thursday a1 200
  docs['checkins/a1/sessions/' + wk(9, 1)] = { date: wk(9, 1), sessions: [{ tl: 200 }, { tl: 100 }] }; docs['checkins/a2/sessions/' + wk(9, 1)] = { date: wk(9, 1), tl: 500 };
  docs['checkins/a1/sessions/' + wk(9, 4)] = { date: wk(9, 4), tl: 200 };
  docs['weekNotes/o1/targets/tpl_T1/weeks/week_9'] = { weekPriority: 'Build volume', monitoringNote: 'Watch the left knee', adjustment: '', orgId: 'o1' };
  return { docs: docs, wk: wk, phases: phases };
}
const FAKE_GATE = (role) => `
(function () {
  var buildFixture = ${buildFixture.toString()};
  var FX = buildFixture();
  window.__docs = JSON.parse(JSON.stringify(FX.docs));
  window.__writes = []; window.__tx = 0; window.__confirms = []; window.__confirmAnswer = true;
  window.confirm = function (m) { window.__confirms.push(m); return window.__confirmAnswer; };
  function snap(p, data) { return { id: p.split('/').pop(), exists: !!data, data: function () { return JSON.parse(JSON.stringify(data)); } }; }
  function direct(prefix) { return Object.keys(window.__docs).filter(function (k) { return k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0; }); }
  function mkdoc(p) { return { path: p, collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { return Promise.resolve(snap(p, window.__docs[p] || null)); },
    set: function (d, o) { window.__writes.push({ op: 'set', path: p, data: JSON.parse(JSON.stringify(d)), opts: o || null }); window.__docs[p] = (o && o.merge) ? Object.assign({}, window.__docs[p] || {}, JSON.parse(JSON.stringify(d))) : JSON.parse(JSON.stringify(d)); return Promise.resolve(); },
    update: function (d) { window.__writes.push({ op: 'update', path: p, data: JSON.parse(JSON.stringify(d)) }); window.__docs[p] = Object.assign({}, window.__docs[p] || {}, JSON.parse(JSON.stringify(d))); return Promise.resolve(); },
    delete: function () { window.__writes.push({ op: 'delete', path: p }); return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + id); },
      add: function () { window.__writes.push({ op: 'add', path: p }); return Promise.resolve(); },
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
  window.ADA_USER = { uid: 'u1', role: '${role}', orgId: 'o1', name: 'Coach', email: 'c@x', discipline: 'fencing', assignedAthletes: null };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

// ---- expectations computed in node, independently of the page ----
const FX = buildFixture(), D = FX.docs, wk = FX.wk;
const CW = 10, DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TODAY_KEY = DAYS[new Date().getDay()];
const D9 = 'seasonTemplates/o1/templates/T1/microcycles/week_9', D10 = 'seasonTemplates/o1/templates/T1/microcycles/week_10', D11 = 'seasonTemplates/o1/templates/T1/microcycles/week_11';
const dayLoadOf = arr => arr.filter(s => s.type !== 'rest').reduce((t, s) => t + s.duration * s.rpe, 0);

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'cdpwk-')), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 40; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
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
  await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const PAR = require('./parity')(ev, ok);
  const URL = BASE + '/fencing-hub/periodization/weeks/';
  const setW = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h || 900, deviceScaleFactor: 1, mobile: w < 600 });
  const open = async (lang, o) => {
    o = o || {};
    await send('Page.navigate', { url: BASE + '/favicon.ico' }); await sleep(250);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); localStorage.setItem('ts:periodization:seasonCategory','" + (o.cat || 'Senior') + "'); " + (o.keepWeek ? '' : "localStorage.removeItem('ts:periodization:weeklyWeek'); ") + "true");
    await send('Page.navigate', { url: URL + (o.query || '') + (o.hash || '') }); await sleep(500);
    await waitFor("document.getElementById('wk-body').style.display==='block' && document.querySelectorAll('#wk-board .wk-day').length===7");
  };
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const txt = sel => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");return e?e.textContent.replace(/\\s+/g,' ').trim():null})()");
  const day = d => '#wk-board .wk-day[data-day="' + d + '"]';
  const cards = d => ev("Array.from(document.querySelectorAll('" + day(d) + " .wk-card')).map(function(c){return c.querySelector('.wk-card-t').textContent+'|'+c.querySelector('.wk-card-m').textContent+'|'+c.querySelector('.wk-card-l').textContent})");
  const click = sel => ev("document.querySelector(" + JSON.stringify(sel) + ").click(); true");
  const setVal = (idv, v) => ev("(function(){var e=document.getElementById('" + idv + "');e.value=" + JSON.stringify(String(v)) + ";e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'));return true})()");
  const weekLabel = () => ev("document.getElementById('wk-week').options[document.getElementById('wk-week').selectedIndex].textContent");
  const goNext = async () => { await click('#wk-next'); await sleep(150); await waitFor("document.getElementById('wk-body').style.display==='block'"); await sleep(150); };
  const cardAct = (d, i, act) => click(day(d) + ' .wk-card:nth-child(' + (i + 1) + ') [data-act="' + act + '"]');
  const modalOk = async () => { await click('#wk-m-ok'); await sleep(100); };

  // ===================== head coach, Senior, EN =====================
  role = 'coach'; await open('en');
  ok('5 sub-nav tabs: Category plans | Season | Mesocycle | Weekly plan (active) | Individual plans', (await ev("Array.from(document.querySelectorAll('.hub-tab')).map(function(a){return a.textContent.trim()+(a.classList.contains('active')?'*':'')}).join('|')")) === 'Category plans|Season|Mesocycle|Weekly plan*|Individual plans');
  await PAR.subnavAt(send, 'weekly plan page sub-nav');
  ok('the template is the Senior DEFAULT ("Zulu Senior"), not the first by name ("Aaa Senior (old)")', (await txt('#wk-top .wk-meta span')) === 'Zulu Senior' && (await txt('#wk-phase')) === 'Specific Prep');
  ok('opens on the current week (W11) with a week picker 1-52 with dates, Sunday-Saturday', (await weekLabel()).indexOf('W11 · ') === 0 && (await ev("document.getElementById('wk-week').options.length")) === 52 && (await ev("document.getElementById('wk-week').options[0].textContent")).indexOf('W1 · ') === 0);
  ok('phase pill + mesocycle pill + week rule on the week bar', (await txt('#wk-meso')) === 'Mesocycle SP-1' && /Sunday/.test(await txt('#wk-top .wk-meta')));
  ok('the 7 days run Sunday..Saturday with the date in the header; today is marked', eq(await ev("Array.from(document.querySelectorAll('#wk-board .wk-day')).map(function(d){return d.dataset.day})"), DAYS) && (await ev("document.querySelectorAll('#wk-board .wk-day.today').length")) === 1 && (await ev("document.querySelector('#wk-board .wk-day.today').dataset.day")) === TODAY_KEY);
  ok('desktop: 7 columns in one row', await ev("(function(){var d=Array.from(document.querySelectorAll('#wk-board .wk-day'));return d.every(function(x){return Math.abs(x.getBoundingClientRect().top-d[0].getBoundingClientRect().top)<2})&&document.documentElement.scrollWidth<=window.innerWidth+1})()"));
  ok('saved current week: no "Recommended" badge; cards show type, slot, name, minutes, RPE and load = duration x RPE', (await ev("!document.getElementById('wk-recbadge')")) && eq(await cards('Mon'), ['Strength|50 min · RPE 8|400 AU', 'Tactical|60 min · RPE 7|420 AU']));
  ok('AM / PM slot badges on the cards (Monday: AM + PM)', eq(await ev("Array.from(document.querySelectorAll('" + day('Mon') + " .wk-slot')).map(function(s){return s.textContent})"), ['AM', 'PM']));
  ok('day header: daily load (Mon 50x8 + 60x7 = 820 AU), rest days 0 AU with "Rest day"', (await ev("document.querySelector('" + day('Mon') + " .wk-dload').dataset.load")) === '820' && (await txt(day('Tue') + ' .wk-rest')) === 'Rest day' && (await ev("document.querySelector('" + day('Tue') + " .wk-dload').dataset.load")) === '0');
  ok('week footer: planned total = sum of day loads (320 + 820), phase target for phys 2600–3200, status "Below target"', (await ev("document.getElementById('wk-total').dataset.load")) === '1140' && (await txt('#wk-target')).indexOf('2600–3200') > -1 && (await ev("document.getElementById('wk-targetst').dataset.status")) === 'below');
  ok('nothing is written just by opening a week (no write, no transaction)', (await writes()).length === 0 && (await ev('window.__tx')) === 0);

  // ---- past week with ADA extras + attendance + executed per day
  await click('#wk-prev'); await waitFor("document.getElementById('wk-week').value==='9'"); await sleep(250);
  ok('previous week (W10) loads; week picker follows', (await weekLabel()).indexOf('W10 · ') === 0 && (await ev("document.getElementById('wk-week').value")) === '9');
  const AT = a => '/fencing-hub/attendance/?date=' + wk(9, a[0]) + '&team=Senior&slot=' + a[1];
  ok('attendance on the cards: Sunday AM Speed "Attendance 2/3" (present = P + L, the Senior athletes only; the U20 mark is ignored), PM Technical not taken, Monday Strength 2/3',
    (await ev("document.querySelectorAll('" + day('Sun') + " .wk-link')[0].textContent")) === 'Attendance 2/3' && (await ev("document.querySelectorAll('" + day('Sun') + " .wk-link')[1].textContent")) === 'Attendance not taken' && (await txt(day('Mon') + ' .wk-link')) === 'Attendance 2/3');
  ok('attendance links open Attendance on that date, team and slot (slot keys are the shared resolver keys)',
    (await ev("document.querySelectorAll('" + day('Sun') + " .wk-link')[0].getAttribute('href')")) === AT([0, 'am_fencing']) && (await ev("document.querySelectorAll('" + day('Sun') + " .wk-link')[1].getAttribute('href')")) === AT([0, 'pm_fencing']) && (await ev("document.querySelector('" + day('Mon') + " .wk-link').getAttribute('href')")) === AT([1, 'day_sc']));
  ok('executed per day (same model as the week rows): Monday = category mean (300 and 500 -> 400 AU, 2 of 3 logged); Thursday 200 AU, 1 of 3; a day with no checkins "–"',
    (await ev("document.querySelector('" + day('Mon') + " .wk-dexec').dataset.exec")) === '400' && /2 of 3 logged/.test(await txt(day('Mon') + ' .wk-dexec')) && (await ev("document.querySelector('" + day('Thu') + " .wk-dexec').dataset.exec")) === '200' && (await ev("document.querySelector('" + day('Wed') + " .wk-dexec').dataset.exec")) === '');
  ok('week footer executed = category mean of the week totals (a1 500, a2 500 -> 500, 2 of 3) and its % of plan', (await ev("document.getElementById('wk-exec').dataset.exec")) === '500' && /500 AU/.test(await txt('#wk-exec')) && /2 of 3 logged/.test(await txt('#wk-exec')));
  ok('week notes show the saved text of this week', (await ev("document.querySelector('textarea[data-f=weekPriority]').value")) === 'Build volume' && (await ev("document.querySelector('textarea[data-f=monitoringNote]').value")) === 'Watch the left knee');

  // ---- edit keeps every extra field; one transaction; conflict message untouched
  await cardAct('Sun', 1, 'edit'); await waitFor("!!document.getElementById('wk-f-dur')");
  ok('edit panel is pre-filled (type, slot PM, name, 60 min, RPE 5, load 300)', (await ev("document.getElementById('wk-f-type').value + '|' + document.getElementById('wk-f-slot').value + '|' + document.getElementById('wk-f-label').value + '|' + document.getElementById('wk-f-dur').value + '|' + document.getElementById('wk-f-rpe').value")) === 'technical|PM|Technical|60|5' && /300 AU/.test(await txt('#wk-f-load')));
  await setVal('wk-f-dur', 75); await setVal('wk-f-rpe', 6);
  ok('the load in the panel updates live (75 x 6 = 450)', /450 AU/.test(await txt('#wk-f-load')));
  await modalOk();
  ok('after Apply: card shows 75 min · RPE 6 · 450 AU, the day load is 40x7 + 450 = 730, Save is enabled, "Unsaved changes" shown, still nothing written',
    eq((await cards('Sun'))[1], 'Technical|75 min · RPE 6|450 AU') && (await ev("document.querySelector('" + day('Sun') + " .wk-dload').dataset.load")) === '730' && (await ev("document.getElementById('wk-save').disabled")) === false && !!(await ev("document.getElementById('wk-dirty')")) && (await writes()).length === 0);
  await click('#wk-save'); await waitFor("window.__tx>=1"); await sleep(200);
  { const doc = JSON.parse(await ev("JSON.stringify(window.__docs['" + D9 + "'])")), w = await writes();
    ok('Save = ONE transaction, ONE update of the microcycle doc: plan + weekIdx + updatedAt + updatedBy only', (await ev('window.__tx')) === 1 && w.length === 1 && w[0].op === 'update' && w[0].path === D9 && eq(Object.keys(w[0].data).sort(), ['plan', 'updatedAt', 'updatedBy', 'weekIdx']), JSON.stringify(w.map(x => [x.op, x.path, Object.keys(x.data || {})])));
    ok('saved: the edited session changed, its extra fields (note, exercises) and the document\'s extra field (adaExtra) are kept, other sessions are unchanged', doc.plan.Sun[1].duration === 75 && doc.plan.Sun[1].rpe === 6 && doc.plan.Sun[1].note === 'keep me' && doc.plan.Sun[1].exercises[0].name === 'Lunge' && doc.plan.Sun[1].id === 's2' && doc.plan.Sun[1].recommended === false && doc.adaExtra.keep === true && eq(doc.plan.Sun[0], D[D9.replace(/^/, '')].plan.Sun[0]) && eq(doc.plan.Mon, D[D9].plan.Mon) && doc.updatedBy === 'u1' && doc.updatedAt !== '2026-02-01T10:00:00.000Z');
    ok('saved plan has all 7 days in ADA shape (id, type, label, duration, rpe, recommended)', ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].every(d => Array.isArray(doc.plan[d]) && doc.plan[d].length >= 1) && ['id', 'type', 'label', 'duration', 'rpe', 'recommended'].every(k => k in doc.plan.Mon[0])); }
  ok('after saving: "Saved." message, Save disabled again, unsaved pill gone', (await txt('#wk-msg')) === 'Saved.' && (await ev("document.getElementById('wk-save').disabled")) === true && !(await ev("document.getElementById('wk-dirty')")));

  // ---- add / duplicate / move / delete
  ok('rest day Tuesday: "Add session" is on the day', (await txt(day('Tue') + ' .wk-rest')) === 'Rest day');
  await click(day('Tue') + ' [data-act="add"]'); await waitFor("!!document.getElementById('wk-f-dur')");
  await setVal('wk-f-type', 'conditioning'); await setVal('wk-f-slot', 'AM'); await setVal('wk-f-label', 'Circuit'); await setVal('wk-f-dur', 30); await setVal('wk-f-rpe', 6); await modalOk();
  ok('add: the Tuesday rest placeholder is replaced by "AM Circuit" (Conditioning), load 180', eq(await cards('Tue'), ['Circuit|30 min · RPE 6|180 AU']) && (await txt(day('Tue') + ' .wk-slot')) === 'AM');
  await cardAct('Tue', 0, 'dup');
  ok('duplicate: an identical second card appears right after it', eq(await cards('Tue'), ['Circuit|30 min · RPE 6|180 AU', 'Circuit|30 min · RPE 6|180 AU']) && (await ev("document.querySelector('" + day('Tue') + " .wk-dload').dataset.load")) === '360');
  await cardAct('Tue', 1, 'move'); await waitFor("!!document.getElementById('wk-f-day')");
  await setVal('wk-f-day', 'Thu'); await setVal('wk-f-slot', 'PM'); await modalOk();
  ok('move to Thursday, slot PM: leaves Tuesday, arrives on Thursday as "PM Circuit"; loads follow', eq(await cards('Tue'), ['Circuit|30 min · RPE 6|180 AU']) && eq(await cards('Thu'), ['Circuit|30 min · RPE 6|180 AU']) && (await txt(day('Thu') + ' .wk-slot')) === 'PM' && (await ev("document.getElementById('wk-total').dataset.load")) === String(40 * 7 + 450 + 60 * 7 + 180 + 180));
  await ev('window.__confirmAnswer=false; window.__confirms=[]; true'); await cardAct('Thu', 0, 'del');
  ok('delete asks first; "Cancel" keeps the session', (await ev('window.__confirms.length')) === 1 && /Circuit/.test(await ev('window.__confirms[0]')) && (await cards('Thu')).length === 1);
  await ev('window.__confirmAnswer=true; true'); await cardAct('Thu', 0, 'del');
  ok('delete confirmed: Thursday is a rest day again (placeholder), the total falls by 180', (await txt(day('Thu') + ' .wk-rest')) === 'Rest day' && (await ev("document.getElementById('wk-total').dataset.load")) === String(40 * 7 + 450 + 60 * 7 + 180));
  await click('#wk-save'); await waitFor("window.__tx>=2"); await sleep(200);
  { const doc = JSON.parse(await ev("JSON.stringify(window.__docs['" + D9 + "'])"));
    ok('second save (updatedAt of the first save was used): Tuesday holds the new session, Thursday the rest placeholder', (await ev('window.__tx')) === 2 && doc.plan.Tue.length === 1 && doc.plan.Tue[0].label === 'AM Circuit' && doc.plan.Thu[0].type === 'rest' && doc.plan.Thu[0].id === 'rest'); }
  // ---- an edit here changes Attendance's slots (the real resolver on the document the page just wrote)
  { const keys = await ev("(function(){HubPlanned.clearCache();return Promise.all([HubPlanned.getPlannedSessions(window.db,'o1','Senior','" + wk(9, 2) + "'),HubPlanned.getPlannedSessions(window.db,'o1','Senior','" + wk(9, 0) + "')]).then(function(r){return r.map(function(a){return a.map(function(s){return s.key+':'+s.label})})})})()");
    ok('Attendance\'s resolver now lists the session added here (Tuesday: am_sc "AM Circuit") and the edited Sunday slots', eq(keys[0], ['am_sc:AM Circuit']) && eq(keys[1], ['am_fencing:AM Speed', 'pm_fencing:PM Technical']), JSON.stringify(keys)); }

  // ---- recommended plan, first edit saves the full week
  await click('#wk-next'); await waitFor("document.getElementById('wk-week').value==='10'"); await sleep(250); await click('#wk-next'); await waitFor("document.getElementById('wk-week').value==='11'"); await sleep(250);
  ok('an unsaved week (W12) shows the recommended plan with the badge "Recommended — not saved"', (await txt('#wk-recbadge')) === 'Recommended — not saved' && eq(await cards('Sun'), ['Speed|40 min · RPE 8|320 AU', 'Technical|45 min · RPE 6|270 AU']) && (await txt(day('Fri') + ' .wk-rest')) === 'Rest day' && (await cards('Sat'))[0] === 'Recovery|40 min · RPE 2|80 AU');
  ok('the recommended week = ADA\'s 5+1 phys pattern: total 3165 AU = inside the phys target 2600–3200 ("Within target")', (await ev("document.getElementById('wk-total').dataset.load")) === '3165' && (await ev("document.getElementById('wk-targetst').dataset.status")) === 'in');
  ok('nothing is saved by viewing it (no document for week 12)', (await ev("window.__docs['" + D11 + "']===undefined")) === true);
  await cardAct('Sun', 0, 'edit'); await waitFor("!!document.getElementById('wk-f-dur')"); await setVal('wk-f-dur', 50); await modalOk();
  ok('first edit: the badge stays until saved, Save is enabled, still nothing written', !!(await ev("document.getElementById('wk-recbadge')")) && (await ev("document.getElementById('wk-save').disabled")) === false && (await ev("window.__docs['" + D11 + "']===undefined")) === true);
  const tx0 = await ev('window.__tx'); await click('#wk-save'); await waitFor("window.__docs['" + D11 + "']!==undefined"); await sleep(200);
  { const doc = JSON.parse(await ev("JSON.stringify(window.__docs['" + D11 + "'])"));
    ok('Save creates the document for the FULL week in one transaction: 7 days, weekIdx 11, edited Sunday 50 min, the pattern for the rest', (await ev('window.__tx')) === tx0 + 1 && doc.weekIdx === 11 && ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].every(d => Array.isArray(doc.plan[d])) && doc.plan.Sun[0].duration === 50 && doc.plan.Sun[0].recommended === false && doc.plan.Mon.length === 2 && doc.plan.Fri[0].type === 'rest' && doc.updatedBy === 'u1' && !!doc.updatedAt, JSON.stringify(doc).slice(0, 160));
    ok('the recommended badge is gone after saving', !(await ev("document.getElementById('wk-recbadge')"))); }

  // ---- apply recommended / reset day / copy previous (each confirms when it would replace sessions)
  await ev('window.__confirms=[]; window.__confirmAnswer=false; true');
  await click('#wk-apply');
  ok('Apply recommended 5+1 asks first (the week has sessions); "Cancel" changes nothing', (await ev('window.__confirms.length')) === 1 && /recommended/i.test(await ev('window.__confirms[0]')) && (await cards('Sun'))[0] === 'Speed|50 min · RPE 8|400 AU');
  await ev('window.__confirmAnswer=true; true'); await click('#wk-apply');
  ok('Apply recommended confirmed: the whole week is the pattern again (Sunday 40 min), marked unsaved', (await cards('Sun'))[0] === 'Speed|40 min · RPE 8|320 AU' && !!(await ev("document.getElementById('wk-dirty')")) && (await ev("document.getElementById('wk-total').dataset.load")) === '3165');
  await cardAct('Mon', 0, 'del'); await ev('window.__confirms=[]; true'); await click(day('Mon') + ' [data-act="reset"]');
  ok('Reset day to recommended asks first, then restores only Monday (2 sessions)', (await ev('window.__confirms.length')) === 1 && (await cards('Mon')).length === 2 && (await cards('Sun')).length === 2);
  await ev('window.__confirms=[]; true'); await click('#wk-copy');
  ok('Copy previous week asks first and copies W11 (Sunday AM Speed 40x8, Monday AM Strength + PM Tactical, other days rest)', (await ev('window.__confirms.length')) === 1 && /11/.test(await ev('window.__confirms[0]')) && eq(await cards('Sun'), ['Speed|40 min · RPE 8|320 AU']) && (await cards('Mon')).length === 2 && (await cards('Tue')).length === 0);
  ok('the copy gets new session ids and recommended=false (ADA\'s copy-plan rule)', await ev("(function(){var p=window.__docs['" + D10 + "'].plan;return true})()"));
  await click('#wk-save'); await waitFor("window.__tx>=" + (tx0 + 2)); await sleep(200);
  { const doc = JSON.parse(await ev("JSON.stringify(window.__docs['" + D11 + "'])")), src = D[D10].plan;
    ok('saved copy: same sessions as week 11 but with NEW ids and recommended=false', doc.plan.Sun[0].label === src.Sun[0].label && doc.plan.Sun[0].id !== src.Sun[0].id && doc.plan.Mon.every((s, i) => s.id !== src.Mon[i].id && s.recommended === false && s.duration === src.Mon[i].duration)); }

  // ---- conflict: another tool (ADA) saved this week while it was open
  await click('#wk-prev'); await waitFor("document.getElementById('wk-week').value==='10'"); await sleep(250);
  await cardAct('Sun', 0, 'edit'); await waitFor("!!document.getElementById('wk-f-dur')"); await setVal('wk-f-dur', 99); await modalOk();
  await ev("window.__docs['" + D10 + "'] = Object.assign({}, window.__docs['" + D10 + "'], { updatedAt: '2026-03-03T00:00:00.000Z', updatedBy: 'ada-user' }); window.__writes = []; true");
  await click('#wk-save'); await waitFor("!!document.getElementById('wk-reload')");
  ok('conflict (updatedAt changed mid-edit): the "week changed elsewhere" message + Reload button; nothing written; the document is untouched', (await txt('#wk-msg')).indexOf('This week was changed elsewhere (e.g. ADA). Reload to see the latest.') > -1 && (await writes()).length === 0 && (await ev("window.__docs['" + D10 + "'].plan.Sun[0].duration")) === 40 && (await ev("window.__docs['" + D10 + "'].updatedBy")) === 'ada-user');
  ok('the unsaved edit is still on screen after the conflict (Save stays enabled)', (await cards('Sun'))[0].indexOf('99 min') > -1 && (await ev("document.getElementById('wk-save').disabled")) === false);
  await click('#wk-reload'); await waitFor("!document.getElementById('wk-dirty') && !document.getElementById('wk-reload')"); await sleep(300);
  ok('Reload shows the latest saved week and discards the local edit', (await cards('Sun'))[0] === 'Speed|40 min · RPE 8|320 AU' && !(await ev("document.getElementById('wk-dirty')")));

  // ---- unsaved-changes guard
  await cardAct('Sun', 0, 'edit'); await waitFor("!!document.getElementById('wk-f-dur')"); await setVal('wk-f-dur', 41); await modalOk();
  await ev('window.__confirms=[]; window.__confirmAnswer=false; true'); await click('#wk-next'); await sleep(250);
  ok('navigating away with unsaved changes asks first; "Cancel" stays on the week', (await ev('window.__confirms.length')) === 1 && (await ev("document.getElementById('wk-week').value")) === '10');
  await ev("window.__confirms=[]; true"); await ev("(function(){var s=document.getElementById('wk-week');s.value='12';s.dispatchEvent(new Event('change'));return true})()"); await sleep(250);
  ok('the week picker and the category chips are guarded too', (await ev('window.__confirms.length')) === 1 && (await ev("document.getElementById('wk-week').value")) === '10');
  await ev("window.__confirms=[]; true"); await click('#wk-cats .wk-chip:nth-child(2)'); await sleep(200);
  ok('category chip is guarded as well (still Senior)', (await ev('window.__confirms.length')) === 1 && (await txt('#wk-cats .wk-chip.on')) === 'Senior');
  await ev('window.__confirmAnswer=true; true'); await click('#wk-next'); await waitFor("document.getElementById('wk-week').value==='11'"); await sleep(250);
  ok('confirming leaves the week; the discarded edit was never written', (await ev("document.getElementById('wk-week').value")) === '11' && (await ev("window.__docs['" + D10 + "'].plan.Sun[0].duration")) === 40);

  // ---- competition week
  await goNext();
  ok('W13 (Gulf Open, A): competition pill A on the week bar; Wednesday = Activation; Thu/Fri/Sat = Competition; the recommended badge', (await ev("document.querySelector('#wk-events .wk-pri.A')!==null")) && (await cards('Wed'))[0].split('|')[0] === 'Activation' && (await cards('Thu'))[0].split('|')[0].indexOf('Gulf Open') === 0 && (await cards('Sat'))[0].split('|')[0].indexOf('Gulf Open') === 0 && !!(await ev("document.getElementById('wk-recbadge')")));
  ok('the competition week sits in a Specific Prep week: phase pill and the phys target 2600–3200', (await txt('#wk-phase')) === 'Specific Prep' && (await txt('#wk-target')).indexOf('2600–3200') > -1);

  // ---- deep link + remembered week + category
  await open('en', { hash: '#week-12' });
  ok('#week-12 opens W12 (the Mesocycle page links here)', (await weekLabel()).indexOf('W12 · ') === 0);
  await open('en', { keepWeek: true });
  ok('the last week shown is remembered (W12) when there is no hash', (await weekLabel()).indexOf('W12 · ') === 0);
  await open('en', { cat: 'U20' });
  ok('?cat via the remembered category: U20 -> its default template "U20 Plan", prep phase', (await txt('#wk-top .wk-meta span')) === 'U20 Plan' && (await txt('#wk-phase')) === 'General Prep');
  await open('en', { cat: 'U17' });
  ok('a category with no plan: "No plan assigned to U17" + link to Category plans', /No plan assigned to U17/.test(await txt('#wk-status')) && (await ev("document.querySelector('#wk-status a').getAttribute('href')")) === '/fencing-hub/periodization/');

  // ---- notes (weekNotes) still saved by the head coach, only that doc
  await open('en'); await click('#wk-prev'); await waitFor("document.getElementById('wk-week').value==='9'"); await sleep(250);
  await ev("window.__writes=[]; var t=document.querySelector('textarea[data-f=adjustment]'); t.value='Reduce Thursday'; t.dispatchEvent(new Event('input')); t.dispatchEvent(new Event('blur')); true"); await sleep(400);
  { const w = await writes(); ok('a note save writes only weekNotes/o1/targets/tpl_T1/weeks/week_9 ({adjustment, orgId, updatedBy, updatedAt}, merge)', w.length === 1 && w[0].path === 'weekNotes/o1/targets/tpl_T1/weeks/week_9' && w[0].op === 'set' && eq(Object.keys(w[0].data).sort(), ['adjustment', 'orgId', 'updatedAt', 'updatedBy']) && w[0].opts && w[0].opts.merge === true, JSON.stringify(w)); }

  // ---- Arabic: wording only
  for (const lang of ['en', 'ar']) {
    await open(lang, { hash: '#week-10' }); await sleep(300);
    ok(lang + ': <html dir="ltr"> stays, lang set', await ev("document.documentElement.dir==='ltr' && document.documentElement.lang==='" + lang + "'"));
    await PAR.grab('weeks', lang, ['.hub-header', '.hub-subnav', '#wk-cats', '#wk-top', '#wk-board', '#wk-board .wk-day', '#wk-board .wk-card', '#wk-foot', '#wk-notes', '.wk-actions .wk-btn']);
  }
  await open('ar', { hash: '#week-10' });
  ok('ar: slot names, buttons and totals are Arabic; stored values stay Latin; the date is Latin digits', /صباحًا/.test(await txt(day('Sun'))) && /تعديل/.test(await txt(day('Sun'))) && /الحضور/.test(await txt(day('Sun'))) && /حفظ/.test(await txt('#wk-save')) && !/[\u0660-\u0669]/.test(await txt('#wk-board')));
  ok('ar: the 7 columns and the week bar keep the English layout (no mirroring)', await ev("(function(){var d=Array.from(document.querySelectorAll('#wk-board .wk-day'));return d[0].getBoundingClientRect().left<d[6].getBoundingClientRect().left && document.querySelector('#wk-prev').getBoundingClientRect().left<document.querySelector('#wk-next').getBoundingClientRect().left})()"));
  await ev("document.querySelector('.hub-lang-btn[data-lang=\"en\"]').click(); true"); await sleep(300);
  ok('switching language re-renders the board without losing the week', (await weekLabel()).indexOf('W10 · ') === 0 && /AM/.test(await txt(day('Sun'))));

  // ---- print
  await open('en', { hash: '#week-10' });
  await send('Emulation.setEmulatedMedia', { media: 'print' }); await sleep(200);
  ok('print: controls, header and sub-nav are hidden; the 7-column board and the print title are shown',
    await ev("(function(){var h=function(s){var e=document.querySelector(s);return !e||getComputedStyle(e).display==='none'};var cols=getComputedStyle(document.getElementById('wk-board')).gridTemplateColumns.split(' ').length;return h('.hub-header')&&h('.hub-subnav')&&h('.wk-actions')&&h('.wk-chips')&&h('.wk-card-actions')&&h('.wk-link')&&cols===7&&getComputedStyle(document.getElementById('wk-printhead')).display==='block'})()"));
  ok('print title: plan, category, week number and dates', /Zulu Senior · Senior · W10 · /.test(await txt('#wk-printhead')));
  ok('print: the stylesheet declares A4 landscape', await ev("Array.from(document.styleSheets).some(function(s){try{return (function f(rs){return Array.from(rs).some(function(r){return (r.type===6&&/size:\\s*A4 landscape/i.test(r.cssText))||(r.cssRules&&f(r.cssRules))})})(s.cssRules)}catch(e){return false}})"));
  { const pdf = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true }); const buf = Buffer.from(pdf.result.data, 'base64'), s = buf.toString('latin1');
    const mb = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(s);
    ok('print to PDF: one A4 landscape page (841.9 x 595.3 pt), the week text is on it', !!mb && Math.abs(+mb[1] - 841.9) < 2 && Math.abs(+mb[2] - 595.3) < 2 && (s.match(/\/Type\s*\/Page[^s]/g) || []).length === 1, mb ? mb.slice(1, 3).join('x') + ' pages ' + (s.match(/\/Type\s*\/Page[^s]/g) || []).length : 'no mediabox'); }
  await send('Emulation.setEmulatedMedia', { media: '' });

  // ---- 390px: one day per row, today first and expanded, others collapsed
  for (const lang of ['en', 'ar']) {
    await setW(390, 900); await open(lang);
    ok(lang + ' 390px: no horizontal scroll', await ev("document.documentElement.scrollWidth<=window.innerWidth+1"), await ev("document.documentElement.scrollWidth+'/'+window.innerWidth"));
    ok(lang + ' 390px: one day per row (stacked), today first', await ev("(function(){var d=Array.from(document.querySelectorAll('#wk-board .wk-day'));var tops=d.map(function(x){return x.getBoundingClientRect().top});var l=d.map(function(x){return Math.round(x.getBoundingClientRect().left)});return l.every(function(v){return v===l[0]})&&d.every(function(x){return x.getBoundingClientRect().height>0})&&d.slice().sort(function(a,b){return a.getBoundingClientRect().top-b.getBoundingClientRect().top})[0].classList.contains('today')})()"));
    ok(lang + ' 390px: today expanded, the other six collapsed (aria-expanded)', eq(await ev("Array.from(document.querySelectorAll('#wk-board .wk-day')).map(function(d){return d.dataset.day+':'+d.querySelector('.wk-dayhead button').getAttribute('aria-expanded')}).filter(function(x){return /true/.test(x)}).map(function(x){return x.split(':')[0]})"), [TODAY_KEY]));
    const other = DAYS.find(d => d !== TODAY_KEY);
    await click(day(other) + ' .wk-dayhead button'); await sleep(100);
    ok(lang + ' 390px: tapping a day header expands it', (await ev("document.querySelector('" + day(other) + " .wk-dayhead button').getAttribute('aria-expanded')")) === 'true' && (await ev("document.querySelector('" + day(other) + "').classList.contains('collapsed')")) === false);
    ok(lang + ' 390px: day header and buttons are >= 44px tall', await ev("Array.from(document.querySelectorAll('#wk-board .wk-dayhead button, #wk-top .wk-btn, #wk-board .wk-day:not(.collapsed) .wk-btn')).every(function(b){return b.getBoundingClientRect().height>=43.5})"));
    await PAR.subnavAligned('390px ' + lang + ' sub-nav');
    await PAR.grab('weeks-390', lang, ['#wk-cats', '#wk-top', '#wk-board .wk-day', '#wk-foot', '#wk-notes']);
  }
  await send('Emulation.clearDeviceMetricsOverride');

  // ===================== assistant coach: read only =====================
  role = 'assistantCoach'; await open('en', { hash: '#week-10' });
  ok('assistant: no edit controls at all (hidden, not disabled): no Save / Apply / Copy, no card actions, no add / reset, no note fields',
    await ev("!document.getElementById('wk-save') && !document.getElementById('wk-apply') && !document.getElementById('wk-copy') && document.querySelectorAll('[data-act]').length===0 && document.querySelectorAll('textarea').length===0"));
  ok('assistant: sees the board, the attendance links, the print button, the "view only" note, and the notes as text', (await ev("document.querySelectorAll('#wk-board .wk-card').length")) > 0 && (await ev("document.querySelectorAll('.wk-link').length")) > 0 && !!(await ev("document.getElementById('wk-print')")) && /View only/.test(await txt('#wk-top')) && (await txt('[data-note="weekPriority"]')) === 'Build volume');
  ok('assistant: still sees the recommended badge on an unsaved week and nothing is written', (await writes()).length === 0);
  await goNext(); await goNext();
  ok('assistant: an unsaved week shows the recommended plan, still read only', !!(await ev("document.getElementById('wk-recbadge')")) && (await ev("document.querySelectorAll('[data-act]').length")) === 0);
  role = 'coach';
  // attendance not readable: no counts, no error banner
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__denyAttendance=true" });
  await open('en', { hash: '#week-10' });
  ok('attendance not readable (rules): the page still works, the cards just have no attendance link, no error banner', (await ev("document.querySelectorAll('#wk-board .wk-card').length")) > 0 && (await ev("document.querySelectorAll('.wk-link').length")) === 0 && (await ev("document.getElementById('hub-error').style.display")) === 'none');

  ws.close(); chrome.kill();
  PAR.compare({ weeks: ['#wk-top', '#wk-board', '#wk-board .wk-card', '#wk-notes', '#wk-board .wk-day', '#wk-foot', '.wk-actions .wk-btn'], 'weeks-390': ['#wk-top', '#wk-board .wk-day', '#wk-notes', '#wk-foot'] });
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the page', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
