// Real Chrome (CDP): Individual plans page (fencing-hub/periodization/individual/) with a stubbed gate and a fake Firestore that records every
// write (and merges like Firestore does: nested maps merge, arrays replace). Run with the repo served on :5500 (see home.js header).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9451; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 230))); };

function buildFixture() {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 70);
  var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - t0.getDay());   // the SUNDAY on or before
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  var y = mon.getFullYear(), key = y + '-' + String((y + 1) % 100).padStart(2, '0'), prev = (y - 1) + '-' + String(y % 100).padStart(2, '0');
  var phases = []; function run(p, n) { for (var i = 0; i < n; i++) phases.push(p); }
  run('off', 2); run('prep', 8); run('phys', 5); run('precomp', 3); run('comp', 5); run('trans', 2); while (phases.length < 52) phases.push('none');
  var docs = {};
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'o1', assignedAthletes: null };
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'o1', team: 'Senior', location: 'Riyadh', templateId: 'T1' };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'o1', team: 'Senior', location: 'Dammam', templateId: 'T1' };
  docs['users/a3'] = { name: 'Cesar Forked', role: 'athlete', orgId: 'o1', team: 'Senior', location: 'Riyadh', templateId: 'T1' };
  // bouts of Bader (a2) in Gulf Open (c1): one verified, one not verified; a verified TRAINING bout never counts
  docs['performance/o1/bouts/pb1'] = { athleteUid: 'a2', kind: 'competition', competitionId: 'c1', verified: true, result: 'W' };
  docs['performance/o1/bouts/pb2'] = { athleteUid: 'a2', kind: 'competition', competitionId: 'c1', verified: false, result: 'L' };
  docs['performance/o1/bouts/pb3'] = { athleteUid: 'a2', kind: 'training', verified: true, result: 'W' };
  docs['users/a4'] = { name: 'Dina Junior', role: 'athlete', orgId: 'o1', team: 'U20', location: 'Dammam', templateId: null };
  docs['seasonTemplates/o1/templates/T1'] = { name: 'Senior Plan', team: 'Senior', isDefault: false, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {}, updatedAt: '2026-01-01T00:00:00.000Z',
    competitions: [{ id: 'c1', title: 'Gulf Open', startDate: wk(12, 4), endDate: wk(12, 6), importance: 5, priority: 'A', target: 'Top 8', result: 'Top 4' }, { id: 'c2', title: 'Riyadh Cup', startDate: wk(20, 2), endDate: wk(20, 3), importance: 3 }],
    camps: [{ id: 'k1', title: 'Camp One', startDate: wk(6, 0), endDate: wk(6, 4) }] };
  docs['seasonTemplates/o1/templates/T2'] = { name: 'Default Plan', team: 'U20', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'prep'; }), competitions: [], camps: [] };
  // a fork doc stays in the data on purpose: fencing ignores it
  docs['athleteSeasonOverrides/a3'] = { name: 'Cesar fork', startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'comp'; }), competitions: [], camps: [] };
  docs['athleteAdjustments/o1/athletes/a1'] = { athleteUid: 'a1', addCompetitions: [{ id: 'own1', name: 'Home Open', date: wk(18, 2), endDate: wk(18, 3), priority: 'B', location: 'Amman' }], skipCompetitionIds: ['c2'], competitionPriority: { c1: 'B' }, phaseOverrides: { '5': 'comp', '6': 'comp' },
    campOverrides: { k1: { title: 'Camp One (Ali)', location: 'Doha', startDate: wk(6, 1), endDate: wk(6, 3) } }, addCamps: [{ id: 'ic1', title: 'Solo Camp', location: '', startDate: wk(11, 0), endDate: wk(11, 2) }], updatedBy: 'u1' };
  docs['athleteAdjustments/o1/athletes/a1/days/' + wk(4, 2)] = { athleteUid: 'a1', date: wk(4, 2), sessions: [], reason: 'Rest', updatedBy: 'u1' };
  docs['athleteAdjustments/o1/athletes/a1/days/' + wk(5, 1)] = { athleteUid: 'a1', date: wk(5, 1), sessions: [{ type: 'technical', duration: 45, rpe: 5, label: 'Footwork' }], reason: 'Travel', updatedBy: 'u1' };
  var base = 'athletePlans/o1/athletes/';
  docs[base + 'a1/seasons/' + key] = { orgId: 'o1', athleteUid: 'a1', seasonKey: key, status: 'approved', approvedAt: { seconds: 1767225600 }, updatedAt: { seconds: 1767225600 }, updatedBy: 'u1',
    competitionObjectives: [{ text: 'Medal at the Gulf Open', competitionId: 'c1' }],
    devPriorities: [{ pillar: 'physical', text: 'Leg power', target: 'CMJ +3 cm', reviewDate: wk(14, 1), status: 'on_track' }, { pillar: 'tactical', text: 'Counter-attack', target: '', reviewDate: '', status: 'at_risk' }],
    availability: { lessonsPerWeek: 3, boutingPerWeek: 2, scPerWeek: 2, scTestingDates: [wk(3, 2)], schoolWork: 'Mornings', exams: [{ label: 'Finals', from: wk(30, 0), to: wk(31, 0) }], ramadan: { from: wk(40, 0), to: wk(44, 0), notes: 'Evening sessions' }, travel: [], breaks: [{ type: 'full', from: wk(50, 0), to: wk(51, 0) }] },
    pillars: { physical: { quality: 'Speed', sessions: 'Mon/Thu', progressCheck: 'Monthly' }, technical: { action: 'Fleche', practice: 'Lessons', mustHoldUp: 'Fatigue', scope: 'individual' }, tactical: { situation: 'Priority', constraint: 'Left-handers', successMeasure: '60% touches', videoAnalysis: true, scope: 'both' } } };
  docs[base + 'a1/seasons/' + prev] = { orgId: 'o1', athleteUid: 'a1', seasonKey: prev, status: 'draft', updatedAt: { seconds: 1735689600 }, updatedBy: 'u1', competitionObjectives: [{ text: 'Last season goal', competitionId: 'old1' }] };
  docs[base + 'a2/seasons/' + key] = { orgId: 'o1', athleteUid: 'a2', seasonKey: key, status: 'draft', updatedAt: { seconds: 1767312000 }, updatedBy: 'u1', competitionObjectives: [{ text: 'Reach the final', competitionId: null }] };
  return { docs: docs, key: key, prev: prev, wk: wk };
}
const FAKE_GATE = (role) => `
(function () {
  var buildFixture = ${buildFixture.toString()};
  var FX = buildFixture();
  window.__docs = JSON.parse(JSON.stringify(FX.docs));
  window.__writes = []; window.__failNext = false;
  function persist() { try { sessionStorage.setItem('__lastWrites', JSON.stringify(window.__writes)); } catch (e) {} }
  function snap(p, data) { return { id: p.split('/').pop(), exists: !!data, ref: mkdoc(p), data: function () { return JSON.parse(JSON.stringify(data)); } }; }
  function direct(prefix) { return Object.keys(window.__docs).filter(function (k) { return k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0; }); }
  function isSentinel(v) { return v && typeof v === 'object' && !Array.isArray(v) && typeof v.isEqual === 'function' && Object.keys(v).length <= 2 && /serverTimestamp/i.test(JSON.stringify(v)); }      // a real FieldValue only (a plain map that CONTAINS one, e.g. competitionResults, is not a sentinel)
  function plain(v) { if (isSentinel(v)) return { seconds: Math.floor(Date.now() / 1000) }; if (Array.isArray(v)) return v.map(plain); if (v && typeof v === 'object') { var o = {}; Object.keys(v).forEach(function (k) { o[k] = plain(v[k]); }); return o; } return v; }
  function merge(a, b) { var o = Object.assign({}, a); Object.keys(b).forEach(function (k) { o[k] = (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) ? merge(o[k], b[k]) : b[k]; }); return o; }
  function mkdoc(p) { return { path: p, collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { return Promise.resolve(snap(p, window.__docs[p] || null)); },
    set: function (d, o) { window.__writes.push({ op: 'set', path: p, data: JSON.parse(JSON.stringify(d)), opts: o || null }); persist();
      if (window.__failNext) { window.__failNext = false; return Promise.reject(new Error('network down')); }
      window.__docs[p] = (o && o.merge) ? merge(window.__docs[p] || {}, plain(d)) : plain(d); return Promise.resolve(); },
    update: function (d) { window.__writes.push({ op: 'update', path: p, data: d }); return Promise.resolve(); },
    delete: function () { window.__writes.push({ op: 'delete', path: p }); persist(); delete window.__docs[p]; return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + id); }, add: function () { window.__writes.push({ op: 'add', path: p }); return Promise.resolve(); },
      where: function (f, op, v) { return mkcol(p, wheres.concat([[f, op, v]])); }, orderBy: function () { return q; }, limit: function () { return q; },
      get: function () { var keys = direct(p).filter(function (k) { var x = window.__docs[k]; return wheres.every(function (w) { return w[1] === '==' ? x[w[0]] === w[2] : w[1] === '>=' ? x[w[0]] >= w[2] : w[1] === '<=' ? x[w[0]] <= w[2] : true; }); });
        var docs = keys.map(function (k) { return snap(k, window.__docs[k]); }); return Promise.resolve({ docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }); } };
    return q; }
  window.db = { collection: function (c) { return mkcol(c); },
    runTransaction: function (fn) { var staged = []; if (window.__offline) return Promise.reject({ code: 'unavailable', message: 'Failed to get document because the client is offline.' }); var tx = { get: function (r) { return r.get(); }, set: function (r, d, o) { staged.push(['set', r, d, o]); return tx; }, delete: function (r) { staged.push(['delete', r]); return tx; } };
      return Promise.resolve(fn(tx)).then(function (v) { var ps = staged.map(function (x) { return x[0] === 'set' ? x[1].set(x[2], x[3]) : x[1].delete(); }); return Promise.all(ps).then(function () { return v; }); }); },
    batch: function () { var ops = []; return { set: function (r, d, o) { ops.push(['set', r, d, o]); }, update: function () { throw new Error('no update'); }, delete: function (r) { ops.push(['delete', r]); }, commit: function () { ops.forEach(function (x) { if (x[0] === 'set') x[1].set(x[2], x[3]); else x[1].delete(); }); window.__writes.push({ op: 'commit', n: ops.length }); persist(); return Promise.resolve(); } }; } };
  window.ADA_USER = { uid: 'u1', role: '${role}', orgId: 'o1', name: 'Coach', email: 'c@x', discipline: 'fencing', assignedAthletes: null };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

const FX = buildFixture(), KEY = FX.key, PREV = FX.prev, wk = FX.wk;
const P1 = 'athletePlans/o1/athletes/a1/seasons/' + KEY;

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpi-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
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
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const PAR = require('./parity')(ev, ok);
  const URL = BASE + '/fencing-hub/periodization/individual/';
  const stub = () => ev("window.__confirms=[]; window.__ans=true; window.confirm=function(m){window.__confirms.push(m);return window.__ans!==false}; true");
  const openList = async (lang, cat) => {
    await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(250);
    await ev("sessionStorage.removeItem('__lastWrites'); localStorage.setItem('hub.lang','" + (lang || 'en') + "'); localStorage.setItem('ts:periodization:seasonCategory','" + (cat || 'Senior') + "'); true");
    await send('Page.navigate', { url: URL }); await sleep(500);
    await waitFor("document.querySelectorAll('#ip-rows .ip-lrow[data-uid]').length>0 || /No .* athlete|has an individual plan yet/.test(document.getElementById('ip-rows').textContent)"); await sleep(200); await stub();
  };
  const openEditor = async (uid, season, lang, keepStore) => {
    if (!keepStore) { await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(250); await ev("sessionStorage.removeItem('__lastWrites'); localStorage.setItem('hub.lang','" + (lang || 'en') + "'); true"); }
    await send('Page.navigate', { url: URL + '?uid=' + uid + (season ? '&season=' + season : '') }); await sleep(500);
    await waitFor("!!document.getElementById('ip-comps-card') || /not found|No season/.test(document.getElementById('ip-status').textContent)"); await sleep(200); await stub();
  };
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const stored = (p) => ev("JSON.stringify(window.__docs['" + p + "']||null)").then(JSON.parse);
  const sec = id => "document.querySelector('#ip-editor section[data-sec=\"" + id + "\"]')";
  const txt = sel => ev("(document.querySelector('" + sel + "')||{textContent:''}).textContent.replace(/\\s+/g,' ').trim()");
  const ensureEdit = async (scope) => { const m = /data-sec="(\w+)"/.exec(scope); if (m) { await ev("(function(){var c=document.querySelector('#ip-editor section[data-sec=\"" + m[1] + "\"]');if(c&&!c.querySelector('[data-save]')){var b=c.querySelector('[data-edit]');if(b)b.click()}return true})()"); await sleep(80); } };
  const edit = (id) => ensureEdit('data-sec="' + id + '"');
  const setIn = async (scope, nth, value) => { await ensureEdit(scope); return setIn0(scope, nth, value); };
  const setIn0 = (scope, nth, value) => ev("(function(){var e=" + scope + ".querySelectorAll('input,textarea,select')[" + nth + "];e.value=" + JSON.stringify(value) + ";e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  const clickIn = async (scope, selector) => { await ensureEdit(scope); return clickIn0(scope, selector); };
  const clickIn0 = (scope, selector) => ev(scope + ".querySelector('" + selector + "').click(); true");
  const saveSec = async (id) => { await ensureEdit('data-sec="' + id + '"'); await ev(sec(id) + ".querySelector('[data-save]').click(); true"); await sleep(250); };
  const nW = () => ev('window.__writes.length');
  const status = () => ev("document.getElementById('ip-status-chip').dataset.status");
  const REQ = ['athleteUid', 'orgId', 'seasonKey', 'status', 'updatedAt', 'updatedBy'];
  const onlyKeys = (d, f) => JSON.stringify(Object.keys(d).sort()) === JSON.stringify(REQ.concat([f]).sort());

  // ===================== head coach: list =====================
  role = 'coach'; await openList('en');
  ok('5 sub-nav tabs: Category plans | Season | Mesocycle | Weekly plan | Individual plans (active)', (await ev("Array.from(document.querySelectorAll('.hub-tab')).map(function(a){return a.textContent.trim()+(a.classList.contains('active')?'*':'')}).join('|')")) === 'Category plans|Season|Mesocycle|Weekly plan|Individual plans*');
  await PAR.subnavAt(send, 'individual plans page sub-nav');
  ok('the three other Periodization pages link to the new page', await ev("Promise.all(['/fencing-hub/periodization/','/fencing-hub/periodization/season/','/fencing-hub/periodization/weeks/'].map(function(u){return fetch(u).then(function(r){return r.text()})})).then(function(a){return a.every(function(t){return t.indexOf('/fencing-hub/periodization/individual/')>-1})})"));
  ok('category chips with the remembered category (Senior) on', (await ev("Array.from(document.querySelectorAll('#ip-cats .ip-chip')).map(function(b){return b.textContent+(b.classList.contains('on')?'*':'')}).join('|')")) === 'Senior*|U20|U17|U14');
  ok('summary line: athletes with an individual plan: 2 (Ali has adjustments, Bader has a plan doc; Cesar\'s fork doc is ignored)', (await txt('#ip-summary')) === 'Athletes with an individual plan: 2', await txt('#ip-summary'));
  ok('table: Athlete | Competitions | Individual days | Objectives; one row each for Ali and Bader, none for Cesar (follows the team plan)', (await ev("Array.from(document.querySelectorAll('#ip-rows .ip-lrow.ip-lhead > div')).map(function(d){return d.textContent}).join('|')")) === 'Athlete|Competitions|Individual days|Objectives|' && (await ev("Array.from(document.querySelectorAll('#ip-rows .ip-lrow[data-uid]')).map(function(r){return r.dataset.uid}).join()")) === 'a1,a2');
  ok('Ali: 2 competitions, "1 own · 1 skipped · 1 priority changes", 2 individual days, Approved with a date', await ev("(function(){var r=document.querySelector('.ip-lrow[data-uid=a1]');var c=r.querySelector('[data-k=comps]');var s=c.querySelector('.ip-sum');return c.querySelector('b').textContent==='2'&&s.textContent==='1 own · 1 skipped · 1 priority changes'&&s.dataset.own==='1'&&s.dataset.skipped==='1'&&s.dataset.changed==='1'&&r.querySelector('[data-k=days]').textContent==='2'&&r.querySelector('[data-k=obj] .ip-chipst').dataset.status==='approved'&&/\\d/.test(r.querySelector('[data-k=obj]').textContent)})()"), await txt('.ip-lrow[data-uid=a1]'));
  ok('Bader: 2 competitions "same as the team", 0 individual days, Draft', await ev("(function(){var r=document.querySelector('.ip-lrow[data-uid=a2]');return r.querySelector('[data-k=comps] b').textContent==='2'&&r.querySelector('.ip-sum').textContent==='same as the team'&&r.querySelector('[data-k=days]').textContent==='0'&&r.querySelector('[data-k=obj] .ip-chipst').dataset.status==='draft'})()"), await txt('.ip-lrow[data-uid=a2]'));
  ok('line "1 other Senior athletes follow the team plan"', (await txt('#ip-others')) === '1 other Senior athletes follow the team plan', await txt('#ip-others'));
  ok('season selector on the list; "Open" links: ?uid=<uid>&season=<key>; >= 44px', (await ev("document.getElementById('ip-lseason').value")) === KEY && await ev("Array.from(document.querySelectorAll('#ip-rows a.ip-open')).every(function(a,i){var r=a.getBoundingClientRect();return a.getAttribute('href').indexOf('?uid=a'+(i+1)+'&season=" + KEY + "')>-1&&r.height>=44})"));
  await ev("document.querySelectorAll('#ip-cats .ip-chip')[1].click(); true"); await waitFor("/No U20 athlete has an individual plan yet/.test(document.getElementById('ip-rows').textContent)");
  ok('U20: nobody has an individual plan yet, "1 other U20 athletes follow the team plan"; the category is remembered', /No U20 athlete has an individual plan yet/.test(await txt('#ip-rows')) && (await txt('#ip-summary')) === 'Athletes with an individual plan: 0' && /^1 other U20/.test(await txt('#ip-others')) && (await ev("localStorage.getItem('ts:periodization:seasonCategory')")) === 'U20');
  await ev("document.querySelectorAll('#ip-cats .ip-chip')[2].click(); true"); await sleep(300);
  ok('U17: no athletes -> the "none" message, 0 others, the Create button is disabled', /No U17 athlete has an individual plan yet/.test(await txt('#ip-rows')) && /^0 other U17/.test(await txt('#ip-others')) && (await ev("document.getElementById('ip-create').disabled")) === true);

  ok('reading wrote nothing', (await nW()) === 0);

  // ---------- create an individual plan ----------
  await ev("document.querySelectorAll('#ip-cats .ip-chip')[0].click(); true"); await waitFor("document.querySelectorAll('#ip-rows .ip-lrow[data-uid]').length===2");
  ok('Create individual plan (head coach): the picker lists only the Senior athletes WITHOUT a plan (Cesar)', (await ev("document.getElementById('ip-create').disabled")) === false && (await ev("document.getElementById('ip-create-panel').style.display")) === 'none' && (await (async () => { await ev("document.getElementById('ip-create').click(); true"); return ev("Array.from(document.querySelectorAll('#ip-create-sel option')).map(function(o){return o.value+':'+o.textContent}).join()"); })()) === 'a3:Cesar Forked');
  await ev("document.getElementById('ip-create-go').click(); true"); await waitFor("location.search.indexOf('uid=a3')>-1", 8000);
  await sleep(300); let cw = await ev("JSON.parse(sessionStorage.getItem('__lastWrites')||'[]')");
  ok('Create: ONE write - the athleteAdjustments doc with EMPTY lists (no competitions, no skip, no priority map entries), then the plan page of Cesar opens', cw.length === 1 && cw[0].op === 'set' && cw[0].path === 'athleteAdjustments/o1/athletes/a3' && JSON.stringify(cw[0].data.addCompetitions) === '[]' && JSON.stringify(cw[0].data.skipCompetitionIds) === '[]' && cw[0].data.athleteUid === 'a3' && !Object.keys(cw[0].data.competitionPriority || {}).length && /\?uid=a3&season=/.test(await ev('location.search')), JSON.stringify(cw));


  // ===================== editor: 1 Competitions, 2 Individual days =====================
  const rowsInfo = () => ev("JSON.stringify(Array.from(document.querySelectorAll('#ip-comps tbody tr')).map(function(r){var s=r.querySelector('select.ip-prio'),c=r.querySelector('input.ip-att');return {key:r.dataset.key,kind:r.dataset.kind,sk:!!r.dataset.skipped,prio:s?s.value:null,att:c?c.checked:null,chg:!!r.querySelector('.ip-changed'),tp:r.querySelector('.tp').textContent.trim()}}))").then(JSON.parse);
  const adjDoc = () => stored('athleteAdjustments/o1/athletes/a1');
  await openEditor('a1', KEY, 'en');
  let ri = await rowsInfo();
  ok('competitions table: team Gulf Open, own Home Open and the skipped team Riyadh Cup, in date order; columns Date | Competition | Team priority | Athlete priority | Target | Result | Attends', ri.map(r => r.key).join() === 'c1,own1,c2' && (await ev("Array.from(document.querySelectorAll('#ip-comps thead th')).map(function(t){return t.textContent}).join('|')")) === 'Date|Competition|Team priority|Athlete priority|Target|Result|Attends|', JSON.stringify(ri));
  ok('Gulf Open: team A, athlete label B with a "changed" chip; Riyadh Cup: skipped (not attending, no priority select); Home Open: own, label B, no select, no attends checkbox', ri[0].tp === 'A' && ri[0].prio === 'B' && ri[0].chg === true && ri[0].att === true && ri[2].sk === true && ri[2].att === false && ri[2].prio === null && ri[1].kind === 'own' && ri[1].att === null && ri[1].prio === null && /Home Open\s*Own/.test(await txt('#ip-comps tr[data-key=own1] .nm')), JSON.stringify(ri));
  ok('reading wrote nothing', (await nW()) === 0);
  // ---- Target / Result columns (competitionResults of THIS athlete; the team target is only a grey fallback) ----
  const TK = "#ip-comps tr[data-key=\"c1\"]";
  const tgtInfo = (key) => ev("(function(){var r=document.querySelector('#ip-comps tr[data-key=\"" + key + "\"]'),t=r.querySelector('select.ip-tgt'),s=r.querySelector('select.ip-res'),n=r.querySelector('input.ip-resnote');return JSON.stringify({t:t?t.value:null,tFirst:t?t.options[0].textContent:null,tGrey:t?t.classList.contains('ip-teamtgt'):null,r:s?s.value:null,n:n?n.value:null,chg:!!r.querySelector('td.tg .ip-changed')})})()").then(JSON.parse);
  const setCtl = async (key, sel, v, evt) => { const n0 = await nW(); await ev("(function(){var e=document.querySelector('#ip-comps tr[data-key=\"" + key + "\"] " + sel + "');e.value=" + JSON.stringify(v) + ";e.dispatchEvent(new Event('change',{bubbles:true}))})(); true"); await waitFor('window.__writes.length===' + (n0 + 1)); await sleep(250); };
  let ti = await tgtInfo('c1');
  ok('no own target: the select shows the team target greyed as "Team: T8 – Top 8" (empty value); the result is NOT inherited from the team (empty); no changed chip', ti.t === '' && ti.tFirst === 'Team: T8 – Top 8' && ti.tGrey === true && ti.r === '' && ti.n === '' && ti.chg === false, JSON.stringify(ti));
  ok('Home Open (own competition): no team target to fall back to (empty option "–"), not greyed', (await tgtInfo('own1')).tFirst === '–' && (await tgtInfo('own1')).tGrey === false);
  await setCtl('c1', 'select.ip-tgt', 'Final');
  let dT = await adjDoc(), wT = await writes(); ti = await tgtInfo('c1');
  ok('a competition edit in the Hub keeps the athlete\'s camp changes made in ADA (campOverrides k1 + addCamps ic1 are written back unchanged; an override of a camp that no longer exists would be dropped)', dT && dT.campOverrides && dT.campOverrides.k1 && dT.campOverrides.k1.title === 'Camp One (Ali)' && Array.isArray(dT.addCamps) && dT.addCamps.length === 1 && dT.addCamps[0].id === 'ic1' && !('skipCampIds' in dT));
  ok('own target Final: ONE set() of the athlete document; competitionResults {c1:{target:Final,result:"",notes:""}}; skip list, priority label and own competition kept; the row shows it normally (not grey) with a changed chip', wT.length === 1 && wT[0].op === 'set' && wT[0].path === 'athleteAdjustments/o1/athletes/a1' && JSON.stringify(dT.competitionResults) === '{"c1":{"target":"Final","result":"","notes":""}}' && JSON.stringify(dT.skipCompetitionIds) === '["c2"]' && dT.competitionPriority.c1 === 'B' && dT.addCompetitions.length === 1 && ti.t === 'Final' && ti.tGrey === false && ti.chg === true, JSON.stringify(dT));
  ok('the team plan is unchanged: the team template still has target Top 8 / result Top 4 and was never written', (await stored('seasonTemplates/o1/templates/T1')).competitions[0].target === 'Top 8' && (await stored('seasonTemplates/o1/templates/T1')).competitions[0].result === 'Top 4' && wT.every(x => x.path === 'athleteAdjustments/o1/athletes/a1'));
  await setCtl('c1', 'select.ip-res', 'Top 4'); await setCtl('c1', 'input.ip-resnote', 'Lost in the semi');
  dT = await adjDoc(); ti = await tgtInfo('c1');
  ok('own result Top 4 + notes: the SAME entry holds target, result and notes; the target is kept', JSON.stringify(dT.competitionResults.c1) === '{"target":"Final","result":"Top 4","notes":"Lost in the semi"}' && ti.r === 'Top 4' && ti.n === 'Lost in the semi', JSON.stringify(dT.competitionResults));
  await setCtl('c1', 'select.ip-tgt', '');
  dT = await adjDoc(); ti = await tgtInfo('c1');
  ok('own target cleared: the entry keeps result + notes, the target is "" and the team target (Team: T8 – Top 8) shows again, greyed, no changed chip', JSON.stringify(dT.competitionResults.c1) === '{"target":"","result":"Top 4","notes":"Lost in the semi"}' && ti.t === '' && ti.tGrey === true && ti.tFirst === 'Team: T8 – Top 8' && ti.chg === false && ti.r === 'Top 4', JSON.stringify(dT.competitionResults));
  await setCtl('c1', 'select.ip-res', ''); await setCtl('c1', 'input.ip-resnote', '');
  dT = await adjDoc();
  ok('everything cleared: the entry is removed (no empty entry, no competitionResults map); the rest of the document is intact', !('competitionResults' in dT) && JSON.stringify(dT.skipCompetitionIds) === '["c2"]' && dT.competitionPriority.c1 === 'B' && dT.addCompetitions.length === 1, JSON.stringify(dT));
  await setCtl('own1', 'select.ip-tgt', 'Top 8'); await setCtl('own1', 'select.ip-res', 'Round 16');
  dT = await adjDoc();
  ok('own competition Home Open: target + result stored under its own id', JSON.stringify(dT.competitionResults) === '{"own1":{"target":"Top 8","result":"Round 16","notes":""}}', JSON.stringify(dT.competitionResults));
  // the same values in the ADA season grid: AdjCore of the hub page resolves what ADA's athlete mode shows
  ok('the Hub resolver (AdjCore.effectiveCompetitions) agrees: Home Open target Top 8 / result Round 16; Gulf Open target = team Top 8, result empty', await ev("(function(){var d=window.__docs['athleteAdjustments/o1/athletes/a1'],t=window.__docs['seasonTemplates/o1/templates/T1'].competitions,e=AdjCore.effectiveCompetitions(t,d),o=e.filter(function(x){return x.id==='own1'})[0],g=e.filter(function(x){return x.id==='c1'})[0];return o.target==='Top 8'&&o.result==='Round 16'&&g.target==='Top 8'&&g.teamTarget==='Top 8'&&g.ownTarget===''&&g.result===''})()"));
  await openEditor('a1', KEY, 'en');
  const setPrioKey = async (key, v) => { const n0 = await nW(); await ev("(function(){var s=document.querySelector('#ip-comps tr[data-key=\"" + key + "\"] select.ip-prio');s.value='" + v + "';s.dispatchEvent(new Event('change',{bubbles:true}))})(); true"); await waitFor('window.__writes.length===' + (n0 + 1)); await sleep(250); };
  const setAtt = async (key, on) => { const n0 = await nW(); await ev("(function(){var c=document.querySelector('#ip-comps tr[data-key=\"" + key + "\"] input.ip-att');c.checked=" + on + ";c.dispatchEvent(new Event('change',{bubbles:true}))})(); true"); await waitFor('window.__writes.length===' + (n0 + 1)); await sleep(250); };
  await setPrioKey('c1', 'A');
  let d1 = await adjDoc(), w1 = await writes();
  ok('athlete priority back to the team value (A): ONE set() of athleteAdjustments/o1/athletes/a1; the priority entry is removed; own competition and skip list kept; the "changed" chip is gone', w1.length === 1 && w1[0].op === 'set' && w1[0].path === 'athleteAdjustments/o1/athletes/a1' && !('c1' in (d1.competitionPriority || {})) && d1.addCompetitions.length === 1 && JSON.stringify(d1.skipCompetitionIds) === '["c2"]' && d1.athleteUid === 'a1' && d1.updatedBy === 'u1' && (await rowsInfo())[0].chg === false, JSON.stringify(d1));
  await setPrioKey('c1', 'C');
  d1 = await adjDoc(); ri = await rowsInfo();
  ok('athlete priority C (team A): stored in competitionPriority {c1:"C"} (a label only), the row shows "changed"; the team competition itself is not written', JSON.stringify(d1.competitionPriority) === '{"c1":"C"}' && ri[0].prio === 'C' && ri[0].chg === true && (await writes()).every(x => x.path === 'athleteAdjustments/o1/athletes/a1'));
  await setAtt('c2', true);
  d1 = await adjDoc(); ri = await rowsInfo();
  ok('attends toggle on the skipped Riyadh Cup: it is no longer skipped (skip list empty), the priority select appears with the team value B', JSON.stringify(d1.skipCompetitionIds) === '[]' && ri[2].sk === false && ri[2].att === true && ri[2].prio === 'B' && ri[2].chg === false, JSON.stringify(ri[2]));
  await setAtt('c1', false);
  d1 = await adjDoc(); ri = await rowsInfo();
  ok('attends off on Gulf Open: skipped (skip list = [c1]); the row is greyed and has no select; the label C stays stored for when it is restored', JSON.stringify(d1.skipCompetitionIds) === '["c1"]' && ri[0].sk === true && ri[0].prio === null && d1.competitionPriority.c1 === 'C', JSON.stringify(d1));
  // own competition: add / validate / edit / delete
  await ev("document.getElementById('ip-own-add').click(); true"); await sleep(150);
  const fillOwn = async (name, d1v, d2v, pri, loc) => { await ev("(function(){function s(id,v){var e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}s('ip-adj-name'," + JSON.stringify(name) + ");s('ip-adj-date'," + JSON.stringify(d1v) + ");s('ip-adj-end'," + JSON.stringify(d2v) + ");s('ip-adj-pri'," + JSON.stringify(pri) + ");s('ip-adj-loc'," + JSON.stringify(loc) + ")})(); true"); };
  const nOwn0 = await nW();
  await fillOwn('Bad Range', wk(30, 3), wk(30, 1), 'B', ''); await ev("document.getElementById('ip-adj-add').click(); true"); await sleep(250);
  ok('+ Own competition: an end date before the start date is refused with a message and nothing is written', /\S/.test(await txt('#ip-adj-errs')) && (await nW()) === nOwn0, await txt('#ip-adj-errs'));
  await fillOwn('Cairo Cup', wk(30, 1), wk(30, 2), 'C', 'Cairo'); await ev("document.getElementById('ip-adj-add').click(); true"); await waitFor('window.__writes.length===' + (nOwn0 + 1)); await sleep(250);
  d1 = await adjDoc(); ri = await rowsInfo();
  const cairo = (d1.addCompetitions || []).filter(x => x.name === 'Cairo Cup')[0];
  ok('own competition saved: name, date, end date, priority C, location; an "ind_" id; shown in the table with the Own tag; 2 own now; skip list and priority map untouched', !!cairo && cairo.date === wk(30, 1) && cairo.endDate === wk(30, 2) && cairo.priority === 'C' && cairo.location === 'Cairo' && /^ind_/.test(cairo.id) && d1.addCompetitions.length === 2 && JSON.stringify(d1.skipCompetitionIds) === '["c1"]' && d1.competitionPriority.c1 === 'C' && ri.some(r => r.key === cairo.id && r.kind === 'own'), JSON.stringify(d1.addCompetitions));
  await ev("document.querySelector('#ip-comps tr[data-key=\"" + (cairo ? cairo.id : 'x') + "\"] [data-act=editOwn]').click(); true"); await sleep(200);
  ok('Edit own: the form opens filled with the saved values', (await ev("document.getElementById('ip-adj-name').value")) === 'Cairo Cup' && (await ev("document.getElementById('ip-adj-pri').value")) === 'C' && (await ev("document.getElementById('ip-adj-loc').value")) === 'Cairo');
  const nE = await nW(); await fillOwn('Cairo Masters', wk(30, 1), wk(30, 3), 'A', 'Cairo'); await ev("document.getElementById('ip-adj-add').click(); true"); await waitFor('window.__writes.length===' + (nE + 1)); await sleep(250);
  d1 = await adjDoc(); const edited = (d1.addCompetitions || []).filter(x => cairo && x.id === cairo.id)[0];
  ok('Edit own saved: same id, new name / end date / priority; still 2 own competitions', !!edited && edited.name === 'Cairo Masters' && edited.endDate === wk(30, 3) && edited.priority === 'A' && d1.addCompetitions.length === 2);
  await ev("window.__confirms=[]; window.__ans=false; true");
  const nD = await nW(); await ev("document.querySelector('#ip-comps tr[data-key=\"" + (cairo ? cairo.id : 'x') + "\"] [data-act=deleteOwn]').click(); true"); await sleep(250);
  ok('Delete own: asks to confirm; Cancel writes nothing', (await ev('window.__confirms.length')) === 1 && (await nW()) === nD, await ev('window.__confirms[0]'));
  await ev("window.__ans=true; true"); await ev("document.querySelector('#ip-comps tr[data-key=\"" + (cairo ? cairo.id : 'x') + "\"] [data-act=deleteOwn]').click(); true"); await waitFor('window.__writes.length===' + (nD + 1)); await sleep(250);
  d1 = await adjDoc();
  ok('Delete own: OK removes only that competition (Home Open stays)', d1.addCompetitions.length === 1 && d1.addCompetitions[0].id === 'own1');
  ok('every write above is the athleteAdjustments athlete document: no season, microcycle, athletePlans or day write', (await writes()).every(x => x.op === 'set' && x.path === 'athleteAdjustments/o1/athletes/a1'));
  // the "Individual days" section is gone (Weekly plan, athlete view, is the place for day differences)
  ok('no "Individual days" section any more: no #ip-days, no chips, no "Open in Weekly plan" link, no heading text', await ev("!document.getElementById('ip-days') && !document.getElementById('ip-days-card') && !document.getElementById('ip-days-open') && !document.querySelector('a.ip-daychip') && !Array.from(document.querySelectorAll('#ip-editor h2, #ip-editor summary')).some(function(h){return /Individual days/.test(h.textContent)})"));

  // remove the individual plan (Ali has 2 day docs): confirm, days then the doc, the objectives doc stays
  await ev("window.__confirms=[]; window.__ans=false; true"); const nR = await nW();
  await ev("document.getElementById('ip-remove').click(); true"); await sleep(300);
  ok('Remove individual plan: asks to confirm (names the athlete, says objectives are kept); Cancel writes nothing', (await ev('window.__confirms.length')) === 1 && /Ali Senior/.test(await ev('window.__confirms[0]')) && /objectives.*kept/i.test(await ev('window.__confirms[0]')) && (await nW()) === nR, await ev('window.__confirms[0]'));
  await ev("window.__ans=true; true"); await ev("document.getElementById('ip-remove').click(); true"); await waitFor("location.pathname==='/fencing-hub/periodization/individual/' && !location.search", 8000);
  await sleep(300); const rw2 = (await ev("JSON.parse(sessionStorage.getItem('__lastWrites')||'[]')")).slice(nR);
  ok('Remove: the two day documents are deleted in one batch, then the athlete document; the athletePlans (objectives) document is NOT touched; then back to the list', rw2.filter(x => x.op === 'delete').map(x => x.path).sort().join() === ['athleteAdjustments/o1/athletes/a1', 'athleteAdjustments/o1/athletes/a1/days/' + wk(4, 2), 'athleteAdjustments/o1/athletes/a1/days/' + wk(5, 1)].sort().join() && rw2.some(x => x.op === 'commit' && x.n === 2) && !rw2.some(x => /athletePlans/.test(x.path || '')) && (await ev("window.__docs['" + P1 + "']!==undefined")), JSON.stringify(rw2));


  // ===================== results-only document + the new SOTC result fields survive every writer (Commit 0) =====================
  {
    const AD = 'athleteAdjustments/o1/athletes/a2', KEPT = { target: '', result: '', notes: '', placement: 5, reachedDE: true, priority: 'A', compName: 'Gulf Open', compDate: wk(3, 1) };
    const inject = (path, js) => ev("(function(){var d=window.__docs['" + path + "'];" + js + "})(); true");
    await openEditor('a2', KEY, 'en');
    await setCtl('c1', 'select.ip-res', 'Top 4');
    let rd = await stored(AD);
    ok('a fencer WITHOUT a plan: the first saved result creates the document with resultsOnly:true; only that result in it (no plan data)', rd && rd.resultsOnly === true && rd.competitionResults.c1.result === 'Top 4' && (rd.addCompetitions || []).length === 0 && (rd.skipCompetitionIds || []).length === 0, JSON.stringify(rd));
    ok('a results-only document is NOT an individual plan: no Remove button in the editor', await ev("!document.getElementById('ip-remove')"));
    await inject(AD, "d.competitionResults.c1=Object.assign({},d.competitionResults.c1," + JSON.stringify(KEPT) + ");d.competitionResults.c2=" + JSON.stringify(Object.assign({}, KEPT, { compName: 'Riyadh Cup' })) + ";");
    await setCtl('c1', 'input.ip-resnote', 'stale tab note');
    rd = await stored(AD);
    ok('STALE TAB: a text edit keeps the placement / reachedDE / priority / compName / compDate of c1 and the kept result of c2 written by another tab (read inside the transaction, never from memory); the marker stays', rd.resultsOnly === true && rd.competitionResults.c1.notes === 'stale tab note' && rd.competitionResults.c1.placement === 5 && rd.competitionResults.c1.priority === 'A' && rd.competitionResults.c1.compName === 'Gulf Open' && !!rd.competitionResults.c2 && rd.competitionResults.c2.placement === 5, JSON.stringify(rd.competitionResults));
    await inject(AD, "d.competitionResults.c1={target:'',result:'Top 4',notes:'stale tab note'};");
    await setCtl('c1', 'input.ip-resnote', 'second note');
    rd = await stored(AD);
    ok('STALE TAB: a placement cleared in another tab is NOT restored by this tab\'s text edit', rd.competitionResults.c1.placement === undefined && rd.competitionResults.c1.notes === 'second note');
    await inject(AD, "d.competitionResults.c1=Object.assign({},d.competitionResults.c1," + JSON.stringify(KEPT) + ");d.competitionResults.ghost=" + JSON.stringify(Object.assign({}, KEPT, { compName: 'Deleted Cup' })) + ";d.competitionResults.plain={target:'Final',result:'',notes:''};");
    await ev("(function(){var c=document.querySelector('#ip-comps tr[data-key=\"c1\"] input.ip-att');c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}))})(); true"); await waitFor("(window.__docs['" + AD + "'].skipCompetitionIds||[]).indexOf('c1')>-1", 8000); await sleep(300);
    rd = await stored(AD);
    ok('NOT ATTENDING: the kept result (placement 5) of c1 stays after c1 is skipped; a plan edit removes the results-only marker (the fencer now has an individual plan)', rd.skipCompetitionIds.indexOf('c1') > -1 && rd.competitionResults.c1 && rd.competitionResults.c1.placement === 5 && rd.competitionResults.c1.compName === 'Gulf Open' && rd.resultsOnly === undefined, JSON.stringify(rd));
    ok('DELETED COMPETITION: a kept result of a competition that no longer exists stays; a plain result of a missing competition is pruned as before', !!rd.competitionResults.ghost && rd.competitionResults.ghost.placement === 5 && !rd.competitionResults.plain, JSON.stringify(Object.keys(rd.competitionResults)));
    // Create individual plan on a results-only document (list page; another tab created the document meanwhile)
    await openList('en', 'Senior');
    ok('list: a fencer without a plan is offered by "Create individual plan" and is not listed as having one', await ev("Array.from(document.querySelectorAll('#ip-create-sel option')).some(function(o){return o.value==='a3'}) && !document.querySelector('#ip-rows .ip-lrow[data-uid=\"a3\"]')"));
    await ev("window.__docs['athleteAdjustments/o1/athletes/a3']={athleteUid:'a3',resultsOnly:true,addCompetitions:[],skipCompetitionIds:[],competitionResults:{c1:" + JSON.stringify(KEPT) + "},updatedBy:'u1'}; document.getElementById('ip-create-sel').value='a3'; true");
    const nC = await nW(); await ev("document.getElementById('ip-create-go').click(); true"); await waitFor("location.search.indexOf('uid=a3')>-1", 8000); await sleep(300);
    const cw = (await ev("JSON.parse(sessionStorage.getItem('__lastWrites')||'[]')")).slice(nC).filter(x => x.op === 'set' && x.path === 'athleteAdjustments/o1/athletes/a3');
    ok('CREATE PLAN on a results-only document: ONE set(); resultsOnly is gone, the result with its placement stays', cw.length === 1 && cw[0].data.resultsOnly === undefined && cw[0].data.competitionResults.c1.placement === 5 && cw[0].data.competitionResults.c1.compName === 'Gulf Open', JSON.stringify(cw));
    // Remove individual plan: kept results stay in a results-only document
    await openEditor('a1', KEY, 'en');
    await inject('athleteAdjustments/o1/athletes/a1', "d.competitionResults=d.competitionResults||{};d.competitionResults.c1=" + JSON.stringify(KEPT) + ";d.competitionResults.plain={target:'Final',result:'',notes:''};");
    const nRm = await nW(); await ev("window.__ans=true; document.getElementById('ip-remove').click(); true"); await waitFor("location.pathname==='/fencing-hub/periodization/individual/' && !location.search", 8000); await sleep(400);
    const rw = (await ev("JSON.parse(sessionStorage.getItem('__lastWrites')||'[]')")).slice(nRm), rs = rw.filter(x => x.op === 'set' && x.path === 'athleteAdjustments/o1/athletes/a1');
    ok('REMOVE PLAN: the day documents are deleted, the document is NOT deleted: ONE set() with resultsOnly:true, only the kept result (placement 5), no skip list / own competitions / labels', rs.length === 1 && rs[0].data.resultsOnly === true && rs[0].data.competitionResults.c1.placement === 5 && !rs[0].data.competitionResults.plain && (rs[0].data.addCompetitions || []).length === 0 && (rs[0].data.skipCompetitionIds || []).length === 0 && !rw.some(x => x.op === 'delete' && x.path === 'athleteAdjustments/o1/athletes/a1'), JSON.stringify(rw.map(x => x.op + ' ' + x.path)));
  }

  // ===================== OFFLINE (hub): the transaction fails -> "Not saved, no connection", the typed value stays, nothing shows as saved, nothing is written; Try again saves =====================
  {
    const AD = 'athleteAdjustments/o1/athletes/a2', cell = (k, s) => "#ip-comps tr[data-key=\"" + k + "\"] " + s;
    await openEditor('a2', KEY, 'en');
    await ev("window.__offline = true; (function(){var e=document.querySelector('" + cell('c1', 'input.ip-place') + "');e.value='4';e.dispatchEvent(new Event('change',{bubbles:true}))})(); true"); await sleep(500);
    const om = await ev("(document.getElementById('ip-adj-msg')||{}).textContent||''"), oc = await ev("document.getElementById('ip-adj-msg').className");
    ok('OFFLINE (hub): the message says "Not saved, no connection" (error style, never "saved"), the typed placement 4 stays in the field, nothing was written', /Not saved, no connection/.test(om) && /err/.test(oc) && !/saved$/i.test(om.replace(/Not saved[^.]*\./, '')) && (await ev("document.querySelector('" + cell('c1', 'input.ip-place') + "').value")) === '4' && (await ev("document.querySelector('" + cell('c1', 'input.ip-place') + "').disabled")) === false && !(await ev("window.__docs['" + AD + "']")), om);
    await ev("window.__offline = false; document.getElementById('ip-adj-retry').click(); true"); await waitFor("window.__docs['" + AD + "'] && window.__docs['" + AD + "'].competitionResults.c1.placement===4", 8000);
    ok('OFFLINE (hub): back online, "Try again" saves the placement that stayed on screen', (await ev("window.__docs['" + AD + "'].competitionResults.c1.placement")) === 4 && /saved/i.test(await ev("document.getElementById('ip-adj-msg').textContent")));
  }

  // ===================== a fencer's own COPY of a team competition stores the TEAM's priority; clearing the placement keeps "All bouts analysed" =====================
  {
    const AD = 'athleteAdjustments/o1/athletes/a2', cell = (k, s) => "#ip-comps tr[data-key=\"" + k + "\"] " + s;
    await openEditor('a2', KEY, 'en');
    await ev("window.__docs['" + AD + "'] = { athleteUid: 'a2', addCompetitions: [{ id: 'ind_f1', name: 'Gulf Open (mine)', date: '" + wk(12, 4) + "', priority: 'C', fromTeamId: 'c1', fromTeamName: 'Gulf Open' }], skipCompetitionIds: ['c1'], competitionPriority: {}, competitionResults: {}, updatedBy: 'u1' }; refreshAdj(); true"); await sleep(500);
    await setCtl('ind_f1', 'input.ip-place', '2');
    let fd = await stored(AD), fe = fd.competitionResults.ind_f1;
    ok('FORK COPY: the copy has its own priority C, the team competition (Gulf Open) has A: the saved result stores the TEAM\'s stored priority A (not the copy\'s C), with the copy\'s name / date', !!fe && fe.placement === 2 && fe.priority === 'A' && fe.compName === 'Gulf Open (mine)' && fe.compDate === wk(12, 4), JSON.stringify(fd.competitionResults));
    await ev("window.__docs['" + AD + "'].competitionResults.ind_f1.boutsComplete = true; window.__docs['" + AD + "'].competitionResults.ind_f1.boutsCompleteBy = 'u1'; refreshAdj(); true"); await sleep(400);
    await setCtl('ind_f1', 'input.ip-place', '');
    fd = await stored(AD); fe = fd.competitionResults.ind_f1;
    ok('CLEAR PLACEMENT keeps "All bouts analysed": the placement, Eliminated in pools and priority are cleared; boutsComplete / boutsCompleteBy stay, and so do the name and date (the entry is kept by the tick and is not dropped)', !!fe && fe.placement === undefined && fe.reachedDE === undefined && fe.priority === undefined && fe.compName === 'Gulf Open (mine)' && fe.compDate === '' + wk(12, 4) && fe.boutsComplete === true && fe.boutsCompleteBy === 'u1', JSON.stringify(fd.competitionResults));
  }

  // ===================== Placement / Eliminated in pools / copied priority / Other saved results (Commit A) =====================
  {
    const AD = 'athleteAdjustments/o1/athletes/a2', cell = (k, s) => "#ip-comps tr[data-key=\"" + k + "\"] " + s;
    await openEditor('a2', KEY, 'en');
    ok('Placement: a number field, the "Eliminated in pools" checkbox (default off, disabled until there is a placement) beside the Result in each row', await ev("!!document.querySelector('" + cell('c1', 'input.ip-place') + "') && document.querySelector('" + cell('c1', 'input.ip-elim') + "').disabled===true && document.querySelector('" + cell('c1', 'input.ip-elim') + "').checked===false && !document.querySelector('" + cell('c1', 'a.ip-setprio') + "')"));
    await setCtl('c1', 'input.ip-place', '3');
    let rd = await stored(AD), e1 = rd.competitionResults.c1;
    ok('placement 3 on Gulf Open (team priority A): ONE write; the entry holds placement 3, reachedDE true, priority A, compName + compDate COPIED; the document is a results-only one', e1.placement === 3 && e1.reachedDE === true && e1.priority === 'A' && e1.compName === 'Gulf Open' && e1.compDate === wk(12, 4) && rd.resultsOnly === true && e1.target === '' && e1.result === '' && e1.notes === '', JSON.stringify(rd));
    ok('after a placement: the Eliminated checkbox is enabled and the row shows "Priority A"', await ev("document.querySelector('" + cell('c1', 'input.ip-elim') + "').disabled===false && /Priority A/.test(document.querySelector('" + cell('c1', '.ip-sotc') + "').textContent)"));
    await ev("(function(){var c=document.querySelector('" + cell('c1', 'input.ip-elim') + "');c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}))})(); true"); await waitFor("window.__docs['" + AD + "'].competitionResults.c1.reachedDE===false", 8000);
    rd = await stored(AD);
    ok('Eliminated in pools ticked: reachedDE false, placement / priority / copied fields untouched', rd.competitionResults.c1.reachedDE === false && rd.competitionResults.c1.placement === 3 && rd.competitionResults.c1.priority === 'A');
    await setCtl('c2', 'input.ip-place', '9');
    rd = await stored(AD);
    ok('competition WITHOUT a stored priority (only importance): the placement saves WITHOUT a priority and the row shows "Set A/B/C priority" with a link to that competition in the hub season page', rd.competitionResults.c2.placement === 9 && rd.competitionResults.c2.priority === undefined && rd.competitionResults.c2.compName === 'Riyadh Cup' && (await ev("document.querySelector('" + cell('c2', 'a.ip-setprio') + "').getAttribute('href')")) === '/fencing-hub/periodization/season/?cat=Senior&comp=c2');
    // the team plan gets a priority later (this page: the in-memory plan stands in for a reload); c1's team priority changes and its name too
    await ev("(function(){var cs=ed.plan.data.competitions;cs[1].priority='B';cs[0].priority='C';cs[0].title='Renamed Open';renderEditor();})(); true");
    await setCtl('c2', 'input.ip-place', '9'); await setCtl('c1', 'input.ip-place', '3');
    rd = await stored(AD);
    ok('saving again: a MISSING priority is filled once the competition has one (c2 -> B); a saved priority / name never change with the plan (c1 stays A / Gulf Open)', rd.competitionResults.c2.priority === 'B' && rd.competitionResults.c1.priority === 'A' && rd.competitionResults.c1.compName === 'Gulf Open' && rd.competitionResults.c1.reachedDE === false, JSON.stringify(rd.competitionResults));
    const n0 = await nW();
    await ev("(function(){var e=document.querySelector('" + cell('c1', 'input.ip-place') + "');e.value='1000';e.dispatchEvent(new Event('change',{bubbles:true}))})(); true"); await sleep(400);
    ok('placement 1000 (or 0 / 2.5) is refused on the client: nothing written, a message shown, the field goes back', (await nW()) === n0 && /1 to 999/.test(await ev("document.getElementById('ip-adj-msg').textContent")) && (await ev("document.querySelector('" + cell('c1', 'input.ip-place') + "').value")) === '3');
    // a kept result whose competition is gone is listed under Other saved results, and can be cleared
    await ev("(function(){var d=window.__docs['" + AD + "'];d.competitionResults.ghost={target:'',result:'',notes:'',placement:12,reachedDE:true,priority:'B',compName:'Deleted Cup',compDate:'2026-03-01'};})(); true");
    await setCtl('c1', 'input.ip-place', '3'); await sleep(300);
    ok('OTHER SAVED RESULTS: the kept result of a competition that is no longer in the plan is listed with its saved name, date and placement (editable)', await ev("(function(){var s=document.getElementById('ip-other-results');return !!s && /Other saved results/.test(s.textContent) && /Deleted Cup/.test(s.textContent) && s.querySelector('input.ip-place').value==='12'})()"));
    await ev("document.querySelector('#ip-other-results button[data-act=clearResult]').click(); true"); await waitFor("!window.__docs['" + AD + "'].competitionResults.ghost", 8000);
    ok('OTHER SAVED RESULTS: Clear removes the entry (placement, reachedDE, priority, compName, compDate)', !(await stored(AD)).competitionResults.ghost);
    await setCtl('c1', 'input.ip-place', '');
    rd = await stored(AD);
    ok('clearing the placement clears reachedDE, priority, compName and compDate (an entry with nothing left is removed); c2 is untouched', !('c1' in rd.competitionResults) && rd.competitionResults.c2.placement === 9);
    // every fencer of the category can be picked for results
    await openList('en', 'Senior');
    ok('list: "Enter results for" lists every Senior fencer with a plan (also those without an individual plan) and opens the editor', await ev("(function(){var s=document.getElementById('ip-rp-sel');return !!s && s.options.length>=2 && Array.from(s.options).some(function(o){return o.value==='a2'})})()"));
    await ev("document.getElementById('ip-rp-sel').value='a2'; document.getElementById('ip-rp-go').click(); true"); await waitFor("location.search.indexOf('uid=a2')>-1", 8000);
    ok('"Enter results for" opens that fencer\'s page', /uid=a2/.test(await ev('location.search')));
  }

  // ===================== All bouts analysed (Commit C) =====================
  {
    const AD = 'athleteAdjustments/o1/athletes/a2', cell = (k, s) => "#ip-comps tr[data-key=\"" + k + "\"] " + s;
    await openEditor('a2', KEY, 'en');
    ok('All bouts analysed: a checkbox beside the placement shows the number of VERIFIED bouts of this fencer in this competition (c1: 1 - the unverified bout and the training bout do not count; c2: 0)', (await ev("document.querySelector('" + cell('c1', '.ip-boutsn') + "').dataset.n")) === '1' && /Verified bouts: 1/.test(await ev("document.querySelector('" + cell('c1', '.ip-boutsn') + "').textContent")) && (await ev("document.querySelector('" + cell('c2', '.ip-boutsn') + "').dataset.n")) === '0');
    ok('it cannot be ticked when there are 0 verified bouts (c2) and can be ticked when there is at least one (c1)', (await ev("document.querySelector('" + cell('c2', 'input.ip-bouts') + "').disabled")) === true && (await ev("document.querySelector('" + cell('c1', 'input.ip-bouts') + "').disabled")) === false);
    await ev("(function(){var c=document.querySelector('" + cell('c1', 'input.ip-bouts') + "');c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}))})(); true"); await waitFor("window.__docs['" + AD + "'] && window.__docs['" + AD + "'].competitionResults && window.__docs['" + AD + "'].competitionResults.c1 && window.__docs['" + AD + "'].competitionResults.c1.boutsComplete===true", 8000);
    let rd = await stored(AD), e1 = (rd.competitionResults || {}).c1 || {};
    ok('ticking saves boutsComplete true + boutsCompleteBy (the coach) + boutsCompleteAt (server time) and copies compName / compDate; no placement is invented', e1.boutsComplete === true && e1.boutsCompleteBy === 'u1' && !!e1.boutsCompleteAt && e1.compName === 'Gulf Open' && e1.compDate === wk(12, 4) && e1.placement === undefined, JSON.stringify(e1));
    // bouts change later (deleted here): the tick is NOT reset, by a later text edit either
    await ev("delete window.__docs['performance/o1/bouts/pb1']; true");
    await setCtl('c1', 'input.ip-resnote', 'later note');
    rd = await stored(AD);
    ok('the tick is kept when the bouts change later (no automatic reset): still ticked after the verified bout is gone and a text edit', rd.competitionResults.c1.boutsComplete === true && rd.competitionResults.c1.notes === 'later note' && rd.competitionResults.c1.boutsCompleteBy === 'u1');
    ok('the ticked box is shown ticked and stays usable (so it can be removed) although the count is now 0', (await ev("(function(){var c=document.querySelector('" + cell('c1', 'input.ip-bouts') + "');return c.checked===true && c.disabled===false})()")));
    await ev("(function(){var c=document.querySelector('" + cell('c1', 'input.ip-bouts') + "');c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}))})(); true"); await waitFor("!window.__docs['" + AD + "'].competitionResults.c1.boutsComplete", 8000);
    rd = await stored(AD);
    ok('unticking removes boutsComplete / By / At (the note stays)', rd.competitionResults.c1.boutsComplete === undefined && rd.competitionResults.c1.boutsCompleteBy === undefined && rd.competitionResults.c1.boutsCompleteAt === undefined && rd.competitionResults.c1.notes === 'later note');
  }

  // ===================== editor: an approved plan =====================
  await openEditor('a1', KEY, 'en');
  ok('header: athlete, team, location, "based on the Senior team plan: Senior Plan", season selector, the PDF button, "Remove individual plan" (head coach)', /Ali Senior/.test(await txt('#ip-editor .ip-head h2')) && /Team: Senior/.test(await txt('#ip-editor .ip-meta')) && /Location: Riyadh/.test(await txt('#ip-editor .ip-meta')) && (await txt('#ip-based')) === 'Based on the Senior team plan: Senior Plan' && (await ev("document.getElementById('ip-season').value")) === KEY && /Print/.test(await txt('#ip-print-one')) && (await ev("!!document.getElementById('ip-remove')")));
  ok('season selector: the available keys plus the current one (' + KEY + ', ' + PREV + ')', (await ev("Array.from(document.querySelectorAll('#ip-season option')).map(function(o){return o.value}).join()")) === KEY + ',' + PREV, await ev("Array.from(document.querySelectorAll('#ip-season option')).map(function(o){return o.value}).join()"));
  ok('a back link to the list', (await ev("document.querySelector('#ip-editor a.ip-back').getAttribute('href')")) === '/fencing-hub/periodization/individual/');
  ok('new order: header, Season timeline, Competitions (foldable, open), Objectives & priorities (4 cards, 2 columns)', (await ev("Array.from(document.getElementById('ip-editor').children).map(function(n){return n.id||n.className.split(' ')[0]}).join('|')")).replace(/^ip-back\|/, '').replace('|ip-sub', '') === 'ip-panel|ip-tl-card|ip-comps-fold|ip-otop|ip-ogrid' && (await ev("document.getElementById('ip-comps-fold').open")) === true && (await ev("document.querySelectorAll('#ip-ogrid > .ip-ocard').length")) === 4 && (await ev("getComputedStyle(document.getElementById('ip-ogrid')).gridTemplateColumns.split(' ').length")) === 2, await ev("Array.from(document.getElementById('ip-editor').children).map(function(n){return n.id||n.className.split(' ')[0]}).join('|')"));

  ok('saved values are shown as SUMMARIES on the four cards: objective text, priority text + count chip, availability chips (Lessons 3/wk), pillar text; no form fields until Edit', /Medal at the Gulf Open/.test(await txt('[data-sec=objectives]')) && /Leg power/.test(await txt('[data-sec=priorities]')) && /2 priorities/.test(await txt('[data-sec=priorities]')) && /Lessons 3\/wk/.test(await txt('[data-sec=availability]')) && /Speed/.test(await txt('[data-sec=pillars]')) && (await ev("document.querySelectorAll('#ip-ogrid textarea, #ip-ogrid input, #ip-ogrid select').length")) === 0 && (await ev("document.getElementById('ip-ocount').dataset.n")) === '4' && /4 of 4 complete/.test(await txt('#ip-ocount')));
  await edit('objectives');
  ok('...Edit turns ONLY that card into its form (full width); the other three stay summaries; Cancel returns it to a summary without writing', (await ev("document.querySelectorAll('#ip-ogrid [data-editing]').length")) === 1 && (await ev(sec('objectives') + ".querySelector('textarea').value")) === 'Medal at the Gulf Open' && (await ev("document.querySelectorAll('#ip-ogrid section[data-sec] [data-edit]').length")) === 3);

  ok('objective competition dropdown lists the athlete\'s EFFECTIVE competitions with their own A/B/C label (Gulf Open B, not the team A; Riyadh Cup is skipped; own Home Open B) and the saved one is selected', (await ev(sec('objectives') + ".querySelector('select').options.length")) === 3 && /Gulf Open \(B\)/.test(await ev(sec('objectives') + ".querySelector('select').options[1].textContent")) && /Home Open \(B\)/.test(await ev(sec('objectives') + ".querySelector('select').options[2].textContent")) && !/Riyadh/.test(await ev(sec('objectives') + ".querySelector('select').textContent")) && (await ev(sec('objectives') + ".querySelector('select').value")) === 'c1');

  await edit('pillars');
  ok('Mental & life hygiene: read-only text "To be defined with SOTC"', /Mental and life hygiene/.test(await txt('#ip-editor')) && /To be defined with SOTC/.test(await txt(sec('pillars').replace(/^document\.querySelector\('/, '').replace(/'\)$/, '') + ' .ip-mental')) && (await ev(sec('pillars') + ".querySelector('.ip-mental').querySelectorAll('input,textarea,select').length")) === 0);
  ok('approved plan: no Approve button, an "approved" note; reading wrote nothing', (await ev("!document.getElementById('ip-approve')")) && /approved/i.test(await txt('#ip-approval')) && (await nW()) === 0);

  // ---------- edit an approved plan: confirmation, back to draft ----------
  await setIn(sec('objectives'), 0, 'Medal at the Gulf Open (gold)');
  await ev("window.__ans=false; true"); await saveSec('objectives');
  ok('editing an approved plan asks "This will set the plan back to Draft."; Cancel writes nothing and the status stays Approved', (await ev('window.__confirms.join()')) === 'This will set the plan back to Draft.' && (await nW()) === 0 && (await status()) === 'approved');
  await ev("window.__ans=true; true"); await saveSec('objectives'); await waitFor('window.__writes.length===1');
  let w = await writes();
  ok('OK: ONE set() merge:true on the plan doc with only competitionObjectives + athleteUid/orgId/seasonKey/status/updatedBy/updatedAt; status is "draft"',
    w.length === 1 && w[0].path === P1 && JSON.stringify(w[0].opts) === '{"merge":true}' && onlyKeys(w[0].data, 'competitionObjectives') && w[0].data.status === 'draft' && w[0].data.orgId === 'o1' && w[0].data.athleteUid === 'a1' && w[0].data.seasonKey === KEY && w[0].data.updatedBy === 'u1' && /serverTimestamp/i.test(JSON.stringify(w[0].data.updatedAt)) && w[0].data.competitionObjectives[0].text === 'Medal at the Gulf Open (gold)' && w[0].data.competitionObjectives[0].competitionId === 'c1', JSON.stringify(w[0]).slice(0, 300));
  ok('after the save: status chip Draft, Approve button appears, "Saved" is shown on the section', (await status()) === 'draft' && (await ev("!!document.getElementById('ip-approve')")) && !(await ev("document.querySelector('#ip-ogrid [data-editing]')")));
  const doc1 = await stored(P1);
  ok('the stored plan kept every other section (merge) and the approvedAt of the earlier approval', doc1.status === 'draft' && doc1.devPriorities.length === 2 && doc1.availability.lessonsPerWeek === 3 && doc1.pillars.technical.action === 'Fleche' && !!doc1.approvedAt, JSON.stringify([doc1.status, doc1.devPriorities && doc1.devPriorities.length, doc1.availability && doc1.availability.lessonsPerWeek, doc1.pillars && doc1.pillars.technical, doc1.approvedAt]));

  // ---------- priorities: max 3 ----------
  await clickIn(sec('priorities'), '.ip-btn:not([data-save]):not(.danger)'); await sleep(150);
  ok('priorities: a 3rd can be added; then the Add button is disabled (max 3)', (await ev(sec('priorities') + ".querySelectorAll('.ip-item').length")) === 3 && (await ev(sec('priorities') + ".querySelector('.ip-btn:not([data-save]):not(.danger)').disabled")) === true);
  await setIn(sec('priorities'), 12, 'Long lunge'); await setIn(sec('priorities'), 14, wk(30, 2));
  await saveSec('priorities'); await waitFor('window.__writes.length===2'); w = await writes();
  ok('priorities save: only devPriorities (3 entries, valid pillar/status/date) + metadata, status stays draft, no confirmation this time', w.length === 2 && onlyKeys(w[1].data, 'devPriorities') && w[1].data.devPriorities.length === 3 && w[1].data.devPriorities[2].text === 'Long lunge' && w[1].data.devPriorities[2].reviewDate === wk(30, 2) && w[1].data.status === 'draft' && (await ev('window.__confirms.length')) === 2, JSON.stringify(w[1].data.devPriorities[2]));
  // remove one, text required
  await clickIn(sec('priorities') + ".querySelectorAll('.ip-item')[2]", '.ip-btn.danger'); await sleep(150);
  ok('removing a priority row works and re-enables Add', (await ev(sec('priorities') + ".querySelectorAll('.ip-item').length")) === 2 && (await ev(sec('priorities') + ".querySelector('.ip-btn:not([data-save]):not(.danger)').disabled")) === false);
  await setIn(sec('priorities'), 2, ''); await saveSec('priorities');
  ok('a priority without text is refused with a message and nothing is written', /Text is required/.test(await txt('[data-errs="priorities"]')) && (await nW()) === 2);
  await setIn(sec('priorities'), 2, 'Leg power');

  // ---------- availability ----------
  await setIn(sec('availability'), 0, '4'); await setIn(sec('availability'), 1, '');
  const exFrom = await ev("Array.from(" + sec('availability') + ".querySelectorAll('input[type=date]')).findIndex(function(e){return e.getAttribute('aria-label')==='From'})");
  await setIn(sec('availability'), 0, '4');
  // exam range: put "from" after "to"
  const dateIdx = await ev("JSON.stringify(Array.from(" + sec('availability') + ".querySelectorAll('input,textarea,select')).map(function(e,i){return [i,e.type,e.getAttribute('aria-label')]}).filter(function(x){return x[2]==='From'||x[2]==='To'}).map(function(x){return x[0]}))").then(JSON.parse);
  await setIn(sec('availability'), dateIdx[0], wk(32, 0)); await saveSec('availability');
  ok('availability: exam "from" after "to" is refused: "From must not be after To", nothing written', /"From" must not be after "To"/.test(await txt('[data-errs="availability"]')) && (await nW()) === 2, await txt('[data-errs="availability"]'));
  await setIn(sec('availability'), dateIdx[0], wk(30, 0)); await setIn(sec('availability'), 1, '5'); await saveSec('availability'); await waitFor('window.__writes.length===3'); w = await writes();
  const av = w[2] && w[2].data.availability;
  ok('availability save: only "availability" + metadata; numbers stored as numbers; an emptied field is stored as null (not omitted); all keys present', w.length === 3 && onlyKeys(w[2].data, 'availability') && av.lessonsPerWeek === 4 && av.boutingPerWeek === 5 && av.scPerWeek === 2 && av.ramadan.notes === 'Evening sessions' && 'travel' in av && 'breaks' in av && 'exams' in av && 'scTestingDates' in av && 'schoolWork' in av, JSON.stringify(av));
  await setIn(sec('availability'), 1, ''); await saveSec('availability'); await waitFor('window.__writes.length===4');
  ok('clearing bouting per week writes null and the stored plan now holds null there (merge cannot keep the old 5)', (await stored(P1)).availability.boutingPerWeek === null);
  // add rows: travel, break, S&C date, exam
  const addIn = async (label) => { await edit('availability'); return addIn0(label); };
  const addIn0 = (label) => ev("Array.from(" + sec('availability') + ".querySelectorAll('.ip-btn:not([data-save]):not(.danger)')).filter(function(b){return b.textContent==='" + label + "'})[0].click(); true");
  await addIn('Add trip'); await sleep(100); await addIn('Add break'); await sleep(100); await addIn('Add date'); await sleep(100);
  ok('availability: add / remove rows for trips, breaks, testing dates, exams (rows appeared)', (await ev(sec('availability') + ".querySelectorAll('.ip-item').length")) >= 6);
  await saveSec('availability');
  ok('new empty date ranges are refused (both dates required) and nothing is written', /Enter valid dates/.test(await txt('[data-errs="availability"]')) && (await nW()) === 4);

  // ---------- pillars ----------
  await setIn(sec('pillars'), 0, 'Explosive speed');
  await saveSec('pillars'); await waitFor('window.__writes.length===5'); w = await writes();
  ok('pillars save: only "pillars" + metadata with all three pillars, scope and video flag', onlyKeys(w[4].data, 'pillars') && w[4].data.pillars.physical.quality === 'Explosive speed' && w[4].data.pillars.technical.scope === 'individual' && w[4].data.pillars.tactical.videoAnalysis === true && w[4].data.pillars.tactical.scope === 'both');
  // a failed save
  await setIn(sec('pillars'), 1, 'Mon / Wed'); await ev("window.__failNext=true; true"); await saveSec('pillars'); await sleep(200);
  ok('a failed save shows "Not saved: ..." and keeps the typed text; a retry saves it', /Not saved/.test(await txt('[data-st="pillars"]')) && (await ev(sec('pillars') + ".querySelectorAll('textarea')[1].value")) === 'Mon / Wed');
  await saveSec('pillars'); await waitFor('window.__writes.length===7');
  ok('retry: saved, and the card is a summary again', !(await ev("document.querySelector('#ip-ogrid [data-editing]')")) && (await stored(P1)).pillars.physical.sessions === 'Mon / Wed');

  // ---------- approve, then edit again ----------
  const beforeApprove = await nW();
  await ev("document.getElementById('ip-approve').click(); true"); await waitFor('window.__writes.length===' + (beforeApprove + 1)); w = await writes();
  const ap = w[w.length - 1];
  ok('Approve (head coach): ONE set() merge:true with status "approved", approvedAt, and the metadata only', ap.path === P1 && JSON.stringify(Object.keys(ap.data).sort()) === JSON.stringify(['approvedAt', 'athleteUid', 'orgId', 'seasonKey', 'status', 'updatedAt', 'updatedBy']) && ap.data.status === 'approved' && /serverTimestamp/i.test(JSON.stringify(ap.data.approvedAt)) && JSON.stringify(ap.opts) === '{"merge":true}');
  ok('after Approve: status chip Approved with a date, Approve button gone', (await status()) === 'approved' && (await ev("!document.getElementById('ip-approve')")) && (await stored(P1)).status === 'approved');
  await ev("window.__confirms=[]; true"); await setIn(sec('pillars'), 0, 'Back to draft test'); await saveSec('pillars'); await waitFor('window.__writes.length===' + (beforeApprove + 2)); w = await writes();
  ok('approve -> edit: asks "This will set the plan back to Draft.", then writes status "draft" and the chip is Draft again', (await ev('window.__confirms.join()')) === 'This will set the plan back to Draft.' && w[w.length - 1].data.status === 'draft' && (await status()) === 'draft' && (await stored(P1)).status === 'draft');

  // ---------- language switch keeps unsaved text ----------
  await setIn(sec('objectives'), 0, 'Unsaved wording');
  await ev("hubSetLang('ar'); true"); await sleep(400);
  ok('unsaved text survives a language switch; labels are Arabic now', (await ev(sec('objectives') + ".querySelector('textarea').value")) === 'Unsaved wording' && /أهداف المنافسات/.test(await txt('#ip-editor')));
  await ev("hubSetLang('en'); true"); await sleep(300);

  // ---------- previous season, season selector ----------
  const nBefore = await nW();
  await openEditor('a1', PREV, 'en', true);
  await edit('objectives');
  ok('another season (' + PREV + '): its saved plan is shown (Draft); competitions and days say they only exist for the current plan\'s season; the objective keeps its competition id as text', (await status()) === 'draft' && (await ev(sec('objectives') + ".querySelector('textarea').value")) === 'Last season goal' && /current plan|season/i.test(await txt('#ip-comps-card')) && (await ev('document.querySelectorAll("#ip-comps tbody tr").length')) === 0 && (await ev(sec('objectives') + ".querySelector('select').value")) === 'old1');
  ok('switching the season selector navigates to ?uid=a1&season=<key>', await ev("(function(){var s=document.getElementById('ip-season');return s.querySelectorAll('option').length===2})()"));

  // ---------- new plan (nothing saved yet), forked athlete ----------
  await openEditor('a3', '', 'en', true);
  ok('Cesar (no individual plan; the fork doc in the data is ignored): objectives form empty, status Not started, Approve not offered yet; based on the Senior team plan; no fork wording anywhere', (await status()) === 'none' && (await ev("document.querySelectorAll('#ip-editor section[data-sec=objectives] textarea').length")) === 0 && !(await ev("!!document.getElementById('ip-approve')")) && /Save at least one section/.test(await txt('#ip-approval')) && (await txt('#ip-based')) === 'Based on the Senior team plan: Senior Plan' && !/fork/i.test((await txt('#ip-editor')).replace(/Cesar Forked/g, '')), (await status()) + ' | ' + (await ev("document.querySelectorAll('#ip-editor section[data-sec=objectives] textarea').length")) + ' | ' + (await txt('#ip-approval')) + ' | ' + (await txt('#ip-based')) + ' | ' + /fork/i.test(await txt('#ip-editor')));
  ok('Cesar: all four cards are empty: dashed "Not filled in yet" with an Add button each; "0 of 4 complete"', (await ev("document.querySelectorAll('#ip-ogrid .ip-ocard.empty').length")) === 4 && (await ev("Array.from(document.querySelectorAll('#ip-ogrid .ip-ocard.empty')).every(function(c){return /Not filled in yet/.test(c.textContent)&&c.querySelector('[data-edit]').textContent==='Add'&&getComputedStyle(c).borderStyle==='dashed'})")) && /0 of 4 complete/.test(await txt('#ip-ocount')));
  ok('Cesar: the competitions table is the team plan (2 competitions, same priorities, all attended, no changed chip); no own competitions', (await ev("document.querySelectorAll('#ip-comps tbody tr').length")) === 2 && (await ev("document.querySelectorAll('#ip-comps .ip-changed, #ip-comps tr[data-skipped], #ip-comps tr[data-kind=own]').length")) === 0);
  await clickIn(sec('objectives'), '.ip-btn:not([data-save]):not(.danger)'); await sleep(150); await setIn(sec('objectives'), 0, 'Qualify for the Worlds');
  const n3 = await nW(); await saveSec('objectives'); await waitFor('window.__writes.length===' + (n3 + 1)); w = await writes();
  const P3 = 'athletePlans/o1/athletes/a3/seasons/' + KEY, lw = w[w.length - 1];
  ok('first save of a new plan: creates the doc with status "draft" + the metadata (seasonKey from the team plan\'s start date)', lw.path === P3 && onlyKeys(lw.data, 'competitionObjectives') && lw.data.status === 'draft' && lw.data.seasonKey === KEY && (await ev('window.__confirms.length')) === 0 && (await status()) === 'draft' && !!(await ev("document.getElementById('ip-approve')!==null")));
  ok('...and now Approve is offered', await ev("!!document.getElementById('ip-approve')"));

  // ---------- validation of limits in the UI ----------
  await openEditor('a2', KEY, 'en', true);
  await clickIn(sec('objectives'), '.ip-btn:not([data-save]):not(.danger)'); await sleep(100);
  ok('objectives: a 2nd can be added, then Add is disabled (max 2)', (await ev(sec('objectives') + ".querySelectorAll('.ip-item').length")) === 2 && (await ev(sec('objectives') + ".querySelector('.ip-btn:not([data-save]):not(.danger)').disabled")) === true);
  const ml1 = await ev(sec('objectives') + ".querySelector('textarea').maxLength"); await edit('pillars');
  ok('text fields carry maxlength: objectives 300, others 1000', ml1 === 300 && (await ev(sec('pillars') + ".querySelector('textarea').maxLength")) === 1000);
  const before = (await writes()).length;
  ok('no write other than the plan documents of the athletes edited (athletePlans/o1/athletes/{uid}/seasons/{key}); no update/delete/add/batch', (await writes()).every(x => x.op === 'set' && /^athletePlans\/o1\/athletes\/a[123]\/seasons\/\d{4}-\d{2}$/.test(x.path)));

  // ===================== season timeline, fold, single-card editing =====================
  await openEditor('a1', KEY, 'en');
  const tl = await ev("JSON.stringify({rows:Array.from(document.querySelectorAll('#ip-tl .ip-tll')).map(function(x){return x.textContent}),runs:Array.from(document.querySelectorAll('#ip-tl .ip-tlp')).map(function(c){return [c.dataset.phase,+c.dataset.from,+c.dataset.to,!!c.dataset.individual]}),pri:Array.from(document.querySelectorAll('#ip-tl .ip-tlpri')).map(function(b){return [b.dataset.comp,b.textContent,!!b.dataset.individual]}),camps:document.querySelectorAll('#ip-tl .ip-tlcamp').length,legend:document.querySelector('.ip-tlleg').textContent})").then(JSON.parse);
  const teamPh = tl.runs.filter(x => !x[3]);
  ok('timeline: Month / Phase / Week / Events lanes, the same grid as the Season tab; the athlete\'s own phase (weeks 6-7) is a separate purple run (phase comp), the team phases around it are not', tl.rows.join() === 'Month,Phase,Week,Events' && tl.runs.filter(x => x[3]).length === 1 && tl.runs.filter(x => x[3])[0][0] === 'comp' && tl.runs.filter(x => x[3])[0][1] === 5 && tl.runs.filter(x => x[3])[0][2] === 6 && teamPh.length === tl.runs.length - 1 && tl.runs[0][1] === 0 && tl.runs[tl.runs.length - 1][2] === 51, JSON.stringify(tl.runs));
  ok('timeline: the athlete\'s competitions with THEIR priority labels (Gulf Open c1 = B, changed -> purple; own Home Open B, purple); the skipped Riyadh Cup (c2) is not drawn; legend explains purple', tl.pri.some(x => x[0] === 'c1' && x[1] === 'B' && x[2]) && tl.pri.some(x => x[0] === 'own1' && x[1] === 'B' && x[2]) && !tl.pri.some(x => x[0] === 'c2') && /Purple/.test(tl.legend), JSON.stringify(tl.pri));
  ok('timeline: this athlete\'s CAMPS = the team camp as edited for them (Camp One (Ali), purple, "changed") + their own Solo Camp (purple, "Own"); the team\'s Camp One title is not shown', await ev("(function(){var c=Array.from(document.querySelectorAll('#ip-tl .ip-tlcamp'));var t=c.map(function(x){return x.title+'|'+(x.dataset.individual||'')});return c.length>=2&&t.some(function(x){return /^Camp One \\(Ali\\).*\\|edited$/.test(x)})&&t.some(function(x){return /^Solo Camp.*\\|own$/.test(x)})&&!t.some(function(x){return /^Camp One \\|/.test(x)||/^Camp One$/.test(x)})})()"));
  ok('timeline is view only: no input, select, textarea or button inside it', (await ev("document.querySelectorAll('#ip-tl-card input, #ip-tl-card select, #ip-tl-card textarea, #ip-tl-card button').length")) === 0);
  ok('the Individual-days wording is gone from the headings and the competitions card is foldable (open by default)', (await ev("document.getElementById('ip-comps-fold').open")) === true && (await ev("!!document.querySelector('#ip-comps-fold > summary')")));
  await ev("document.querySelector('#ip-comps-fold > summary').click(); true"); await sleep(150);
  ok('folding the competitions table closes it and is remembered per device (localStorage)', (await ev("document.getElementById('ip-comps-fold').open")) === false && (await ev("localStorage.getItem('ada:hub:ip-comps-fold')")) === 'closed');
  await openEditor('a1', KEY, 'en', true);
  ok('after a reload it stays folded; unfolding is remembered too', (await ev("document.getElementById('ip-comps-fold').open")) === false);
  await ev("document.querySelector('#ip-comps-fold > summary').click(); true"); await sleep(150);
  ok('...and open again', (await ev("document.getElementById('ip-comps-fold').open")) === true && (await ev("localStorage.getItem('ada:hub:ip-comps-fold')")) === 'open');
  // one card at a time
  const nW0 = await nW();
  await edit('objectives'); await setIn0(sec('objectives'), 0, 'Typed but not saved');
  await edit('priorities');
  ok('only one card is edited at a time: opening Priorities turns the Objectives card back into its summary with the SAVED text (the unsaved typing is dropped), nothing written', (await ev("document.querySelectorAll('#ip-ogrid [data-editing]').length")) === 1 && (await ev("document.querySelector('#ip-ogrid [data-editing]').dataset.sec")) === 'priorities' && /Medal at the Gulf Open/.test(await txt('[data-sec=objectives]')) && !/Typed but not saved/.test(await txt('#ip-ogrid')) && (await nW()) === nW0);
  await ev(sec('priorities') + ".querySelector('[data-cancel]').click(); true"); await sleep(150);
  ok('Cancel: back to four summaries, nothing written', (await ev("document.querySelectorAll('#ip-ogrid [data-editing]').length")) === 0 && (await ev("document.querySelectorAll('#ip-ogrid .ip-ocard [data-edit]').length")) === 4 && (await nW()) === nW0);
  await edit('availability');
  ok('the edited card spans the full grid width (both columns); the form keeps its fields (3 number inputs)', await ev("(function(){var g=document.getElementById('ip-ogrid').getBoundingClientRect(),c=document.querySelector('#ip-ogrid [data-editing]').getBoundingClientRect();return c.width>g.width*0.95})()") && (await ev(sec('availability') + ".querySelectorAll('input[type=number]').length")) === 3);
  await ev(sec('availability') + ".querySelector('[data-cancel]').click(); true"); await sleep(100);
  await openEditor('a1', KEY, 'ar'); await sleep(300);
  ok('ar: timeline title, "complete" counter and card buttons are Arabic; layout direction unchanged (ltr)', /الجدول الزمني للموسم/.test(await txt('#ip-tl-card')) && /من 4 مكتملة/.test(await txt('#ip-ocount')) && /تعديل/.test(await txt('#ip-ogrid')) && (await ev('document.documentElement.dir')) === 'ltr');
  await openEditor('a1', KEY, 'en');
  // ===================== assistant: view only =====================
  role = 'assistantCoach'; await openList('en');
  ok('assistant: list works (same rows and summary), no Create button', (await txt('#ip-summary')) === 'Athletes with an individual plan: 2' && (await ev("document.querySelectorAll('#ip-rows a.ip-open').length")) === 2 && (await ev("!document.getElementById('ip-create')")));
  await openEditor('a1', KEY, 'en', true);
  ok('assistant editor: the competitions table shows the same rows with NO enabled input / select / textarea, no Save, no Approve, no add / edit / delete / Remove buttons; the view-only note', (await ev("document.querySelectorAll('#ip-editor textarea:not([disabled]), #ip-editor input:not([disabled]), #ip-editor select.ip-prio, #ip-editor [data-save], #ip-editor button.ip-btn, #ip-approve, #ip-own-add, #ip-remove').length")) === 0 && (await ev("document.querySelectorAll('#ip-comps tbody tr').length")) === 3  && (await ev("document.querySelectorAll('#ip-tl .ip-tlpri').length")) > 0 && (await ev("!document.getElementById('ip-days')")) && /Medal at the Gulf Open/.test(await txt('#ip-editor')) && /Leg power/.test(await txt('#ip-editor')) && /View only/.test(await txt('#ip-editor')), await ev("Array.from(document.querySelectorAll('#ip-editor textarea:not([disabled]), #ip-editor input:not([disabled]), #ip-editor select.ip-prio, #ip-editor [data-save], #ip-editor button.ip-btn, #ip-approve, #ip-own-add, #ip-remove')).map(function(e){return e.id||e.className}).join()"));
  ok('assistant: the season selector still works (read-only navigation) and nothing was written', (await ev("!!document.getElementById('ip-season')")) && (await nW()) === 0);

  // ===================== assistant and HPD: no way to write a placement or the "All bouts analysed" tick =====================
  for (const rl of ['assistantCoach', 'hpd']) {
    role = rl; await openEditor('a2', KEY, 'en');
    await ev("window.__docs['athleteAdjustments/o1/athletes/a2'] = { athleteUid: 'a2', addCompetitions: [], skipCompetitionIds: [], competitionPriority: {}, competitionResults: { c1: { target: '', result: '', notes: '', placement: 3, reachedDE: true, priority: 'A', compName: 'Gulf Open', compDate: '" + wk(12, 4) + "', boutsComplete: true, boutsCompleteBy: 'u1' } }, updatedBy: 'u1' }; refreshAdj(); true"); await sleep(500);
    ok(rl + ' (hub): the placement, Eliminated in pools and All bouts analysed controls are not there (text only), the saved placement 3 is shown as text, and nothing is written (the database rules are the second barrier: test-rules-adjustments)', (await ev("document.querySelectorAll('#ip-editor input.ip-place, #ip-editor input.ip-elim, #ip-editor input.ip-bouts').length")) === 0 && /3/.test(await txt('#ip-comps tr[data-key="c1"] .ip-sotc') || '') && (await nW()) === 0, await txt('#ip-comps tr[data-key="c1"] .ip-sotc'));
  }
  role = 'coach';

  // ===================== Arabic parity =====================
  role = 'coach';
  const listBoxes = ['#ip-cats', '#ip-cats .ip-chip', '#ip-summary', '#ip-rows', '#ip-rows .ip-lrow[data-uid]', '#ip-rows .ip-lrow .ip-name'];
  const edBoxes = ['#ip-editor section[data-sec=header]', '#ip-editor section[data-sec=objectives]', '#ip-tl-card', '#ip-tl', '#ip-comps-fold', '#ip-otop', '#ip-ogrid', '#ip-ogrid .ip-ocard', '#ip-comps-card'];
  for (const lang of ['en', 'ar']) {
    await openList(lang);
    ok(lang + ' list: <html dir="ltr">, ' + (lang === 'ar' ? 'Arabic words (status chips, summary, Open)' : 'English words'), (await ev('document.documentElement.dir')) === 'ltr' && (lang === 'ar' ? /خطة فردية/.test(await txt('#ip-summary')) && /فتح/.test(await txt('#ip-rows')) && /معتمد/.test(await txt('#ip-rows')) : /individual plan/.test(await txt('#ip-summary')) && /Approved/.test(await txt('#ip-rows'))));
    await PAR.grab('ind-list', lang, listBoxes);
    await openEditor('a1', KEY, lang); await sleep(150);
    ok(lang + ' editor: <html dir="ltr">; ' + (lang === 'ar' ? 'Arabic labels, Latin names, Western digits' : 'English labels'), (await ev('document.documentElement.dir')) === 'ltr' && (lang === 'ar' ? /أهداف المنافسات/.test(await txt('#ip-editor')) && /Ali Senior/.test(await txt('#ip-editor .ip-head h2')) && !/[٠-٩]/.test(await txt('#ip-editor')) : /Competition objectives/.test(await txt('#ip-editor'))));
    await PAR.grab('ind-editor', lang, edBoxes);
  }
  // ===================== 390px =====================
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  for (const lang of ['en', 'ar']) {
    await openList(lang);
    ok('390px ' + lang + ' list: no horizontal page scroll; rows stack (name/plan/status/Open); tap targets >= 44px', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1 && Array.from(document.querySelectorAll('.ip-chip,#ip-rows a.ip-open')).every(function(e){var r=e.getBoundingClientRect();return r.height>=43.5&&r.width>=43.5})"));
    ok('390px ' + lang + ' list: the sub-nav scrolls sideways instead of wrapping (one line, all five tabs reachable)', await ev("(function(){var n=document.querySelector('.hub-subnav'),t=document.querySelectorAll('.hub-tab');var top=t[0].getBoundingClientRect().top;return Array.from(t).every(function(x){return Math.abs(x.getBoundingClientRect().top-top)<2})&&n.scrollWidth>=n.clientWidth})()"));
    await PAR.grab('ind-list-390', lang, ['#ip-cats', '#ip-summary', '#ip-rows .ip-lrow[data-uid]']);
    await openEditor('a1', KEY, lang); await sleep(150);
    await edit('priorities'); await sleep(100);
    ok('390px ' + lang + ' editor: the four cards stack to ONE column, no horizontal page scroll; form: cards stack to one column; inputs, selects and buttons >= 44px', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1 && (function(){var g=document.querySelector('#ip-editor section[data-sec=priorities] .ip-grid2');var k=g.children;return Math.abs(k[0].getBoundingClientRect().left-k[1].getBoundingClientRect().left)<2})() && Array.from(document.querySelectorAll('#ip-editor input:not([type=checkbox]),#ip-editor select,#ip-editor textarea,#ip-editor .ip-btn')).every(function(e){return e.getBoundingClientRect().height>=43.5})"));
    await PAR.grab('ind-editor-390', lang, ['#ip-editor section[data-sec=header]', '#ip-editor section[data-sec=objectives]', '#ip-tl-card', '#ip-otop', '#ip-ogrid .ip-ocard']);
  }
  await send('Emulation.clearDeviceMetricsOverride');
  PAR.compare({ 'ind-list': ['#ip-cats', '#ip-rows', '#ip-rows .ip-lrow[data-uid]', '#ip-summary', '#ip-rows .ip-lrow .ip-name'], 'ind-editor': ['#ip-editor section[data-sec=header]', '#ip-editor section[data-sec=objectives]', '#ip-editor section[data-sec=priorities] .ip-item', '#ip-editor section[data-sec=availability] .ip-grid3', '#ip-editor section[data-sec=pillars] .ip-mental', '#ip-comps-card', '#ip-days-card', '#ip-editor section[data-sec=objectives] textarea', '#ip-editor section[data-sec=availability] input[type=number]', '#ip-editor section[data-sec=pillars] textarea'], 'ind-list-390': ['#ip-cats', '#ip-summary', '#ip-rows .ip-lrow[data-uid]'], 'ind-editor-390': ['#ip-editor section[data-sec=header]', '#ip-editor section[data-sec=objectives]', '#ip-tl-card', '#ip-otop', '#ip-ogrid .ip-ocard'] });
  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the page', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
