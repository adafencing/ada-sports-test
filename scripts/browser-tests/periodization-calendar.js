// Real Chrome (CDP): the Calendar view of the Season and Mesocycle pages (view only, printable) with a stubbed gate + fake Firestore and a fake Firestore (transactions, range queries) that records every write.
// Run with the repo served on :5500 (see home.js header for the serve config).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9462; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 260))); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- fixture: dates relative to today. Week index 10 (W11) is the current week; the season starts on a Sunday 70-76 days ago ----
function buildFixture() {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 70);
  var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - t0.getDay());   // the SUNDAY on or before (fencing weeks start on Sunday); today is in week 10
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  var phases = []; function run(p, n) { for (var i = 0; i < n; i++) phases.push(p); }
  run('off', 2); run('prep', 8); run('phys', 5); run('precomp', 3); run('comp', 5); run('trans', 2); while (phases.length < 52) phases.push('none');
  var REST = function () { return [{ id: 'rest', type: 'rest', duration: 0, rpe: 0, label: '', recommended: true }]; };
  var docs = {};
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'o1', assignedAthletes: null };
  docs['users/as1'] = { name: 'Assist Coach', role: 'assistantCoach', orgId: 'o1', coachId: 'u1' };
  docs['users/hp1'] = { name: 'Director', role: 'hpd', orgId: 'o1' };
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'o1', team: 'Senior' };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'o1', team: 'Senior' };
  docs['users/a3'] = { name: 'Cesar Senior', role: 'athlete', orgId: 'o1', team: 'Senior' };
  docs['users/a4'] = { name: 'Dina Junior', role: 'athlete', orgId: 'o1', team: 'U20' };
  var blocks = [['m1', 'OFF', 'off', 0, 1], ['m2', 'GP-1', 'prep', 2, 5], ['m3', 'GP-2', 'prep', 6, 9], ['m4', 'SP-1', 'phys', 10, 14], ['m5', 'PC-1', 'precomp', 15, 17], ['m6', 'C-1', 'comp', 18, 22], ['m7', 'T-1', 'trans', 23, 24]]
    .map(function (b) { return { id: b[0], code: b[1], phase: b[2], startWeek: b[3], endWeek: b[4], objective: '', notes: '' }; });
  // ONE Senior plan (the default): the Season / Mesocycle pages and the Weekly plan page therefore show the same template
  docs['seasonTemplates/o1/templates/T0'] = { name: 'Senior Plan', team: 'Senior', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {}, mesocycles: blocks, updatedAt: '2026-01-01T00:00:00.000Z',
    competitions: [
      { id: 'c1', title: 'Gulf Open', location: 'Doha', startDate: wk(12, 4), endDate: wk(12, 6), importance: 5, priority: 'A' },
      { id: 'c2', title: 'Beta Cup', location: 'Riyadh', startDate: wk(16, 1), endDate: wk(16, 1), importance: 3, priority: 'B' },
      { id: 'c3', title: 'Gamma Trophy', location: 'Dammam', startDate: wk(20, 2), endDate: wk(20, 3), priority: 'C' },
      { id: 'c4', title: 'Delta Derived', location: 'Jeddah', startDate: wk(22, 0), endDate: wk(22, 0), importance: 5 }],
    camps: [{ id: 'k1', title: 'Camp One', type: 'national', startDate: wk(6, 0), endDate: wk(6, 4) }, { id: 'k2', title: 'Camp Two', type: 'international', startDate: wk(8, 1), endDate: wk(8, 3) }] };
  docs['seasonTemplates/o1/templates/T2'] = { name: 'U20 Plan', team: 'U20', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'prep'; }), competitions: [], camps: [] };
  // week 11 (in SP-1) is SAVED by ADA / the hub; week 12 (the Gulf Open week) is NOT saved: the recommended 5+1 + the competition overrides
  docs['seasonTemplates/o1/templates/T0/microcycles/week_11'] = { weekIdx: 11, updatedAt: '2026-02-02T10:00:00.000Z', updatedBy: 'ada-user', plan: {
    Sun: [{ id: 's1', type: 'technical', label: 'AM Special drill', duration: 50, rpe: 7, recommended: false }, { id: 's2', type: 'strength', label: 'PM S&C', duration: 60, rpe: 8, recommended: false }],
    Mon: [{ id: 's3', type: 'conditioning', label: 'Run', duration: 40, rpe: 6, recommended: false }], Tue: REST(), Wed: REST(), Thu: [{ id: 's4', type: 'tactical', label: 'PM Tactical', duration: 70, rpe: 7, recommended: false }], Fri: REST(), Sat: REST() } };
  // executed (past weeks 8 and 9: GP-2): a1 + a2 logged, a3 did not
  [[8, 1, 300], [8, 3, 200], [9, 0, 150], [9, 2, 450]].forEach(function (x) { docs['checkins/a1/sessions/' + wk(x[0], x[1])] = { date: wk(x[0], x[1]), tl: x[2] }; });
  docs['checkins/a2/sessions/' + wk(8, 1)] = { date: wk(8, 1), sessions: [{ tl: 100 }, { tl: 100 }] }; docs['checkins/a2/sessions/' + wk(9, 2)] = { date: wk(9, 2), tl: 250 };
  docs['weekNotes/o1/targets/tpl_T0/weeks/week_9'] = { weekPriority: 'Build volume', monitoringNote: '', adjustment: '', orgId: 'o1' };
  return { docs: docs, wk: wk, phases: phases };
}
let EXTRA = {};                                  // comments carried from one page load to the next (the fake Firestore is rebuilt on every load)
const UIDS = { coach: 'u1', assistantCoach: 'as1', hpd: 'hp1' };
const FAKE_GATE = (role) => `
(function () {
  var buildFixture = ${buildFixture.toString()};
  var FX = buildFixture();
  window.__docs = JSON.parse(JSON.stringify(FX.docs)); Object.assign(window.__docs, JSON.parse(${JSON.stringify(JSON.stringify(EXTRA))}));
  window.__writes = []; window.__tx = 0; window.__confirms = []; window.__confirmAnswer = true;
  window.confirm = function (m) { window.__confirms.push(m); return window.__confirmAnswer; };
  function snap(p, data) { return { id: p.split('/').pop(), exists: !!data, data: function () { return JSON.parse(JSON.stringify(data)); } }; }
  function direct(prefix) { return Object.keys(window.__docs).filter(function (k) { return k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0; }); }
  function mkdoc(p) { return { path: p, collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { return Promise.resolve(snap(p, window.__docs[p] || null)); },
    set: function (d, o) { window.__writes.push({ op: 'set', path: p, data: JSON.parse(JSON.stringify(d)), opts: o || null }); window.__docs[p] = (o && o.merge) ? Object.assign({}, window.__docs[p] || {}, JSON.parse(JSON.stringify(d))) : JSON.parse(JSON.stringify(d)); return Promise.resolve(); },
    update: function (d) { window.__writes.push({ op: 'update', path: p, data: JSON.parse(JSON.stringify(d)) }); window.__docs[p] = Object.assign({}, window.__docs[p] || {}, JSON.parse(JSON.stringify(d))); return Promise.resolve(); },
    delete: function () { window.__writes.push({ op: 'delete', path: p }); delete window.__docs[p]; return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + (id || ('auto' + (window.__auto = (window.__auto || 0) + 1)))); },
      add: function (d) { var id = 'cm' + (window.__auto = (window.__auto || 0) + 1) + Date.now().toString(36); window.__writes.push({ op: 'add', path: p + '/' + id, data: JSON.parse(JSON.stringify(d)) }); window.__docs[p + '/' + id] = JSON.parse(JSON.stringify(d)); return Promise.resolve({ id: id }); },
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
  window.ADA_USER = { uid: '${UIDS[role]}', role: '${role}', orgId: 'o1', name: 'Coach', email: 'c@x', discipline: 'fencing', assignedAthletes: null };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

// ---- expectations computed in node, independently of the page ----
const FX = buildFixture(), D = FX.docs, wk = FX.wk;
const CW = 10, DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TODAY_KEY = DAYS[new Date().getDay()];
const D9 = 'seasonTemplates/o1/templates/T1/microcycles/week_9', D10 = 'seasonTemplates/o1/templates/T1/microcycles/week_10', D11 = 'seasonTemplates/o1/templates/T1/microcycles/week_11';
const dayLoadOf = arr => arr.filter(s => s.type !== 'rest').reduce((t, s) => t + s.duration * s.rpe, 0);

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpcal-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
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
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(120); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const setW = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h || 900, deviceScaleFactor: 1, mobile: w < 600 });
  const txt = sel => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");return e?e.textContent.replace(/\\s+/g,' ').trim():null})()");
  const count = sel => ev("document.querySelectorAll(" + JSON.stringify(sel) + ").length");
  const click = sel => ev("document.querySelector(" + JSON.stringify(sel) + ").click(); true");
  const where = () => ev('location.pathname + location.search + location.hash');
  const SEASON = '/fencing-hub/periodization/season/', MESO = '/fencing-hub/periodization/mesocycle/', WEEKS = '/fencing-hub/periodization/weeks/';
  async function open(url, lang, o) {
    o = o || {};
    await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(200);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); localStorage.setItem('ts:periodization:seasonCategory','Senior'); localStorage.removeItem('ts:periodization:weeklyWeek'); " + (o.view ? "localStorage.setItem('" + o.view[0] + "','" + o.view[1] + "'); " : "localStorage.removeItem('ada:fencing:seasonView'); localStorage.removeItem('ada:fencing:mesoView'); ") + "true");
    await send('Page.navigate', { url: BASE + url }); await sleep(400);
    return waitFor(o.ready, 20000);
  }
  const SEASON_READY_TL = "document.querySelectorAll('a.sx-wk').length===52 && !!document.getElementById('hub-view-calendar')";
  const SEASON_READY_CAL = "document.querySelectorAll('a.sc-d').length>300";
  const MESO_READY = "document.querySelectorAll('.ms-card').length>0 && !!document.getElementById('hub-view-calendar')";
  const MESO_READY_CAL = "document.querySelectorAll('.mc-row').length>0";

  // ---- expectations computed here, independently of the pages ----
  const vm = require('vm'), fs2 = require('fs'), path2 = require('path');
  const hctx = vm.createContext({ Number, Math, Date, String, Array, Object, JSON, RegExp, parseInt, Promise }); vm.runInContext(fs2.readFileSync(path2.resolve(__dirname, '..', '..', 'fencing-hub/assets/hub-planned.js'), 'utf8') + ';this.HP = HubPlanned;', hctx);
  const HP = hctx.HP, FX = buildFixture(), T0 = FX.docs['seasonTemplates/o1/templates/T0'], START = T0.startDate, wkd = FX.wk;
  const pISO = s => { const p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); };
  const fISO = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const plus = (iso, n) => { const d = pISO(iso); return fISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
  const ANCHOR = fISO(HP.seasonAnchor(START)), LAST = plus(ANCHOR, 52 * 7 - 1);
  const wIdx = iso => HP.weekIndexForDate(START, iso);
  const PH = { none: '#94a3b8', off: '#64748b', prep: '#3b82f6', phys: '#8b5cf6', precomp: '#f59e0b', comp: '#FF6F61', trans: '#10b981' };
  const rgb = hex => { const h = hex.replace('#', ''); return 'rgb(' + parseInt(h.substr(0, 2), 16) + ', ' + parseInt(h.substr(2, 2), 16) + ', ' + parseInt(h.substr(4, 2), 16) + ')'; };
  const MONTHS = []; { const s = pISO(START), e = pISO(LAST); for (let y = s.getFullYear(), m = s.getMonth(); y < e.getFullYear() || (y === e.getFullYear() && m <= e.getMonth()); m++) { if (m > 11) { m = 0; y++; } MONTHS.push(y + '-' + String(m + 1).padStart(2, '0')); } }
  const SEASON_DAYS = []; MONTHS.forEach(mm => { const [y, m] = mm.split('-').map(Number); for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) { const iso = mm + '-' + String(d).padStart(2, '0'), w = wIdx(iso); SEASON_DAYS.push({ iso, w, inSeason: w >= 0 && w < 52 }); } });
  const rangeDates = (a, b) => { const o = []; for (let d = a; d <= b; d = plus(d, 1)) o.push(d); return o; };
  const COMP_EXP = {}; [['c1', 'A'], ['c2', 'B'], ['c3', 'C'], ['c4', 'A']].forEach(([id, p]) => { const c = T0.competitions.find(x => x.id === id); rangeDates(c.startDate, c.endDate).forEach(d => { COMP_EXP[d] = p; }); });
  const CAMP_EXP = {}; T0.camps.forEach(c => rangeDates(c.startDate, c.endDate).forEach(d => { CAMP_EXP[d] = c.type; }));
  const MESO_EXP = {}; T0.mesocycles.forEach(b => { MESO_EXP[wkd(b.startWeek, 0)] = b.code; });
  const TODAY = fISO(new Date());
  const HUB_COLORS = { fencing: '#3b82f6', sc: '#ef4444', recovery: '#94a3b8', competition: '#FF6F61', activation: '#f59e0b' };
  const grp = t => t === 'competition' ? 'competition' : t === 'recovery' ? 'recovery' : (t === 'strength' || t === 'conditioning') ? 'sc' : 'fencing';
  const DAYK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const savedPlan = w => { const d = FX.docs['seasonTemplates/o1/templates/T0/microcycles/week_' + w]; return d && d.plan && Object.keys(d.plan).length ? d.plan : null; };
  const planOfWeek = w => savedPlan(w) || HP.recommendedPlan(T0, w);
  function expectedDay(w, i) {                                   // what the Weekly plan / Attendance resolve for that date, as chips
    const iso = plus(wkd(w, 0), i), plan = planOfWeek(w), ents = (plan[DAYK[i]] || []).filter(x => x && x.type !== 'rest');
    return { iso, load: ents.reduce((t, x) => t + (x.duration || 0) * (x.rpe || 0), 0), chips: ents.map(x => x.type === 'competition' ? { text: 'Competition ' + (COMP_EXP[iso] || ''), group: 'competition' } : { text: x.label || x.type, group: /^\s*(AM|PM)?\s*Activation\s*$/i.test(x.label || '') ? 'activation' : grp(x.type) }) };
  }

  // =================================================== SEASON ===================================================
  role = 'coach';
  await open(SEASON, 'en', { ready: SEASON_READY_TL });
  ok('season: a "Timeline | Calendar" switch at the top-right of the page (segmented control with the ti-timeline / ti-calendar icons) and a Print button; the Timeline is the default and is unchanged',
    eq(await ev("Array.from(document.querySelectorAll('#sx-viewbar .hub-seg button')).map(function(b){return b.textContent.trim()+':'+b.getAttribute('aria-pressed')+':'+(b.querySelector('svg').getAttribute('class')||'')})"), ['Timeline:true:ti ti-timeline', 'Calendar:false:ti ti-calendar'])
    && (await txt('#hub-view-print')) === 'Print' && await ev("(function(){var r=document.getElementById('sx-viewbar').getBoundingClientRect(),m=document.querySelector('.hub-main').getBoundingClientRect();return r.right>=m.right-24&&r.top<m.top+120})()")
    && (await ev("document.getElementById('sx-tl').style.display")) === '' && (await ev("document.getElementById('sx-calpanel').style.display")) === 'none' && (await count('#sx-grid .sx-c')) > 100);
  await click('#hub-view-calendar'); await waitFor(SEASON_READY_CAL);
  ok('season: Calendar shows only the calendar (the timeline, the tables and every edit control are hidden - view only even for the head coach); the choice is stored per device (ada:fencing:seasonView)',
    (await ev("document.getElementById('sx-tl').style.display")) === 'none' && (await ev("document.getElementById('sx-calpanel').style.display")) === '' && (await ev("localStorage.getItem('ada:fencing:seasonView')")) === 'calendar'
    && (await count('#sx-calpanel button, #sx-calpanel input, #sx-calpanel select, #sx-calpanel textarea')) === 0 && (await ev("getComputedStyle(document.getElementById('sx-header').querySelector('.sx-note')||document.body).display")) !== undefined);
  await open(SEASON, 'en', { ready: SEASON_READY_CAL, view: ['ada:fencing:seasonView', 'calendar'] });
  ok('season: the choice is remembered after a reload (still the Calendar, the switch shows it)', (await ev("document.querySelector('#hub-view-calendar').getAttribute('aria-pressed')")) === 'true' && (await ev("document.getElementById('sx-tl').style.display")) === 'none');
  ok('season: one month grid for every month from the season start month to the end month (' + MONTHS.length + '), each titled "<Month> <year>"', eq(await ev("Array.from(document.querySelectorAll('.sc-month')).map(function(m){return m.dataset.month})"), MONTHS)
    && eq(await ev("Array.from(document.querySelectorAll('.sc-mh')).map(function(m){return m.textContent})"), MONTHS.map(mm => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(+mm.slice(0, 4), +mm.slice(5) - 1, 1)))));
  ok('season: every month has a Sun..Sat header and its days in the right columns (the 1st sits under the weekday it falls on)', await ev("Array.from(document.querySelectorAll('.sc-month')).every(function(m){var wd=Array.from(m.querySelectorAll('.sc-wd')).map(function(x){return x.textContent});var first=m.querySelector('.sc-grid').children[7+new Date(+m.dataset.month.slice(0,4),+m.dataset.month.slice(5)-1,1).getDay()];return wd.join()==='Sun,Mon,Tue,Wed,Thu,Fri,Sat'&&first&&first.dataset.date.slice(8)==='01'&&parseInt(first.textContent,10)===1})"));
  ok('season: ' + SEASON_DAYS.filter(d => d.inSeason).length + ' day cells are links (the season days of those months); days outside the 52 weeks stay blank (no colour, no link)',
    (await count('a.sc-d')) === SEASON_DAYS.filter(d => d.inSeason).length && (await count('span.sc-d.out')) === SEASON_DAYS.filter(d => !d.inSeason).length && await ev("Array.from(document.querySelectorAll('span.sc-d.out')).every(function(c){return getComputedStyle(c).backgroundColor==='rgba(0, 0, 0, 0)'})"));
  const cells = await ev("JSON.stringify(Array.from(document.querySelectorAll('a.sc-d')).map(function(a){return [a.dataset.date,a.dataset.phase,getComputedStyle(a).backgroundColor,a.getAttribute('href'),a.dataset.camp||'',a.dataset.meso||'',a.dataset.comp||'']}))").then(JSON.parse);
  const expPhase = d => T0.weekPhases[wIdx(d)];
  ok('season: EVERY season day carries its week\'s phase colour from template.weekPhases (' + cells.length + ' days checked, same colours as the Timeline)', cells.every(c => c[1] === expPhase(c[0]) && c[2] === rgb(PH[expPhase(c[0])])), JSON.stringify(cells.filter(c => c[1] !== expPhase(c[0]) || c[2] !== rgb(PH[expPhase(c[0])])).slice(0, 2)));
  { const firstDay = SEASON_DAYS.find(d => d.inSeason).iso, lastDay = LAST, c1 = cells.find(c => c[0] === firstDay), c2 = cells.find(c => c[0] === lastDay);
    ok('season: the FIRST and the LAST day of the season are coloured by week 1 (off-season) and week 52 (undefined); the day after the last stays blank', !!c1 && c1[1] === 'off' && c1[2] === rgb(PH.off) && !!c2 && c2[1] === 'none' && c2[2] === rgb(PH.none) && !cells.some(c => c[0] === plus(LAST, 1)), firstDay + ' ' + LAST); }
  ok('season: sample days of each phase: off ' + wkd(1, 3) + ', prep ' + wkd(5, 2) + ', phys ' + wkd(11, 0) + ', precomp ' + wkd(16, 6) + ', comp ' + wkd(20, 1) + ', trans ' + wkd(24, 4),
    [[wkd(1, 3), 'off'], [wkd(5, 2), 'prep'], [wkd(11, 0), 'phys'], [wkd(16, 6), 'precomp'], [wkd(20, 1), 'comp'], [wkd(24, 4), 'trans']].every(([d, p]) => { const c = cells.find(x => x[0] === d); return c && c[1] === p && c[2] === rgb(PH[p]); }));
  { const circ = await ev("JSON.stringify(Array.from(document.querySelectorAll('a.sc-d .sc-comp')).map(function(s){return [s.parentNode.dataset.date,s.textContent,getComputedStyle(s).backgroundColor,s.title]}))").then(JSON.parse);
    ok('season: A / B / C competition circles are on exactly the competition dates (' + Object.keys(COMP_EXP).length + ' days: Gulf Open A x3, Beta Cup B, Gamma Trophy C x2, Delta A - derived from importance 5), in the priority colours',
      eq(circ.map(c => c[0] + c[1]).sort(), Object.keys(COMP_EXP).map(d => d + COMP_EXP[d]).sort()) && circ.every(c => c[2] === rgb({ A: '#C2410C', B: '#204F35', C: '#6B7A72' }[c[1]])), JSON.stringify(circ.slice(0, 3)));
    const g = circ.find(c => c[0] === wkd(12, 5)), b = circ.find(c => c[0] === wkd(16, 1));
    ok('season: hovering a circle shows the name, the priority and the location', g && g[3] === 'Gulf Open · Priority A · Doha' && b && b[3] === 'Beta Cup · Priority B · Riyadh', JSON.stringify([g && g[3], b && b[3]])); }
  { const camp = cells.filter(c => c[4]).map(c => c[0] + c[4]).sort(), expCamp = Object.keys(CAMP_EXP).map(d => d + CAMP_EXP[d]).sort();
    ok('season: camp underlines cover exactly the camp days (national ' + rangeDates(T0.camps[0].startDate, T0.camps[0].endDate).length + ' days, international ' + rangeDates(T0.camps[1].startDate, T0.camps[1].endDate).length + ' days), no other day', eq(camp, expCamp));
    const sh = await ev("JSON.stringify([document.querySelector('a.sc-d[data-camp=national]').style.boxShadow, document.querySelector('a.sc-d[data-camp=international]').style.boxShadow])").then(JSON.parse);
    ok('season: national and international camps use two different shades; the hover text names the camp and its type', sh[0] !== sh[1] && /rgb\(253, 224, 71\)/.test(sh[0]) && /rgb\(202, 138, 4\)/.test(sh[1]) && (await ev("document.querySelector('a.sc-d[data-camp=national]').title")).indexOf('Camp One · National') > -1 && (await ev("document.querySelector('a.sc-d[data-camp=international]').title")).indexOf('Camp Two · International') > -1, JSON.stringify(sh)); }
  { const ms = cells.filter(c => c[5]).map(c => c[0] + c[5]).sort();
    ok('season: the first day of each of the ' + T0.mesocycles.length + ' mesocycles has the dark left edge, on exactly those days (' + Object.keys(MESO_EXP).map(d => MESO_EXP[d]).join(', ') + ')', eq(ms, Object.keys(MESO_EXP).map(d => d + MESO_EXP[d]).sort()) && (await ev("Array.from(document.querySelectorAll('a.sc-d[data-meso]')).every(function(a){return a.style.boxShadow.indexOf('rgb(20, 32, 26) 4px 0px 0px')===0&&(a.style.boxShadow)})")));
    ok('season: hovering a mesocycle start shows its code and name (code + phase)', (await ev("document.querySelector('a.sc-d[data-date=\"" + wkd(10, 0) + "\"]').title")).indexOf('Mesocycle SP-1 · Specific Prep') > -1 && (await ev("document.querySelector('a.sc-d[data-date=\"" + wkd(2, 0) + "\"]').title")).indexOf('Mesocycle GP-1 · General Prep') > -1); }
  ok('season: today is outlined (one day, the right one)', eq(await ev("Array.from(document.querySelectorAll('.sc-d.sc-today')).map(function(c){return c.dataset.date})"), [TODAY]) && /2px/.test(await ev("getComputedStyle(document.querySelector('.sc-d.sc-today')).outline")) && /solid/.test(await ev("getComputedStyle(document.querySelector('.sc-d.sc-today')).outline")));
  ok('season: the legend above the grid: the phases used, competition A / B / C, camp national + international, mesocycle start, today', eq(await ev("Array.from(document.querySelectorAll('#sc-legend .sc-lg')).map(function(l){return l.id})"), ['sc-lg-off', 'sc-lg-prep', 'sc-lg-phys', 'sc-lg-precomp', 'sc-lg-comp', 'sc-lg-trans', 'sc-lg-none', 'sc-lg-compA', 'sc-lg-compB', 'sc-lg-compC', 'sc-lg-camp-national', 'sc-lg-camp-international', 'sc-lg-meso', 'sc-lg-today']) && await ev("(function(){var l=document.getElementById('sc-legend').getBoundingClientRect(),m=document.getElementById('sc-months').getBoundingClientRect();return l.bottom<=m.top+1})()"));
  { const d = wkd(11, 2);
    ok('season: a day links to that week of the Weekly plan (#week-N, the category in the URL)', cells.find(c => c[0] === d)[3] === '/fencing-hub/periodization/weeks/?cat=Senior#week-12' && cells.every(c => c[3] === '/fencing-hub/periodization/weeks/?cat=Senior#week-' + (wIdx(c[0]) + 1)));
    await click('a.sc-d[data-date="' + d + '"]'); await waitFor("location.pathname==='" + WEEKS + "' && document.querySelectorAll('#wk-board .wk-day').length===7");
    ok('season: clicking the day opens the Weekly plan on that week (W12: the saved week with "Special drill")', (await where()) === WEEKS + '?cat=Senior#week-12' && /^W12 · /.test(await ev("document.getElementById('wk-week').options[document.getElementById('wk-week').selectedIndex].textContent")) && /Special drill/.test(await txt('#wk-board'))); }
  // no writes, and the Timeline is back untouched
  await open(SEASON, 'en', { ready: SEASON_READY_CAL, view: ['ada:fencing:seasonView', 'calendar'] });
  await click('#hub-view-timeline'); await waitFor(SEASON_READY_TL);
  ok('season: back to the Timeline: the timeline, summary, tables are all there again, the calendar is hidden; nothing was written by switching', (await ev("document.getElementById('sx-calpanel').style.display")) === 'none' && (await count('#sx-grid .sx-c')) > 100 && (await count('#sx-mesotable tbody tr')) > 0 && (await ev("localStorage.getItem('ada:fencing:seasonView')")) === 'timeline' && (await ev('window.__writes.length')) === 0 && (await ev('window.__tx')) === 0);
  // print button
  await ev("window.__printed=0; window.print=function(){window.__printed++}; true"); await click('#hub-view-print');
  ok('season: the Print button prints the view shown (Timeline now: window.print called once)', (await ev('window.__printed')) === 1);
  // responsive columns
  await open(SEASON, 'en', { ready: SEASON_READY_CAL, view: ['ada:fencing:seasonView', 'calendar'] });
  const cols = async (w) => { await setW(w, 900); await sleep(250); return ev("getComputedStyle(document.getElementById('sc-months')).gridTemplateColumns.split(' ').length"); };
  ok('season: 4 months per row on desktop (1400px), 3 at <= 1100px, 2 at <= 700px and at 390px; no horizontal scroll', (await cols(1400)) === 4 && (await cols(1100)) === 3 && (await cols(1000)) === 3 && (await cols(700)) === 2 && (await cols(390)) === 2 && await ev("document.documentElement.scrollWidth<=window.innerWidth+1"));
  ok('season 390px: the day cells are still tappable (>= 20px) and the circles do not overflow their cell', await ev("Array.from(document.querySelectorAll('a.sc-d')).every(function(a){var r=a.getBoundingClientRect(),c=a.querySelector('.sc-comp');return r.width>=20&&r.height>=20&&(!c||(c.getBoundingClientRect().right<=r.right+1&&c.getBoundingClientRect().bottom<=r.bottom+1))})"));
  ok('season 390px: the switch is icon-only (aria-label stays), >= 44px', await ev("(function(){var b=Array.from(document.querySelectorAll('#sx-viewbar button'));return b.length===3&&b.every(function(x){var r=x.getBoundingClientRect();return r.width>=43.5&&r.height>=43.5})&&document.getElementById('hub-view-print').getAttribute('aria-label')==='Print'})()"));
  await setW(1400, 1000);
  // Arabic
  await open(SEASON, 'ar', { ready: SEASON_READY_CAL, view: ['ada:fencing:seasonView', 'calendar'] });
  ok('season (ar): month names + year and weekday names are Arabic, the dates are Latin digits, the layout is the English one (ltr, first month top-left, Sunday first)', /[؀-ۿ]/.test(await txt('.sc-mh')) && /[؀-ۿ]/.test(await txt('.sc-wd')) && !/[٠-٩]/.test(await txt('#sc-months')) && (await ev("document.documentElement.dir")) === 'ltr'
    && await ev("(function(){var m=document.querySelectorAll('.sc-month'),a=m[0].getBoundingClientRect(),b=m[1].getBoundingClientRect(),w=m[0].querySelectorAll('.sc-wd');return a.left<b.left&&Math.abs(a.top-b.top)<2&&w[0].getBoundingClientRect().left<w[6].getBoundingClientRect().left})()"));
  ok('season (ar): the switch, Print and the legend are Arabic', (await txt('#hub-view-calendar')) === 'التقويم' && (await txt('#hub-view-timeline')) === 'الجدول الزمني' && (await txt('#hub-view-print')) === 'طباعة' && /منافسة/.test(await txt('#sc-legend')) && /معسكر · وطني/.test(await txt('#sc-legend')));
  ok('season (ar): same geometry as in English (month grid boxes, cells)', await (async () => { const g = () => ev("JSON.stringify(Array.from(document.querySelectorAll('.sc-month')).slice(0,4).map(function(m){var r=m.getBoundingClientRect();return [Math.round(r.left),Math.round(r.width)]}))"); const ar = await g(); await open(SEASON, 'en', { ready: SEASON_READY_CAL, view: ['ada:fencing:seasonView', 'calendar'] }); return ar === await g(); })());
  // print: one A4 landscape page
  await send('Emulation.setEmulatedMedia', { media: 'print' }); await sleep(250);
  ok('season print: the page chrome (header, sub-nav, switch, chips, header card) is hidden; a title line with the category, the plan name and the print date is shown', await ev("(function(){var h=function(s){var e=document.querySelector(s);return !e||getComputedStyle(e).display==='none'};return h('.hub-header')&&h('.hub-subnav')&&h('.hub-viewbar')&&h('#sx-cats')&&h('#sx-header')&&getComputedStyle(document.getElementById('sc-printhead')).display==='block'})()") && /^Senior · Senior Plan · Printed /.test(await txt('#sc-printhead')));
  ok('season print: 4 months per row, all ' + MONTHS.length + ' months, colours forced on (print-color-adjust: exact)', (await cols(1400)) === 4 && (await count('.sc-month')) === MONTHS.length && (await ev("getComputedStyle(document.querySelector('a.sc-d')).printColorAdjust || getComputedStyle(document.querySelector('a.sc-d')).webkitPrintColorAdjust")) === 'exact');
  { const pdf = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true }), s = Buffer.from(pdf.result.data, 'base64').toString('latin1'), mb = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(s);
    ok('season print to PDF: ONE A4 landscape page (841.9 x 595.3 pt) with every month on it', !!mb && Math.abs(+mb[1] - 841.9) < 2 && Math.abs(+mb[2] - 595.3) < 2 && (s.match(/\/Type\s*\/Page[^s]/g) || []).length === 1, mb ? mb.slice(1, 3).join('x') + ' pages ' + (s.match(/\/Type\s*\/Page[^s]/g) || []).length : 'no mediabox'); }
  await send('Emulation.setEmulatedMedia', { media: '' });
  await ev("window.__printed=0; window.print=function(){window.__printed++}; true"); await click('#hub-view-print');
  ok('season: in the Calendar the Print button prints the calendar', (await ev('window.__printed')) === 1);
  // assistant + HPD
  for (const r of ['assistantCoach', 'hpd']) {
    role = r; await open(SEASON, 'en', { ready: SEASON_READY_TL }); await click('#hub-view-calendar'); await waitFor(SEASON_READY_CAL);
    ok('season (' + r + '): the Calendar is visible, ' + MONTHS.length + ' months, links only - no edit control anywhere', (await count('.sc-month')) === MONTHS.length && (await count('#sx-calpanel button, #sx-calpanel input, #sx-calpanel select, #sx-calpanel textarea')) === 0 && (await count('#sx-edit-phases,#sx-add-comp,#sx-add-camp,#sx-save-suggested,.sx-actcell,.sx-danger')) === 0 && (await ev('window.__writes.length')) === 0);
  }
  role = 'coach';

  // =================================================== MESOCYCLE ===================================================
  const BLOCK = T0.mesocycles.find(b => b.code === 'SP-1');   // weeks 10-14: W11 today, W12 saved, W13 = the Gulf Open week (activation, competition, recovery)
  await open(MESO + '?cat=Senior&block=m4', 'en', { ready: MESO_READY });
  ok('meso: the same switch and Print button at the top-right; the Timeline view is the default and unchanged (block head, targets, chart, week cards)', (await txt('#hub-view-timeline')) === 'Timeline' && (await ev("document.getElementById('ms-calpanel').style.display")) === 'none' && (await count('.ms-card')) === 5 && !!(await ev("!!document.querySelector('#ms-chart svg')")));
  await click('#hub-view-calendar'); await waitFor(MESO_READY_CAL);
  ok('meso: Calendar replaces the block sections; the block selector (strip + Previous / Next) stays; the choice is stored (ada:fencing:mesoView)', (await ev("document.getElementById('ms-block').style.display")) === 'none' && (await ev("document.getElementById('ms-calpanel').style.display")) === '' && !!(await ev("!!document.getElementById('ms-strip')")) && (await ev("localStorage.getItem('ada:fencing:mesoView')")) === 'calendar');
  await open(MESO + '?cat=Senior&block=m4', 'en', { ready: MESO_READY_CAL, view: ['ada:fencing:mesoView', 'calendar'] });
  ok('meso: remembered after a reload', (await ev("document.querySelector('#hub-view-calendar').getAttribute('aria-pressed')")) === 'true' && (await count('.mc-row')) === 5);
  ok('meso: header = block code, phase chip, date range; one row per week (5), Sun..Sat headers + the Week column', (await txt('#mc-head h2')) === 'SP-1' && (await txt('#mc-head .ms-chip2')) === 'Specific Prep' && /\d/.test(await txt('#mc-range')) && eq(await ev("Array.from(document.querySelectorAll('.mc-head span')).map(function(s){return s.textContent})"), ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Week']) && (await count('.mc-row .mc-day')) === 35 && (await count('.mc-row .mc-wk')) === 5);
  ok('meso: the days run Sunday..Saturday: every row starts on the Sunday of its week, cells are consecutive days', eq(await ev("Array.from(document.querySelectorAll('.mc-day')).map(function(c){return c.dataset.date})"), rangeDates(wkd(10, 0), wkd(14, 6))));
  { const dts = await ev("Array.from(document.querySelectorAll('.mc-day .mc-dt')).map(function(s){return s.textContent})").then(x => x);
    const all = rangeDates(wkd(10, 0), wkd(14, 6));
    ok('meso: the date shows the month on the first cell of the block and on the 1st of a month, a plain number elsewhere', dts.every((t, i) => { const d = pISO(all[i]); return (i === 0 || d.getDate() === 1) ? /^\d{1,2} [A-Za-z]{3}$/.test(t) : t === String(d.getDate()); }), JSON.stringify(dts.slice(0, 3))); }
  // sessions = HubPlanned / the Weekly plan, day by day
  const got = await ev("JSON.stringify(Array.from(document.querySelectorAll('.mc-day')).map(function(c){return {iso:c.dataset.date,load:+c.dataset.load,n:+c.dataset.n,chips:Array.from(c.querySelectorAll('.mc-chip')).map(function(h){return {text:h.textContent,group:h.dataset.group,bg:getComputedStyle(h).backgroundColor}}),rest:!!c.querySelector('.mc-rest'),restText:(c.querySelector('.mc-rest')||{}).textContent||'',comp:c.dataset.comp||'',border:getComputedStyle(c).borderTopColor,bw:getComputedStyle(c).borderTopWidth,href:c.getAttribute('href'),today:c.classList.contains('mc-today')}}))").then(JSON.parse);
  const want = []; for (let w = 10; w <= 14; w++) for (let i = 0; i < 7; i++) want.push(expectedDay(w, i));
  ok('meso: all 35 days list EXACTLY the sessions HubPlanned resolves for that template and week (a saved microcycle, the recommended 5+1, the competition overrides) - same chip texts, same daily load', got.length === 35 && got.every((g, i) => g.iso === want[i].iso && g.load === want[i].load && eq(g.chips.map(c => c.text), want[i].chips.map(c => c.text)) && g.n === want[i].chips.length), JSON.stringify(got.map((g, i) => [g.iso, g.load, want[i].load, g.chips.map(c => c.text).join('|'), want[i].chips.map(c => c.text).join('|')]).filter(x => x[1] !== x[2] || x[3] !== x[4]).slice(0, 2)));
  ok('meso: the saved week W12 shows its saved sessions ("AM Special drill" 50x7, "PM S&C" 60x8 on Sunday = 830 AU, "Run", "PM Tactical" on Thursday) and not the recommended pattern', await (async () => { const s = got.find(g => g.iso === wkd(11, 0)), t = got.find(g => g.iso === wkd(11, 4)); return s.load === 830 && eq(s.chips.map(c => c.text), ['AM Special drill', 'PM S&C']) && t.load === 490 && eq(t.chips.map(c => c.text), ['PM Tactical']) && got.find(g => g.iso === wkd(11, 2)).rest; })());
  { const wed = got.find(g => g.iso === wkd(12, 3)), thu = got.find(g => g.iso === wkd(12, 4)), sat = got.find(g => g.iso === wkd(12, 6)), sun = got.find(g => g.iso === wkd(13, 0));
    ok('meso: the competition week (Gulf Open, A: Thu-Sat): Wednesday = Activation (its own chip colour), Thu / Fri / Sat = "Competition A" chips with a coral border, the Sunday after = Recovery', wed.chips[0].text === 'Activation' && wed.chips[0].group === 'activation' && wed.chips[0].bg === rgb(HUB_COLORS.activation)
      && [thu, got.find(g => g.iso === wkd(12, 5)), sat].every(g => g.chips.length === 1 && g.chips[0].text === 'Competition A' && g.chips[0].group === 'competition' && g.comp === 'A' && g.bw === '2px' && g.border === rgb('#FF6F61')) && sun.chips[0].group === 'recovery' && sun.chips[0].text === 'Recovery' && !sun.comp, JSON.stringify([wed, thu, sat, sun].map(x => [x.iso, x.chips.map(c => c.text + ':' + c.group), x.comp, x.border]))); }
  ok('meso: chip colours are the Weekly plan card colours: fencing blue, S&C red, recovery grey, competition coral (+ activation amber)', got.every(g => g.chips.every(c => c.bg === rgb(HUB_COLORS[c.group]))) && new Set(got.flatMap(g => g.chips.map(c => c.group))).size >= 4);
  ok('meso: an empty day says "Rest" (and has no load); a day with sessions shows its planned load in AU', got.filter(g => !g.n).every(g => g.rest && g.restText === 'Rest' && g.load === 0) && got.filter(g => g.n).every(g => !g.rest) && (await ev("Array.from(document.querySelectorAll('.mc-day')).filter(function(c){return +c.dataset.n>0}).every(function(c){return new RegExp('^'+c.dataset.load+' AU$').test(c.querySelector('.mc-load').textContent.trim())})")));
  { const wc = await ev("JSON.stringify(Array.from(document.querySelectorAll('.mc-wk')).map(function(c){return {w:+c.dataset.w,total:+c.dataset.total,n:+c.dataset.n,title:c.querySelector('b').textContent,text:c.textContent,href:c.getAttribute('href')}}))").then(JSON.parse);
    const exp = [10, 11, 12, 13, 14].map(w => { let t = 0, n = 0; for (let i = 0; i < 7; i++) { const e = expectedDay(w, i); t += e.load; n += e.chips.length; } return { w, t, n }; });
    ok('meso: the Week column: week number, the planned AU total and the number of sessions of each week are correct (' + exp.map(e => 'W' + (e.w + 1) + ' ' + e.t + ' AU/' + e.n).join(', ') + ')', wc.every((c, i) => c.w === exp[i].w && c.total === exp[i].t && c.n === exp[i].n && c.title === 'W' + (exp[i].w + 1) && c.text.indexOf(exp[i].t + ' AU') > -1 && c.text.indexOf(exp[i].n === 1 ? '1 session' : exp[i].n + ' sessions') > -1), JSON.stringify(wc.map(c => [c.total, c.n])));
    ok('meso: the week total of a saved week equals the Timeline numbers of the page (W12 = the saved microcycle: 830 + 240 + 490 AU)', wc[1].total === 830 + 240 + 490);
    ok('meso: week and day cells link to that week of the Weekly plan (#week-N with the category)', wc.every(c => c.href === '/fencing-hub/periodization/weeks/?cat=Senior#week-' + (c.w + 1)) && got.every((g, i) => g.href === '/fencing-hub/periodization/weeks/?cat=Senior#week-' + (10 + Math.floor(i / 7) + 1))); }
  ok('meso: today is outlined when it is in the block (W11 is today\'s week)', eq(got.filter(g => g.today).map(g => g.iso), [TODAY]));
  // the same days in the real Weekly plan page (W12 saved, W13 the competition week)
  for (const w of [11, 12]) {
    await open(WEEKS + '?cat=Senior#week-' + (w + 1), 'en', { ready: "document.querySelectorAll('#wk-board .wk-day').length===7 && /^W" + (w + 1) + " /.test(document.getElementById('wk-week').options[document.getElementById('wk-week').selectedIndex].textContent)" });
    const wp = await ev("JSON.stringify(['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(function(d){return Array.from(document.querySelectorAll('.wk-cell[data-day=\"'+d+'\"] .wk-card')).map(function(c){return c.querySelector('.wk-c-name').textContent})}))").then(JSON.parse);
    const mine = Array.from({ length: 7 }, (_, i) => expectedDay(w, i).chips.map(c => c.text.replace(/^(AM|PM)\s+/, '')));
    ok('weekly plan W' + (w + 1) + ': the Weekly plan page shows the same sessions as the calendar rows, day by day' + (w === 12 ? ' (the competition week: Activation, the Gulf Open cards, Recovery)' : ' (the saved week)'),
      eq(wp.map(d => d.map(n => /Gulf Open/.test(n) ? 'Competition A' : n)), mine), JSON.stringify([wp, mine]));
  }
  // executed AU: GP-2 (past weeks 6-9) - the same number as the Weekly plan footer
  await open(MESO + '?cat=Senior&block=m3', 'en', { ready: MESO_READY_CAL, view: ['ada:fencing:mesoView', 'calendar'] });
  const ex = await ev("JSON.stringify(Array.from(document.querySelectorAll('.mc-wk')).map(function(c){var e=c.querySelector('.ex');return [+c.dataset.w, e?+e.dataset.exec:null, e?e.textContent:'']}))").then(JSON.parse);
  ok('meso: GP-2 - the Week column shows the executed AU (category mean) for the weeks that have data (W9: 750/2... a1 + a2 logged), none for the others', ex.length === 4 && ex.filter(e => e[1] != null).map(e => e[0]).join() === '8,9' && /^Executed \d+ AU$/.test(ex[2][2]));
  await open(WEEKS + '#week-9', 'en', { ready: "document.querySelectorAll('#wk-board .wk-day').length===7 && /^W9 /.test(document.getElementById('wk-week').options[document.getElementById('wk-week').selectedIndex].textContent)" });
  { const e8 = +(await ev("document.getElementById('wk-s-exec').dataset.exec"));
    ok('meso: the executed number is the Weekly plan\'s (W9: the same value as the summary strip "Executed")', e8 === ex[2][1], e8 + ' vs ' + ex[2][1]); }
  // block selector in the calendar
  await open(MESO + '?cat=Senior&block=m4', 'en', { ready: MESO_READY_CAL, view: ['ada:fencing:mesoView', 'calendar'] });
  await click('#ms-next'); await waitFor("document.querySelector('#mc-head h2').textContent==='PC-1'");
  ok('meso: Next (the same block selector) shows the next block in the calendar (PC-1: 3 weeks)', (await txt('#mc-head h2')) === 'PC-1' && (await count('.mc-row')) === 3 && (await txt('#mc-head .ms-chip2')) === 'Pre-Competitive');
  ok('meso: the Competition B day (Beta Cup, W17) is in PC-1 with its coral border and chip', await ev("(function(){var c=document.querySelector('.mc-day[data-date=\"" + wkd(16, 1) + "\"]');return !!c&&c.dataset.comp==='B'&&c.querySelector('.mc-chip').textContent==='Competition B'})()"));
  ok('meso: the legend names the chip colours, the competition day and today', eq(await ev("Array.from(document.querySelectorAll('#mc-legend .mc-lg')).map(function(l){return l.id})"), ['mc-lg-fencing', 'mc-lg-sc', 'mc-lg-recovery', 'mc-lg-activation', 'mc-lg-competition', 'mc-lg-compday', 'mc-lg-today']));
  ok('meso: nothing was written by the calendar', (await ev('window.__writes.length')) === 0 && (await ev('window.__tx')) === 0);
  // Arabic
  await open(MESO + '?cat=Senior&block=m4', 'ar', { ready: MESO_READY_CAL, view: ['ada:fencing:mesoView', 'calendar'] });
  ok('meso (ar): weekday names and "Rest" / "Week" / "Competition" chips are Arabic, the stored session names stay as saved, same layout (Sunday column left, the Week column last)', /[؀-ۿ]/.test(await txt('.mc-head span')) && (await ev("Array.from(document.querySelectorAll('.mc-rest')).every(function(r){return r.textContent==='راحة'})")) && /منافسة A/.test(await txt('#mc-grid')) && /AM Special drill/.test(await txt('#mc-grid')) && (await ev("document.documentElement.dir")) === 'ltr'
    && await ev("(function(){var r=document.querySelector('.mc-row').children,a=r[0].getBoundingClientRect(),b=r[6].getBoundingClientRect(),c=r[7].getBoundingClientRect();return a.left<b.left&&b.right<=c.left+1})()"));
  // 390px: a vertical list per week
  await setW(390, 900); await open(MESO + '?cat=Senior&block=m4', 'en', { ready: MESO_READY_CAL, view: ['ada:fencing:mesoView', 'calendar'] });
  ok('meso 390px: each week is a vertical list of days (date, chips, load), the week total at the bottom; no horizontal scroll', await ev("(function(){var rows=document.querySelectorAll('.mc-row');return rows.length===5&&Array.from(rows).every(function(r){var d=Array.from(r.querySelectorAll('.mc-day')),wk=r.querySelector('.mc-wk'),ls=d.map(function(x){return Math.round(x.getBoundingClientRect().left)});return d.length===7&&ls.every(function(v){return v===ls[0]})&&d.every(function(x,i){return i===0||x.getBoundingClientRect().top>=d[i-1].getBoundingClientRect().bottom-1})&&wk.getBoundingClientRect().top>=d[6].getBoundingClientRect().bottom-1})&&document.documentElement.scrollWidth<=window.innerWidth+1&&getComputedStyle(document.querySelector('.mc-head')).display==='none'})()"));
  ok('meso 390px: every day row shows its weekday name + date, its chips and its load; touch targets >= 44px', await ev("Array.from(document.querySelectorAll('.mc-day')).every(function(c){var r=c.getBoundingClientRect();return r.height>=43.5&&!!c.querySelector('.mc-wdn')&&getComputedStyle(c.querySelector('.mc-wdn')).display!=='none'&&(+c.dataset.n===0?!!c.querySelector('.mc-rest'):!!c.querySelector('.mc-load'))})") && await ev("Array.from(document.querySelectorAll('.mc-wk')).every(function(c){return c.getBoundingClientRect().height>=43.5})"));
  ok('meso 390px: the switch is icon-only and >= 44px', await ev("(function(){var b=Array.from(document.querySelectorAll('#ms-viewbar button'));return b.length===3&&b.every(function(x){var r=x.getBoundingClientRect();return r.width>=43.5&&r.height>=43.5})})()"));
  await setW(1400, 1000);
  // print: the block on one A4 landscape page
  await open(MESO + '?cat=Senior&block=m4', 'en', { ready: MESO_READY_CAL, view: ['ada:fencing:mesoView', 'calendar'] });
  await send('Emulation.setEmulatedMedia', { media: 'print' }); await sleep(250);
  ok('meso print: only the calendar is printed (page chrome, block selector, switch hidden) under a title line with category, block, phase, dates and the print date', await ev("(function(){var h=function(s){var e=document.querySelector(s);return !e||getComputedStyle(e).display==='none'};return h('.hub-header')&&h('.hub-subnav')&&h('.hub-viewbar')&&document.querySelector('.ms-nav').offsetParent===null&&h('#ms-block')&&h('#mc-head')&&getComputedStyle(document.getElementById('mc-printhead')).display==='block'})()") && /^Senior · SP-1 · Specific Prep · .* · Printed /.test(await txt('#mc-printhead')));
  ok('meso print: colours forced on (print-color-adjust: exact) and the legend is there', (await ev("getComputedStyle(document.querySelector('.mc-chip')).printColorAdjust || getComputedStyle(document.querySelector('.mc-chip')).webkitPrintColorAdjust")) === 'exact' && (await count('#mc-legend .mc-lg')) === 7);
  { const pdf = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true }), s = Buffer.from(pdf.result.data, 'base64').toString('latin1'), mb = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(s);
    ok('meso print to PDF: the 5-week block on ONE A4 landscape page', !!mb && Math.abs(+mb[1] - 841.9) < 2 && Math.abs(+mb[2] - 595.3) < 2 && (s.match(/\/Type\s*\/Page[^s]/g) || []).length === 1, mb ? mb.slice(1, 3).join('x') + ' pages ' + (s.match(/\/Type\s*\/Page[^s]/g) || []).length : 'no mediabox'); }
  await send('Emulation.setEmulatedMedia', { media: '' });
  await ev("window.__printed=0; window.print=function(){window.__printed++}; true"); await click('#hub-view-print');
  ok('meso: the Print button prints the view shown', (await ev('window.__printed')) === 1);
  // assistant + HPD
  for (const r of ['assistantCoach', 'hpd']) {
    role = r; await open(MESO + '?cat=Senior&block=m4', 'en', { ready: MESO_READY }); await click('#hub-view-calendar'); await waitFor(MESO_READY_CAL);
    ok('meso (' + r + '): the Calendar is visible (5 weeks, same sessions) and there is no edit control anywhere in it', (await count('.mc-row')) === 5 && (await count('.mc-chip')) > 10 && (await count('#ms-calpanel button, #ms-calpanel input, #ms-calpanel select, #ms-calpanel textarea')) === 0 && (await count('#ms-edit, #ms-f-obj, #ms-f-notes')) === 0 && (await ev('window.__writes.length')) === 0);
  }
  role = 'coach';

  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the pages', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
