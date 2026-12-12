// Real Chrome (CDP): Weekly plan page (fencing-hub/periodization/weeks/) with a stubbed gate and a fake Firestore that records every write.
// Run with the repo served on :5500 (see home.js header for the serve config).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9450; const BASE = 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 230))); };

// ---- fixture: a map path -> document, built identically in node (expectations) and in the page (stringified); dates are relative to today ----
function buildFixture() {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 70);
  var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - t0.getDay());   // the SUNDAY on or before (fencing weeks start on Sunday)
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  var phases = []; function run(p, n) { for (var i = 0; i < n; i++) phases.push(p); }
  run('off', 2); run('prep', 8); run('phys', 5); run('precomp', 3); run('comp', 5); run('trans', 2); while (phases.length < 52) phases.push('none');
  var docs = {};
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'o1', assignedAthletes: null };
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'o1', team: 'Senior', templateId: 'T1' };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'o1', team: 'Senior', templateId: 'T1' };
  docs['users/a3'] = { name: 'Cesar Forked', role: 'athlete', orgId: 'o1', team: 'Senior', templateId: 'T1' };
  docs['users/a4'] = { name: 'Dina Junior', role: 'athlete', orgId: 'o1', team: 'U20', templateId: null };
  docs['seasonTemplates/o1/templates/T1'] = { name: 'Senior Plan', team: 'Senior', isDefault: false, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {}, updatedAt: '2026-01-01T00:00:00.000Z',
    competitions: [{ id: 'c1', title: 'Gulf Open', startDate: wk(12, 4), endDate: wk(12, 6), importance: 5, priority: 'A' }, { id: 'c2', title: 'Riyadh Cup', startDate: wk(20, 2), endDate: wk(20, 3), importance: 3 },
                   { id: 'c3', title: 'Early Open', startDate: wk(10, 5), endDate: wk(10, 5), importance: 1, priority: 'C' }],
    camps: [{ id: 'k1', title: 'Camp One', startDate: wk(6, 0), endDate: wk(6, 4) }] };
  docs['seasonTemplates/o1/templates/T2'] = { name: 'Default Plan', team: 'U20', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'prep'; }), competitions: [], camps: [] };
  for (var w = 0; w <= 9; w++) { if (w === 3) continue;       // week 4 has no microcycle: "Not planned yet"
    docs['seasonTemplates/o1/templates/T1/microcycles/week_' + w] = { weekIdx: w, plan: { Mon: [{ type: 'technical', duration: 60, rpe: 5 }], Tue: [{ type: 'rest', duration: 0, rpe: 0 }], Thu: [{ type: 'strength', duration: 45 + w, rpe: 7 }] } };
    docs['athleteSeasonOverrides/a3/microcycles/week_' + w] = { weekIdx: w, plan: { Sun: [{ type: 'technical', duration: 30, rpe: 4 }] } }; }
  docs['athleteSeasonOverrides/a3'] = { name: 'Cesar fork', startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'comp'; }), competitions: [], camps: [] };
  function ck(uid, w, d, o) { var date = wk(w, d); docs['checkins/' + uid + '/sessions/' + date] = Object.assign({ date: date }, o); }
  ck('a1', 1, 1, { sessions: [{ tl: 300 }, { tl: 100 }] }); ck('a1', 1, 3, { tl: 200 });            // week 1: 600
  ck('a1', 2, 2, { sessions: [{ tl: 300 }] });                                                      // week 2: 300
  ck('a1', 10, 0, { tl: 150 });                                                                     // the current week
  ck('a2', 1, 2, { sessions: [{ tl: 1000 }] }); ck('a2', 4, 2, { sessions: [{ tl: 1000 }] });       // week 1: 1000, week 4: 1000
  ck('a3', 0, 1, { sessions: [{ tl: 60 }] }); ck('a3', 1, 5, { tl: 90 });                           // the forked athlete: week 0: 60, week 1: 90
  ck('a1', 12, 0, { tl: 777 });                                                                     // a FUTURE week: never shown as executed
  docs['weekNotes/o1/targets/tpl_T1/weeks/week_4'] = { weekPriority: 'Build volume', monitoringNote: 'Watch the left knee', adjustment: '', orgId: 'o1' };
  return { docs: docs, wk: wk, phases: phases };
}
const FAKE_GATE = (role) => `
(function () {
  var buildFixture = ${buildFixture.toString()};
  var FX = buildFixture();
  window.__docs = JSON.parse(JSON.stringify(FX.docs));
  window.__writes = []; window.__failNext = false;
  function snap(p, data) { return { id: p.split('/').pop(), exists: !!data, data: function () { return JSON.parse(JSON.stringify(data)); } }; }
  function direct(prefix) { return Object.keys(window.__docs).filter(function (k) { return k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0; }); }
  function mkdoc(p) { return { path: p, collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { return Promise.resolve(snap(p, window.__docs[p] || null)); },
    set: function (d, o) { window.__writes.push({ op: 'set', path: p, data: JSON.parse(JSON.stringify(d)), opts: o || null });
      if (window.__failNext) { window.__failNext = false; return Promise.reject(new Error('network down')); }
      window.__docs[p] = (o && o.merge) ? Object.assign({}, window.__docs[p] || {}, JSON.parse(JSON.stringify(d))) : JSON.parse(JSON.stringify(d)); return Promise.resolve(); },
    update: function (d) { window.__writes.push({ op: 'update', path: p, data: d }); return Promise.resolve(); },
    delete: function () { window.__writes.push({ op: 'delete', path: p }); return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + id); },
      add: function (d) { window.__writes.push({ op: 'add', path: p }); return Promise.resolve(); },
      where: function (f, op, v) { return mkcol(p, wheres.concat([[f, op, v]])); },
      orderBy: function () { return q; }, limit: function () { return q; },
      get: function () { var keys = direct(p).filter(function (k) { var x = window.__docs[k]; return wheres.every(function (w) { var a = x[w[0]]; return w[1] === '==' ? a === w[2] : w[1] === '>=' ? a >= w[2] : w[1] === '<=' ? a <= w[2] : true; }); });
        var docs = keys.map(function (k) { return snap(k, window.__docs[k]); }); return Promise.resolve({ docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }); } };
    return q; }
  window.db = { collection: function (c) { return mkcol(c); }, batch: function () { window.__writes.push({ op: 'batch' }); return { set: function () {}, update: function () {}, delete: function () {}, commit: function () { return Promise.resolve(); } }; } };
  window.ADA_USER = { uid: 'u1', role: '${role}', orgId: 'o1', name: 'Coach', email: 'c@x', discipline: 'fencing', assignedAthletes: null };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

// ---- expectations computed in node, independently of the page ----
const FX = buildFixture(), D = FX.docs, wk = FX.wk;
const CW = 10;                                                              // today is 70 + (0..6) days after the Sunday start -> week index 10
const plannedT1 = w => { const p = D['seasonTemplates/o1/templates/T1/microcycles/week_' + w]; if (!p) return null; let load = 0, min = 0; Object.keys(p.plan).forEach(d => p.plan[d].forEach(s => { load += s.duration * s.rpe; min += s.duration; })); return { load, min, rpe: min ? load / min : null }; };
const au = doc => doc.sessions && doc.sessions.length ? doc.sessions.reduce((s, x) => s + (x.tl || 0), 0) : (doc.tl || 0);
const weekTotal = (uid, w) => { let t = null; for (let d = 0; d < 7; d++) { const x = D['checkins/' + uid + '/sessions/' + wk(w, d)]; if (x) t = (t || 0) + au(x); } return t; };
const catExec = w => { const v = ['a1', 'a2', 'a3'].map(u => weekTotal(u, w)).filter(x => x !== null); return v.length ? { mean: v.reduce((a, b) => a + b, 0) / v.length, n: v.length } : { mean: null, n: 0 }; };

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'cdpw-')), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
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
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(150); } return false; };
  await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const PAR = require('./parity')(ev, ok);
  const URL = BASE + '/fencing-hub/periodization/weeks/';
  const open = async (lang, cat) => {
    await send('Page.navigate', { url: BASE + '/favicon.ico' }); await sleep(250);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); localStorage.setItem('ts:periodization:seasonCategory','" + (cat || 'Senior') + "'); true");
    await send('Page.navigate', { url: URL }); await sleep(500);
    await waitFor("document.querySelectorAll('#wk-table tbody tr').length===52");
  };
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const row = w => "document.querySelector('#wk-table tbody tr[data-w=\"" + w + "\"]')";
  const cell = (w, i) => row(w) + ".children[" + i + "]";
  const cellText = (w, i) => ev(cell(w, i) + ".textContent.replace(/\\s+/g,' ').trim()");
  const pickAthlete = async (uid) => { await ev("(function(){var s=document.getElementById('wk-ath');s.value='" + uid + "';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()"); await sleep(300); await waitFor("document.querySelectorAll('#wk-table tbody tr').length===52"); await sleep(150); };
  const typeInto = (w, field, text, blur) => ev("(function(){var a=" + row(w) + ".querySelector('textarea[data-f=\"" + field + "\"]');a.focus();a.value=" + JSON.stringify(text) + ";a.dispatchEvent(new Event('input',{bubbles:true}));" + (blur ? "a.dispatchEvent(new Event('blur'));" : "") + "return true})()");
  const fmt = n => String(Math.round(n));

  // ===================== head coach, category view =====================
  role = 'coach'; await open('en');
  ok('5 sub-nav tabs: Category plans | Season | Mesocycle | Weekly plan (active) | Individual plans', (await ev("Array.from(document.querySelectorAll('.hub-tab')).map(function(a){return a.textContent.trim()+(a.classList.contains('active')?'*':'')}).join('|')")) === 'Category plans|Season|Mesocycle|Weekly plan*|Individual plans');
  await PAR.subnavAt(send, 'weekly plan page sub-nav');
  ok('the other two Periodization pages link to the new page', await ev("Promise.all([fetch('/fencing-hub/periodization/').then(function(r){return r.text()}),fetch('/fencing-hub/periodization/season/').then(function(r){return r.text()})]).then(function(a){return a.every(function(t){return t.indexOf('/fencing-hub/periodization/weeks/')>-1})})"));
  ok('category chips Senior · U20 · U17 · U14 (remembered category Senior is on)', (await ev("Array.from(document.querySelectorAll('#wk-cats .wk-chip')).map(function(b){return b.textContent+(b.classList.contains('on')?'*':'')}).join('|')")) === 'Senior*|U20|U17|U14');
  ok('athlete dropdown: "Category plan" + the 3 Senior athletes (not the U20 one)', (await ev("Array.from(document.querySelectorAll('#wk-ath option')).map(function(o){return o.textContent}).join('|')")) === 'Category plan|Ali Senior|Bader Senior|Cesar Forked');
  ok('table: 52 rows, headers Week · Phase · Mesocycle · Events · Priority of the week · Planned · Executed · % of plan · Monitoring notes · Adjustment', (await ev("Array.from(document.querySelectorAll('#wk-table thead th')).map(function(h){return h.textContent}).join('|')")) === 'Week|Phase|Mesocycle|Events|Priority of the week|Planned|Executed|% of plan|Monitoring notes|Adjustment' && (await ev("document.querySelectorAll('#wk-table tbody tr').length")) === 52);
  ok('the current week (W11) is highlighted, labelled "This week", and is the only one', (await ev("Array.from(document.querySelectorAll('#wk-table tr.cur')).map(function(r){return r.dataset.w}).join()")) === String(CW) && /This week/.test(await cellText(CW, 0)));
  ok('auto-scrolled to the current week: its row is inside the scroll box, below the sticky header', await ev("(function(){var b=document.getElementById('wk-scroll').getBoundingClientRect(),r=" + row(CW) + ".getBoundingClientRect(),h=document.querySelector('#wk-table thead').getBoundingClientRect();return r.top>=h.bottom-2&&r.bottom<=b.bottom+2&&document.getElementById('wk-scroll').scrollTop>0})()"));
  ok('week 1 = Sun..Sat dates; W2 starts on the next Sunday; each week number links to ADA with the template + week', /W1/.test(await cellText(0, 0)) && (await ev(cell(0, 0) + ".querySelector('a').getAttribute('href')")) === '/fencing/coach-desktop.html?template=T1&week=0' && (await ev(cell(7, 0) + ".querySelector('a').getAttribute('href')")) === '/fencing/coach-desktop.html?template=T1&week=7');
  const d0 = await ev("(function(){var e=document.querySelector('#wk-table tbody tr[data-w=\"0\"] .wk-dates').textContent;return e})()");
  ok('week dates are shown as a Sunday-Saturday range', /–/.test(d0), d0);
  ok('phase + suggested mesocycle code per week (W1 off = OFF, W3 prep = GP-1)', /Off-season/.test(await cellText(0, 1)) && (await cellText(0, 2)) === 'OFF' && /General Prep/.test(await cellText(2, 1)) && (await cellText(2, 2)) === 'GP-1', [await cellText(0, 2), await cellText(2, 2)]);
  ok('events: camp pill in week 7; A badge in week 13 (Gulf Open); derived B in week 21; C in week 11 next to the current week', (await ev(cell(6, 3) + ".querySelectorAll('.wk-camp').length")) === 1 && (await ev(cell(12, 3) + ".querySelector('.wk-pri.A')!==null")) && (await ev(cell(20, 3) + ".querySelector('.wk-pri.B')!==null")) && (await ev(cell(10, 3) + ".querySelector('.wk-pri.C')!==null")));
  // planned
  const p0 = plannedT1(0), p5 = plannedT1(5);
  ok('planned W1: ' + p0.load + ' AU with "' + p0.min + ' min · avg RPE ' + p0.rpe.toFixed(1) + '"', (await cellText(0, 5)) === fmt(p0.load) + ' AU' + p0.min + ' min · avg RPE ' + p0.rpe.toFixed(1), await cellText(0, 5));
  ok('planned W6 (week 5): same calculation (duration x rpe summed over Sun..Sat)', (await cellText(5, 5)).indexOf(fmt(p5.load) + ' AU') === 0, await cellText(5, 5));
  ok('a week without a microcycle shows "Not planned yet" (W4, and W11+)', /Not planned yet/.test(await cellText(3, 5)) && /Not planned yet/.test(await cellText(11, 5)));
  // executed + %
  const e1 = catExec(1), p1 = plannedT1(1);
  ok('executed W2 (category): mean of the athletes who logged = ' + fmt(e1.mean) + ' AU, "' + e1.n + ' of 3 logged"', (await cellText(1, 6)) === fmt(e1.mean) + ' AU' + e1.n + ' of 3 logged', await cellText(1, 6));
  ok('% of plan W2 = executed / planned, not highlighted inside 80%..120%', (await cellText(1, 7)) === Math.round(e1.mean / p1.load * 100) + '%' && (await ev(cell(1, 7) + ".querySelector('.wk-pct').dataset.flag")) === '', await cellText(1, 7));
  const e2 = catExec(2), p2 = plannedT1(2);
  ok('W3: one athlete logged (Ali 300) -> "1 of 3 logged", % below 80% highlighted', (await cellText(2, 6)) === fmt(e2.mean) + ' AU1 of 3 logged' && (await ev(cell(2, 7) + ".querySelector('.wk-pct').dataset.flag")) === 'low' && (await cellText(2, 7)) === Math.round(e2.mean / p2.load * 100) + '%', await cellText(2, 6));
  const e4 = catExec(4), p4 = plannedT1(4);
  ok('W5: Bader 1000 vs planned ' + p4.load + ' -> above 120% highlighted', (await ev(cell(4, 7) + ".querySelector('.wk-pct').dataset.flag")) === 'high' && e4.mean / p4.load > 1.2, await cellText(4, 7));
  ok('weeks nobody logged and not yet reached: "0 of 3 logged" in the past, "–" in the future', /0 of 3 logged/.test(await cellText(3, 6)) && (await cellText(3, 7)) === '–' && (await cellText(11, 6)) === '–' && (await cellText(12, 6)) === '–');
  ok('executed load exists only for past and current weeks (the checkin in week 13 is not shown)', (await ev(cell(12, 6) + ".dataset.executed")) === '' && (await ev(cell(CW, 6) + ".dataset.executed")) === '150', await ev(cell(CW, 6) + ".dataset.executed"));
  ok('saved notes are loaded (W5: priority "Build volume", monitoring "Watch the left knee")', (await ev(row(4) + ".querySelector('textarea[data-f=weekPriority]').value")) === 'Build volume' && (await ev(row(4) + ".querySelector('textarea[data-f=monitoringNote]').value")) === 'Watch the left knee');
  ok('reading wrote nothing', (await writes()).length === 0);

  // ---------- editing ----------
  ok('head coach: 3 textareas per row (156), with maxlength 200 / 1000 / 1000', (await ev("document.querySelectorAll('#wk-table textarea').length")) === 156 && (await ev("[" + row(0) + ".querySelector('[data-f=weekPriority]').maxLength," + row(0) + ".querySelector('[data-f=monitoringNote]').maxLength," + row(0) + ".querySelector('[data-f=adjustment]').maxLength].join()")) === '200,1000,1000');
  await typeInto(2, 'weekPriority', 'Speed and footwork', false);
  ok('typing alone does not save', (await writes()).length === 0);
  await ev(row(2) + ".querySelector('[data-f=weekPriority]').dispatchEvent(new Event('blur')); true"); await waitFor('window.__writes.length===1');
  let wr = await writes();
  ok('blur saves: ONE set() on weekNotes/o1/targets/tpl_T1/weeks/week_2, merge:true, only weekPriority + orgId + updatedBy + updatedAt (server timestamp)',
    wr.length === 1 && wr[0].op === 'set' && wr[0].path === 'weekNotes/o1/targets/tpl_T1/weeks/week_2' && JSON.stringify(wr[0].opts) === '{"merge":true}' && Object.keys(wr[0].data).sort().join() === 'orgId,updatedAt,updatedBy,weekPriority' && wr[0].data.weekPriority === 'Speed and footwork' && wr[0].data.orgId === 'o1' && wr[0].data.updatedBy === 'u1' && /serverTimestamp/i.test(JSON.stringify(wr[0].data.updatedAt)), JSON.stringify(wr));
  ok('a small "Saved" appears under the field', await waitFor("/Saved/.test(" + row(2) + ".querySelector('.wk-st').textContent)"));
  await typeInto(2, 'weekPriority', 'Speed and footwork', true); await sleep(200);
  ok('blurring an unchanged field writes nothing', (await writes()).length === 1);
  await typeInto(4, 'adjustment', 'Cut Thursday strength by 15 min', true); await waitFor('window.__writes.length===2');
  wr = await writes();
  ok('monitoring/adjustment save the same way (week_4, adjustment only; the other saved fields stay untouched by the write)', wr[1].path === 'weekNotes/o1/targets/tpl_T1/weeks/week_4' && Object.keys(wr[1].data).sort().join() === 'adjustment,orgId,updatedAt,updatedBy' && wr[1].data.adjustment === 'Cut Thursday strength by 15 min');
  await typeInto(5, 'monitoringNote', 'Sleep poor', true); await waitFor('window.__writes.length===3');
  await ev("window.__failNext=true; true"); await typeInto(6, 'monitoringNote', 'Will fail', true);
  ok('a failed save shows an error state ("Not saved: ...") and keeps the typed text', await waitFor("/Not saved/.test(" + row(6) + ".querySelector('[data-f=monitoringNote]').parentNode.querySelector('.wk-st').textContent)") && (await ev(row(6) + ".querySelector('[data-f=monitoringNote]').value")) === 'Will fail', await ev(row(6) + ".querySelector('[data-f=monitoringNote]').parentNode.querySelector('.wk-st').textContent"));
  await ev(row(6) + ".querySelector('[data-f=monitoringNote]').focus(); " + row(6) + ".querySelector('[data-f=monitoringNote]').dispatchEvent(new Event('blur')); true"); await waitFor("/Saved/.test(" + row(6) + ".querySelector('[data-f=monitoringNote]').parentNode.querySelector('.wk-st').textContent)");
  ok('retrying the failed text (focus + blur) saves it', /Saved/.test(await ev(row(6) + ".querySelector('[data-f=monitoringNote]').parentNode.querySelector('.wk-st').textContent")) && (await writes()).filter(w => w.path.endsWith('week_6')).length === 2);
  // unsaved text survives a language switch
  await typeInto(8, 'monitoringNote', 'unsaved draft', false);
  await ev("hubSetLang('ar'); true"); await sleep(400);
  ok('unsaved text survives a language switch (EN -> AR); headers are Arabic now', (await ev(row(8) + ".querySelector('[data-f=monitoringNote]').value")) === 'unsaved draft' && /الأسبوع/.test(await ev("document.querySelector('#wk-table thead th').textContent")) && (await writes()).length === 5);
  await ev("hubSetLang('en'); true"); await sleep(300);
  ok('...and back again (AR -> EN)', (await ev(row(8) + ".querySelector('[data-f=monitoringNote]').value")) === 'unsaved draft' && (await ev("document.querySelector('#wk-table thead th').textContent")) === 'Week');
  ok('every write so far went to weekNotes/o1/targets/... only', (await writes()).every(w => w.op === 'set' && /^weekNotes\/o1\/targets\/tpl_T1\/weeks\/week_\d+$/.test(w.path)));

  // ---------- athlete view ----------
  await pickAthlete('a1');
  ok('athlete view (Ali, assigned T1): header names the athlete; plan is T1 (planned W1 unchanged); no "n of N logged"; executed = his own total', /Ali Senior/.test(await ev("document.querySelector('#wk-header h2').textContent")) && (await cellText(0, 5)).indexOf(fmt(p0.load) + ' AU') === 0 && (await cellText(1, 6)) === fmt(weekTotal('a1', 1)) + ' AU' && !/logged/.test(await cellText(1, 6)), await cellText(1, 6));
  ok('athlete view: % of plan uses his own total (W2 = 600 / planned)', (await cellText(1, 7)) === Math.round(weekTotal('a1', 1) / p1.load * 100) + '%');
  ok('athlete view: notes are a separate target - W5 category note is NOT shown here', (await ev(row(4) + ".querySelector('[data-f=weekPriority]').value")) === '' && (await ev(row(2) + ".querySelector('[data-f=weekPriority]').value")) === '');
  await typeInto(1, 'monitoringNote', 'Ali: fine', true); await waitFor('window.__writes.length===6');
  wr = await writes();
  ok('athlete note goes to weekNotes/o1/targets/ath_a1/weeks/week_1', wr[5].path === 'weekNotes/o1/targets/ath_a1/weeks/week_1' && wr[5].data.monitoringNote === 'Ali: fine' && wr[5].data.orgId === 'o1');
  ok('the category draft typed before switching was not carried to the athlete view', (await ev(row(8) + ".querySelector('[data-f=monitoringNote]').value")) === '');
  await pickAthlete('a3');
  const ovLoad = 30 * 4;
  ok('forked athlete (Cesar): uses the override fork plan - planned W1 = ' + ovLoad + ' AU / 30 min / avg RPE 4.0, phase Competitive on every week, header says individual plan',
    (await cellText(0, 5)) === ovLoad + ' AU30 min · avg RPE 4.0' && /Competitive/.test(await cellText(30, 1)) && /Individual plan of Cesar Forked/.test(await ev("document.getElementById('wk-header').textContent")), await cellText(0, 5));
  ok('forked athlete: executed W1 = 60 (own total), W2 = 90; % = 50% / 75% both highlighted low; deep link has no template parameter', (await cellText(0, 6)) === '60 AU' && (await cellText(1, 6)) === '90 AU' && (await cellText(0, 7)) === '50%' && (await ev(cell(0, 7) + ".querySelector('.wk-pct').dataset.flag")) === 'low' && (await ev(cell(1, 7) + ".querySelector('.wk-pct').dataset.flag")) === 'low' && (await ev(cell(0, 0) + ".querySelector('a').getAttribute('href')")) === '/fencing/coach-desktop.html?week=0');
  await typeInto(0, 'weekPriority', 'Return from injury', true); await waitFor('window.__writes.length===7');
  ok('forked athlete note goes to ath_a3 (never to the template or the override doc)', (await writes())[6].path === 'weekNotes/o1/targets/ath_a3/weeks/week_0');
  await pickAthlete('');
  ok('back to "Category plan": the category notes are back (W5 "Build volume") and the saved text of W3 is there', (await ev(row(4) + ".querySelector('[data-f=weekPriority]').value")) === 'Build volume' && (await ev(row(2) + ".querySelector('[data-f=weekPriority]').value")) === 'Speed and footwork');
  // another category: U20 has the default plan T2 (no microcycles, no events)
  await ev("document.querySelectorAll('#wk-cats .wk-chip')[1].click(); true"); await sleep(400); await waitFor("document.querySelectorAll('#wk-table tbody tr').length===52");
  ok('U20: the plan assigned to U20 (Default Plan), all weeks prep, nothing planned, "0 of 1 logged"', /Default Plan/.test(await ev("document.getElementById('wk-header').textContent")) && /Not planned yet/.test(await cellText(0, 5)) && /General Prep/.test(await cellText(40, 1)) && /0 of 1 logged/.test(await cellText(1, 6)) && (await ev("localStorage.getItem('ts:periodization:seasonCategory')")) === 'U20');
  await ev("document.querySelectorAll('#wk-cats .wk-chip')[2].click(); true"); await sleep(400);
  ok('U17 has no plan: message + link to Category plans, no table', /No plan assigned to U17/.test(await ev("document.getElementById('wk-status').textContent")) && (await ev("document.getElementById('wk-body').style.display")) === 'none');
  ok('no write other than weekNotes happened in the whole head-coach session', (await writes()).every(w => w.op === 'set' && w.path.indexOf('weekNotes/o1/targets/') === 0));

  // ===================== assistant: view only =====================
  role = 'assistantCoach'; await open('en');
  ok('assistant: sees the full table (52 rows, same numbers) but no textareas and no inputs', (await ev("document.querySelectorAll('#wk-table tbody tr').length")) === 52 && (await ev("document.querySelectorAll('#wk-table textarea, #wk-table input').length")) === 0 && (await cellText(1, 6)) === fmt(e1.mean) + ' AU' + e1.n + ' of 3 logged');
  ok('assistant: saved notes are visible as text; the view-only note is shown', (await cellText(4, 4)) === 'Build volume' && /Watch the left knee/.test(await cellText(4, 8)) && /View only/.test(await ev("document.getElementById('wk-header').textContent")));
  await ev("document.getElementById('wk-ath').value='a1'; document.getElementById('wk-ath').dispatchEvent(new Event('change',{bubbles:true})); true"); await sleep(500);
  ok('assistant: the athlete view works too and still has no editing; nothing was written', (await ev("document.querySelectorAll('#wk-table textarea').length")) === 0 && (await writes()).length === 0);

  // ===================== Arabic: words change, layout does not =====================
  role = 'coach';
  // The Week column: no text overflows its cell (right border) and the dates are the short form ("6-12 Dec", "29 Nov-5 Dec"), with the full range as a tooltip
  const weekColCheck = async (label) => {
    const d = JSON.parse(await ev(`(function () {
      var bad = [], badFmt = [], rows = Array.from(document.querySelectorAll('#wk-table tbody tr'));
      var one = /^[0-9]{1,2}–[0-9]{1,2} [^ ]+$/, two = /^[0-9]{1,2} [^ ]+–[0-9]{1,2} [^ ]+$/, year = /[0-9]{4}/;
      rows.forEach(function (tr) {
        var td = tr.children[0], r = td.getBoundingClientRect(), pr = parseFloat(getComputedStyle(td).paddingRight);
        if (td.scrollWidth > td.clientWidth + 1) bad.push(tr.dataset.w + ':cell');
        Array.from(td.querySelectorAll('*')).forEach(function (e) { var b = e.getBoundingClientRect(); if (b.right > r.right - pr + 1 || b.left < r.left - 1) bad.push(tr.dataset.w + ':' + e.className); });
        var dt = td.querySelector('.wk-dates'), t = dt ? dt.textContent : '';
        if (!dt || !(one.test(t) || two.test(t)) || !year.test(dt.title)) badFmt.push(tr.dataset.w + ':' + t);
      });
      var th = document.querySelector('#wk-table thead th.sticky');
      return JSON.stringify({ rows: rows.length, bad: bad.slice(0, 4), n: bad.length, fmt: badFmt.slice(0, 4), thOver: th.scrollWidth > th.clientWidth + 1, sample: rows[10].children[0].querySelector('.wk-dates').textContent });
    })()`));
    ok(label + ': no text in the Week column overflows its cell (52 rows + header); dates in the short form ("6–12 Dec", "29 Nov–5 Dec") with the full range as a tooltip', d.rows === 52 && d.n === 0 && d.fmt.length === 0 && !d.thOver, JSON.stringify(d));
  };
  const boxes = ['#wk-cats', '#wk-cats .wk-chip', '.wk-pick', '#wk-ath', '#wk-header', '.wk-scroll', '#wk-table', '#wk-table thead th', '#wk-table tbody tr', '#wk-table tbody tr td.sticky', '#wk-table tbody tr[data-w="4"] textarea[data-f=weekPriority]', '#wk-table tbody tr[data-w="4"] textarea[data-f=monitoringNote]', '#wk-table tbody tr[data-w="1"] td:nth-child(6)', '#wk-table tbody tr[data-w="1"] td:nth-child(8)', '#wk-legend'];
  for (const lang of ['en', 'ar']) {
    await open(lang);
    ok(lang + ': <html dir="ltr">; ' + (lang === 'ar' ? 'Arabic headers, "n of N" and notes labels are translated' : 'English labels'), (await ev('document.documentElement.dir')) === 'ltr' && (lang === 'ar' ? /الأسبوع/.test(await ev("document.querySelector('#wk-table thead th').textContent")) && /من/.test(await cellText(1, 6)) : (await ev("document.querySelector('#wk-table thead th').textContent")) === 'Week'));
    if (lang === 'ar') ok('ar: Latin team names and athlete names stay Latin; numbers stay Western digits', (await ev("document.querySelector('#wk-cats .wk-chip').textContent")) === 'Senior' && /\d/.test(await cellText(1, 5)) && !/[٠-٩]/.test(await ev("document.getElementById('wk-table').textContent")));
    await ev("document.getElementById('wk-scroll').scrollTop=0; document.getElementById('wk-scroll').scrollLeft=0; true");
    await PAR.grab('weeks', lang, boxes);
    { const keep = JSON.parse(await ev('JSON.stringify([innerWidth, innerHeight])')); await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(300); await weekColCheck('1440px ' + lang); await send('Emulation.setDeviceMetricsOverride', { width: keep[0], height: keep[1], deviceScaleFactor: 1, mobile: false }); await sleep(250); }
  }
  // ===================== #week-N deep link (used by the Mesocycle page) =====================
  await send('Page.navigate', { url: BASE + '/favicon.ico' }); await sleep(250);
  await ev("localStorage.setItem('hub.lang','en'); localStorage.setItem('ts:periodization:seasonCategory','Senior'); true");
  await send('Page.navigate', { url: URL + '#week-4' }); await sleep(500);
  await waitFor("document.querySelectorAll('#wk-table tbody tr').length===52"); await sleep(300);
  ok('#week-4 scrolls the table to W4 (row id week-4 = data-w 3), highlights it and does NOT jump to the current week', await ev("(function(){var r=document.getElementById('week-4');var b=document.getElementById('wk-scroll').getBoundingClientRect(),q=r.getBoundingClientRect(),h=document.querySelector('#wk-table thead').getBoundingClientRect();return r.dataset.w==='3'&&r.classList.contains('hl')&&document.querySelectorAll('#wk-table tr.hl').length===1&&q.top>=h.bottom-2&&q.bottom<=b.bottom+2&&document.getElementById('wk-scroll').scrollTop<document.querySelector('#wk-table tr.cur').offsetTop-300})()"));
  await send('Page.navigate', { url: URL + '#week-99' }); await sleep(700); await send('Page.reload'); await sleep(700);
  await waitFor("document.querySelectorAll('#wk-table tbody tr').length===52"); await sleep(300);
  ok('an unknown #week-99 falls back to the current week (nothing highlighted)', await ev("document.querySelectorAll('#wk-table tr.hl').length===0&&document.getElementById('wk-scroll').scrollTop>0"));
  await ev("location.hash='#week-30'; true"); await sleep(300);
  ok('changing the hash on the open page scrolls to that week as well (W30)', await ev("document.getElementById('week-30').classList.contains('hl')&&document.querySelectorAll('#wk-table tr.hl').length===1"));
  // ===================== 390px =====================
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  for (const lang of ['en', 'ar']) {
    await open(lang);
    ok('390px ' + lang + ': no horizontal page scroll; the table scrolls horizontally inside its card', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1 && document.getElementById('wk-scroll').scrollWidth > document.getElementById('wk-scroll').clientWidth + 200"));
    ok('390px ' + lang + ': the Week column stays sticky on the left while scrolling sideways', await ev("(function(){var s=document.getElementById('wk-scroll');var th=document.querySelector('#wk-table thead th.sticky');var td=document.querySelector('#wk-table tbody tr[data-w=\"4\"] td.sticky');var l0=s.getBoundingClientRect().left;s.scrollLeft=400;var a=th.getBoundingClientRect().left,b=td.getBoundingClientRect().left;var ok2=s.scrollLeft>0&&Math.abs(a-l0)<=2&&Math.abs(b-l0)<=2;s.scrollLeft=0;return ok2})()"));
    ok('390px ' + lang + ': tap targets >= 44px (category chips, athlete dropdown, week links, text fields)', await ev("Array.from(document.querySelectorAll('.wk-chip,.wk-sel,a.wk-num,#wk-table textarea')).slice(0,40).every(function(e){var r=e.getBoundingClientRect();return r.height>=43.5&&r.width>=43.5})"));
    await weekColCheck('390px ' + lang);
    await PAR.grab('weeks-390', lang, ['#wk-cats', '.wk-scroll', '#wk-table thead th', '#wk-table tbody tr td.sticky', '#wk-header']);
  }
  await send('Emulation.clearDeviceMetricsOverride');

  PAR.compare({ weeks: ['#wk-header', '#wk-legend'], 'weeks-390': ['#wk-header', '.wk-scroll', '#wk-table thead th', '#wk-table tbody tr td.sticky'] });
  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the page', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
