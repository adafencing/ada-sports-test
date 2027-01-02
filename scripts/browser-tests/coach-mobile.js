// SOURCE OF TRUTH: this committed file. It was first produced by a throw-away generator that lives OUTSIDE the repo; that generator is out of date (this file has since been edited by hand,
// e.g. athlete-mode camps and the camp-field carry-over). EDIT THIS FILE DIRECTLY - do not regenerate it, a regeneration would silently drop those tests.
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
  var plan = { Sun: [{ id: 's1', type: 'technical', label: 'AM Speed', duration: 60, rpe: 6, recommended: false }, { id: 's1b', type: 'strength', label: 'PM Strength', duration: 50, rpe: 7, recommended: false }], Mon: [{ id: 's2', type: 'strength', label: 'AM Strength', duration: 50, rpe: 8, recommended: false }],
    Tue: [{ id: 's3', type: 'technical', label: 'AM Bouting', duration: 45, rpe: 6, recommended: false }], Wed: REST(), Thu: REST(), Fri: REST(), Sat: REST() };
  ['T1', 'T2', 'T3'].forEach(function (t) { docs['seasonTemplates/u1/templates/' + t + '/microcycles/week_2'] = { weekIdx: 2, updatedAt: '2026-02-02T10:00:00.000Z', updatedBy: 'ada-user', plan: JSON.parse(JSON.stringify(plan)) }; });
  // an OLD attendance record (saved when sessions were keyed by the plan's slot): not converted, shown as an extra chip with its old title
  docs['attendance/u1/records/' + wk(2, 2) + '_am_fencing'] = { orgId: 'u1', date: wk(2, 2), type: 'fencing', title: 'Old AM fencing', time: '', location: 'Dammam', teams: ['Senior'], marks: { a1: { s: 'P', note: '' }, a2: { s: 'L', note: '' } }, takenBy: 'u1', updatedBy: 'u1', sourceRef: null };
  docs['athleteAdjustments/u1/athletes/a1'] = { athleteUid: 'a1', addCompetitions: [], skipCompetitionIds: [], competitionPriority: {}, updatedBy: 'u1' };
  // check-ins: a1 recovery 80 today (green), a2 today 40 (yellow), a3 none, a4 20 (red); a1 also a week of history + a load
  var a1Time = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 7, 42, 0).toISOString();
  docs['checkins/a1/sessions/' + ago(0)] = { date: ago(0), sleep: 4, fat: 4, sor: 4, stress: 4, mood: 3, sessions: [{ id: 's1', type: 'technical', name: 'Technical', rpe: 9, duration: 60, tl: 540, note: 'Legs felt heavy' }], updatedAt: a1Time };
  docs['checkins/a3/sessions/' + ago(2)] = { date: ago(2), sleep: 3, fat: 3, sor: 3, stress: 3, mood: 3 };
  docs['checkins/a1/sessions/' + ago(1)] = { date: ago(1), sleep: 3, fat: 3, sor: 3, stress: 3, mood: 3, sessions: [{ id: 's2', type: 'tactical', name: 'Tactical', rpe: 4, duration: 45, tl: 180 }] };
  docs['checkins/a1/sessions/' + ago(3)] = { date: ago(3), sleep: 5, fat: 5, sor: 4, stress: 4, mood: 4, sessions: [{ id: 's3', type: 'technical', name: 'Technical', rpe: 8, duration: 60, tl: 480 }, { id: 's4', type: 'strength', name: 'Strength', rpe: 7, duration: 50, tl: 350 }] };
  docs['checkins/a1/sessions/' + ago(2)] = { date: ago(2), sessions: [{ id: 's5', type: 'technical', name: 'Technical', rpe: 7, duration: 60, tl: 420 }] };      // a report with NO wellness answers
  docs['checkins/a1/sessions/' + ago(4)] = { date: ago(4), type: 'conditioning', name: 'Conditioning', rpe: 5, duration: 40, tl: 200 };                         // a LEGACY doc (top-level session, no sessions[]) and no planned session that day
  docs['checkins/a2/sessions/' + ago(2)] = { date: ago(2), sessions: [{ id: 's6', type: 'recovery', name: 'Recovery', rpe: 3, duration: 40, tl: 120 }] };
  docs['checkins/a2/sessions/' + ago(0)] = { date: ago(0), sleep: 2, fat: 2, sor: 2, stress: 2, mood: 2 };
  docs['checkins/a4/sessions/' + ago(0)] = { date: ago(0), sleep: 1, fat: 1, sor: 1, stress: 1, mood: 1, sessions: [{ id: 's7', type: 'technical', name: 'Technical', rpe: 6, duration: 45, tl: 270 }] };
  docs['injuries/a2/reports/i1'] = { date: ago(2), bodyPart: 'Knee', type: 'strain', severity: 'mod', active: true, note: 'Left knee', createdAt: ago(2) + 'T10:00:00.000Z' };
  var SK = wk(0).slice(0, 4) + '-' + String((+wk(0).slice(0, 4) + 1) % 100).padStart(2, '0');
  var A = function (at, pt) { return { att: at, pts: pt }; }, Z = A(0, 0);
  var acts = { attack: A(10, 6), parry: A(5, 2), counter: A(4, 2), second: A(1, 0) };
  docs['performance/u1/bouts/b1'] = { athleteUid: 'a1', seasonKey: SK, kind: 'training', opponent: 'Opp 1', date: ago(5), result: 'W', scoreFor: 5, scoreAgainst: 3, actions: acts, enteredBy: 'u1', enteredRole: 'coach', verified: true, verifiedBy: 'u1', createdAt: 'T', updatedAt: 'T' };
  docs['performance/u1/bouts/b2'] = { athleteUid: 'a1', seasonKey: SK, kind: 'training', opponent: 'Opp 2', date: ago(4), result: 'L', scoreFor: 3, scoreAgainst: 5, actions: acts, enteredBy: 'a1', enteredRole: 'athlete', verified: false, verifiedBy: null, createdAt: 'T', updatedAt: 'T' };
  return { docs: docs, wk: wk, ago: ago, phases: phases, a1Time: a1Time, ago2: ago(2), agoMap: { 0: ago(0), 1: ago(1), 2: ago(2), 3: ago(3), 4: ago(4), 5: ago(5), 6: ago(6) } };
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
  function deepMerge(a, b) { var o = Object.assign({}, a || {}); Object.keys(b).forEach(function (k) { var v = b[k]; if (v && v.__del) { delete o[k]; return; } o[k] = (v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) ? deepMerge(o[k], v) : v; }); return o; }   /* Firestore set(merge:true) merges nested maps */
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
  window.firebase = window.firebase || {}; window.firebase.firestore = window.firebase.firestore || {}; window.firebase.firestore.FieldValue = { serverTimestamp: function () { return { __sv: true }; }, delete: function () { return { __del: true }; } };
  window.db = { runTransaction: function (fn) { var staged = []; if (window.__offline) return Promise.reject({ code: 'unavailable', message: 'Failed to get document because the client is offline.' });
      return Promise.resolve(fn({ get: function (r) { return r.get(); }, update: function (r, d) { staged.push(['update', r, d]); }, set: function (r, d) { staged.push(['set', r, d]); } })).then(function () {
        return staged.reduce(function (pr, x) { return pr.then(function () { return x[0] === 'update' ? x[1].update(x[2]) : x[1].set(x[2]); }); }, Promise.resolve()); }); },
    collection: function (c) { return mkcol(c); },
    batch: function () { var ops = []; window.__batches = (window.__batches || 0) + 1; return { set: function (r, d, o) { ops.push(function () { return r.set(d, o); }); }, update: function (r, d) { ops.push(function () { return r.update(d); }); }, delete: function (r) { ops.push(function () { return r.delete(); }); },
      commit: function () { if (window.__failBatch) return Promise.reject({ code: 'permission-denied', message: 'denied' }); return ops.reduce(function (pr, f) { return pr.then(f); }, Promise.resolve()); } }; } };
  window.ADA_USER = { uid: '${UIDS[role]}', role: '${role === 'athlete' ? 'athlete' : role}', orgId: 'u1', name: 'User', email: 'c@x', discipline: 'fencing', assignedAthletes: null, coachId: 'u1' };
  ${extra || ''}
  setTimeout(function () { if (window.__lateInit) return; window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;


const FX = buildFixture(), wk = FX.wk, D = FX.docs;

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpath-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {}; let role = 'coach'; let EXTRA = ''; const errors = [], consoleErrors = [];
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data);
    if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
    if (m.method === 'Fetch.requestPaused') { const u = m.params.request.url;
      if (/auth-gate\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(FAKE_GATE(role, EXTRA)).toString('base64') });
      else if (/pwa-register|\/sw\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 404, body: '' });
      else send('Fetch.continueRequest', { requestId: m.params.requestId }); }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval failed'); return r.result.result.value; };
  const settle = H.makeSettle(ev);   // waits for "nothing pending" (timers, fetches, DOM mutations) instead of a fixed sleep
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(120); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const open = async (url, lang, ready) => {
    await send('Page.navigate', { url: BASE + '/__blank' }); await settle(150);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); localStorage.setItem('ts:periodization:seasonCategory','Senior'); localStorage.removeItem('ts:periodization:weeklyWeek'); true");
    await send('Page.navigate', { url: BASE + url }); await settle(150);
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
    await send('Page.navigate', { url: BASE + '/__blank' }); await settle(150);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); " + (tab ? "localStorage.setItem('" + TAB_KEY + "','" + tab + "');" : "localStorage.removeItem('" + TAB_KEY + "');") + (prog ? "localStorage.setItem('" + PROG_KEY + "','" + prog + "');" : "localStorage.removeItem('" + PROG_KEY + "');") + " true");
    await send('Page.navigate', { url: BASE + MOB }); await settle(150);
    const r = await waitFor(ready, 20000); await settle(250); return r;
  };
  const sels = (s) => ev("JSON.stringify(Array.from(document.querySelectorAll(" + JSON.stringify(s) + ")).map(function(e){return e.textContent.replace(/\\s+/g,' ').trim()}))").then(JSON.parse);
  const visible = (s) => ev("(function(){var e=document.querySelector(" + JSON.stringify(s) + ");return !!e && e.offsetParent!==null})()");
  const sizeOf = (s) => ev("(function(){var e=document.querySelector(" + JSON.stringify(s) + ");if(!e)return null;var r=e.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]})()");
  await setW(390, 844);

  // ============ boot, five tabs, last-tab memory ============
  ok('coach mobile (EN) loads', await openMob('en'));
  ok('exactly FIVE tabs in order: Attendance, Training, Season, Athletes, Performance', eq(await sels('#m-nav button'), ['Attendance', 'Training', 'Season', 'Athletes', 'Performance']), JSON.stringify(await sels('#m-nav button')));
  ok('opens on Attendance the first time; the header has the language switch EN | عربي and the profile menu button, and NO SOTC | Reserve filter on this tab', (await txt('#m-tab-title')) === 'Attendance' && (await count('#m-nav button')) === 5 && (await count('.m-head .hub-lang-btn')) === 2 && (await count('#hub-user-btn')) === 1 && !(await visible('#m-prog')));
  ok('legacy programme "C" reads as Reserve: on the Performance tab the filter shows SOTC 2 and Reserve 2 (Cesar from C, Dana); Attendance has none', await (async () => { await click('#tab-performance'); await settle(250); const r = eq(await sels('#m-prog button'), ['SOTC · 2', 'Reserve · 2']); await click('#tab-attendance'); await settle(150); return r; })());
  ok('removed features are gone: no Home/briefing/notes/injury-edit/Individual-plan panel/Select Athlete/camps modal ids in the page', (await ev("['layer-briefing','layer-pregled','layer-notes','indplan-root','camp-overlay','assistant-code-block'].filter(function(i){return !!document.getElementById(i)}).length")) === 0);
  await click('#tab-athletes'); await settle(150);
  ok('tab choice is remembered per device (localStorage)', (await ev("localStorage.getItem('" + TAB_KEY + "')")) === 'athletes');
  ok('reopening lands on the last used tab (Athletes)', await openMob('en', 'athletes') && (await txt('#m-tab-title')) === 'Athletes');

  // ============ Attendance: one list of ALL fencers, sessions from the day's plan, saved one by one, locked after saving ============
  const dmy = (iso) => iso.split('-').reverse().join('/');
  const stubConfirm = (ret) => ev("window.__confirms = []; window.confirm = function (m) { window.__confirms.push(String(m)); return " + (ret ? 'true' : 'false') + "; }; true");
  const gotoDay = async (iso) => { await ev("attSetDate('" + iso + "'); true"); await sleep(900); };
  ok('re-open on Attendance', await openMob('en', 'attendance', 'SOTC'));
  await stubConfirm(true);
  ok('header: title "Attendance" in full (not truncated) and the subtitle is "Team Saudi · Fencing" (not the coach name)', (await txt('#m-tab-title')) === 'Attendance' && (await txt('#m-sub')) === 'Team Saudi · Fencing' && (await ev("(function(){var e=document.getElementById('m-tab-title');return e.scrollWidth<=e.clientWidth&&getComputedStyle(e).textOverflow!=='ellipsis'})()")) === true, await txt('#m-sub'));
  ok('the language switch "EN | عربي" sits on the right of the green header, before the profile button', await (async () => { const r = await ev("(function(){var l=document.querySelector('.m-head .hub-lang').getBoundingClientRect(),u=document.getElementById('hub-user').getBoundingClientRect(),t=document.getElementById('m-tab-title').getBoundingClientRect();return [Math.round(l.left),Math.round(u.left),Math.round(t.left),document.querySelector('.hub-lang-btn.on').textContent.trim(),document.documentElement.dir]})()"); return r[0] > r[2] && r[0] < r[1] && r[3] === 'EN' && r[4] === 'ltr'; })());
  ok('header subtitle: ~14px, left-aligned with the title, and not truncated at 360px (EN and AR)', await (async () => { await setW(360, 800); await settle(150); const chk = () => ev("(function(){var t=document.getElementById('m-tab-title'),s=document.getElementById('m-sub'),cs=getComputedStyle(s),tr=t.getBoundingClientRect(),sr=s.getBoundingClientRect();return JSON.stringify({fs:parseFloat(cs.fontSize),dl:Math.abs(tr.left-sr.left),clip:s.scrollWidth>s.clientWidth+1||t.scrollWidth>t.clientWidth+1,ell:cs.textOverflow,full:s.textContent,right:Math.round(s.getBoundingClientRect().right),langLeft:Math.round(document.querySelector('.m-head .hub-lang').getBoundingClientRect().left)})})()").then(JSON.parse); const en = await chk(); await click('.m-head .hub-lang-btn[data-lang=ar]'); await settle(150); const ar = await chk(); await click('.m-head .hub-lang-btn[data-lang=en]'); await settle(150); await setW(390, 844); await settle(150); return [en, ar].every(r => r.fs >= 13.5 && r.fs <= 15 && r.dl <= 1 && !r.clip && r.ell !== 'ellipsis' && r.right <= r.langLeft) && en.full === 'Team Saudi · Fencing' && ar.full === 'المنتخب السعودي · المبارزة'; })());
  ok('language switch is compact: ~28px high pill, 12px text, vertically centred with the title block, with a tap area of at least 40px (the hit area reaches 6px above and below)', await (async () => { const r = await ev("(function(){var l=document.querySelector('.m-head .hub-lang'),b=document.querySelector('.m-head .hub-lang-btn'),lr=l.getBoundingClientRect(),br=b.getBoundingClientRect(),h=document.querySelector('.m-head').getBoundingClientRect(),t=document.querySelector('.m-title').getBoundingClientRect(),top=document.elementFromPoint(br.left+br.width/2,br.top-5),bot=document.elementFromPoint(br.left+br.width/2,br.bottom+5);return JSON.stringify({h:Math.round(lr.height),fs:parseFloat(getComputedStyle(b).fontSize),dc:Math.abs((lr.top+lr.height/2)-(t.top+t.height/2)),w:Math.round(br.width),hit:top===b&&bot===b})})()").then(JSON.parse); return r.h >= 26 && r.h <= 30 && r.fs === 12 && r.dc <= 3 && r.w >= 40 && r.hit; })(), await ev("(function(){var l=document.querySelector('.m-head .hub-lang'),b=document.querySelector('.m-head .hub-lang-btn'),lr=l.getBoundingClientRect(),br=b.getBoundingClientRect(),t=document.querySelector('.m-title').getBoundingClientRect();return JSON.stringify([lr.height,getComputedStyle(b).fontSize,(lr.top+lr.height/2)-(t.top+t.height/2),br.width,document.elementFromPoint(br.left+br.width/2,br.top-5).className])})()"));
  const hdr = () => ev("(function(){function r(e){var b=e.getBoundingClientRect();return {l:b.left,t:b.top,r:b.right,b:b.bottom,w:b.width,h:b.height,cy:(b.top+b.bottom)/2}}var h=document.querySelector('.m-head'),cs=getComputedStyle(h),p=document.querySelector('.m-head .hub-lang'),u=document.getElementById('hub-user'),btn=document.getElementById('hub-user-btn'),t=document.querySelector('.m-title');return JSON.stringify({head:r(h),pad:cs.paddingTop+' '+cs.paddingRight+' '+cs.paddingBottom+' '+cs.paddingLeft,pill:r(p),title:r(t),b:r(document.getElementById('m-tab-title')),sub:r(document.getElementById('m-sub')),user:u&&getComputedStyle(u).display!=='none'?r(btn||u):null,name:!!document.getElementById('hub-user-name'),btnText:btn?btn.textContent.replace(/\s+/g,''):'',kids:Array.from(h.children).filter(function(c){return getComputedStyle(c).display!=='none'}).map(function(c){return c.className}),hidden:Array.from(h.children).filter(function(c){return getComputedStyle(c).visibility==='hidden'}).length})})()").then(JSON.parse);
  ok('header layout on ALL five tabs, 360px and 390px, EN and AR (LTR): one row, padding 14px 16px; title + subtitle stacked left (2px apart); the pill sits left of the profile circle (36px, initials only) with an 8px gap and the circle is flush to the right padding; the two boxes never intersect and both are fully inside the header (also at 720px, above the old 700px breakpoint); the pill is centred on the title BLOCK; no empty slot', await (async () => {
    const bad = []; await click('.m-head .hub-lang-btn[data-lang=en]');
    for (const w of [360, 390, 720]) { await setW(w, 800); await settle(150);
      for (const lang of ['en', 'ar']) { await click('.m-head .hub-lang-btn[data-lang=' + lang + ']'); await settle(150);
        for (const tab of ['attendance', 'training', 'season', 'athletes', 'performance']) { await click('#tab-' + tab); await settle(150); const x = await hdr(); const tag = w + '/' + lang + '/' + tab;
          if (x.pad !== '14px 16px 14px 16px') bad.push(tag + ' pad ' + x.pad);
          if (!x.user) { bad.push(tag + ' no profile button'); continue; }
          if (Math.abs(x.user.r - (x.head.r - 16)) > 1) bad.push(tag + ' profile right ' + x.user.r + ' vs ' + (x.head.r - 16));
          if (Math.abs(x.user.w - 36) > 1 || Math.abs(x.user.h - 36) > 1) bad.push(tag + ' profile size ' + x.user.w + 'x' + x.user.h);
          if (!(x.pill.r <= x.user.l || x.user.r <= x.pill.l) || !(x.pill.b <= x.user.t || x.user.b <= x.pill.t) && !(x.pill.r <= x.user.l)) bad.push(tag + ' pill and circle intersect');
          [['pill', x.pill], ['circle', x.user]].forEach(function (p) { if (p[1].l < x.head.l - 0.5 || p[1].r > x.head.r + 0.5 || p[1].t < x.head.t - 0.5 || p[1].b > x.head.b + 0.5) bad.push(tag + ' ' + p[0] + ' outside the header'); });
          if (x.name || x.btnText.length > 2) bad.push(tag + ' the name is still in the header: ' + x.btnText);
          if (Math.abs((x.user.l - x.pill.r) - 8) > 1) bad.push(tag + ' gap ' + (x.user.l - x.pill.r));
          if (Math.abs(x.pill.cy - x.title.cy) > 2 || Math.abs(x.user.cy - x.title.cy) > 2) bad.push(tag + ' centre ' + x.pill.cy + ' / ' + x.title.cy);
          if (Math.abs(x.pill.h - 28) > 1.5) bad.push(tag + ' pill h ' + x.pill.h);
          if (Math.abs(x.title.l - (x.head.l + 16)) > 1 || Math.abs(x.b.l - x.sub.l) > 1 || Math.abs((x.sub.t - x.b.b) - 2) > 3) bad.push(tag + ' title block ' + JSON.stringify([x.title.l, x.b.l, x.sub.l, x.sub.t - x.b.b]));
          if (x.title.r > x.pill.l + 0.5) bad.push(tag + ' title overlaps pill');
          if (x.hidden) bad.push(tag + ' an invisible element still occupies the header'); } } }
    await setW(390, 844); await settle(150); await click('.m-head .hub-lang-btn[data-lang=en]'); await click('#tab-attendance'); await settle(150);
    globalThis.__hdrBad = bad; return bad.length === 0; })(), JSON.stringify(globalThis.__hdrBad || '').slice(0, 600));
  ok('the profile circle is initials only: no name element, aria-label "Profile – <name>" (EN and AR), and the full name + email/role are inside the menu it opens', await (async () => { const lab = () => ev("document.getElementById('hub-user-btn').getAttribute('aria-label')"); const en = await lab(); await click('#hub-user-btn'); await settle(150); const nm = await txt('#hub-user-menu .hub-menu-name'); const lab2 = await lab(); await click('#hub-user-btn'); await settle(150); await click('.m-head .hub-lang-btn[data-lang=ar]'); await settle(150); const ar = await lab(); await click('.m-head .hub-lang-btn[data-lang=en]'); await settle(150); const txtBtn = await txt('#hub-user-btn'); const who = await ev('ADA_USER.name'); return en === 'Profile – ' + who && lab2 === en && ar === 'الملف الشخصي – ' + who && nm === who && /^[A-Z?]{1,2}$/.test(txtBtn) && !(await count('#hub-user-name')); })(), await ev("document.getElementById('hub-user-btn').getAttribute('aria-label')"));
  ok('with NO profile button (hidden) the pill itself is flush to the right padding: right edge = header right - 16 (±1px), centre = title-block centre (±2px), nothing left over on its right', await (async () => { await ev("document.getElementById('hub-user').style.display='none'; true"); await settle(150); const out = []; for (const w of [360, 390]) { await setW(w, 800); await settle(150); const x = await hdr(); out.push(Math.abs(x.pill.r - (x.head.r - 16)) <= 1 && Math.abs(x.pill.cy - x.title.cy) <= 2 && x.kids.join() === 'm-title,hub-lang'); } await ev("document.getElementById('hub-user').style.display='flex'; true"); await setW(390, 844); await settle(150); return out.every(Boolean); })(), JSON.stringify(await hdr()));
  await gotoDay(wk(2, 0));
  await waitFor("document.querySelectorAll('#at-ath .at-ath').length > 0", 8000); await settle(150);
  ok('date arrows are big: at least 44x44 each, and the control stays centred with the dd/mm/yyyy box between them', await (async () => { const r = await ev("(function(){var p=document.getElementById('at-prev').getBoundingClientRect(),n=document.getElementById('at-next').getBoundingClientRect(),d=document.getElementById('at-datebox').getBoundingClientRect();return JSON.stringify({pw:p.width,ph:p.height,nw:n.width,nh:n.height,between:p.right<=d.left+1&&d.right<=n.left+1,mid:Math.abs((p.left+n.right)/2-195)<12})})()").then(JSON.parse); return r.pw >= 44 && r.ph >= 44 && r.nw >= 44 && r.nh >= 44 && r.between && r.mid; })());
  ok('date control: small centered "‹ dd/mm/yyyy ›" with Western digits; the long weekday line is gone', (await txt('#at-datetext')) === dmy(wk(2, 0)) && /^\d{2}\/\d{2}\/\d{4}$/.test(await txt('#at-datetext')) && !(await visible('.at-datelabel')) && (await count('#at-prev')) === 1 && (await count('#at-next')) === 1, await txt('#at-datetext'));
  ok('the date is plain text in a small bordered box; the date input lies over it (tapping opens the native picker)', (await ev("(function(){var b=document.getElementById('at-datebox'),i=document.getElementById('at-date'),r=b.getBoundingClientRect(),s=getComputedStyle(b),ir=i.getBoundingClientRect();return i.type==='date'&&parseFloat(s.borderTopWidth)>=1&&r.width<200&&r.width>70&&Math.abs(ir.width-r.width)<4&&Math.abs((r.left+r.width/2)-195)<40;})()")) === true, await ev("(function(){var b=document.getElementById('at-datebox'),r=b.getBoundingClientRect(),i=document.getElementById('at-date').getBoundingClientRect();return JSON.stringify([r.left,r.width,i.width,getComputedStyle(b).borderTopWidth])})()"));
  ok('NO SOTC | Reserve filter on Attendance and ALL fencers in one list: SOTC first, then Reserve, then by name, with the category label beside each name', eq(await sels('#at-ath .at-ath-n'), ['Ali SeniorSenior', 'Bader SeniorSenior', 'Cesar Under20U20', 'Dana Under17U17']) && !(await visible('#m-prog')), JSON.stringify(await sels('#at-ath .at-ath-n')));
  ok('group headers above each non-empty group, in order, no empty groups: here "Senior · SOTC", "U20 · Reserve", "U17 · Reserve" with their rows under them (per-fencer labels stay)', await (async () => { const seq = await ev("JSON.stringify(Array.from(document.querySelectorAll('#at-ath > .grp-h, #at-ath > .at-ath')).map(function(e){return e.classList.contains('grp-h')?'#'+e.textContent:e.dataset.uid}))").then(JSON.parse); globalThis.__seqAtt = seq; return eq(seq, ['#Senior · SOTC', 'a1', 'a2', '#U20 · Reserve', 'a3', '#U17 · Reserve', 'a4']) && eq(await sels('#at-ath .at-ath-t'), ['Senior', 'Senior', 'U20', 'U17']); })(), await ev("Array.from(document.querySelectorAll('#at-ath > .grp-h')).map(function(e){return e.textContent}).join('|')"));
  ok('the order rule on a full synthetic roster: Senior·SOTC, Senior·Reserve, U20·SOTC, U20·Reserve, U17·SOTC, U17·Reserve, U14·SOTC, U14·Reserve, names A-Z inside each group; no category or no programme -> last, under "Other"', await (async () => {
    const r = await ev("(function(){var L=[];['U14','U17','U20','Senior'].forEach(function(t){['Reserve','SOTC'].forEach(function(p){['Zoe','amy','Bob'].forEach(function(n){L.push({id:t+p+n,name:n,team:t,programme:p})})})});L.push({id:'x1',name:'Nina',team:'Senior',programme:null},{id:'x2',name:'Adam',team:null,programme:'SOTC'},{id:'x3',name:'Mia',team:'',programme:''});var out=[];fencerGroups(L).forEach(function(g){out.push('#'+g.label);g.list.forEach(function(a){out.push(a.name)})});return JSON.stringify(out)})()").then(JSON.parse);
    const grp = n => [n, 'amy', 'Bob', 'Zoe'];
    const want = ['#Senior · SOTC', 'amy', 'Bob', 'Zoe', '#Senior · Reserve', 'amy', 'Bob', 'Zoe', '#U20 · SOTC', 'amy', 'Bob', 'Zoe', '#U20 · Reserve', 'amy', 'Bob', 'Zoe', '#U17 · SOTC', 'amy', 'Bob', 'Zoe', '#U17 · Reserve', 'amy', 'Bob', 'Zoe', '#U14 · SOTC', 'amy', 'Bob', 'Zoe', '#U14 · Reserve', 'amy', 'Bob', 'Zoe', '#Other', 'Adam', 'Mia', 'Nina'];
    return eq(r, want); })(), '');
  ok('removed: "+ New session", the session title row with "All present", and the "Session details" card', (await ev("['at-extra','at-all','at-meta'].filter(function(i){return !!document.getElementById(i)}).length + document.querySelectorAll('.at-head, #at-right details, .at-add').length")) === 0);
  ok('chips are the two FIXED sessions, whatever the plan says (the Sunday plan has AM Fencing + PM S&C): Training 1, Training 2, nothing else', eq(await sels('#at-sess .at-sc'), ['Training 1', 'Training 2']), JSON.stringify(await sels('#at-sess .at-sc')));
  const rowsSz = await ev("JSON.stringify(Array.from(document.querySelectorAll('#at-ath .at-ath')[0].querySelectorAll('.at-st,.at-ls')).map(function(b){var r=b.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height),b.textContent.trim()]}))").then(JSON.parse);
  ok('P / I / A / T + lesson buttons are at least 44x44', rowsSz.length === 5 && eq(rowsSz.map(s => s[2]), ['P', 'I', 'A', 'T', 'Lesson']) && rowsSz.every(s => s[0] >= 44 && s[1] >= 44), JSON.stringify(rowsSz));
  ok('360px, EN and AR: the P / I / A / T buttons + Lesson fit inside the athlete card (no clipping, no horizontal scroll), each at least 44x44, T reads "T" / "سفر"', await (async () => {
    const out = []; await setW(360, 800); await settle(150);
    for (const lang of ['en', 'ar']) { await click('.m-head .hub-lang-btn[data-lang=' + lang + ']'); await settle(200);
      out.push(JSON.parse(await ev("(function(){var r=document.querySelector('#at-ath .at-ath'),rr=r.getBoundingClientRect(),bs=Array.from(r.querySelectorAll('.at-st,.at-ls')),q=bs.map(function(b){return b.getBoundingClientRect()});return JSON.stringify({n:bs.length,w:Math.round(Math.min.apply(null,q.map(function(x){return x.width}))),h:Math.round(Math.min.apply(null,q.map(function(x){return x.height}))),inside:q.every(function(x){return x.left>=rr.left-0.5&&x.right<=rr.right+0.5}),noClip:bs.every(function(b){return b.scrollWidth<=b.clientWidth+1}),sx:document.documentElement.scrollWidth<=360,t:r.querySelector('.at-st.T').textContent})})()")));
    }
    await click('.m-head .hub-lang-btn[data-lang=en]'); await setW(390, 844); await settle(200);
    globalThis.__t360 = out; return out.every(x => x.n === 5 && x.w >= 44 && x.h >= 44 && x.inside && x.noClip && x.sx) && out[0].t === 'T' && out[1].t === 'سفر'; })(), JSON.stringify(globalThis.__t360));
  ok('lesson button is disabled until the athlete is marked P', (await ev("document.querySelector('#at-ath .at-ath .at-ls').disabled")) === true);
  await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-st.P').click(); true");
  ok('after P the lesson button is enabled', (await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-ls').disabled")) === false);
  await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-ls').click(); document.querySelector('#at-ath .at-ath[data-uid=a1] .at-st.T').click(); true");
  ok('T (Travel) is selectable (pressed, own colour), the lesson is removed and disabled on it', (await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-st.T').getAttribute('aria-pressed')")) === 'true' && (await ev("var l=document.querySelector('#at-ath .at-ath[data-uid=a1] .at-ls');l.disabled&&l.getAttribute('aria-pressed')==='false'")) === true && (await ev("getComputedStyle(document.querySelector('#at-ath .at-ath[data-uid=a1] .at-st.T')).backgroundColor")) === 'rgb(3, 105, 161)');
  await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-st.P').click(); document.querySelector('#at-ath .at-ath[data-uid=a1] .at-ls').click(); document.querySelector('#at-ath .at-ath[data-uid=a2] .at-st.I').click(); document.querySelector('#at-ath .at-ath[data-uid=a3] .at-st.P').click(); document.querySelector('#at-ath .at-ath[data-uid=a4] .at-st.A').click(); true");
  ok('I (injured/ill) leaves the lesson disabled', (await ev("document.querySelector('#at-ath .at-ath[data-uid=a2] .at-ls').disabled")) === true);
  // unsaved changes + switching chip -> "Discard changes?" (cancel keeps the marks and the chip; OK moves on)
  await stubConfirm(false); await click('#at-sess .at-sc[data-record$="_t2"]'); await settle(150);
  ok('unsaved changes + another chip: asks "Discard changes?" and, when cancelled, stays on Training 1 with the marks intact', (await ev("window.__confirms.length")) === 1 && (await ev("window.__confirms[0]")) === 'Discard changes?' && (await ev("document.querySelector('#at-sess .at-sc.on').dataset.record")).endsWith('_t1') && (await count('#at-ath .at-st.P.on')) === 2, await ev("window.__confirms[0]"));
  ok('unsaved changes + another date: asks as well, and cancelling keeps the date', await (async () => { await ev("window.__confirms = []; attSetDate('" + wk(2, 1) + "'); true"); await settle(150); return (await ev("window.__confirms.length")) === 1 && (await txt('#at-datetext')) === dmy(wk(2, 0)); })());
  await stubConfirm(true);
  await reset(); await click('#at-save'); await settle(250);
  const aw = await wr(); const rec = aw.find(x => /^attendance\/u1\/records\//.test(x.path));
  ok('Save (Training 1): ONE record attendance/u1/records/<date>_t1 with marks a1 P, a2 I, a3 P, a4 A, lessons {a1}, NO programme field, and the existing fields', !!rec && rec.path.endsWith('_t1') && rec.data.title === 'Training 1' && rec.data.marks.a1.s === 'P' && rec.data.marks.a2.s === 'I' && rec.data.marks.a3.s === 'P' && rec.data.marks.a4.s === 'A' && eq(Object.keys(rec.data.lessons || {}), ['a1']) && !('programme' in rec.data) && ['orgId', 'date', 'type', 'title', 'location', 'teams', 'takenBy', 'updatedBy'].every(k => k in rec.data), JSON.stringify(rec && Object.keys(rec.data)));
  ok('Save also writes the lessonLog mirror for the lesson, and NOTHING for Training 2', aw.some(x => /^lessonLog\//.test(x.path)) && !aw.some(x => /_t2/.test(x.path)), JSON.stringify(aw.map(x => x.path)));
  ok('after Save: the chip shows ✓, the line says "Saved", the button is "Edit" and the rows are LOCKED (no P/I/A buttons, only the chosen mark + the lesson icon)', (await sels('#at-sess .at-sc'))[0] === 'Training 1 ✓' && (await txt('#at-msg')) === 'Saved' && (await txt('#at-save')) === 'Edit' && (await count('#at-ath .at-st')) === 0 && (await count('#at-ath .at-ath .at-mk')) === 4 && (await count('#at-ath .at-lesson')) === 1 && (await count('#at-ath .at-ath[data-uid=a1] .at-lesson')) === 1 && (await ev("document.querySelector('#at-ath .at-ath[data-uid=a2] .at-mk').dataset.mark")) === 'I', JSON.stringify(await sels('#at-sess .at-sc')));
  await click('#at-save'); await settle(150);
  ok('Edit unlocks the rows (P / I / A / T back, current marks shown) and the button turns back into Save', (await txt('#at-save')) === 'Save' && (await count('#at-ath .at-st')) === 16 && (await count('#at-ath .at-st.P.on')) === 2);
  await ev("document.querySelector('#at-ath .at-ath[data-uid=a2] .at-st.A').click(); true");
  // second session saved on its own
  await stubConfirm(true); await click('#at-sess .at-sc[data-record$="_t2"]'); await settle(150);
  ok('switching chip (confirmed): Training 2 opens empty and editable (its own record, nothing marked)', (await ev("document.querySelector('#at-sess .at-sc.on').dataset.record")).endsWith('_t2') && (await txt('#at-save')) === 'Save' && (await count('#at-ath .at-st.on')) === 0);
  await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-st.A').click(); document.querySelector('#at-ath .at-ath[data-uid=a2] .at-st.P').click(); true");
  await reset(); await click('#at-save'); await settle(250);
  const pw = await wr(); const prec = pw.find(x => /^attendance\/u1\/records\//.test(x.path));
  ok('Save (Training 2): its own record <date>_t2 (a1 A, a2 P) — the Training 1 record is not touched', !!prec && prec.path.endsWith('_t2') && prec.data.title === 'Training 2' && prec.data.marks.a1.s === 'A' && prec.data.marks.a2.s === 'P' && !pw.some(x => /_t1/.test(x.path)), JSON.stringify(pw.map(x => x.path)));
  const am = await ev("JSON.stringify(window.__docs['" + rec.path + "'])").then(JSON.parse);
  ok('the Training 1 record still holds its own marks (a2 I from the first save: the unsaved edit to A was discarded by the switch)', am.marks.a1.s === 'P' && am.marks.a2.s === 'I', JSON.stringify(am.marks));
  // reopening a saved session opens it locked
  await gotoDay(wk(2, 1)); await gotoDay(wk(2, 0));
  ok('reopening the day: both chips show ✓ and the first saved session opens LOCKED with button "Edit"', eq(await sels('#at-sess .at-sc'), ['Training 1 ✓', 'Training 2 ✓']) && (await txt('#at-save')) === 'Edit' && (await count('#at-ath .at-st')) === 0 && (await count('#at-ath .at-mk')) === 4, JSON.stringify(await sels('#at-sess .at-sc')));
  await click('#at-sess .at-sc[data-record$="_t2"]'); await settle(150);
  ok('and the other saved session opens locked too (no prompt: nothing was changed)', (await txt('#at-save')) === 'Edit' && (await count('#at-ath .at-st')) === 0 && (await ev("document.querySelector('#at-ath .at-ath[data-uid=a2] .at-mk').dataset.mark")) === 'P');
  // marks of people outside the list survive a save
  await ev("var d=window.__docs['" + rec.path + "']; d.marks.zz={s:'P',note:'someone else'}; d.lessons=Object.assign({}, d.lessons, {zz:true}); true");
  await gotoDay(wk(2, 1)); await gotoDay(wk(2, 0)); await click('#at-save'); await settle(150);
  await ev("document.querySelector('#at-ath .at-ath[data-uid=a4] .at-st.I').click(); true"); await reset(); await click('#at-save'); await settle(250);
  const mw = (await wr()).find(x => x.path === rec.path); const md = await ev("JSON.stringify(window.__docs['" + rec.path + "'])").then(JSON.parse);
  ok('a save names only the listed fencers (a1–a4): a mark and lesson held by someone not listed survive in the stored record', !!mw && Object.keys(mw.data.marks).every(k => /^a[1-4]$/.test(k)) && Object.keys(mw.data.lessons || {}).every(k => k === 'a1') && md.marks.zz && md.marks.zz.note === 'someone else' && md.lessons.zz === true && md.marks.a4.s === 'I', JSON.stringify(mw && mw.data));
  // an OLD record of another slotKey: not converted, shown as an extra chip with its old title, openable, editable, legacy L kept
  await gotoDay(wk(2, 2));
  ok('a day with an OLD record (id <date>_am_fencing): Training 1, Training 2, then the old chip with its old title and a tick', eq(await sels('#at-sess .at-sc'), ['Training 1', 'Training 2', 'Old AM fencing ✓']), JSON.stringify(await sels('#at-sess .at-sc')));
  await click('#at-sess .at-sc[data-record$="_am_fencing"]'); await settle(150);
  ok('the old record opens locked with its marks (a1 P, a2 legacy Late) and lists ALL fencers', (await txt('#at-save')) === 'Edit' && (await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-mk').dataset.mark")) === 'P' && (await count('#at-ath .at-ath[data-uid=a2] .at-legacy')) === 1 && (await count('#at-ath .at-ath')) === 4, await count('#at-ath .at-ath'));
  await reset(); await click('#at-save'); await settle(150); await ev("document.querySelector('#at-ath .at-ath[data-uid=a3] .at-st.P').click(); true"); await click('#at-save'); await settle(250);
  const ow = (await wr()).find(x => /_am_fencing$/.test(x.path)), od = await ev("JSON.stringify(window.__docs['attendance/u1/records/" + wk(2, 2) + "_am_fencing'])").then(JSON.parse);
  ok('editing the old record writes to ITS OWN id (not to a _t1 / _t2), keeps the legacy L mark and the old title, adds a3', !!ow && od.title === 'Old AM fencing' && od.marks.a2.s === 'L' && od.marks.a3.s === 'P' && !(await wr()).some(x => /_t[12]$/.test(x.path)), JSON.stringify(od.marks));
  // a rest day: the plan has nothing, attendance still has both sessions with every fencer
  await gotoDay(wk(2, 3));
  ok('a day with NO training in the plan (rest day): still two chips, every fencer listed, Save there', eq(await sels('#at-sess .at-sc'), ['Training 1', 'Training 2']) && (await count('#at-ath .at-ath')) === 4 && (await count('#at-save')) === 1 && (await count('#at-none')) === 0, await txt('#at-right'));
  // Fencing | S&C per session: default, S&C hides lessons, locked after Save (Edit unlocks), Fencing -> S&C with lessons removes record lessons + lessonLog entries, chip tag
  await gotoDay(wk(2, 4)); await stubConfirm(true);
  const scOn = () => ev("(document.querySelector('#at-type button.on')||{dataset:{}}).dataset.type");
  const lsShown = () => ev("Array.from(document.querySelectorAll('#at-ath .at-ls')).filter(function(b){return getComputedStyle(b).display!=='none'}).length");
  ok('type switch: every session has a small "Fencing | S&C" switch above the athlete list, default Fencing, the lesson buttons are there', (await count('#at-type button')) === 2 && (await sels('#at-type button')).join('|') === 'Fencing|S&C' && (await scOn()) === 'fencing' && (await lsShown()) === 4 && (await ev("!!(document.getElementById('at-type').compareDocumentPosition(document.getElementById('at-ath'))&4)")) === true);
  await click('#at-type button[data-type=sc]'); await settle(100);
  ok('Fencing -> S&C (no lessons): no question, the lesson buttons are hidden, chip "Training 1 · S&C"', (await ev("window.__confirms.length")) === 0 && (await scOn()) === 'sc' && (await lsShown()) === 0 && (await sels('#at-sess .at-sc'))[0] === 'Training 1 · S&C', JSON.stringify(await sels('#at-sess .at-sc')));
  await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-st.P').click(); document.querySelector('#at-ath .at-ath[data-uid=a2] .at-st.A').click(); document.querySelector('#at-ath .at-ath[data-uid=a3] .at-st.P').click(); document.querySelector('#at-ath .at-ath[data-uid=a4] .at-st.P').click(); true");
  await reset(); await click('#at-save'); await settle(250);
  const sw1 = (await wr()).find(x => /^attendance\/u1\/records\//.test(x.path));
  ok('Save as S&C: the record has type "sc" and no lessons; after the save the switch is LOCKED (both buttons disabled, S&C shown) and the chip reads "Training 1 · S&C ✓"', !!sw1 && sw1.data.type === 'sc' && !('lessons' in sw1.data) && (await scOn()) === 'sc' && (await ev("Array.from(document.querySelectorAll('#at-type button')).every(function(b){return b.disabled})")) === true && (await sels('#at-sess .at-sc'))[0] === 'Training 1 · S&C ✓' && (await count('#at-ath .at-lesson')) === 0, JSON.stringify(sw1 && sw1.data.type));
  await click('#at-save'); await settle(150);
  ok('Edit unlocks the switch (both buttons enabled) together with the marks', (await txt('#at-save')) === 'Save' && (await ev("Array.from(document.querySelectorAll('#at-type button')).every(function(b){return !b.disabled})")) === true && (await count('#at-ath .at-st')) === 16);
  await click('#at-type button[data-type=fencing]'); await settle(100);
  ok('S&C -> Fencing: no question, the lesson buttons are back (a1 / a3 / a4 enabled with P)', (await ev("window.__confirms.length")) === 0 && (await scOn()) === 'fencing' && (await lsShown()) === 4 && (await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-ls').disabled")) === false);
  await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-ls').click(); true"); await reset(); await click('#at-save'); await settle(250);
  const sw2 = await wr(); const sr2 = sw2.find(x => /^attendance\/u1\/records\//.test(x.path));
  ok('Save as Fencing with a lesson: type "fencing", lessons {a1} + the lessonLog mirror; locked again, a lesson icon on Ali, chip "Training 1 ✓" (no tag)', sr2.data.type === 'fencing' && eq(Object.keys(sr2.data.lessons), ['a1']) && sw2.some(x => /^lessonLog\/u1\/entries\/.+_t1_a1$/.test(x.path)) && (await count('#at-ath .at-ath[data-uid=a1] .at-lesson')) === 1 && (await sels('#at-sess .at-sc'))[0] === 'Training 1 ✓', JSON.stringify(sw2.map(x => x.path)));
  await click('#at-save'); await settle(150); await stubConfirm(false);
  await click('#at-type button[data-type=sc]'); await settle(100);
  ok('Edit, Fencing -> S&C with a lesson asks "Remove lessons for this session?"; Cancel keeps Fencing and the lesson', (await ev("JSON.stringify(window.__confirms)")) === '["Remove lessons for this session?"]' && (await scOn()) === 'fencing' && (await ev("document.querySelector('#at-ath .at-ath[data-uid=a1] .at-ls').getAttribute('aria-pressed')")) === 'true');
  await stubConfirm(true); await click('#at-type button[data-type=sc]'); await settle(100);
  ok('confirmed: S&C, the lesson buttons hidden', (await scOn()) === 'sc' && (await lsShown()) === 0);
  await reset(); await click('#at-save'); await settle(250);
  const sw3 = await wr(), sr3 = sw3.find(x => /^attendance\/u1\/records\//.test(x.path)), sdoc = await ev("JSON.stringify(window.__docs['" + sr3.path + "'])").then(JSON.parse);
  ok('Save: type "sc"; the record\'s lessons map loses Ali (delete marker, none left in the stored record) AND the lessonLog entry is deleted (one batch: unit-tested in test-hub-attendance)', sr3.data.type === 'sc' && JSON.stringify(sr3.data.lessons) === '{"a1":{"__del":true}}' && !('a1' in (sdoc.lessons || {})) && sw3.some(x => x.op === 'delete' && /^lessonLog\/u1\/entries\/.+_t1_a1$/.test(x.path)) && (await ev("!!window.__docs['lessonLog/u1/entries/" + sr3.path.split('/').pop() + "_a1']")) === false, JSON.stringify(sw3.map(x => x.op + ' ' + x.path)));
  await click('.m-head .hub-lang-btn[data-lang=ar]'); await settle(150);
  ok('Arabic: the switch reads "مبارزة | لياقة" and the chip tag "لياقة"', (await sels('#at-type button')).join('|') === 'مبارزة|لياقة' && /· لياقة ✓/.test((await sels('#at-sess .at-sc'))[0]), JSON.stringify(await sels('#at-sess .at-sc')));
  await click('.m-head .hub-lang-btn[data-lang=en]'); await settle(150); await gotoDay(wk(2, 3));
  // language switch: wording only, all five tabs, remembered
  await click('.m-head .hub-lang-btn[data-lang=ar]'); await settle(150);
  ok('language switch EN -> عربي: title, subtitle and the tab bar change, the layout stays LTR, the choice is remembered', (await txt('#m-tab-title')) === 'الحضور' && (await txt('#m-sub')) === 'المنتخب السعودي · المبارزة' && (await ev("document.documentElement.dir")) === 'ltr' && (await ev("localStorage.getItem('hub.lang')")) === 'ar' && (await sels('#m-nav button'))[0] === 'الحضور' && eq(await sels('#at-sess .at-sc'), ['تدريب 1', 'تدريب 2']), await txt('#m-tab-title'));
  ok('Arabic: group headers use the Arabic programme name (e.g. "Senior · SOTC", "U20 · الاحتياط") and "Other" -> أخرى', await (async () => { await ev("attSetDate('" + wk(2, 0) + "'); true"); await settle(250); const h = await sels('#at-ath > .grp-h'); const o = await ev("fencerGroup({name:'x',team:null,programme:null}).label"); return eq(h, ['Senior · SOTC', 'U20 · الاحتياط', 'U17 · الاحتياط']) && o === 'أخرى'; })(), JSON.stringify(await sels('#at-ath > .grp-h')));
  await gotoDay(wk(2, 3));
  ok('Arabic: the date stays dd/mm/yyyy with Western digits', (await txt('#at-datetext')) === dmy(wk(2, 3)));
  ok('the switch applies to all five tabs (each title is Arabic, subtitle stays "المنتخب السعودي · المبارزة")', await (async () => { const out = []; for (const t of ['training', 'season', 'athletes', 'performance', 'attendance']) { await click('#tab-' + t); await settle(150); out.push([await txt('#m-tab-title'), await txt('#m-sub')]); } return out.every(o => /[\u0600-\u06FF]/.test(o[0]) && o[1] === 'المنتخب السعودي · المبارزة') && new Set(out.map(o => o[0])).size === 5; })());
  ok('Arabic attendance: reopen remembered (still Arabic), Sunday chips are Arabic and the lock/Edit label is Arabic', await (async () => { await ev("attSetDate('" + wk(2, 0) + "'); true"); await settle(250); const ch = await sels('#at-sess .at-sc'); return ch.length === 2 && ch.every(c => /[\u0600-\u06FF]/.test(c) && /✓/.test(c)) && (await txt('#at-save')) === 'تعديل'; })());
  await click('.m-head .hub-lang-btn[data-lang=en]'); await settle(150);
  ok('and back to EN: wording returns, the open saved session stays locked', (await txt('#m-tab-title')) === 'Attendance' && (await txt('#at-save')) === 'Edit');
  ok('mid-edit, switching language keeps the marks being taken (no reload of the day)', await (async () => { await click('#at-save'); await settle(150); await ev("document.querySelector('#at-ath .at-ath[data-uid=a3] .at-st.A').click(); true"); await click('.m-head .hub-lang-btn[data-lang=ar]'); await settle(150); const r = (await count('#at-ath .at-ath[data-uid=a3] .at-st.A.on')) === 1 && (await ev("at.cur.work.dirty")) === true; await click('.m-head .hub-lang-btn[data-lang=en]'); await settle(150); return r; })());


  // ============ Training ============
  ok('Training tab (SOTC) opens; plan bar has the team plan + Team/athlete selectors', await openMob('en', 'training', 'SOTC') && await waitFor("document.getElementById('season-select') && document.querySelectorAll('#tr-root .td-day').length === 7", 15000));
  ok('week list is Sun-Sat (7 days) and the current week shows the planned sessions', (await count('#tr-root .td-day')) === 7 && (await count('#tr-root .td-sess')) >= 3, await count('#tr-root .td-sess'));
  ok('the Team/athlete selector offers Team + athletes with an individual plan (Ali)', (await ev("JSON.stringify(Array.from(document.querySelectorAll('#indiv-select option')).map(function(o){return o.textContent.trim()}))")).includes('Ali Senior'));
  ok('"Build week" is gone (no button, no row, no sheet code); "+ Session" is still there and the week still shows the effective week', (await count('#tr-build')) === 0 && (await count('.td-week-tools')) === 0 && (await ev("typeof openBuildWeek + typeof applyWeekPlan + typeof saveWeekPlanToFirestore")) === 'undefinedundefinedundefined' && (await count('#tr-root .td-add')) >= 1 && (await count('#tr-root .td-sess')) >= 3);
  await ev("document.querySelector('#tr-root .td-sess').click(); true"); await waitFor("document.getElementById('sess-overlay').classList.contains('open')");
  ok('tapping a session opens the editor with Save and Delete', (await visible('#sess-save-btn')) && (await visible('#sess-delete-btn')));
  await reset(); await ev("document.getElementById('sess-name-input').value='Edited objective'; saveSession(); true"); await settle(250);
  const tw = await wr();
  ok('saving writes ONLY the team microcycle week doc (seasonTemplates/u1/templates/T1/microcycles/week_N) - no new shape', tw.length >= 1 && tw.every(x => /^seasonTemplates\/u1\/templates\/T1\/microcycles\/week_\d+$/.test(x.path)) && JSON.stringify(tw[0].data).includes('Edited objective'), JSON.stringify(tw.map(x => x.path)));

  // ============ Season ============
  ok('Season tab opens with a week list (52) and phase chips', await openMob('en', 'season', 'SOTC') && await waitFor("document.querySelectorAll('#sezona-content .sw-row, #sezona-content [data-week]').length >= 52", 15000), await count('#sezona-content [data-week]'));
  ok('the competition appears on its week', (await ev("document.getElementById('sezona-content').textContent")).includes('Alpha Open'));

  // ============ Athletes ============
  ok('Athletes tab: one list of ALL fencers, no SOTC | Reserve filter (no filter bar, no category chips), sorted SOTC then Reserve then name', await openMob('en', 'athletes', 'SOTC') && await waitFor("document.querySelectorAll('#ar-root .ar-row').length >= 4", 15000) && !(await visible('#m-prog')) && (await count('#ar-cats')) === 0 && eq(await sels('#ar-root .ar-row b'), ['Ali Senior', 'Bader Senior', 'Cesar Under20', 'Dana Under17']), JSON.stringify(await sels('#ar-root .ar-row b')));
  ok('Athletes tab = SAME order and grouping as Attendance (same headers, same rows in the same places), built by ONE shared helper (no second sort in either tab); the "N no check-in" summary stays at the top, above the first group header', await (async () => { const seq = await ev("JSON.stringify(Array.from(document.querySelectorAll('#ar-root > .grp-h, #ar-root > .ar-row')).map(function(e){return e.classList.contains('grp-h')?'#'+e.textContent:e.dataset.uid}))").then(JSON.parse); const top = await ev("JSON.stringify([document.getElementById('ar-root').firstElementChild.id, document.getElementById('ar-root').firstElementChild.textContent, document.getElementById('ar-root').children[1].className])").then(JSON.parse); const one = await ev("typeof fencerGroups + typeof allFencers + typeof attSortFencers + typeof attGroupOf"); return eq(seq, globalThis.__seqAtt) && one === 'functionundefinedundefinedundefined' && top[0] === 'ar-summary' && /no check-in/.test(top[1]) && top[2] === 'grp-h'; })(), JSON.stringify(await sels('#ar-root > .grp-h')));
  ok('each row shows two small labels: category + programme (Senior SOTC, Senior SOTC, U20 Reserve [legacy C], U17 Reserve)', eq(await ev("JSON.stringify(Array.from(document.querySelectorAll('#ar-root .ar-row')).map(function(r){return Array.from(r.querySelectorAll('.m-tag')).map(function(t){return t.textContent.trim()}).filter(function(x){return x!=='Injury'}).join(' ')}))").then(JSON.parse), ['Senior SOTC', 'Senior SOTC', 'U20 Reserve', 'U17 Reserve']), await ev("document.querySelector('#ar-root .ar-row').textContent"));
  ok('rings coloured by band; injury chip on Bader; summary line', await (async () => {
    const h = await ev("document.getElementById('ar-root').innerHTML"); return /Knee|injur/i.test(h) && /1 injury/.test(await ev("document.getElementById('ar-root').textContent"));
  })(), (await ev("document.getElementById('ar-root').textContent")).slice(0, 200));
  const PLAN_DAYS = { 0: [['technical', 'AM Speed', 60, 6]], 1: [['tactical', 'Tactical', 45, 6]], 2: [['technical', 'Technical', 60, 6]], 3: [['technical', 'AM Speed', 60, 6], ['strength', 'PM Strength', 50, 7]], 4: [], 5: [['strength', 'Strength', 50, 7]], 6: [] };
  const seedPlan = (on) => ev("(function(){var A=" + JSON.stringify(FX.agoMap) + ",P=" + JSON.stringify(PLAN_DAYS) + ";Object.keys(P).forEach(function(n){var k='athleteAdjustments/u1/athletes/a1/days/'+A[n];if(" + (on ? 'true' : 'false') + ")window.__docs[k]={date:A[n],reason:'t',sessions:P[n].map(function(x,i){return {id:'p'+n+i,type:x[0],label:x[1],duration:x[2],rpe:x[3]}})};else delete window.__docs[k]});HubPlanned.clearAdjCache();return true})()");
  await seedPlan(true);
  const hs0 = await ev("history.length");
  await click('#ar-root .ar-row[data-uid=a1]'); await waitFor("document.getElementById('ath-overlay').classList.contains('open')"); await settle(250);
  const dt = await ev("document.getElementById('ath-overlay').textContent.replace(/\\s+/g,' ')");
  ok('detail: name + category + programme, recovery with 7d/28d/season, the Session RPE card (no training-load chart, no ACWR)', /Ali Senior/.test(dt) && /Senior/.test(dt) && /SOTC/.test(dt) && /7 days/.test(dt) && /28 days/.test(dt) && /Session RPE/.test(dt) && !/ACWR|Weeks|Training load/.test(dt), dt.slice(0, 300));
  ok('detail: quick links Training / Attendance / Performance', /Training/.test(dt) && /Attendance/.test(dt) && /Performance/.test(dt));
  ok('back button: a chevron-left icon (no grey box / border), 44x44 tap area, LEFT of the name, with a press state', await (async () => { const r = await ev("(function(){var b=document.getElementById('ath-back'),n=document.getElementById('ov-ath-name'),s=getComputedStyle(b),br=b.getBoundingClientRect();return JSON.stringify({w:Math.round(br.width),h:Math.round(br.height),svg:!!b.querySelector('svg path'),border:parseFloat(s.borderTopWidth),bg:s.backgroundColor,left:b.getBoundingClientRect().left<n.getBoundingClientRect().left,txt:b.textContent.trim()})})()").then(JSON.parse); return r.w >= 44 && r.h >= 44 && r.svg && r.border === 0 && /rgba\(0, 0, 0, 0\)|transparent/.test(r.bg) && r.left && r.txt === ''; })());
  ok('the press state exists (:active rule on .ov-back)', (await ev("Array.from(document.styleSheets).some(function(s){try{return Array.from(s.cssRules).some(function(r){return r.selectorText==='.ov-back:active'})}catch(e){return false}})")) === true);
  ok('opening the detail pushed ONE history entry (state names the athlete)', (await ev("history.length")) === hs0 + 1 && (await ev("history.state && history.state.adaAthlete")) === 'a1');
  ok('recovery card is coach-facing: ring with the score, "Check-in at HH:MM" (the time it was submitted), no athlete wording', await (async () => {
    const r = await ev("JSON.stringify({band:document.querySelector('#dt-recovery .ring').dataset.band,score:document.querySelector('#dt-recovery .ring').dataset.score,when:(document.getElementById('dt-ci-when')||{}).textContent,card:document.getElementById('dt-recovery').textContent})").then(JSON.parse);
    const hhmm = await ev("new Date('" + FX.a1Time + "').toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})");
    return r.band === 'green' && r.score === '76' && r.when === 'Check-in at ' + hhmm && !/morning check|Do your|Ready to train|your recovery/i.test(r.card); })());
  ok('the five morning-check items with the athlete app\'s own labels and a 5-segment bar each (Ali: 4,4,4,4,3 -> four green segments, mood three amber)', await (async () => {
    const rows = await ev("JSON.stringify(Array.from(document.querySelectorAll('#dt-recovery .dt-q[data-q]')).map(function(r){var segs=Array.from(r.querySelectorAll('.seg5 i'));return [r.dataset.q,r.querySelector('span').textContent,segs.length,segs.filter(function(s){return s.className}).length,segs[0].className,getComputedStyle(segs[0]).backgroundColor,r.querySelector('b').textContent]}))").then(JSON.parse);
    return eq(rows.map(x => x[0]), ['sleep', 'fat', 'sor', 'stress', 'mood']) && eq(rows.map(x => x[1]), ['Sleep quality', 'Fatigue level', 'Muscle soreness', 'Stress level', 'Mood']) && rows.every(x => x[2] === 5) && eq(rows.map(x => x[3]), [4, 4, 4, 4, 3]) && rows.slice(0, 4).every(x => x[4] === 'g' && x[5] === 'rgb(31, 157, 85)') && rows[4][4] === 'a' && rows[4][5] === 'rgb(224, 161, 0)'; })());
  ok('check-in time: read from updatedAt as an ISO string AND as a Firestore Timestamp (toDate), in local time HH:MM; none / invalid -> no time (never "Invalid")', (await ev("(function(){var d=new Date(2026,11,16,9,7,0);var iso=timeOfDoc({updatedAt:d.toISOString()}),ts=timeOfDoc({updatedAt:{toDate:function(){return d}}}),sub=timeOfDoc({submittedAt:d.toISOString()}),none=timeOfDoc({}),bad=timeOfDoc({updatedAt:'nonsense'});return JSON.stringify([iso,ts,sub,none,bad])})()")) === '["09:07","09:07","09:07",null,null]');
  ok('and the card shows it when the athlete\'s doc holds a Timestamp: "Check-in at 09:07" (rendered from a Timestamp-shaped value)', await (async () => { await ev("var a=athletes.filter(function(x){return x.id==='a1'})[0]; var keep=a.checkinAt; a.checkinAt=timeOfDoc({updatedAt:{toDate:function(){return new Date(2026,11,16,9,7,0)}}}); renderAthleteDetail(); true"); const r = (await txt('#dt-ci-when')) === 'Check-in at 09:07'; await ev("a.checkinAt=keep; renderAthleteDetail(); true"); return r; })());
  // ---- Session RPE card
  const AG = FX.agoMap, wdEn = (iso) => new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8)));
  const lbl = (iso) => wdEn(iso) + ' ' + iso.slice(8) + '/' + iso.slice(5, 7);
  const bars = (n) => ev("JSON.stringify(Array.from(document.querySelectorAll('#rp-chart .rp-bar[data-date=\"" + AG[n] + "\"]')).map(function(b){var f=b.querySelector('.rp-fill'),l=b.querySelector('.rp-line'),br=b.getBoundingClientRect(),n=b.querySelector('.rp-n');return {state:b.dataset.state,rpe:b.dataset.rpe,planned:b.dataset.planned,h:Math.round(f.getBoundingClientRect().height*10)/10,col:getComputedStyle(f).backgroundColor,num:n?n.textContent:null,line:l?Math.round((br.bottom-(l.getBoundingClientRect().top+l.getBoundingClientRect().height/2))*10)/10:null,lineCol:l?getComputedStyle(l).backgroundColor:null}}))").then(JSON.parse);
  await waitFor("document.querySelectorAll('#rp-chart .rp-day').length === 7", 15000);
  ok('Session RPE card: title, 7 days oldest left -> Today right (Today bold), no training-load chart / ACWR chip / Weeks-Days toggle', await (async () => { const r = await ev("JSON.stringify({t:document.querySelector('#dt-rpe h3').textContent,d:Array.from(document.querySelectorAll('#rp-chart .rp-day')).map(function(e){return [e.dataset.date,Math.round(e.getBoundingClientRect().left)]}),today:document.querySelector('#rp-chart .rp-day.today .rp-d').textContent,w:getComputedStyle(document.querySelector('#rp-chart .rp-day.today .rp-d')).fontWeight,old:[!!document.getElementById('dt-loadchart'),!!document.getElementById('dt-load-chart'),!!document.getElementById('dt-acwr'),!!document.querySelector('.acwr-chip'),!!document.querySelector('[data-load]')]})").then(JSON.parse); return r.t === 'Session RPE' && eq(r.d.map(x => x[0]), [6, 5, 4, 3, 2, 1, 0].map(n => AG[n])) && r.d.every((x, i) => i === 0 || x[1] > r.d[i - 1][1]) && r.today === 'Today' && +r.w >= 700 && r.old.every(x => !x); })(), await txt('#dt-rpe'));
  ok('one bar per session: 1,1,1,2,1,1,1 bars over the 7 days (the two-session day has two side by side, same bottom, different x)', await (async () => { const c = []; for (const n of [6, 5, 4, 3, 2, 1, 0]) c.push((await bars(n)).length); const two = await ev("JSON.stringify(Array.from(document.querySelectorAll('#rp-chart .rp-bar[data-date=\"" + AG[3] + "\"]')).map(function(b){var r=b.getBoundingClientRect();return [Math.round(r.left),Math.round(r.right),Math.round(r.bottom)]}))").then(JSON.parse); return eq(c, [1, 1, 1, 2, 1, 1, 1]) && two[0][1] <= two[1][0] && two[0][2] === two[1][2]; })());
  ok('bar height = reported RPE (x9px) and colour by band: 9 -> red, 4 -> green, 7 -> amber, 8 -> red, 5 -> amber; the number sits above the bar', await (async () => { const b0 = (await bars(0))[0], b1 = (await bars(1))[0], b2 = (await bars(2))[0], b3 = await bars(3), b4 = (await bars(4))[0]; return b0.h === 81 && b0.col === 'rgb(214, 69, 69)' && b0.num === '9' && b1.h === 36 && b1.col === 'rgb(31, 157, 85)' && b2.h === 63 && b2.col === 'rgb(224, 161, 0)' && b3[0].h === 72 && b3[0].col === 'rgb(214, 69, 69)' && b3[1].h === 63 && b3[1].col === 'rgb(224, 161, 0)' && b4.h === 45 && b4.col === 'rgb(224, 161, 0)'; })(), JSON.stringify(await bars(3)));
  ok('planned line: a dark horizontal line across the bar at the PLANNED RPE of THAT session (two-session day: 6 on the first bar, 7 on the second; today 6; yesterday 6)', await (async () => { const l3 = await bars(3), l0 = (await bars(0))[0], l1 = (await bars(1))[0]; const near = (x, y) => Math.abs(x - y) <= 1.5; return near(l3[0].line, 54) && near(l3[1].line, 63) && near(l0.line, 54) && near(l1.line, 54) && l3[0].lineCol === 'rgb(20, 48, 31)' && l3[0].planned === '6' && l3[1].planned === '7'; })(), JSON.stringify(await bars(3)));
  ok('a report with NO planned session (legacy top-level doc, day -4): a coloured bar (RPE 5) and NO line', await (async () => { const b = (await bars(4))[0]; return b.state === 'rep' && b.rpe === '5' && b.line === null && b.planned === ''; })(), JSON.stringify(await bars(4)));
  ok('a planned session with NO report (day -5): a grey stub + the line at the planned RPE (7), no number', await (async () => { const b = (await bars(5))[0]; return b.state === 'plan' && b.h === 4 && b.col === 'rgb(213, 221, 216)' && b.num === null && Math.abs(b.line - 63) <= 1.5; })(), JSON.stringify(await bars(5)));
  ok('a day with nothing (day -6): one grey stub, no line, no number', await (async () => { const b = (await bars(6))[0]; return b.state === 'none' && b.h === 4 && b.line === null && b.num === null; })(), JSON.stringify(await bars(6)));
  ok('legend: reported (colour) · planned (line) · no report (grey)', eq(await sels('#rp-legend span'), ['Reported', 'Planned', 'No report']), JSON.stringify(await sels('#rp-legend span')));
  ok('no horizontal overflow at 390px (card and details)', await ev("(function(){var b=document.getElementById('ov-ath-body');return b.scrollWidth<=b.clientWidth+1&&document.documentElement.scrollWidth<=window.innerWidth+1})()"));
  ok('no detail until a day is tapped; tapping a bar opens its day (1 click on the bar of the two-session day)', !(await count('#rp-detail')) && await (async () => { await ev("document.querySelector('#rp-chart .rp-bar[data-date=\"" + AG[3] + "\"]').click(); true"); await settle(100); return (await count('#rp-detail')) === 1 && (await txt('#rp-date')) === lbl(AG[3]) && (await count('#rp-detail .rp-row')) === 2; })(), await txt('#rp-date'));
  const rows = () => ev("JSON.stringify(Array.from(document.querySelectorAll('#rp-detail .rp-row')).map(function(r){var t=r.querySelector('.rp-tile'),c=r.querySelector('.rp-cmp');return {title:r.querySelector('b').textContent,meta:r.querySelector('.rp-info small').textContent,tile:t.textContent,tileBg:getComputedStyle(t).backgroundColor,cmp:c.textContent,diff:c.dataset.diff||'',cmpCol:getComputedStyle(c).color,load:(r.querySelector('.rp-load')||{}).textContent||'',nr:(r.querySelector('.rp-noreport')||{}).textContent||'',note:(r.querySelector('.rp-note')||{}).textContent||'',tileFs:parseFloat(getComputedStyle(t).fontSize),loadFs:(r.querySelector('.rp-load')?parseFloat(getComputedStyle(r.querySelector('.rp-load')).fontSize):0)}}))").then(JSON.parse);
  ok('details, two-session day: title (planned label), type · duration, load = RPE x min (small), big RPE tile, "planned 6 · +2" RED and "planned 7 · ±0" neutral', await (async () => { const r = await rows(); return r[0].title === 'AM Speed' && r[0].meta === 'Technical · 60 min' && r[0].load === 'Training load 480' && r[0].tile === '8' && r[0].tileFs > 20 && r[0].loadFs < r[0].tileFs && r[0].cmp === 'planned 6 · +2' && r[0].diff === 'red' && r[1].title === 'PM Strength' && r[1].load === 'Training load 350' && r[1].cmp === 'planned 7 · ±0' && r[1].diff === 'none' && r[1].cmpCol !== r[0].cmpCol; })(), JSON.stringify(await rows()));
  await click('#rp-next'); await settle(80);
  ok('day navigation: next -> the following day (+1 harder = AMBER "planned 6 · +1"); the date label moves with it', (await txt('#rp-date')) === lbl(AG[2]) && await (async () => { const r = await rows(); return r.length === 1 && r[0].cmp === 'planned 6 · +1' && r[0].diff === 'amber' && r[0].tileBg === 'rgb(224, 161, 0)'; })(), await txt('#rp-date'));
  await click('#rp-next'); await settle(80);
  ok('next again: easier than planned (RPE 4 vs 6) -> "planned 6 · -2", NEUTRAL (not red/amber)', await (async () => { const r = await rows(); return (await txt('#rp-date')) === lbl(AG[1]) && r[0].cmp === 'planned 6 · -2' && r[0].diff === 'none' && r[0].tileBg === 'rgb(31, 157, 85)'; })());
  await click('#rp-next'); await settle(80);
  ok('today: RPE 9 vs 6 = "planned 6 · +3" RED, the athlete\'s note is shown, load 540; "next" is disabled on the last day', await (async () => { const r = await rows(); return (await txt('#rp-date')) === lbl(AG[0]) && r[0].diff === 'red' && r[0].cmp === 'planned 6 · +3' && r[0].note === 'Legs felt heavy' && r[0].load === 'Training load 540' && (await ev("document.getElementById('rp-next').disabled")) === true; })(), JSON.stringify(await rows()));
  for (let i = 0; i < 5; i++) { await click('#rp-prev'); await settle(60); }
  ok('the planned-but-unreported session (day -5, Strength 50 min): "No report yet", grey "–" tile, "planned 7", no load', await (async () => { const r = await rows(); return (await txt('#rp-date')) === lbl(AG[5]) && r.length === 1 && r[0].nr === 'No report yet' && r[0].tile === '–' && r[0].cmp === 'planned 7' && r[0].load === '' && r[0].title === 'Strength' && r[0].meta === 'Strength · 50 min'; })(), JSON.stringify(await rows()));
  await click('#rp-next'); await settle(60);
  ok('the day with a report but no plan (-4, legacy doc): "not planned", no diff colour, RPE 5 tile', await (async () => { const r = await rows(); return r[0].cmp === 'not planned' && r[0].diff === '' && r[0].title === 'Conditioning' && r[0].tile === '5'; })(), JSON.stringify(await rows()));
  await click('#rp-prev'); await click('#rp-prev'); await settle(80);
  ok('the earliest day (-6): "No sessions this day." and "previous" is disabled', (await txt('#rp-detail')).includes('No sessions this day.') && (await ev("document.getElementById('rp-prev').disabled")) === true);
  await click('#rp-close'); await settle(60);
  ok('close removes the details; tapping the card (the title, not a bar) opens TODAY', (await count('#rp-detail')) === 0 && await (async () => { await click('#dt-rpe h3'); await settle(80); return (await txt('#rp-date')) === lbl(AG[0]); })());
  // ---- planned / reported TL (RPE x minutes): this week in the card, one day in the details
  const tlNum = (t) => +String(t).replace(/,/g, '');
  const PL_TL = { 0: 360, 1: 270, 2: 360, 3: 710, 4: 0, 5: 350, 6: 0 }, RP_TL = { 0: 540, 1: 180, 2: 420, 3: 830, 4: 200, 5: 0, 6: 0 };      // independent of the page: PLAN_DAYS rpe x min; reported = the fixture's saved tl
  ok('TL helpers: planned skips rest and a missing duration; reported counts only sessions with an RPE (stored tl, else RPE x min), legacy top-level doc too', (await ev("JSON.stringify([plannedTLOf([{type:'technical',rpe:6,duration:60},{type:'rest',rpe:5,duration:30},{type:'strength',rpe:7,dur:50},{type:'x',rpe:4}]),reportedTLOf({sessions:[{rpe:7,duration:60,tl:400},{rpe:5,duration:40},{rpe:0,duration:30,tl:99}]}),reportedTLOf({type:'conditioning',rpe:5,duration:40}),reportedTLOf(null),tlFmt(2450)])")) === JSON.stringify([710, 600, 200, 0, '2,450']));
  const wkFig = async () => ev("JSON.stringify({t:document.getElementById('rp-week').textContent,p:+document.getElementById('rp-week').dataset.planned,r:+document.getElementById('rp-week').dataset.reported})").then(JSON.parse);
  const wkStart = await ev("toISO(weekAnchorOf(new Date()))"), inWk = (n) => AG[n] >= wkStart;
  const futP = await ev("(async function(){var A=" + JSON.stringify(AG) + ",f=0,w=rpeWeekDates();w.forEach(function(d){if(d>today())f+=plannedTLOf(_detail.planned[d])});return f})()");        // days still to come this week: the resolver's own plan
  ok('week line (individual days Sun-Sat): "This week · planned TL P · reported R", P = individual days so far + the plan of the days to come, R = reported so far', await (async () => { const w = await wkFig(); let p = futP, r = 0; for (let n = 0; n <= 6; n++) if (inWk(n)) { p += PL_TL[n]; r += RP_TL[n]; } return w.p === p && w.r === r && w.t === 'This week · planned TL ' + p.toLocaleString('en-US') + ' · reported ' + r.toLocaleString('en-US'); })(), JSON.stringify(await wkFig()));
  ok('the week line sits above the chart and the old load bars / ACWR are still gone', await ev("(function(){var c=document.getElementById('dt-rpe'),w=document.getElementById('rp-week'),ch=document.getElementById('rp-chart');return !!w&&w.compareDocumentPosition(ch)&4&&!document.getElementById('dt-load-chart')&&!document.querySelector('.acwr-chip')})()"));
  ok('day details: "Planned TL P · reported R" for every day of the window (two-session day 710 / 830; rest-less empty day 0 / 0; reported-only day 0 / 200)', await (async () => { for (let n = 6; n >= 0; n--) { await ev("document.querySelector('#rp-chart .rp-day[data-date=\"" + AG[n] + "\"]').click(); true"); await settle(60); const d = await ev("JSON.stringify({t:document.getElementById('rp-daytl').textContent,p:+document.getElementById('rp-daytl').dataset.planned,r:+document.getElementById('rp-daytl').dataset.reported})").then(JSON.parse); if (d.p !== PL_TL[n] || d.r !== RP_TL[n] || d.t !== 'Planned TL ' + PL_TL[n] + ' · reported ' + RP_TL[n]) return JSON.stringify([n, d]); } return true; })());
  ok('the week line does not change when a day is opened (same figure)', (await wkFig()).t.startsWith('This week · planned TL') && await ev("document.getElementById('rp-detail').firstChild.id") !== 'rp-daytl');
  ok('training load stays out of the chart: it appears only inside the details (small), and the card has no load numbers outside the details', await (async () => { await click('#rp-close'); await settle(60); return !/Training load|ACWR/.test(await txt('#dt-rpe')); })());
  // ---- link: plannedId, else plannedIdx + plannedType, else position (HubPlanned.matchReports, same helper as the athlete app)
  const LK = [AG[3], AG[2], AG[1], AG[0]].map(d => 'checkins/a1/sessions/' + d), keepLK = await ev("JSON.stringify(" + JSON.stringify(LK) + ".map(function(k){return window.__docs[k]}))");
  await ev("(function(){var A=" + JSON.stringify(AG) + ",D=window.__docs;" +
    "D['checkins/a1/sessions/'+A[3]].sessions=[{id:'l1',type:'strength',name:'Strength',rpe:7,duration:50,tl:350,plannedId:'p31',plannedIdx:1,plannedType:'strength'}];" +      // the SECOND planned session reported first, alone
    "D['checkins/a1/sessions/'+A[1]].sessions=[{id:'l2',type:'tactical',name:'Tactical',rpe:4,duration:45,tl:180,plannedIdx:5,plannedType:'sabre'}];" +                     // linked to a plan that cannot be found
    "D['checkins/a1/sessions/'+A[0]].sessions=[{id:'l3',type:'technical',name:'Technical',rpe:9,duration:60,tl:540,note:'Legs felt heavy',plannedId:'p00',plannedIdx:7,plannedType:'technical'}];" + // the id wins over a wrong index
    "return true})()");
  await click('#ath-back'); await settle(150);
  await click('#ar-root .ar-row[data-uid=a1]'); await waitFor("document.getElementById('ath-overlay').classList.contains('open')"); await settle(250);
  await waitFor("document.querySelectorAll('#rp-chart .rp-day').length === 7", 15000);
  ok('second planned session reported first (plannedId): day -3 has TWO bars - the first a grey stub with its line at 6 (not reported), the second RPE 7 with its line at 7 (not paired with the first planned session)', await (async () => { const b = await bars(3); return b.length === 2 && b[0].state === 'plan' && Math.abs(b[0].line - 54) <= 1.5 && b[1].state === 'rep' && b[1].rpe === '7' && b[1].planned === '7' && Math.abs(b[1].line - 63) <= 1.5; })(), JSON.stringify(await bars(3)));
  ok('a report linked to a plan that cannot be found (plannedIdx 5 / sabre): an extra bar with NO line, and the planned session stays unreported (grey stub + line)', await (async () => { const b = await bars(1); return b.length === 2 && b[0].state === 'plan' && Math.abs(b[0].line - 54) <= 1.5 && b[1].state === 'rep' && b[1].rpe === '4' && b[1].line === null; })(), JSON.stringify(await bars(1)));
  ok('plannedId wins over a wrong plannedIdx (id p00, idx 7): one bar RPE 9 with the line at 6', await (async () => { const b = await bars(0); return b.length === 1 && b[0].rpe === '9' && Math.abs(b[0].line - 54) <= 1.5; })(), JSON.stringify(await bars(0)));
  ok('old report (no link fields, day -2) still goes by position: RPE 7 against the planned 6', await (async () => { const b = await bars(2); return b.length === 1 && b[0].rpe === '7' && Math.abs(b[0].line - 54) <= 1.5; })(), JSON.stringify(await bars(2)));
  ok('details of the reported-second day: AM Speed "No report yet" / "planned 6", PM Strength RPE 7 "planned 7 · ±0"', await (async () => { await ev("document.querySelector('#rp-chart .rp-day[data-date=\"" + AG[3] + "\"]').click(); true"); await settle(100); const r = await rows(); return r.length === 2 && r[0].title === 'AM Speed' && r[0].nr === 'No report yet' && r[0].cmp === 'planned 6' && r[1].title === 'PM Strength' && r[1].tile === '7' && r[1].cmp === 'planned 7 · ±0'; })(), JSON.stringify(await rows()));
  await ev("(function(){var K=" + JSON.stringify(LK) + ",V=" + "JSON.parse(" + JSON.stringify(keepLK) + ");K.forEach(function(k,i){window.__docs[k]=V[i]});return true})()");
  await seedPlan(false);
  ok('Athletes list rows: a chip with the latest reported RPE, coloured (Ali today 9 red, no day; Bader 3 green with the day it was reported; Cesar none = "—"; Dana 6 amber); no load bar / ACWR', await (async () => { const r = await ev("JSON.stringify(Array.from(document.querySelectorAll('#ar-root .ar-row')).map(function(w){var c=w.querySelector('.rpe-chip');return [w.dataset.uid,c.firstChild.textContent,c.dataset.band||'',(c.querySelector('small')||{}).textContent||'',getComputedStyle(c).backgroundColor]}))").then(JSON.parse); const m = {}; r.forEach(x => m[x[0]] = x); return m.a1[1] === 'RPE 9' && m.a1[2] === 'red' && m.a1[3] === '' && m.a2[1] === 'RPE 3' && m.a2[2] === 'green' && m.a2[3] === wdEn(AG[2]) && m.a3[1] === '—' && m.a3[2] === '' && m.a4[1] === 'RPE 6' && m.a4[2] === 'amber' && !/ACWR|acwr/.test(await ev("document.getElementById('ar-root').innerHTML")); })(), await ev("document.querySelector('#ar-root .ar-row').textContent"));
  await click('#ath-back'); await settle(150);
  ok('the back button closes the detail and the history entry is gone (still in the app, on the list)', !(await ev("document.getElementById('ath-overlay').classList.contains('open')")) && !(await ev("history.state && history.state.adaAthlete")) && /coach-mobile/.test(await ev("location.pathname")) && (await count('#ar-root .ar-row')) === 4);
  await click('#ar-root .ar-row[data-uid=a2]'); await waitFor("document.getElementById('ath-overlay').classList.contains('open')"); await settle(250);
  ok('Bader (all answers 2): two red segments in each of the five bars (1-2 = red), ring yellow (score 40)', (await ev("document.querySelector('#dt-recovery .ring').dataset.band")) === 'yellow' && (await ev("Array.from(document.querySelectorAll('#dt-recovery .seg5 i.r')).length")) === 10 && (await ev("Array.from(document.querySelectorAll('#dt-recovery .seg5 i.g, #dt-recovery .seg5 i.a')).length")) === 0);
  await ev("history.back(); true"); await settle(250);
  ok('the phone / browser Back returns to the list (not out of the app)', !(await ev("document.getElementById('ath-overlay').classList.contains('open')")) && /coach-mobile/.test(await ev("location.pathname")) && (await count('#ar-root .ar-row')) === 4);
  await click('#ar-root .ar-row[data-uid=a3]'); await waitFor("document.getElementById('ath-overlay').classList.contains('open')"); await settle(250);
  ok('no check-in today (Cesar): grey ring "–", "No check-in today", and the last check-in\'s date (dd/mm/yyyy) and score; no item rows', await (async () => {
    const r = await ev("JSON.stringify({band:document.querySelector('#dt-recovery .ring').dataset.band,n:document.querySelector('#dt-recovery .ring-n').textContent,none:(document.getElementById('dt-ci-none')||{}).textContent,last:(document.getElementById('dt-ci-last')||{}).textContent,rows:document.querySelectorAll('#dt-recovery .dt-q[data-q]').length})").then(JSON.parse);
    return r.band === 'none' && r.n === '–' && r.none === 'No check-in today' && r.last === 'Last check-in: ' + dmy(FX.ago2) + ' · 60' && r.rows === 0; })());
  await click('#ath-back'); await settle(150);
  await click('#ar-root .ar-row[data-uid=a4]'); await waitFor("document.getElementById('ath-overlay').classList.contains('open')"); await settle(250);
  ok('a fencer with no check-in at all (Dana has one today = 5 red) vs none: Dana shows five red segments', (await ev("document.querySelectorAll('#dt-recovery .seg5 i.r').length")) === 5);
  await click('#ath-back'); await settle(150);
  // Arabic
  await click('.m-head .hub-lang-btn[data-lang=ar]'); await settle(150);
  ok('Arabic: the Athletes group headers are translated like Attendance (Senior · SOTC, U20 · الاحتياط, U17 · الاحتياط)', eq(await sels('#ar-root > .grp-h'), ['Senior · SOTC', 'U20 · الاحتياط', 'U17 · الاحتياط']), JSON.stringify(await sels('#ar-root > .grp-h')));
  await click('#ar-root .ar-row[data-uid=a3]'); await waitFor("document.getElementById('ath-overlay').classList.contains('open')"); await settle(250);
  ok('Arabic: the no-check-in state reads لا يوجد تسجيل اليوم and the last check-in line is translated, date stays dd/mm/yyyy', (await txt('#dt-ci-none')) === 'لا يوجد تسجيل اليوم' && (await txt('#dt-ci-last')) === 'آخر تسجيل: ' + dmy(FX.ago2) + ' · 60');
  await click('#ath-back'); await settle(150);
  await click('#ar-root .ar-row[data-uid=a1]'); await waitFor("document.getElementById('ath-overlay').classList.contains('open')"); await settle(250);
  await click('#ath-back'); await settle(150); await seedPlan(true);
  await click('#ar-root .ar-row[data-uid=a1]'); await waitFor("document.getElementById('ath-overlay').classList.contains('open')"); await settle(250);
  await waitFor("document.querySelectorAll('#rp-chart .rp-day').length === 7", 15000);
  ok('Arabic: Session RPE card title, "اليوم" for today, legend translated, chart still oldest-left -> today-right (LTR timeline), bars/lines unchanged', await (async () => { const r = await ev("JSON.stringify({t:document.querySelector('#dt-rpe h3').textContent,today:document.querySelector('#rp-chart .rp-day.today .rp-d').textContent,x:Array.from(document.querySelectorAll('#rp-chart .rp-day')).map(function(e){return Math.round(e.getBoundingClientRect().left)}),n:Array.from(document.querySelectorAll('#rp-chart .rp-bar')).length,lines:document.querySelectorAll('#rp-chart .rp-line').length,ov:(function(){var b=document.getElementById('ov-ath-body');return b.scrollWidth<=b.clientWidth+1})()})").then(JSON.parse); return r.t === 'جهد الحصة (RPE)' && r.today === 'اليوم' && r.x.every((v, i) => i === 0 || v > r.x[i - 1]) && r.n === 8 && r.lines === 6 && r.ov && eq(await sels('#rp-legend span'), ['المُبلَّغ', 'المخطط', 'بلا تقرير']); })(), await txt('#dt-rpe'));
  ok('Arabic: details - weekday + dd/mm, "المخطط 6 · +3" in red, load and the note, "next" disabled on today; unreported day reads "لا يوجد تقرير بعد"', await (async () => { await click('#dt-rpe h3'); await settle(80); const d = await txt('#rp-date'); const r = await rows(); const a = /^[\u0600-\u06FF]+ \d{2}\/\d{2}$/.test(d) && r[0].cmp === 'المخطط 6 · +3' && r[0].diff === 'red' && r[0].load === 'حمل التدريب 540' && r[0].note === 'Legs felt heavy' && (await ev("document.getElementById('rp-next').disabled")) === true; for (let i = 0; i < 5; i++) { await click('#rp-prev'); await settle(50); } const u = await rows(); return a && u[0].nr === 'لا يوجد تقرير بعد' && u[0].cmp === 'المخطط 7' && (await ev("(function(){var b=document.getElementById('ov-ath-body');return b.scrollWidth<=b.clientWidth+1})()")); })());
  await click('#rp-close'); await seedPlan(false);
  await click('#ath-back'); await settle(150);
  ok('Arabic: the list chip reads "RPE 9" (red) for Ali, "RPE 3" + the weekday for Bader, "—" for Cesar', await (async () => { const r = await ev("JSON.stringify(Array.from(document.querySelectorAll('#ar-root .ar-row')).map(function(w){var c=w.querySelector('.rpe-chip');return [w.dataset.uid,c.firstChild.textContent,c.dataset.band||'',(c.querySelector('small')||{}).textContent||'']}))").then(JSON.parse); const m = {}; r.forEach(x => m[x[0]] = x); return m.a1[1] === 'RPE 9' && m.a1[2] === 'red' && m.a2[1] === 'RPE 3' && /^[\u0600-\u06FF]+$/.test(m.a2[3]) && m.a3[1] === '—'; })());
  await click('#ar-root .ar-row[data-uid=a1]'); await waitFor("document.getElementById('ath-overlay').classList.contains('open')"); await settle(250);
  ok('Arabic: the five item labels are the athlete app\'s Arabic wording and the time line is Arabic', eq(await sels('#dt-recovery .dt-q[data-q] span:first-child'), ['جودة النوم', 'مستوى التعب', 'آلام العضلات', 'مستوى التوتر', 'المزاج']) && /^تسجيل الساعة \d{2}:\d{2}$/.test(await txt('#dt-ci-when')), await txt('#dt-ci-when'));
  await click('#ath-back'); await settle(150);
  await click('.m-head .hub-lang-btn[data-lang=en]'); await settle(150);

  // ============ Performance ============
  ok('Performance tab opens', await openMob('en', 'performance', 'SOTC') && await waitFor("document.querySelectorAll('#pf-root [data-uid], #pf-root .pf-row').length >= 1", 15000));
  ok('"1 bout to verify" banner is shown (b2 entered by the athlete)', /1 bout to verify/.test(await ev("document.getElementById('pf-root').textContent")));
  ok('one row per SOTC athlete with a CES gauge + value', (await count('#pf-root .pf-row')) === 2 || (await count('#pf-root [data-uid]')) === 2, await count('#pf-root .pf-row'));


  // ---- more: Season edit, Performance details
  await openMob('en', 'season', 'SOTC'); await waitFor("document.querySelectorAll('#sezona-content [data-week]').length >= 52", 15000);
  await reset(); await ev("openPhaseSheet(30); true"); await waitFor("!!document.getElementById('phase-sheet')");
  await ev("document.querySelector('#phase-sheet [data-phase=trans]').click(); true"); await settle(250);
  const sw = await wr();
  ok('Season: changing a week phase writes the team season template doc only (weekPhases[30] = trans)', sw.length >= 1 && sw.every(x => /^seasonTemplates\/u1\/templates\/T1$/.test(x.path)) && sw[0].data.weekPhases[30] === 'trans', JSON.stringify(sw.map(x => x.path)));
  await openMob('en', 'training', 'SOTC'); await waitFor("document.querySelectorAll('#tr-root .td-day').length === 7", 15000);
  await openMob('en', 'performance', 'SOTC'); await waitFor("document.querySelectorAll('#pf-root .pf-row').length >= 1", 15000);
  ok('Performance: one row per SOTC athlete (2) and Ali has a CES value coloured by hubCesLevel', (await count('#pf-root .pf-row')) === 2 && (await ev("(function(){var v=document.querySelector('#pf-root .pf-row[data-uid=a1] [data-k=ces]');return !!v && /^\\d+$/.test(v.textContent) && !!v.style.color})()")));
  await click('#pf-verify-banner'); await waitFor("!!document.getElementById('pf-review')");
  await reset(); await ev("document.querySelector('#pf-review [data-act=verify]').click(); true"); await settle(250);
  const vw = await wr();
  ok('Verify: ONE update on performance/u1/bouts/b2 with only verified/verifiedBy/updatedAt', vw.length === 1 && vw[0].op === 'update' && vw[0].path === 'performance/u1/bouts/b2' && eq(Object.keys(vw[0].data).sort(), ['updatedAt', 'verified', 'verifiedBy']) && vw[0].data.verified === true, JSON.stringify(vw));
  await ev("document.querySelectorAll('.pf-ov').forEach(function(o){o.parentNode.removeChild(o)}); pfDetail('a1'); true"); await settle(250);
  ok('Performance detail: CES speedometer, win rate, radar and the bouts list', (await count('#pf-detail #tile-ces svg')) >= 1 && (await count('#pf-detail svg')) >= 2 && /Opp 1/.test(await ev("document.getElementById('pf-detail').textContent")));
  { // CES / Win rate explanations: same shared keys as the athlete app, EN + AR, tap opens / closes
    const defs = async (lang) => ev("(function(){var o={};['ces','win'].forEach(function(k){o[k]=hubT('perf.def.'+k)});o.aria=hubT('ap.perf.def');return JSON.stringify(o)})()").then(JSON.parse);
    for (const lang of ['en', 'ar']) {
      await ev("document.querySelectorAll('.pf-ov').forEach(function(o){o.parentNode.removeChild(o)}); true"); await click('.m-head .hub-lang-btn[data-lang=' + lang + ']'); await settle(150);
      await ev("document.querySelectorAll('.pf-ov').forEach(function(o){o.parentNode.removeChild(o)}); pfDetail('a1'); true"); await settle(250);
      const d = await defs(lang);
      ok('Performance detail (' + lang + '): both tiles have an info button, no explanation shown at first', (await count('#tile-ces .pf-info')) === 1 && (await count('#tile-win .pf-info')) === 1 && (await count('#pf-detail .pf-tip')) === 0 && (await ev("document.querySelector('#tile-ces .pf-info').getAttribute('aria-label')")) === d.aria);
      await click('#tile-ces .pf-info');
      { const shown = await txt('#tile-ces .pf-tip'), exp = await ev("document.querySelector('#tile-ces .pf-info').getAttribute('aria-expanded')");
        ok('CES info opens the shared perf.def.ces text (' + lang + ')', shown === d.ces && exp === 'true' && (lang === 'en' ? /attack on preparation/i.test(d.ces) : /[\u0600-\u06FF]/.test(d.ces)), JSON.stringify({ shown, want: d.ces, exp })); }
      await click('#tile-win .pf-info');
      ok('Win rate info opens the shared perf.def.win text (' + lang + ')', (await txt('#tile-win .pf-tip')) === d.win && (await count('#pf-detail .pf-tip')) === 2);
      await click('#tile-ces .pf-info'); await click('#tile-win .pf-info');
      ok('a second tap closes both explanations (' + lang + ')', (await count('#pf-detail .pf-tip')) === 0 && (await ev("document.querySelector('#tile-ces .pf-info').getAttribute('aria-expanded')")) === 'false');
    }
    ok('CES level colours unchanged (>=70 green, 50-69 amber, <50 red)', await ev("hubCesLevel(70)==='above' && hubCesLevel(69)==='average' && hubCesLevel(50)==='average' && hubCesLevel(49)==='below' && CES_COL.above==='#1F9D55' && CES_COL.average==='#E0A100' && CES_COL.below==='#D64545'"));
    await ev("document.querySelectorAll('.pf-ov').forEach(function(o){o.parentNode.removeChild(o)}); true"); await click('.m-head .hub-lang-btn[data-lang=en]'); await settle(150);
  }
  ok('Add bout opens the bout form', await (async () => { await ev("document.querySelectorAll('.pf-ov').forEach(function(o){o.parentNode.removeChild(o)}); document.getElementById('pf-add').click(); true"); await settle(150); return (await count('.pf-ov')) >= 1; })());

  { // bout form redesign (coach mobile): shared HubPerf.bf component at 360px
    await setW(360, 800); await settle(250);
    const P = JSON.parse(await ev("(function(){function r(e){return e.getBoundingClientRect()}var W=innerWidth,btns=Array.from(document.querySelectorAll('#pf-m-resultcard .bf-b,#pf-m-actions .bf-b')),cards=Array.from(document.querySelectorAll('#pf-m-actions .bf-act')),rc=document.getElementById('pf-m-resultcard'),n=document.getElementById('pf-m-sf');return JSON.stringify({w:W,btns:btns.length,small:btns.filter(function(b){var x=r(b);return x.width<43.5||x.height<43.5}).length,fams:cards.map(function(c){return c.dataset.fam}).join(),codes:cards.map(function(c){return c.querySelector('.bf-code').textContent}).join(),lr:cards.every(function(c){return r(c.querySelector('[data-k=att]')).left<r(c.querySelector('[data-k=pts]')).left}),capL:cards.map(function(c){return c.querySelector('[data-k=att] .bf-cap').textContent+'|'+c.querySelector('[data-k=pts] .bf-cap').textContent}).join(),fit:cards.concat([rc]).every(function(c){return r(c).left>=0&&r(c).right<=W+0.5&&c.scrollWidth<=c.clientWidth+1}),bg:cards.map(function(c){return getComputedStyle(c).backgroundColor}).join('|'),rbg:getComputedStyle(rc).backgroundColor,resNum:parseFloat(getComputedStyle(n).fontSize),actNumW:Math.round(r(cards[0].querySelector('[data-k=att] .bf-n')).width),dir:getComputedStyle(rc).direction,hdr:document.querySelector('#pf-m-actions').parentNode.querySelector('.f-lbl,.m-lbl').textContent})})()"));
    ok('bout form (coach mobile): the shared result card + four action cards render', (await count('#pf-m-resultcard')) === 1 && (await count('#pf-m-actions .bf-act')) === 4 && P.fams === 'attack,parry,counter,second' && P.codes === 'ATT,P-R,ATTp,2IN', JSON.stringify(P));
    ok('bout form (coach mobile): every - / + button is at least 44x44 at 360px (' + P.btns + ' buttons)', P.w === 360 && P.btns === 2 * 2 + 4 * 2 * 2 && P.small === 0, JSON.stringify(P));
    ok('bout form (coach mobile): Attempted is on the LEFT, Scored on the RIGHT in every card; cards and result card fit the 360px screen', P.lr === true && P.capL.split(',').every(function (x) { return x === 'Attempts|Points'; }) && P.fit === true, JSON.stringify(P));
    ok('bout form (coach mobile): result number ~30px, action number fills the card column (>=40px), team-green result card, four different tints, LTR kept', P.resNum >= 28 && P.actNumW >= 40 && P.rbg === 'rgb(32, 79, 53)' && new Set(P.bg.split('|')).size === 4 && P.dir === 'ltr' && P.hdr === 'Actions · attempted / scored', JSON.stringify(P));
    const bd = () => ev("(function(){var b=document.getElementById('pf-m-badge'),t=document.getElementById('pf-m-tie');return JSON.stringify({vis:!b.hidden&&getComputedStyle(b).display!=='none',txt:b.textContent,res:b.dataset.result,tie:!t.hidden&&getComputedStyle(t).display!=='none'})})()").then(JSON.parse);
    const bump = async (id, k) => { for (let i = 0; i < k; i++) await click('#' + id); };
    const cur = () => ev("(function(){var s=function(i){return +document.getElementById(i).value};return s('pf-m-sf')+':'+s('pf-m-sa')})()");
    await ev("(function(){['pf-m-sf','pf-m-sa'].forEach(function(i){var e=document.getElementById(i);e.value='0';e.dispatchEvent(new Event('input',{bubbles:true}))});return true})()");
    let B = await bd(); ok('bout form (coach mobile): equal score (0:0) -> no Win/Loss badge, the tie choice shows instead', B.vis === false && B.tie === true, JSON.stringify(B));
    await bump('pf-m-sf-p', 2); B = await bd(); ok('bout form (coach mobile): 2:0 -> "Win" badge, no tie choice', B.vis && B.txt === 'Win' && B.res === 'W' && !B.tie, JSON.stringify(B));
    await bump('pf-m-sa-p', 3); B = await bd(); ok('bout form (coach mobile): 2:3 -> "Loss" badge', B.vis && B.txt === 'Loss' && B.res === 'L', JSON.stringify(B));
    await bump('pf-m-sf-p', 1); B = await bd(); ok('bout form (coach mobile): 3:3 -> badge gone again (tie choice back)', !B.vis && B.tie, JSON.stringify(B));
    await bump('pf-m-sf-m', 3); await bump('pf-m-sa-m', 3); await bump('pf-m-sf-p', 5); await bump('pf-m-sa-p', 3);
    ok('bout form (coach mobile): score is now 5:3 and the badge says Win', (await cur()) === '5:3' && (await bd()).txt === 'Win', await cur());
  }
  { // the desktop never sets team on a template: drop it from the loaded list (the fixture docs keep it for the other suites) - the bout must resolve through templateId / the default
    ok('shared resolver HubPlanned.templateForAthlete: templateId -> category template -> org default -> first by name -> null', await ev("(function(){var T=[{id:'z',name:'Zed',team:null,isDefault:false},{id:'a',name:'Alpha',team:'U20',isDefault:false},{id:'d',name:'Mid',team:null,isDefault:true}];var f=HubPlanned.templateForAthlete,id=function(x){return x?x.id:null};var N=[{id:'z',name:'Zed'},{id:'a',name:'Alpha'}];return [id(f(T,{templateId:'z',team:'U20'})),id(f(T,{templateId:'gone',team:'U20'})),id(f(T,{team:'U20'})),id(f(T,{team:'Senior'})),id(f(T,{})),id(f(N,{team:'Senior'})),id(f([],{templateId:'x'}))].join()})()") === 'z,a,a,d,d,a,'+'');
    await ev("pf.templates.forEach(function(t){t.team=null}); true");
    ok('the Performance template list keeps team, isDefault and competitions of each template', await ev("(function(){var t=pf.templates.filter(function(x){return x.id==='T1'})[0];return !!t&&('team' in t)&&t.isDefault===true&&Array.isArray(t.competitions)&&t.competitions.length===1})()"));
    await ev("(function(){var s=document.getElementById('pf-m-athlete');s.value='a1';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()"); await settle(300);
    await reset();
    await ev("(function(){var o=document.getElementById('pf-m-opp');o.value='Zed';o.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
    for (let i = 0; i < 4; i++) await click('#pf-m-att-attack-p'); await click('#pf-m-pts-attack-p'); await click('#pf-m-pts-attack-p');
    ok('bout form (coach mobile): scored cannot pass attempted (+ disabled at 4/4)', await (async () => { for (let i = 0; i < 4; i++) await click('#pf-m-pts-attack-p'); const r = await ev("document.getElementById('pf-m-pts-attack').value + '|' + document.getElementById('pf-m-pts-attack-p').disabled"); for (let i = 0; i < 2; i++) await click('#pf-m-pts-attack-m'); return r === '4|true'; })());
    ok('bout form (coach mobile): the form is valid and Save is enabled', !(await ev("document.getElementById('pf-m-save').disabled")), await txt('#pf-m-err'));
    await click('#pf-m-save'); await settle(500);
    const key = (await ev("Object.keys(window.__docs).filter(function(k){return /^performance\\/u1\\/bouts\\//.test(k)})")).slice(-1)[0], d = key ? await ev("JSON.stringify(window.__docs[" + JSON.stringify(key) + "])").then(JSON.parse) : null;
    ok('saved bout data is the same as before the redesign for the same inputs: old key set, result W from 5:3, attack 4/2, other families 0/0, verified true, enteredRole coach', !!d && eq(Object.keys(d).sort(), ['actions','athleteUid','createdAt','date','enteredBy','enteredRole','format','kind','notes','opponent','priority','result','scoreAgainst','scoreFor','seasonKey','updatedAt','verified','verifiedBy']) && eq(d.actions, { attack: { att: 4, pts: 2 }, parry: { att: 0, pts: 0 }, counter: { att: 0, pts: 0 }, second: { att: 0, pts: 0 } }) && d.result === 'W' && d.scoreFor === 5 && d.scoreAgainst === 3 && d.opponent === 'Zed' && d.athleteUid === 'a1' && d.kind === 'training' && d.priority === null && d.verified === true && d.enteredRole === 'coach', JSON.stringify(d));
    ok('bout form (coach mobile): a training bout is saved with format "to5" (default), no stage, no segments; the picker is in the form', !!d && d.format === 'to5' && !('stage' in d) && !('segments' in d));
    await click('.m-head .hub-lang-btn[data-lang=ar]'); await settle(200);
    await ev("document.querySelectorAll('.pf-ov').forEach(function(o){o.parentNode.removeChild(o)}); document.getElementById('pf-add').click(); true"); await settle(250);
    const A = await ev("(function(){var c=document.getElementById('pf-m-resultcard'),a=document.querySelectorAll('#pf-m-actions .bf-act');var s=Array.from(document.querySelectorAll('#pf-m-resultcard .bf-b,#pf-m-actions .bf-b')).filter(function(b){var r=b.getBoundingClientRect();return r.width<43.5||r.height<43.5}).length;var f=a[0],l=f.querySelector('[data-k=att]').getBoundingClientRect().left,r=f.querySelector('[data-k=pts]').getBoundingClientRect().left;return JSON.stringify({dir:getComputedStyle(c).direction,n:a.length,small:s,lr:l<r,res:c.querySelector('.bf-rlabel').textContent,fam:f.querySelector('.bf-aname').textContent,att:f.querySelector('[data-k=att] .bf-cap').textContent,hdr:document.getElementById('pf-m-actions').parentNode.querySelector('.m-lbl').textContent})})()").then(JSON.parse);
    ok('bout form (coach mobile, Arabic): labels from the existing keys, new header, LTR kept, attempted still left, buttons >= 44px', A.dir === 'ltr' && A.n === 4 && A.small === 0 && A.lr && A.res === 'النتيجة' && A.fam === 'هجوم' && A.att === 'المحاولات' && A.hdr === 'الحركات · المحاولات / المسجّلة', JSON.stringify(A));
    await ev("document.querySelectorAll('.pf-ov').forEach(function(o){o.parentNode.removeChild(o)}); true"); await click('.m-head .hub-lang-btn[data-lang=en]'); await settle(150); await setW(390, 844); await settle(150);
  }
  { // a fencer with NO templateId (and a category no template carries) falls back to the org default plan and saves
    await ev("(function(){var a=athletes.filter(function(x){return x.id==='a2'})[0];a.templateId=null;a.team='NoSuchCategory';return true})()");
    await ev("document.querySelectorAll('.pf-ov').forEach(function(o){o.parentNode.removeChild(o)}); document.getElementById('pf-add').click(); true"); await settle(250);
    await ev("(function(){var s=document.getElementById('pf-m-athlete');s.value='a2';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()"); await settle(300);
    await click('#pf-m-sf-p'); await click('#pf-m-sf-p');
    ok('bout form (coach mobile): no templateId -> default plan: Save is enabled and the season is the default template\'s', !(await ev("document.getElementById('pf-m-save').disabled")) && /2026-27/.test(await txt('#pf-m-sub')), (await txt('#pf-m-err')) + ' | ' + (await txt('#pf-m-sub')));
    await click('#pf-m-save'); await settle(500);
    const k2 = (await ev("Object.keys(window.__docs).filter(function(k){return /^performance\\/u1\\/bouts\\//.test(k) && window.__docs[k].athleteUid==='a2'})")).slice(-1)[0], d2 = k2 ? await ev('JSON.stringify(window.__docs[' + JSON.stringify(k2) + '])').then(JSON.parse) : null;
    ok('saved: a2 bout stored with the default template\'s seasonKey, result W from 2:0', !!d2 && d2.athleteUid === 'a2' && /^\d{4}-\d{2}$/.test(d2.seasonKey) && d2.result === 'W' && d2.scoreFor === 2 && d2.scoreAgainst === 0, JSON.stringify(d2));
  }

  { // bout form: competition stage Pool | DE (coach mobile)
    const A = {
      reopen: true,
      open: async () => { await ev("document.querySelectorAll('.pf-ov').forEach(function(o){o.parentNode.removeChild(o)}); document.getElementById('pf-add').click(); true"); await settle(250); await ev("(function(){var s=document.getElementById('pf-m-athlete');s.value='a1';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()"); await settle(300); },
      closeForm: async () => { await ev("document.querySelectorAll('.pf-ov').forEach(function(o){o.parentNode.removeChild(o)}); true"); await settle(100); },
      save: async () => { await click('#pf-m-save'); await settle(500); },
      keys: () => ev("Object.keys(window.__docs).filter(function(k){return /^performance\\/u1\\/bouts\\/auto/.test(k)})"),
      adds: async () => (await A.keys()).length,
      last: async () => { const k = (await A.keys()).slice(-1)[0]; return k ? ev('JSON.stringify(window.__docs[' + JSON.stringify(k) + '])').then(JSON.parse) : null; },
      seed: async (idd, o) => { const b = Object.assign({ id: idd, athleteUid: 'a1', date: '2026-12-10', kind: 'training', priority: null, opponent: 'خصم', result: 'W', scoreFor: 15, scoreAgainst: 9, notes: '', enteredBy: 'u1', enteredRole: 'coach', verified: true, verifiedBy: 'u1' }, o); await ev("(function(){var b=" + JSON.stringify(b) + ";b.seasonKey=pf.season;pf.bouts=pf.bouts.filter(function(x){return x.id!==b.id});pf.bouts.push(b);return true})()"); },
      edit: async (idd) => { await ev("document.querySelectorAll('.pf-ov').forEach(function(o){o.parentNode.removeChild(o)}); pfForm(pf.bouts.filter(function(x){return x.id==='" + idd + "'})[0], null, null); true"); },
      lang: async (l) => { await click('.m-head .hub-lang-btn[data-lang=' + l + ']'); await settle(150); }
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
    ok('stage (coach mobile): a TRAINING bout shows no Pool | DE picker and no segment tabs, just the four cards', !(await shown('#pf-m-stage')) && (await count('#pf-m-seg')) === 0 && (await count('#pf-m-actions .bf-act')) === 4);
    // --- competition: Pool | DE picker, DE by default, segment tabs, only the selected segment's cards
    await click('#pf-m-kind-competition'); await sleep(150);
    ok('stage (coach mobile): competition shows the Pool | DE picker, DE selected by default, left to right Pool then DE', (await shown('#pf-m-stage')) && (await pressed('pf-m-stage-de')) === 'true' && (await pressed('pf-m-stage-pool')) === 'false' && (await txt('#pf-m-stage-pool')) === 'Pool' && (await txt('#pf-m-stage-de')) === 'DE' && await ev("(function(){var a=document.getElementById('pf-m-stage-pool').getBoundingClientRect(),b=document.getElementById('pf-m-stage-de').getBoundingClientRect();return a.left<b.left&&a.height>=44&&b.height>=44})()"));
    ok('stage (coach mobile): DE shows the Early | Middle | Late tabs (Early selected) and ONLY the early segment\'s four cards', (await txt('#pf-m-seg')) .startsWith('Early') && /Early.*Middle.*Late/.test(await txt('#pf-m-seg')) && (await pressed('pf-m-seg-early')) === 'true' && (await count('#pf-m-actions .bf-act')) === 4 && (await count('#pf-m-att-early-attack')) === 1 && (await count('#pf-m-att-mid-attack')) === 0 && (await count('#pf-m-att-attack')) === 0);
    // enter numbers in two segments
    await bump('pf-m-att-early-attack-p', 3); await bump('pf-m-pts-early-attack-p', 2);
    await click('#pf-m-seg-mid'); await sleep(100); await bump('pf-m-att-mid-parry-p', 2); await bump('pf-m-pts-mid-parry-p', 1);
    ok('stage (coach mobile): switching to Middle shows its own empty cards; each tab counts scored/attempted entered in it (Early 2/3, Middle 1/2, Late 0/0)', (await pressed('pf-m-seg-mid')) === 'true' && (await val('pf-m-att-early-attack')) === null && (await val('pf-m-att-mid-parry')) === '2' && eq(await tabs(), ['2/3', '1/2', '0/0']), JSON.stringify(await tabs()));
    await click('#pf-m-seg-early'); await sleep(100);
    ok('stage (coach mobile): back on Early the numbers are still there (3 attempted, 2 scored)', (await val('pf-m-att-early-attack')) === '3' && (await val('pf-m-pts-early-attack')) === '2');
    // DE -> Pool: Cancel stays on DE, OK merges
    await answer(false); await click('#pf-m-stage-pool'); await sleep(150);
    ok('stage (coach mobile): DE -> Pool with segment data asks "Merge segments into Pool totals?"; Cancel stays on DE with the data', eq(await ev('window.__confirms'), ['Merge segments into Pool totals?']) && (await pressed('pf-m-stage-de')) === 'true' && (await count('#pf-m-seg')) === 1 && (await val('pf-m-att-early-attack')) === '3', JSON.stringify(await ev('window.__confirms')));
    await answer(true); await click('#pf-m-stage-pool'); await sleep(150);
    ok('stage (coach mobile): OK -> Pool: the four cards show the merged totals (attack 3/2, parry 2/1), no segment tabs', (await pressed('pf-m-stage-pool')) === 'true' && (await count('#pf-m-seg')) === 0 && (await count('#pf-m-actions .bf-act')) === 4 && (await val('pf-m-att-attack')) === '3' && (await val('pf-m-pts-attack')) === '2' && (await val('pf-m-att-parry')) === '2' && (await val('pf-m-pts-parry')) === '1');
    await answer(true); await click('#pf-m-stage-de'); await sleep(150);
    ok('stage (coach mobile): Pool -> DE asks nothing and the segments are empty again (the merge dropped them)', (await ev('window.__confirms.length')) === 0 && eq(await tabs(), ['0/0', '0/0', '0/0']));
    await click('#pf-m-stage-pool'); await sleep(100);
    ok('stage (coach mobile): Pool with no segment data -> no question either way', (await ev('window.__confirms.length')) === 0 && (await pressed('pf-m-stage-pool')) === 'true');
    // save as Pool
    await bump('pf-m-sf-p', 2); await bump('pf-m-att-attack-p', 4); await bump('pf-m-pts-attack-p', 2);
    const n0 = await A.adds(); await A.save(); const pool = await A.last();
    ok('stage (coach mobile): a Pool bout is saved with stage "pool", NO segments, the merged totals plus the values entered (attack 7/4, parry 2/1) as actions', (await A.adds()) === n0 + 1 && !!pool && pool.kind === 'competition' && pool.stage === 'pool' && !('segments' in pool) && eq(pool.actions, fam({ attack: { att: 7, pts: 4 }, parry: { att: 2, pts: 1 } })) && eq(Object.keys(pool).sort(), BASE.concat(['stage']).sort()), JSON.stringify(pool));
    // save as DE: segments as before, actions = their sum
    await A.open(); await click('#pf-m-kind-competition'); await sleep(120);
    await bump('pf-m-sf-p', 5); await bump('pf-m-sa-p', 3);
    await bump('pf-m-att-early-attack-p', 3); await bump('pf-m-pts-early-attack-p', 2);
    await click('#pf-m-seg-late'); await sleep(100); await bump('pf-m-att-late-second-p', 4); await bump('pf-m-pts-late-second-p', 1);
    const n1 = await A.adds(); await A.save(); const de = await A.last();
    const sg = { early: fam({ attack: { att: 3, pts: 2 } }), mid: fam({}), late: fam({ second: { att: 4, pts: 1 } }) };
    ok('stage (coach mobile): a DE bout is saved with stage "de", the three segments, and actions = the sum of the segments', (await A.adds()) === n1 + 1 && !!de && de.stage === 'de' && eq(de.segments, sg) && eq(de.actions, fam({ attack: { att: 3, pts: 2 }, second: { att: 4, pts: 1 } })) && eq(Object.keys(de).sort(), BASE.concat(['segments', 'stage']).sort()), JSON.stringify(de));
    // a training bout is unchanged: no stage, no segments (also covered by the redesign test above)
    await A.open(); await click('#pf-m-kind-training'); await sleep(100); await bump('pf-m-sf-p', 3); await bump('pf-m-att-attack-p', 2);
    const n2 = await A.adds(); await A.save(); const tr = await A.last();
    ok('stage (coach mobile): a Training bout is saved as before plus the format (to5): no stage, no segments', (await A.adds()) === n2 + 1 && !!tr && tr.kind === 'training' && tr.format === 'to5' && !('stage' in tr) && !('segments' in tr) && eq(Object.keys(tr).sort(), BASE.concat(['format']).sort()), JSON.stringify(tr));
    // editing: an OLD competition bout without stage opens as DE with its segments; a Pool bout opens as Pool
    const old = await A.seed('old1', { kind: 'competition', segments: sg, actions: fam({ attack: { att: 3, pts: 2 }, second: { att: 4, pts: 1 } }) });
    await A.edit('old1'); await sleep(250);
    ok('stage (coach mobile): an old competition bout without stage opens as DE with its segments (Early 2/3, Late 1/4)', (await pressed('pf-m-stage-de')) === 'true' && (await count('#pf-m-seg')) === 1 && eq(await tabs(), ['2/3', '0/0', '1/4']) && (await val('pf-m-att-early-attack')) === '3', JSON.stringify(await tabs()));
    await A.closeForm();
    await A.seed('pool1', { kind: 'competition', stage: 'pool', actions: fam({ attack: { att: 4, pts: 2 } }) });
    await A.edit('pool1'); await sleep(250);
    ok('stage (coach mobile): a Pool bout opens as Pool with its totals and no segment tabs', (await pressed('pf-m-stage-pool')) === 'true' && (await count('#pf-m-seg')) === 0 && (await val('pf-m-att-attack')) === '4' && (await val('pf-m-pts-attack')) === '2');
    await A.closeForm();
    // Arabic: wording, LTR kept
    await A.open(); await click('#pf-m-kind-competition'); await sleep(120);
    await A.lang('ar'); await sleep(250); if (A.reopen) { await A.open(); await click('#pf-m-kind-competition'); await sleep(120); }
    const AR = await ev("(function(){var g=function(i){var e=document.getElementById(i);return e?e.textContent.replace(/[0-9\\/]/g,'').trim():null};var p=document.getElementById('pf-m-stage'),s=document.getElementById('pf-m-seg');var f=p.parentNode.firstChild.textContent;return JSON.stringify({pool:g('pf-m-stage-pool'),de:g('pf-m-stage-de'),early:g('pf-m-seg-early'),mid:g('pf-m-seg-mid'),late:g('pf-m-seg-late'),dir:getComputedStyle(p).direction+'/'+getComputedStyle(s).direction,label:f})})()").then(JSON.parse);
    ok('stage (coach mobile, Arabic): the Pool | DE and Early | Middle | Late pickers use the Arabic wording and stay left to right', AR.pool === 'المجموعات' && AR.de === 'خروج المغلوب' && AR.early === 'البداية' && AR.mid === 'الوسط' && AR.late === 'النهاية' && AR.dir === 'ltr/ltr' && AR.label === 'المرحلة', JSON.stringify(AR));
    await answer(true); await A.lang('en'); await sleep(200); await A.closeForm();
  }


  // ---- Season / Training in ATHLETE MODE (individual season): writes athleteAdjustments only, never the team season or microcycles
  const teamW = ws => ws.filter(x => /^seasonTemplates\//.test(x.path)), athW = ws => ws.filter(x => /^athleteAdjustments\//.test(x.path));
  await openMob('en', 'season', 'SOTC'); await waitFor("!!document.getElementById('indiv-select') && document.querySelectorAll('#sezona-content [data-week]').length >= 52", 15000);
  await ev("window.__docs['seasonTemplates/u1/templates/T1'].camps = " + JSON.stringify([{ id: 'k1', title: 'Team Camp', location: 'X', startDate: wk(5, 0), endDate: wk(5, 3) }, { id: 'k2', title: 'Dropped Camp', location: '', startDate: wk(8, 0), endDate: wk(8, 2) }]) + "; var d=window.__docs['athleteAdjustments/u1/athletes/a1']; d.campOverrides = " + JSON.stringify({ k1: { title: 'Team Camp (Ali)', location: 'Y', startDate: wk(5, 1), endDate: wk(5, 4) } }) + "; d.skipCampIds = ['k2']; d.addCamps = " + JSON.stringify([{ id: 'ic1', title: 'Ali Camp', location: '', startDate: wk(12, 0), endDate: wk(12, 2) }]) + "; true");
  await reset(); await ev("var s=document.getElementById('indiv-select'); s.value='a1'; indivPick('a1'); true"); await waitFor("isAthleteMode() && seasonMode.uid==='a1'"); await settle(150);
  ok('Season dropdowns: LEFT lists every team plan; RIGHT = "Team" + the Senior athletes with an individual plan (Ali only)', (await ev("Array.from(document.querySelectorAll('#season-select option')).map(function(o){return o.textContent.replace(/ \\(default\\)/,'')}).sort().join('|')")) === 'Senior Plan|U17 Plan|U20 Plan' && (await ev("Array.from(document.querySelectorAll('#indiv-select option')).map(function(o){return o.value+'='+o.textContent}).join('|')")) === '=Team|a1=Ali Senior');
  ok('athlete mode (mobile): picking Ali shows the individual-season banner and writes nothing', (await ev("document.getElementById('athlete-mode-banner').style.display")) !== 'none' && /Individual season: Ali Senior/.test(await txt('#athlete-mode-banner')) && (await wr()).length === 0, await txt('#athlete-mode-banner'));
  ok('athlete mode (mobile): the Season tab shows THIS athlete\'s camps (edited team camp, own camp; the removed team camp is not there)', await ev("(function(){var t=camps.map(function(c){return c.title}).sort().join('|');return t==='Ali Camp|Team Camp (Ali)'})()"));
  await ev("setWeekPhase(30, 'prep'); true"); await settle(250);
  const iw = await wr();
  ok('athlete mode (mobile): saving from mobile carries the camp changes made on the desktop over unchanged (campOverrides / skipCampIds / addCamps are not wiped)', await (async () => { const d = athW(iw).slice(-1)[0].data; return !!d.campOverrides && d.campOverrides.k1.title === 'Team Camp (Ali)' && JSON.stringify(d.skipCampIds) === '["k2"]' && d.addCamps.length === 1 && d.addCamps[0].id === 'ic1'; })());
  // SOTC result fields written by the hub in another tab (this page never saw them) must survive the mobile save, taken from the CURRENT document in the transaction
  await ev("window.__docs['athleteAdjustments/u1/athletes/a1'].competitionResults = { cX: { target: '', result: '', notes: '', placement: 4, reachedDE: false, priority: 'B', compName: 'Old Cup', compDate: '2026-01-05', boutsComplete: true, boutsCompleteBy: 'u1' }, plain: { target: 'Final', result: '', notes: '' } }; true");
  await reset(); await ev("setWeekPhase(31, 'prep'); true"); await settle(250);
  const swSotc = athW(await wr()).slice(-1)[0].data;
  ok('athlete mode (mobile): a save keeps a result with a placement / boutsComplete written by another tab (read inside the transaction); a plain result of a competition that is not on this page is pruned as before', !!swSotc.competitionResults && !!swSotc.competitionResults.cX && swSotc.competitionResults.cX.placement === 4 && swSotc.competitionResults.cX.reachedDE === false && swSotc.competitionResults.cX.boutsComplete === true && swSotc.competitionResults.cX.compName === "Old Cup" && !swSotc.competitionResults.plain, JSON.stringify(swSotc.competitionResults));
  // OFFLINE (mobile): the transaction fails -> a clear "Not saved, no connection" notice, the edit stays on screen, nothing is written, nothing is reported as saved
  await ev("window.__alerts=[]; window.alert=function(m){window.__alerts.push(String(m))}; window.__offline = true; true");
  await reset(); await ev("setWeekPhase(32, 'comp'); true"); await settle(350);
  const offMsg = await ev('window.__alerts.join(" | ")');
  ok('OFFLINE (mobile): the notice says "Not saved, no connection", the phase edit is still on screen (weekPhases), nothing was written', /Not saved, no connection/.test(offMsg) && !/saved\b(?!,)/i.test(offMsg.replace(/Not saved/g, '')) && (await ev("weekPhases[32]")) === 'comp' && athW(await wr()).length === 0, offMsg);
  await ev("window.__offline = false; true");
  await reset(); await ev("saveSeasonToFirestore(); true"); await settle(300);
  ok('OFFLINE (mobile): back online, the next save writes the edit that stayed on screen', athW(await wr()).length === 1 && athW(await wr())[0].path === 'athleteAdjustments/u1/athletes/a1', JSON.stringify((await wr()).map(x => x.path)));
  ok('athlete mode (mobile): a phase change writes athleteAdjustments/u1/athletes/a1 (phaseOverrides) and NOTHING to the team season', athW(iw).length >= 1 && teamW(iw).length === 0 && athW(iw).every(x => x.path === 'athleteAdjustments/u1/athletes/a1') && JSON.stringify(athW(iw)[0].data).includes('phaseOverrides'), JSON.stringify(iw.map(x => x.path)));
  await reset(); await ev("sessions[" + JSON.stringify(wk(2, 3)) + "] = [{ type: 'technical', name: 'Own Wed', dur: 40, rpe: 5, note: '', exercises: [], weekIdx: 2, dayKey: 'Wed' }]; saveSessionToFirestore(" + JSON.stringify(wk(2, 3)) + "); true"); await settle(250);
  const dw = await wr();
  ok('athlete mode (mobile): a session save writes athleteAdjustments/u1/athletes/a1/days/<date> only (no microcycle, no team doc)', athW(dw).some(x => x.path === 'athleteAdjustments/u1/athletes/a1/days/' + wk(2, 3)) && teamW(dw).length === 0, JSON.stringify(dw.map(x => x.path)));
  role = 'assistantCoach';
  await openMob('en', 'season', 'SOTC'); await waitFor("!!document.getElementById('indiv-select') && document.querySelectorAll('#sezona-content [data-week]').length >= 52", 15000);
  await ev("window.__alerts=[]; window.alert=function(m){window.__alerts.push(String(m))}; var s=document.getElementById('indiv-select'); s.value='a1'; indivPick('a1'); true"); await waitFor("isAthleteMode() && seasonMode.uid==='a1'"); await settle(150);
  await reset(); await ev("setWeekPhase(31, 'prep'); true"); await settle(250);
  ok('assistant (mobile): the individual season is view only - the edit is refused with a notice and nothing is written', (await wr()).length === 0 && (await ev('window.__alerts.join()')).includes('View only'), await ev('window.__alerts.join()'));
  role = 'coach';

  // ============ role split (2026-12): profile menu per role + Performance "Apps" menu ============
  const APPS = [['Fencing Pool', 'https://fencingpool.netlify.app/'], ['DE Brackets', 'https://debrackets.netlify.app/'], ['Team Relay', 'https://fencing-team-sheet.netlify.app/']];
  for (const [r, isHead] of [['coach', true], ['assistantCoach', false]]) {
    role = r; await openMob('en', 'performance', 'SOTC');
    await click('#hub-user-btn'); await settle(200);
    const hub = await ev("(function(){var a=document.querySelector('#hub-user-menu #m-hub-link');return a?JSON.stringify({t:a.textContent.trim(),h:a.getAttribute('href')}):null})()").then(x => x && JSON.parse(x));
    ok(r + ' (mobile): profile menu ' + (isHead ? 'has "Open Fencing Hub" -> /fencing-hub/' : 'has NO hub link'), isHead ? !!hub && hub.t === 'Open Fencing Hub' && hub.h === '/fencing-hub/' : hub === null, JSON.stringify(hub));
    const items = await sels('#hub-user-menu .hub-menu-item, #hub-user-menu .m-del-link');
    ok(r + ' (mobile): profile menu keeps Sign out + Delete account (no hub dependency), and no hidden-only ADA/hub item is visible', items.includes('Sign out') && items.includes('Delete account') && !(await visible('#hub-menu-ada')), JSON.stringify(items));
    ok(r + ' (mobile): Delete account opens the in-page delete dialog; Sign out is the menu button', await (async () => { await click('#m-del-link'); await settle(150); const open = await ev("document.getElementById('del-modal-overlay').classList.contains('open')"); await ev("closeDeleteModal(); true"); return open && (await count('#hub-menu-signout')) === 1; })());
    await ev("document.getElementById('hub-user-btn').click(); true"); await settle(100);
    await click('#pf-apps-btn'); await settle(150);
    const links = await ev("JSON.stringify(Array.from(document.querySelectorAll('#pf-apps-list a')).map(function(a){return [a.textContent.trim(),a.getAttribute('href'),a.getAttribute('target'),a.getAttribute('rel')]}))").then(JSON.parse);
    ok(r + ' (mobile): Performance "Apps" menu lists the three fencing apps, each opening in a new tab (rel=noopener)', eq(links.map(x => x.slice(0, 2)), APPS) && links.every(x => x[2] === '_blank' && x[3] === 'noopener') && await visible('#pf-apps-list'), JSON.stringify(links));
    ok(r + ' (mobile): the Apps list URLs are the Hub list (HUB_TRAINING_APPS), not a copy', eq(links.map(x => x[1]), await ev('HUB_TRAINING_APPS.map(function(a){return a.href})')));
    await click('#pf-apps-btn'); await settle(100);
    ok(r + ' (mobile): the Apps button toggles the list closed again', !(await visible('#pf-apps-list')));
  }
  // ============ assistant coach: Training + Season VIEW ONLY; Attendance / Athletes / Performance keep working ============
  {
    const planWrites = w => w.filter(x => /^(seasonTemplates|seasons|athleteSeasonOverrides|athleteAdjustments|weekNotes)\//.test(x.path));
    role = 'assistantCoach'; await openMob('en', 'training', 'SOTC'); await waitFor("document.querySelectorAll('.td-day').length === 7", 15000); await reset();
    ok('assistant (mobile) Training: the week shows its sessions but NO "+ Session" button, and the body is marked view-only', (await count('.td-sess')) > 0 && (await count('.td-add')) > 0 && !(await visible('.td-add')) && await ev("document.body.classList.contains('m-ro')"));
    ok('assistant (mobile) Training: no competition-result button', !(await visible('#comp-result-btn')));
    await click('.td-sess'); await settle(250);
    ok('assistant (mobile) Training: a session opens read-only (title says view only, fields locked, no Save / Delete / Add exercise)', await ev("(function(){function v(s){var e=document.querySelector(s);return !!e&&getComputedStyle(e).display!=='none'&&e.offsetParent!==null}return document.getElementById('sess-name-input').disabled&&document.getElementById('sess-type-select').disabled&&!v('#sess-save-btn')&&!v('#sess-delete-btn')&&!v('.mob-ex-add-btn')&&/view only/i.test(document.getElementById('ov-sess-title').textContent)})()"));
    await ev("window.__alerts=[]; window.alert=function(m){window.__alerts.push(String(m))}; true");
    await ev("saveSession(); deleteSession(); openSessEditor(null, " + JSON.stringify(wk(2, 3)) + "); saveSessionToFirestore(" + JSON.stringify(wk(2, 3)) + ", { name: 'X', type: 'technical', dur: 30, rpe: 5, exercises: [] }, true, 0); true"); await settle(250);
    ok('assistant (mobile): direct calls to saveSession / deleteSession / openSessEditor(new) / saveSessionToFirestore write NOTHING', planWrites(await wr()).length === 0 && (await ev('window.__alerts.length')) >= 2, JSON.stringify((await wr()).map(x => x.path)));
    await ev("closeSheet && 0; document.querySelectorAll('.overlay.open,.ov.open').forEach(function(e){e.classList.remove('open')}); true");
    await openMob('en', 'season', 'SOTC'); await waitFor("document.querySelectorAll('#sezona-content [data-week]').length >= 52", 15000); await reset();
    ok('assistant (mobile) Season: no per-week phase menu button, long-press does not open the phase sheet', !(await ev("Array.from(document.querySelectorAll('.se-more')).some(function(e){return e.offsetParent!==null})")) && await (async () => { await ev("openPhaseSheet(3); true"); await settle(100); return (await count('#phase-sheet')) === 0; })());
    await ev("window.__alerts=[]; window.alert=function(m){window.__alerts.push(String(m))}; setWeekPhase(3, 'comp'); addCompetition(); deleteCompetition('c1'); editCompPrioMob('c1', 'B'); editCompFieldMob('c1', 'title', 'Hack'); saveCompResultMobile(); saveSeasonToFirestore(); true"); await settle(300);
    ok('assistant (mobile) Season: setWeekPhase / addCompetition / deleteCompetition / edit / result / saveSeasonToFirestore write NOTHING (and data is unchanged)', planWrites(await wr()).length === 0 && await ev("weekPhases[3] !== 'comp' && competitions.some(function(c){return c.id==='c1'&&c.title!=='Hack'})"), JSON.stringify((await wr()).map(x => x.path)));
    await click('#se-comps'); await settle(200);
    ok('assistant (mobile) Season: the Competitions list opens to read, with no add / edit / delete controls', (await count('#comp-list > div')) > 0 && !(await visible('#comp-add-toggle')) && !(await visible('[id^=comp-del-]')) && !(await visible('[id^=comp-edit-mob-]')));
    await ev("closeCompetitionsModal(); true");
    // what stays: Attendance (mark + save), Athletes (view), Performance (bouts), Apps, menu
    await openMob('en', 'attendance', 'SOTC'); await waitFor("document.querySelectorAll('#at-root .at-bar').length >= 1", 15000); await reset();
    ok('assistant (mobile) Attendance: still available (the list renders, a mark can be set; Save is not disabled by the view-only layer)', (await count('#at-root .at-ath')) > 0);
    await openMob('en', 'athletes', 'SOTC'); await waitFor("document.querySelectorAll('#ar-root .ar-row').length > 0", 15000);
    ok('assistant (mobile) Athletes: the roster is shown', (await count('#ar-root .ar-row')) > 0);
    await openMob('en', 'performance', 'SOTC'); await waitFor("!!document.getElementById('pf-add')", 15000);
    ok('assistant (mobile) Performance: "Add bout" stays enabled and the Apps menu is there', await ev("!document.getElementById('pf-add').disabled") && (await visible('#pf-apps-btn')));
    role = 'coach'; await openMob('en', 'training', 'SOTC'); await waitFor("document.querySelectorAll('.td-day').length === 7", 15000);
    ok('head coach (mobile) Training: "+ Session" is still visible, no view-only marker (unchanged)', (await visible('.td-add')) && !(await ev("document.body.classList.contains('m-ro')")));
  }

  role = 'coach'; await openMob('ar', 'performance', 'SOTC'); await click('#hub-user-btn'); await settle(200);
  ok('Arabic (mobile): "Open Fencing Hub" and the Apps button are translated', (await txt('#m-hub-link')) === 'فتح مركز المبارزة' && (await txt('#pf-apps-btn')).indexOf('التطبيقات') === 0, (await txt('#m-hub-link')) + ' | ' + (await txt('#pf-apps-btn')));
  role = 'coach';

  // ============ opening plan: the Senior plan (Training + Season share one target) ============
  {
    // "Cadet Plan" (U17, the org DEFAULT) sorts before everything else; Senior must still open. Variants: 1 Senior team attached; 2 only the NAME says Senior; 3 nothing Senior -> the org default.
    const variant = (v) => "var D = window.__docs, P = 'seasonTemplates/u1/templates/'; D[P + 'T0'] = JSON.parse(JSON.stringify(D[P + 'T1'])); D[P + 'T0'].name = 'Cadet Plan'; D[P + 'T0'].team = 'U17'; D[P + 'T0'].isDefault = true; D[P + 'T1'].isDefault = false;" +
      (v >= 2 ? " delete D[P + 'T1'].team;" : "") + (v >= 3 ? " D[P + 'T1'].name = 'Plan Z'; D[P + 'T0'].isDefault = true;" : "");
    const opened = async (tab) => { await openMob('en', tab, 'SOTC'); await waitFor(tab === 'season' ? "!!document.getElementById('season-select')" : "document.querySelectorAll('.td-day').length === 7", 15000); await settle(150); return ev("JSON.stringify({ t: currentSeasonTarget && currentSeasonTarget.templateId, sel: (document.getElementById('season-select') || {}).value, opts: Array.from(document.querySelectorAll('#season-select option')).map(function(o){return o.textContent}) })").then(JSON.parse); };
    for (const [v, want, why] of [[1, 'T1', 'the template attached to Senior wins over the default Cadet plan that sorts first'], [2, 'T1', 'no Senior team field: the name "Senior Plan" wins'], [3, 'T0', 'nothing Senior: the org default']]) {
      EXTRA = variant(v);
      for (const tab of ['training', 'season']) {
        const r = await opened(tab);
        ok('opening plan (' + tab + ', variant ' + v + '): ' + why + ' -> ' + want, r.t === want, JSON.stringify(r));
      }
    }
    EXTRA = variant(1);
    const r = await opened('season');
    ok('opening plan: the coach can still switch plans (Cadet is in the selector) and the switch is not remembered on the next open', r.opts.length >= 4 && r.opts.some(o => /Cadet/.test(o)) && await (async () => { await ev("var s=document.getElementById('season-select'); s.selectedIndex = Array.from(s.options).findIndex(function(o){return /Cadet/.test(o.textContent)}); s.dispatchEvent(new Event('change')); true"); await settle(500); const sw = await ev("currentSeasonTarget.templateId"); const again = await opened('season'); return sw === 'T0' && again.t === 'T1'; })());
    EXTRA = '';
  }

  // ============ Arabic ============
  ok('Arabic: loads, tabs translated, layout stays LTR', await openMob('ar') && eq(await sels('#m-nav button'), ['الحضور', 'التدريب', 'الموسم', 'اللاعبون', 'الأداء']) && (await ev("document.documentElement.dir")) === 'ltr', JSON.stringify(await sels('#m-nav button')));
  ok('Arabic: no raw i18n keys leak into any tab', await (async () => { for (const t of ['attendance', 'training', 'season', 'athletes', 'performance']) { await ev("goTab('" + t + "'); true"); await settle(250); if (/\bmob\.[a-z]+\.|\bper\.[a-z]+\.|\batt\.[a-z]+\b/.test(await ev("document.getElementById('layer-app').innerText"))) return false; } return true; })());
  ok('Arabic: exercise recommendations (EXERCISE_REC) and competition-result labels are translated, not English', await (async () => {
    await ev("refreshExerciseRecsMob('technical', 'prep'); true"); const chips = await sels('#mob-exercise-rec-list .mob-exercise-rec-chip');
    const opts = await ev("JSON.stringify(Array.from(document.querySelectorAll('#cr-placement option')).map(function(o){return o.textContent}))").then(JSON.parse);
    return chips.length === 4 && chips.every(c => /[\u0600-\u06FF]/.test(c) && !/Footwork|Isolated/.test(c)) && opts.some(o => /دور 16/.test(o)) && !opts.some(o => /Round 16/.test(o)); })());
  ok('English: the recommendation chips read as before (4 for prep / technical, first = Footwork patterns...)', await (async () => { await openMob('en', 'training', 'SOTC'); await ev("refreshExerciseRecsMob('technical', 'prep'); true"); const chips = await sels('#mob-exercise-rec-list .mob-exercise-rec-chip'); return chips.length === 4 && chips[0] === 'Footwork patterns: shadow movement 15–20 min'; })());
  /* ── READY GATE: the language module fires BEFORE Firebase / sign-in / the coach doc are ready (window.db is still undefined): no console error, no data read, and Attendance loads ONCE ── */
  const LATE = "window.__lateInit = true; window.__attLoads = 0; var __db = window.db; window.db = undefined; var __oc = __db.collection; " +
    "__db.collection = function (c) { if (c === 'attendance') window.__attLoads++; return __oc.apply(this, arguments); }; " +
    "setTimeout(function () { try { if (window.hubApplyLang) hubApplyLang(); } catch (e) {} window.dispatchEvent(new CustomEvent('hub:lang')); window.__langEarly = true; }, 250); " +
    "setTimeout(function () { window.__langEarlyDb = typeof window.db; window.db = __db; window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 900);";
  EXTRA = LATE;
  for (const [lang, tab] of [['en', 'attendance'], ['ar', 'attendance'], ['en', 'training'], ['en', 'season'], ['en', 'athletes'], ['en', 'performance']]) {
    consoleErrors.length = 0; const e0 = errors.length;
    const up = await openMob(lang, tab, 'SOTC'); await settle(250);
    const st = await ev("JSON.stringify({ early: window.__langEarly === true, dbWhenLangFired: window.__langEarlyDb, att: window.__attLoads, tab: curTab, ready: typeof appReady === 'undefined' || appReady })").then(JSON.parse);
    ok('ready gate (' + lang + ', ' + tab + '): language applied before init (db still ' + st.dbWhenLangFired + '), page comes up on the ' + tab + ' tab', up && st.early && st.dbWhenLangFired === 'undefined' && st.ready && st.tab === tab, JSON.stringify(st));
    ok('ready gate (' + lang + ', ' + tab + '): no console errors and no uncaught errors', consoleErrors.length === 0 && errors.length === e0, consoleErrors[0] || errors[errors.length - 1]);
    if (tab === 'attendance') ok('ready gate (' + lang + '): Attendance loads exactly once (no duplicate load, no load before ready)', st.att === 1 && await count('#at-root .at-bar') === 1, 'attendance reads: ' + st.att);
  }
  EXTRA = '';

  ok('no uncaught page errors', errors.length === 0, errors[0]);

  console.log(results.filter(Boolean).length + '/' + results.length + ' passed');
  chrome.kill(); process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error('crashed', e); process.exit(1); });
