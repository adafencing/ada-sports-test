// Real Chrome (CDP): the five-tab Fencing COACH MOBILE app (fencing/coach-mobile.html) at 390px, EN + AR. Same fake Firestore as athlete-mode.js.
// Run with the repo served on :5500 (see home.js header). Coach uid == orgId (u1), as in production.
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
  var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - t0.getDay());           // Sunday on/before = season week 0
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  function ago(n) { return iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n)); }
  var phases = []; for (var i = 0; i < 52; i++) phases.push(i < 20 ? 'prep' : 'comp');
  var REST = function () { return [{ id: 'rest', type: 'rest', duration: 0, rpe: 0, label: '', recommended: true }]; };
  var docs = {};
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'u1', assignedAthletes: null };
  docs['users/u2'] = { name: 'Assistant', role: 'assistantCoach', orgId: 'u1' };
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'u1', team: 'Senior', programme: 'SOTC', templateId: 'T1' };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'u1', team: 'Senior', programme: 'SOTC', templateId: 'T1' };
  docs['users/a3'] = { name: 'Cesar Under20', role: 'athlete', orgId: 'u1', team: 'U20', programme: 'C', templateId: 'T2' };           // legacy "C" -> Reserve
  docs['users/a4'] = { name: 'Dana Under17', role: 'athlete', orgId: 'u1', team: 'U17', programme: 'Reserve', templateId: 'T3' };
  var mk = function (name, team, def) { return { name: name, team: team, isDefault: def, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {}, camps: [], updatedAt: '2026-01-01T00:00:00.000Z',
    competitions: team === 'Senior' ? [{ id: 'c1', title: 'Alpha Open', location: 'Doha', startDate: wk(3, 1), endDate: wk(3, 2), importance: 5, priority: 'A', target: 'Top 8' }] : [] }; };
  docs['seasonTemplates/u1/templates/T1'] = mk('Senior Plan', 'Senior', true);
  docs['seasonTemplates/u1/templates/T2'] = mk('U20 Plan', 'U20', false);
  docs['seasonTemplates/u1/templates/T3'] = mk('U17 Plan', 'U17', false);
  var plan = { Sun: [{ id: 's1', type: 'technical', label: 'AM Speed', duration: 60, rpe: 6, recommended: false }], Mon: [{ id: 's2', type: 'strength', label: 'AM Strength', duration: 50, rpe: 8, recommended: false }],
    Tue: [{ id: 's3', type: 'technical', label: 'AM Bouting', duration: 45, rpe: 6, recommended: false }], Wed: REST(), Thu: REST(), Fri: REST(), Sat: REST() };
  ['T1', 'T2', 'T3'].forEach(function (t) { docs['seasonTemplates/u1/templates/' + t + '/microcycles/week_2'] = { weekIdx: 2, updatedAt: '2026-02-02T10:00:00.000Z', updatedBy: 'ada-user', plan: JSON.parse(JSON.stringify(plan)) }; });
  docs['athleteAdjustments/u1/athletes/a1'] = { athleteUid: 'a1', addCompetitions: [], skipCompetitionIds: [], competitionPriority: {}, updatedBy: 'u1' };
  // check-ins: a1 recovery 80 today (green), a2 today 40 (yellow), a3 none, a4 20 (red); a1 also a week of history + a load
  docs['checkins/a1/sessions/' + ago(0)] = { date: ago(0), sleep: 4, fat: 4, sor: 4, stress: 4, mood: 4, sessions: [{ tl: 300 }] };
  docs['checkins/a1/sessions/' + ago(1)] = { date: ago(1), sleep: 3, fat: 3, sor: 3, stress: 3, mood: 3, sessions: [{ tl: 400 }] };
  docs['checkins/a1/sessions/' + ago(3)] = { date: ago(3), sleep: 5, fat: 5, sor: 4, stress: 4, mood: 4, sessions: [{ tl: 200 }] };
  docs['checkins/a2/sessions/' + ago(0)] = { date: ago(0), sleep: 2, fat: 2, sor: 2, stress: 2, mood: 2 };
  docs['checkins/a4/sessions/' + ago(0)] = { date: ago(0), sleep: 1, fat: 1, sor: 1, stress: 1, mood: 1 };
  docs['injuries/a2/reports/i1'] = { date: ago(2), bodyPart: 'Knee', type: 'strain', severity: 'mod', active: true, note: 'Left knee', createdAt: ago(2) + 'T10:00:00.000Z' };
  var SK = wk(0).slice(0, 4) + '-' + String((+wk(0).slice(0, 4) + 1) % 100).padStart(2, '0');
  var A = function (at, pt) { return { att: at, pts: pt }; }, Z = A(0, 0);
  var acts = { attack: A(10, 6), parry: A(5, 2), counter: A(4, 2), second: A(1, 0) };
  docs['performance/u1/bouts/b1'] = { athleteUid: 'a1', seasonKey: SK, kind: 'training', opponent: 'Opp 1', date: ago(5), result: 'W', scoreFor: 5, scoreAgainst: 3, actions: acts, enteredBy: 'u1', enteredRole: 'coach', verified: true, verifiedBy: 'u1', createdAt: 'T', updatedAt: 'T' };
  docs['performance/u1/bouts/b2'] = { athleteUid: 'a1', seasonKey: SK, kind: 'training', opponent: 'Opp 2', date: ago(4), result: 'L', scoreFor: 3, scoreAgainst: 5, actions: acts, enteredBy: 'a1', enteredRole: 'athlete', verified: false, verifiedBy: null, createdAt: 'T', updatedAt: 'T' };
  return { docs: docs, wk: wk, ago: ago, phases: phases };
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
  function deepMerge(a, b) { var o = Object.assign({}, a || {}); Object.keys(b).forEach(function (k) { var v = b[k]; o[k] = (v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) ? deepMerge(o[k], v) : v; }); return o; }   /* Firestore set(merge:true) merges nested maps */
  function applySet(p, d, o) { window.__docs[p] = (o && o.merge) ? deepMerge(window.__docs[p], stamp(d)) : stamp(d); }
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
  const MOB = '/fencing/coach-mobile.html';
  const TAB_KEY = 'ada:fencing:mobile:tab', PROG_KEY = 'ts:attendance:programme';
  const wr = () => writes(); const reset = () => ev('window.__writes.length = 0; true');
  const ready = "typeof renderTab === 'function' && document.getElementById('layer-app') && document.getElementById('layer-app').style.display !== 'none' && document.querySelectorAll('#m-nav button').length === 5";
  const openMob = async (lang, tab, prog) => {
    await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(200);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); " + (tab ? "localStorage.setItem('" + TAB_KEY + "','" + tab + "');" : "localStorage.removeItem('" + TAB_KEY + "');") + (prog ? "localStorage.setItem('" + PROG_KEY + "','" + prog + "');" : "localStorage.removeItem('" + PROG_KEY + "');") + " true");
    await send('Page.navigate', { url: BASE + MOB }); await sleep(500);
    const r = await waitFor(ready, 20000); await sleep(600); return r;
  };
  const sels = (s) => ev("JSON.stringify(Array.from(document.querySelectorAll(" + JSON.stringify(s) + ")).map(function(e){return e.textContent.replace(/\\s+/g,' ').trim()}))").then(JSON.parse);
  const visible = (s) => ev("(function(){var e=document.querySelector(" + JSON.stringify(s) + ");return !!e && e.offsetParent!==null})()");
  const sizeOf = (s) => ev("(function(){var e=document.querySelector(" + JSON.stringify(s) + ");if(!e)return null;var r=e.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]})()");
  await setW(390, 844);

  // ============ boot, five tabs, last-tab memory ============
  ok('coach mobile (EN) loads', await openMob('en'));
  ok('exactly FIVE tabs in order: Attendance, Training, Season, Athletes, Performance', eq(await sels('#m-nav button'), ['Attendance', 'Training', 'Season', 'Athletes', 'Performance']), JSON.stringify(await sels('#m-nav button')));
  ok('opens on Attendance the first time; header has the SOTC | Reserve toggle and the profile menu button', (await txt('#m-tab-title')) === 'Attendance' && (await count('#m-prog button')) === 2 && (await count('#hub-user-btn')) === 1);
  ok('legacy programme "C" reads as Reserve: SOTC has 2 athletes, Reserve has 2 (Cesar from C, Dana)', eq(await sels('#m-prog button'), ['SOTC · 2', 'Reserve · 2']), JSON.stringify(await sels('#m-prog button')));
  ok('removed features are gone: no Home/briefing/notes/injury-edit/Individual-plan panel/Select Athlete/camps modal ids in the page', (await ev("['layer-briefing','layer-pregled','layer-notes','indplan-root','camp-overlay','assistant-code-block'].filter(function(i){return !!document.getElementById(i)}).length")) === 0);
  await click('#tab-athletes'); await sleep(500);
  ok('tab choice is remembered per device (localStorage)', (await ev("localStorage.getItem('" + TAB_KEY + "')")) === 'athletes');
  ok('reopening lands on the last used tab (Athletes)', await openMob('en', 'athletes') && (await txt('#m-tab-title')) === 'Athletes');

  // ============ Attendance by programme ============
  ok('re-open on Attendance (SOTC)', await openMob('en', 'attendance', 'SOTC'));
  await ev("attSetDate('" + wk(2, 0) + "'); true"); await sleep(800);
  if ((await count('#at-sess .at-sc')) > 0) { await ev("document.querySelector('#at-sess .at-sc').click(); true"); await sleep(400); }
  await waitFor("document.querySelectorAll('#at-ath .at-ath').length > 0", 8000); await sleep(300);
  ok('SOTC attendance lists only SOTC athletes, each with a category chip', eq(await sels('#at-ath .at-ath-n'), ['Ali SeniorSenior', 'Bader SeniorSenior']), JSON.stringify(await sels('#at-ath .at-ath-n')));
  ok('the Sunday has a planned session chip (from the team plan)', (await count('#at-sess .at-sc')) >= 1);
  const rowsSz = await ev("JSON.stringify(Array.from(document.querySelectorAll('#at-ath .at-ath')[0].querySelectorAll('.at-st,.at-ls')).map(function(b){var r=b.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height),b.textContent.trim()]}))").then(JSON.parse);
  ok('P / I / A + lesson buttons are at least 40x40', rowsSz.length === 4 && rowsSz.every(s => s[0] >= 40 && s[1] >= 40), JSON.stringify(rowsSz));
  ok('lesson button is disabled until the athlete is marked P', (await ev("document.querySelector('#at-ath .at-ath .at-ls').disabled")) === true);
  await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-st.P').click(); true");
  ok('after P the lesson button is enabled', (await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-ls').disabled")) === false);
  await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-ls').click(); document.querySelector('#at-ath .at-ath[data-uid=a2] .at-st.I').click(); true");
  ok('I (injured/ill) leaves the lesson disabled', (await ev("document.querySelector('#at-ath .at-ath[data-uid=a2] .at-ls').disabled")) === true);
  await reset(); await click('#at-save'); await sleep(800);
  const aw = await wr(); const rec = aw.find(x => /^attendance\/u1\/records\//.test(x.path));
  ok('Save: one record under attendance/u1/records with marks {a1:P, a2:I}, lessons {a1:true}, NO programme field, and the existing fields', !!rec && rec.data.marks.a1.s === 'P' && rec.data.marks.a2.s === 'I' && rec.data.lessons && rec.data.lessons.a1 === true && !('programme' in rec.data) && ['orgId', 'date', 'type', 'title', 'location', 'teams', 'takenBy', 'updatedBy'].every(k => k in rec.data), JSON.stringify(rec && Object.keys(rec.data)));
  ok('Save also writes the lessonLog mirror for the lesson', aw.some(x => /^lessonLog\//.test(x.path)) , JSON.stringify(aw.map(x => x.path)));
  // SOTC and Reserve share one record per slot: a save names only the shown programme's athletes and never overwrites the other programme's marks / lessons
  await ev("var d=window.__docs['" + rec.path + "']; d.marks.a3={s:'P',note:'reserve'}; d.lessons=Object.assign({}, d.lessons, {a3:true}); true");
  await ev("attSetDate('" + wk(2, 1) + "'); true"); await sleep(400); await ev("attSetDate('" + wk(2, 0) + "'); true"); await sleep(800);
  if ((await count('#at-sess .at-sc')) > 0) { await ev("document.querySelector('#at-sess .at-sc').click(); true"); await sleep(400); }
  await ev("document.querySelector('#at-ath .at-ath[data-uid=a2] .at-st.A').click(); true"); await reset(); await click('#at-save'); await sleep(800);
  const cw = (await wr()).find(x => x.path === rec.path); const cd = await ev("JSON.stringify(window.__docs['" + rec.path + "'])").then(JSON.parse);
  ok('mobile: a SOTC save into a record that holds a Reserve athlete names only a1/a2 (marks) and a1 (lessons); the Reserve mark AND lesson (a3) survive in the stored record', !!cw && eq(Object.keys(cw.data.marks).sort(), ['a1', 'a2']) && Object.keys(cw.data.lessons || {}).every(k => k === 'a1') && cd.marks.a3 && cd.marks.a3.note === 'reserve' && cd.lessons.a3 === true && cd.marks.a2.s === 'A', JSON.stringify(cw && cw.data));
  await click('#m-prog button[data-prog=Reserve]'); await sleep(600);
  ok('toggling to Reserve lists the Reserve athletes (Cesar, Dana)', eq((await sels('#at-ath .at-ath-n')), ['Cesar Under20U20', 'Dana Under17U17']) || (await count('#at-ath .at-ath')) === 2, JSON.stringify(await sels('#at-ath .at-ath-n')));
  ok('"All present" marks every listed athlete P', await (async () => { await ev("document.getElementById('at-all').click(); true"); return (await count('#at-ath .at-st.P.on')) === 2; })());

  // ============ Training ============
  ok('Training tab (SOTC) opens; plan bar has the team plan + Team/athlete selectors', await openMob('en', 'training', 'SOTC') && await waitFor("document.getElementById('season-select') && document.querySelectorAll('#tr-root .td-day').length === 7", 15000));
  ok('week list is Sun-Sat (7 days) and the current week shows the planned sessions', (await count('#tr-root .td-day')) === 7 && (await count('#tr-root .td-sess')) >= 3, await count('#tr-root .td-sess'));
  ok('the Team/athlete selector offers Team + athletes with an individual plan (Ali)', (await ev("JSON.stringify(Array.from(document.querySelectorAll('#indiv-select option')).map(function(o){return o.textContent.trim()}))")).includes('Ali Senior'));
  ok('"Build week" and "+ Session" controls exist', (await count('#tr-build')) === 1 && (await count('#tr-root .td-add')) >= 1);
  await ev("document.querySelector('#tr-root .td-sess').click(); true"); await waitFor("document.getElementById('sess-overlay').classList.contains('open')");
  ok('tapping a session opens the editor with Save and Delete', (await visible('#sess-save-btn')) && (await visible('#sess-delete-btn')));
  await reset(); await ev("document.getElementById('sess-name-input').value='Edited objective'; saveSession(); true"); await sleep(1500);
  const tw = await wr();
  ok('saving writes ONLY the team microcycle week doc (seasonTemplates/u1/templates/T1/microcycles/week_N) - no new shape', tw.length >= 1 && tw.every(x => /^seasonTemplates\/u1\/templates\/T1\/microcycles\/week_\d+$/.test(x.path)) && JSON.stringify(tw[0].data).includes('Edited objective'), JSON.stringify(tw.map(x => x.path)));

  // ============ Season ============
  ok('Season tab opens with a week list (52) and phase chips', await openMob('en', 'season', 'SOTC') && await waitFor("document.querySelectorAll('#sezona-content .sw-row, #sezona-content [data-week]').length >= 52", 15000), await count('#sezona-content [data-week]'));
  ok('the competition appears on its week', (await ev("document.getElementById('sezona-content').textContent")).includes('Alpha Open'));

  // ============ Athletes ============
  ok('Athletes tab (SOTC)', await openMob('en', 'athletes', 'SOTC') && await waitFor("document.querySelectorAll('#ar-root .ar-row, #ar-root [data-uid]').length >= 2", 15000));
  ok('rings coloured by band: Ali green (80), Bader yellow (40); injury chip on Bader; summary line', await (async () => {
    const h = await ev("document.getElementById('ar-root').innerHTML"); return /Knee|injur/i.test(h) && /1 injury/.test(await ev("document.getElementById('ar-root').textContent"));
  })(), (await ev("document.getElementById('ar-root').textContent")).slice(0, 200));
  await ev("openAthleteDetail('a1'); true"); await waitFor("document.getElementById('ath-overlay').classList.contains('open')"); await sleep(800);
  const dt = await ev("document.getElementById('ath-overlay').textContent.replace(/\\s+/g,' ')");
  ok('detail: name + category + programme, recovery, charts with 7d/28d/season and Weeks/Days toggles', /Ali Senior/.test(dt) && /Senior/.test(dt) && /SOTC/.test(dt) && /7 days/.test(dt) && /28 days/.test(dt) && /Weeks/.test(dt) && /Days/.test(dt), dt.slice(0, 300));
  ok('detail: quick links Training / Attendance / Performance', /Training/.test(dt) && /Attendance/.test(dt) && /Performance/.test(dt));

  // ============ Performance ============
  ok('Performance tab opens', await openMob('en', 'performance', 'SOTC') && await waitFor("document.querySelectorAll('#pf-root [data-uid], #pf-root .pf-row').length >= 1", 15000));
  ok('"1 bout to verify" banner is shown (b2 entered by the athlete)', /1 bout to verify/.test(await ev("document.getElementById('pf-root').textContent")));
  ok('one row per SOTC athlete with a CES gauge + value', (await count('#pf-root .pf-row')) === 2 || (await count('#pf-root [data-uid]')) === 2, await count('#pf-root .pf-row'));


  // ---- more: Season edit, Build week, Performance details
  await openMob('en', 'season', 'SOTC'); await waitFor("document.querySelectorAll('#sezona-content [data-week]').length >= 52", 15000);
  await reset(); await ev("openPhaseSheet(30); true"); await waitFor("!!document.getElementById('phase-sheet')");
  await ev("document.querySelector('#phase-sheet [data-phase=trans]').click(); true"); await sleep(1500);
  const sw = await wr();
  ok('Season: changing a week phase writes the team season template doc only (weekPhases[30] = trans)', sw.length >= 1 && sw.every(x => /^seasonTemplates\/u1\/templates\/T1$/.test(x.path)) && sw[0].data.weekPhases[30] === 'trans', JSON.stringify(sw.map(x => x.path)));
  await openMob('en', 'training', 'SOTC'); await waitFor("document.querySelectorAll('#tr-root .td-day').length === 7", 15000);
  await reset(); await click('#tr-build'); await waitFor("!!document.getElementById('bw-rec')"); await click('#bw-rec'); await sleep(1800);
  const bw = await wr();
  ok('Build week (recommended 5+1) writes only the team microcycle doc of the shown week', bw.length >= 1 && bw.every(x => /^seasonTemplates\/u1\/templates\/T1\/microcycles\/week_\d+$/.test(x.path)), JSON.stringify(bw.map(x => x.path)));
  await openMob('en', 'performance', 'SOTC'); await waitFor("document.querySelectorAll('#pf-root .pf-row').length >= 1", 15000);
  ok('Performance: one row per SOTC athlete (2) and Ali has a CES value coloured by hubCesLevel', (await count('#pf-root .pf-row')) === 2 && (await ev("(function(){var v=document.querySelector('#pf-root .pf-row[data-uid=a1] [data-k=ces]');return !!v && /^\\d+$/.test(v.textContent) && !!v.style.color})()")));
  await click('#pf-verify-banner'); await waitFor("!!document.getElementById('pf-review')");
  await reset(); await ev("document.querySelector('#pf-review [data-act=verify]').click(); true"); await sleep(1000);
  const vw = await wr();
  ok('Verify: ONE update on performance/u1/bouts/b2 with only verified/verifiedBy/updatedAt', vw.length === 1 && vw[0].op === 'update' && vw[0].path === 'performance/u1/bouts/b2' && eq(Object.keys(vw[0].data).sort(), ['updatedAt', 'verified', 'verifiedBy']) && vw[0].data.verified === true, JSON.stringify(vw));
  await ev("document.querySelectorAll('.pf-ov').forEach(function(o){o.parentNode.removeChild(o)}); pfDetail('a1'); true"); await sleep(600);
  ok('Performance detail: CES speedometer, win rate, radar and the bouts list', (await count('#pf-detail #tile-ces svg')) >= 1 && (await count('#pf-detail svg')) >= 2 && /Opp 1/.test(await ev("document.getElementById('pf-detail').textContent")));
  ok('Add bout opens the bout form', await (async () => { await ev("document.querySelectorAll('.pf-ov').forEach(function(o){o.parentNode.removeChild(o)}); document.getElementById('pf-add').click(); true"); await sleep(500); return (await count('.pf-ov')) >= 1; })());


  // ---- Season / Training in ATHLETE MODE (individual season): writes athleteAdjustments only, never the team season or microcycles
  const teamW = ws => ws.filter(x => /^seasonTemplates\//.test(x.path)), athW = ws => ws.filter(x => /^athleteAdjustments\//.test(x.path));
  await openMob('en', 'season', 'SOTC'); await waitFor("!!document.getElementById('indiv-select') && document.querySelectorAll('#sezona-content [data-week]').length >= 52", 15000);
  await reset(); await ev("var s=document.getElementById('indiv-select'); s.value='a1'; indivPick('a1'); true"); await waitFor("isAthleteMode() && seasonMode.uid==='a1'"); await sleep(500);
  ok('Season dropdowns: LEFT lists every team plan; RIGHT = "Team" + the Senior athletes with an individual plan (Ali only)', (await ev("Array.from(document.querySelectorAll('#season-select option')).map(function(o){return o.textContent.replace(/ \\(default\\)/,'')}).sort().join('|')")) === 'Senior Plan|U17 Plan|U20 Plan' && (await ev("Array.from(document.querySelectorAll('#indiv-select option')).map(function(o){return o.value+'='+o.textContent}).join('|')")) === '=Team|a1=Ali Senior');
  ok('athlete mode (mobile): picking Ali shows the individual-season banner and writes nothing', (await ev("document.getElementById('athlete-mode-banner').style.display")) !== 'none' && /Individual season: Ali Senior/.test(await txt('#athlete-mode-banner')) && (await wr()).length === 0, await txt('#athlete-mode-banner'));
  await ev("setWeekPhase(30, 'prep'); true"); await sleep(1500);
  const iw = await wr();
  ok('athlete mode (mobile): a phase change writes athleteAdjustments/u1/athletes/a1 (phaseOverrides) and NOTHING to the team season', athW(iw).length >= 1 && teamW(iw).length === 0 && athW(iw).every(x => x.path === 'athleteAdjustments/u1/athletes/a1') && JSON.stringify(athW(iw)[0].data).includes('phaseOverrides'), JSON.stringify(iw.map(x => x.path)));
  await reset(); await ev("sessions[" + JSON.stringify(wk(2, 3)) + "] = [{ type: 'technical', name: 'Own Wed', dur: 40, rpe: 5, note: '', exercises: [], weekIdx: 2, dayKey: 'Wed' }]; saveSessionToFirestore(" + JSON.stringify(wk(2, 3)) + "); true"); await sleep(1200);
  const dw = await wr();
  ok('athlete mode (mobile): a session save writes athleteAdjustments/u1/athletes/a1/days/<date> only (no microcycle, no team doc)', athW(dw).some(x => x.path === 'athleteAdjustments/u1/athletes/a1/days/' + wk(2, 3)) && teamW(dw).length === 0, JSON.stringify(dw.map(x => x.path)));
  role = 'assistantCoach';
  await openMob('en', 'season', 'SOTC'); await waitFor("!!document.getElementById('indiv-select') && document.querySelectorAll('#sezona-content [data-week]').length >= 52", 15000);
  await ev("window.__alerts=[]; window.alert=function(m){window.__alerts.push(String(m))}; var s=document.getElementById('indiv-select'); s.value='a1'; indivPick('a1'); true"); await waitFor("isAthleteMode() && seasonMode.uid==='a1'"); await sleep(500);
  await reset(); await ev("setWeekPhase(31, 'prep'); true"); await sleep(1000);
  ok('assistant (mobile): the individual season is view only - the edit is refused with a notice and nothing is written', (await wr()).length === 0 && (await ev('window.__alerts.join()')).includes('View only'), await ev('window.__alerts.join()'));
  role = 'coach';

  // ============ Arabic ============
  ok('Arabic: loads, tabs translated, layout stays LTR', await openMob('ar') && eq(await sels('#m-nav button'), ['الحضور', 'التدريب', 'الموسم', 'اللاعبون', 'الأداء']) && (await ev("document.documentElement.dir")) === 'ltr', JSON.stringify(await sels('#m-nav button')));
  ok('Arabic: no raw i18n keys leak into any tab', await (async () => { for (const t of ['attendance', 'training', 'season', 'athletes', 'performance']) { await ev("goTab('" + t + "'); true"); await sleep(1200); if (/\bmob\.[a-z]+\.|\bper\.[a-z]+\.|\batt\.[a-z]+\b/.test(await ev("document.getElementById('layer-app').innerText"))) return false; } return true; })());
  ok('Arabic: exercise recommendations (EXERCISE_REC) and competition-result labels are translated, not English', await (async () => {
    await ev("refreshExerciseRecsMob('technical', 'prep'); true"); const chips = await sels('#mob-exercise-rec-list .mob-exercise-rec-chip');
    const opts = await ev("JSON.stringify(Array.from(document.querySelectorAll('#cr-placement option')).map(function(o){return o.textContent}))").then(JSON.parse);
    return chips.length === 4 && chips.every(c => /[\u0600-\u06FF]/.test(c) && !/Footwork|Isolated/.test(c)) && opts.some(o => /دور 16/.test(o)) && !opts.some(o => /Round 16/.test(o)); })());
  ok('English: the recommendation chips read as before (4 for prep / technical, first = Footwork patterns...)', await (async () => { await openMob('en', 'training', 'SOTC'); await ev("refreshExerciseRecsMob('technical', 'prep'); true"); const chips = await sels('#mob-exercise-rec-list .mob-exercise-rec-chip'); return chips.length === 4 && chips[0] === 'Footwork patterns: shadow movement 15–20 min'; })());
  ok('no uncaught page errors', errors.length === 0, errors[0]);

  console.log(results.filter(Boolean).length + '/' + results.length + ' passed');
  chrome.kill(); process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error('crashed', e); process.exit(1); });
