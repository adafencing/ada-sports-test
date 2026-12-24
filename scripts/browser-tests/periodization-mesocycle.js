// Real Chrome (CDP): Mesocycle page (fencing-hub/periodization/mesocycle/) with a stubbed gate and a fake Firestore that records every write.
// Run with the repo served on :5500 (see home.js header for the serve config).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9465; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const { FROZEN_MS, frozenClockSource } = require('./frozen-clock');   // a fixed 'today' (Wed 16 Dec 2026): the fixtures place check-ins on Mon/Tue of this week, which are in the future when the suite runs on a Sun/Mon
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 260))); };

// ---- fixture (dates relative to today so "current week" is always week index 11 = 77 days after the first Sunday-or-before) ----
function buildFixture() {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = (typeof FROZEN_MS !== 'undefined') ? new Date(FROZEN_MS) : new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 77);
  var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - t0.getDay());   // the SUNDAY on or before (fencing weeks start on Sunday)
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  var phases = []; function run(p, n) { for (var i = 0; i < n; i++) phases.push(p); }
  run('off', 2); run('prep', 8); run('phys', 5); run('precomp', 3); run('comp', 5); run('trans', 2); while (phases.length < 52) phases.push('none');
  function blk(id, code, phase, s, e, o, n) { return { id: id, code: code, phase: phase, startWeek: s, endWeek: e, objective: o || '', notes: n || '' }; }
  var saved = [blk('m_off', 'OFF', 'off', 0, 1), blk('m_gp1', 'GP-1', 'prep', 2, 5, 'Aerobic base', 'Keep it easy'), blk('m_gp2', 'GP-2', 'prep', 6, 9), blk('m_sp1', 'SP-1', 'phys', 10, 14, 'Develop speed', 'Footwork twice a week'),
               blk('m_pc1', 'PC-1', 'precomp', 15, 17), blk('m_c1', 'C-1', 'comp', 18, 22), blk('m_t1', 'T-1', 'trans', 23, 24)];
  var docs = {};
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'o1', assignedAthletes: null };
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'o1', team: 'Senior', templateId: 'T1' };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'o1', team: 'Senior', templateId: 'T1' };
  docs['users/a3'] = { name: 'Cesar Senior', role: 'athlete', orgId: 'o1', team: 'Senior', templateId: 'T1' };
  docs['users/a4'] = { name: 'Dina Junior', role: 'athlete', orgId: 'o1', team: 'U20', templateId: null };
  docs['seasonTemplates/o1/templates/T1'] = { name: 'Senior Plan', team: 'Senior', isDefault: false, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: { 12: { type: 'comp' } }, updatedAt: '2026-01-01T00:00:00.000Z', mesocycles: saved,
    competitions: [{ id: 'c1', title: 'Gulf Open', location: 'Doha', startDate: wk(12, 4), endDate: wk(12, 6), importance: 5, priority: 'A', target: 'Top 8', result: '' },
                   { id: 'c2', title: 'Riyadh Cup', startDate: wk(20, 2), endDate: wk(20, 3), importance: 3 },
                   { id: 'c3', title: 'Autumn Open', startDate: wk(8, 5), importance: 1, priority: 'C', target: 'Round 32', result: 'Round 64' }],
    camps: [{ id: 'k1', title: 'Camp One', location: 'Jeddah', type: 'national', startDate: wk(13, 0), endDate: wk(13, 4) }] };
  docs['seasonTemplates/o1/templates/T2'] = { name: 'U20 Plan', team: 'U20', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function (p, i) { return i < 20 ? 'prep' : 'none'; }), competitions: [], camps: [] };
  for (var w = 6; w <= 14; w++) { if (w === 13) continue;      // week 13 has no microcycle: "Not planned yet"
    docs['seasonTemplates/o1/templates/T1/microcycles/week_' + w] = { weekIdx: w, plan: { Mon: [{ type: 'technical', duration: 60, rpe: 5 }], Tue: [{ type: 'rest', duration: 0, rpe: 0 }], Thu: [{ type: 'strength', duration: 45 + w, rpe: 7 }] } }; }
  function ck(uid, w, d, o) { var date = wk(w, d); docs['checkins/' + uid + '/sessions/' + date] = Object.assign({ date: date }, o); }
  ck('a1', 7, 1, { sessions: [{ tl: 300 }, { tl: 100 }] }); ck('a2', 7, 2, { tl: 600 });          // GP-2 week 7: a1 400, a2 600 -> mean 500 (2 of 3 logged)
  ck('a1', 11, 1, { sessions: [{ tl: 500 }] }); ck('a1', 11, 2, { tl: 100 }); ck('a2', 11, 2, { sessions: [{ tl: 900 }] });   // current week 11: a1 600, a2 900 -> mean 750 (2 of 3)
  ck('a1', 12, 0, { tl: 777 });                                                                    // a FUTURE week: never shown as executed
  docs['weekNotes/o1/targets/tpl_T1/weeks/week_11'] = { weekPriority: 'Speed work', monitoringNote: 'private', adjustment: '', orgId: 'o1' };
  return { docs: docs, wk: wk, phases: phases, saved: saved };
}
const FAKE_GATE = (role) => `
(function () {
  var buildFixture = ${buildFixture.toString()};
  var FX = buildFixture();
  window.__docs = JSON.parse(JSON.stringify(FX.docs));
  window.__writes = [];
  function snap(p, data) { return { id: p.split('/').pop(), exists: !!data, data: function () { return JSON.parse(JSON.stringify(data)); } }; }
  function direct(prefix) { return Object.keys(window.__docs).filter(function (k) { return k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0; }); }
  function mkdoc(p) { return { path: p, collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { return Promise.resolve(snap(p, window.__docs[p] || null)); },
    set: function (d, o) { window.__writes.push({ op: 'set', path: p, data: JSON.parse(JSON.stringify(d)) }); window.__docs[p] = JSON.parse(JSON.stringify(d)); return Promise.resolve(); },
    update: function (d) { window.__writes.push({ op: 'update', path: p, data: JSON.parse(JSON.stringify(d)) }); window.__docs[p] = Object.assign({}, window.__docs[p] || {}, JSON.parse(JSON.stringify(d))); return Promise.resolve(); },
    delete: function () { window.__writes.push({ op: 'delete', path: p }); return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + id); },
      add: function () { window.__writes.push({ op: 'add', path: p }); return Promise.resolve(); },
      where: function (f, op, v) { return mkcol(p, wheres.concat([[f, op, v]])); },
      orderBy: function () { return q; }, limit: function () { return q; },
      get: function () { var keys = direct(p).filter(function (k) { var x = window.__docs[k]; return wheres.every(function (w) { var a = x[w[0]]; return w[1] === '==' ? a === w[2] : w[1] === '>=' ? a >= w[2] : w[1] === '<=' ? a <= w[2] : true; }); });
        var docs = keys.map(function (k) { return snap(k, window.__docs[k]); }); return Promise.resolve({ docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }); } };
    return q; }
  window.db = { runTransaction: function (fn) { window.__tx = (window.__tx || 0) + 1; var staged = []; return Promise.resolve(fn({ get: function (r) { return r.get(); }, update: function (r, d) { staged.push([r, d]); } })).then(function () { return staged.reduce(function (p, x) { return p.then(function () { return x[0].update(x[1]); }); }, Promise.resolve()); }); }, collection: function (c) { return mkcol(c); }, batch: function () { window.__writes.push({ op: 'batch' }); return { set: function () {}, update: function () {}, delete: function () {}, commit: function () { return Promise.resolve(); } }; } };
  window.ADA_USER = { uid: 'u1', role: '${role}', orgId: 'o1', name: 'Coach', email: 'c@x', discipline: 'fencing', assignedAthletes: null };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

// ---- expectations computed in node, independently of the page ----
const FX = buildFixture(), D = FX.docs, wk = FX.wk;
const CW = 11;
const au = doc => doc.sessions && doc.sessions.length ? doc.sessions.reduce((s, x) => s + (x.tl || 0), 0) : (doc.tl || 0);
const weekTotal = (uid, w) => { let t = null; for (let d = 0; d < 7; d++) { const x = D['checkins/' + uid + '/sessions/' + wk(w, d)]; if (x) t = (t || 0) + au(x); } return t; };
const catExec = w => { const v = ['a1', 'a2', 'a3'].map(u => weekTotal(u, w)).filter(x => x !== null); return v.length ? { mean: v.reduce((a, b) => a + b, 0) / v.length, n: v.length } : { mean: null, n: 0 }; };
const planned = w => { const p = D['seasonTemplates/o1/templates/T1/microcycles/week_' + w]; if (!p) return null; let load = 0, min = 0; Object.keys(p.plan).forEach(d => p.plan[d].forEach(s => { load += s.duration * s.rpe; min += s.duration; })); return { load, min, rpe: min ? load / min : null }; };

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpms-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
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
  await send('Page.addScriptToEvaluateOnNewDocument', { source: frozenClockSource() });
  const PAR = require('./parity')(ev, ok);
  const URL = BASE + '/fencing-hub/periodization/mesocycle/';
  const open = async (lang, cat, query) => {
    await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(250);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); localStorage.setItem('ts:periodization:seasonCategory','" + (cat || 'Senior') + "'); true");
    await send('Page.navigate', { url: URL + (query || '') }); await sleep(500);
    await waitFor("document.querySelectorAll('#ms-strip-in .ms-blk').length>0 && document.getElementById('ms-body').style.display==='block'");
  };
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const txt = sel => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");return e?e.textContent.replace(/\\s+/g,' ').trim():null})()");
  const selKey = () => ev("(function(){var e=document.querySelector('#ms-strip-in .ms-blk.sel');return e?e.dataset.key:null})()");
  const card = (w, sel) => "document.querySelector('.ms-card[data-w=\"" + w + "\"] " + (sel || '') + "')";
  const fmt = n => String(Math.round(n));

  // ===================== head coach, Senior =====================
  role = 'coach'; await open('en');
  ok('5 sub-nav tabs: Category plans | Season | Mesocycle (active) | Weekly plan | Individual plans', (await ev("Array.from(document.querySelectorAll('.hub-tab')).map(function(a){return a.textContent.trim()+(a.classList.contains('active')?'*':'')}).join('|')")) === 'Category plans|Season|Mesocycle*|Weekly plan|Individual plans');
  await PAR.subnavAt(send, 'mesocycle page sub-nav');
  ok('the other four Periodization pages link to the new page (5 tabs each, Mesocycle between Season and Weekly plan)', await ev("Promise.all(['/fencing-hub/periodization/','/fencing-hub/periodization/season/','/fencing-hub/periodization/weeks/','/fencing-hub/periodization/individual/'].map(function(u){return fetch(u).then(function(r){return r.text()}).then(function(h){var d=new DOMParser().parseFromString(h,'text/html');return Array.from(d.querySelectorAll('.hub-tab')).map(function(a){return a.getAttribute('href')}).join()})})).then(function(a){return a.every(function(x){return x==='/fencing-hub/periodization/,/fencing-hub/periodization/season/,/fencing-hub/periodization/mesocycle/,/fencing-hub/periodization/weeks/,/fencing-hub/periodization/individual/'})})"));
  ok('category chips Senior · U20 · U17 · U14 (remembered category Senior is on)', (await ev("Array.from(document.querySelectorAll('#ms-cats .ms-chip')).map(function(b){return b.textContent+(b.classList.contains('on')?'*':'')}).join('|')")) === 'Senior*|U20|U17|U14');
  ok('the strip has one button per saved block, in order: OFF GP-1 GP-2 SP-1 PC-1 C-1 T-1', (await ev("Array.from(document.querySelectorAll('#ms-strip-in .ms-blk')).map(function(b){return b.firstChild.textContent==='Now'?b.children[1].textContent:b.firstChild.textContent}).join()")) === 'OFF,GP-1,GP-2,SP-1,PC-1,C-1,T-1', await ev("Array.from(document.querySelectorAll('#ms-strip-in .ms-blk')).map(function(b){return b.textContent}).join()"));
  ok('default selection = the block containing this week (W12 -> SP-1), selected one outlined, aria-pressed on that one only', (await selKey()) === 'm_sp1' && await ev("(function(){var s=document.querySelectorAll('#ms-strip-in .ms-blk.sel');var o=getComputedStyle(s[0]).outlineStyle;return s.length===1&&o!=='none'&&document.querySelectorAll('#ms-strip-in .ms-blk[aria-pressed=\"true\"]').length===1})()"));
  ok('the current block is marked "Now" (exactly one: SP-1) and has aria-current', await ev("(function(){var c=document.querySelectorAll('#ms-strip-in .ms-blk[data-current]');return c.length===1&&c[0].dataset.key==='m_sp1'&&/Now/.test(c[0].textContent)&&c[0].getAttribute('aria-current')==='true'})()"));
  ok('block width is proportional to its weeks (SP-1 5 weeks vs OFF 2 weeks vs PC-1 3 weeks), phase colour tint on each block', await ev("(function(){var w=function(k){return document.querySelector('#ms-strip-in .ms-blk[data-key=\"'+k+'\"]').getBoundingClientRect().width};var a=w('m_sp1')/w('m_off'),b=w('m_sp1')/w('m_pc1');var t=document.querySelector('#ms-strip-in .ms-blk[data-key=\"m_sp1\"]');return Math.abs(a-2.5)<0.25&&Math.abs(b-5/3)<0.2&&t.style.borderTopColor!==''&&t.style.background!==''&&t.dataset.phase==='phys'})()"), await ev("['m_sp1','m_off','m_pc1'].map(function(k){return Math.round(document.querySelector('#ms-strip-in .ms-blk[data-key=\"'+k+'\"]').getBoundingClientRect().width)}).join()"));
  ok('block header: code SP-1, phase chip "Specific Prep", span "W11–W15 · 5 weeks · d Mon – d Mon", status "Current · week 2 of 5"',
    (await txt('#ms-bhead h2')) === 'SP-1' && (await txt('#ms-bhead .ms-chip2')) === 'Specific Prep' && /^W11–W15 · 5 weeks · \d{1,2} [A-Z][a-z]{2} – \d{1,2} [A-Z][a-z]{2}$/.test(await txt('#ms-span')) && (await txt('#ms-status-pill')) === 'Current · week 2 of 5', await txt('#ms-span'));
  { const dates = await ev("document.querySelector('#ms-span bdi').textContent"); const a = new Date(wk(10) + 'T12:00:00'), b = new Date(wk(14, 6) + 'T12:00:00'); const m = d => d.getDate() + ' ' + d.toLocaleString('en-GB', { month: 'short' });
    ok('the span dates are the Sunday of W11 to the Saturday of W15', dates === m(a) + ' – ' + m(b), dates + ' vs ' + m(a) + ' – ' + m(b)); }
  ok('objective & notes shown (saved block), phase guidance below in grey', (await txt('#ms-objtext')) === 'Develop speed' && (await txt('#ms-notestext')) === 'Footwork twice a week' && /^Phase guidance: Development of sport-specific strength, speed and explosiveness\./.test(await txt('#ms-guide')) && await ev("getComputedStyle(document.getElementById('ms-guide')).color!==getComputedStyle(document.getElementById('ms-objtext')).color"));
  ok('4 phase target tiles for phys: volume Moderate-high, intensity High, weekly load 2600–3200 AU, sessions 5–6', (await ev("Array.from(document.querySelectorAll('#ms-tiles .ms-tile')).map(function(t){return t.dataset.k+'='+t.querySelector('b').textContent}).join('|')")) === 'volume=Moderate-high|intensity=High|load=2600–3200 AU|sessions=5–6');
  // ---- chart
  ok('chart: inline SVG with role="img" and an aria-label that summarises block, range and each week', await ev("(function(){var s=document.getElementById('ms-svg');var l=s.getAttribute('aria-label');return s.tagName.toLowerCase()==='svg'&&s.getAttribute('role')==='img'&&/SP-1/.test(l)&&/W11 to W15/.test(l)&&/2600–3200 AU/.test(l)&&/W11: planned/.test(l)&&/W14: planned 2.?655 AU .recommended plan./.test(l)&&/executed 750 AU/.test(l)})()"), await ev("document.getElementById('ms-svg').getAttribute('aria-label')"));
  { const bars = JSON.parse(await ev("JSON.stringify(Array.from(document.querySelectorAll('#ms-svg .ms-bar')).map(function(b){return [+b.dataset.w,+b.dataset.planned]}))"));
    const recLoad = await ev("planStats(HubPlanned.recommendedPlan(model.tpl.data, 13)).load"), srcs = await ev("JSON.stringify(Array.from(document.querySelectorAll('#ms-svg .ms-bar')).map(function(b){return [+b.dataset.w,b.dataset.src,b.getAttribute('fill-opacity')]}))").then(JSON.parse);
    ok('one planned bar per week: saved weeks (W11, W12, W13, W15) use the saved microcycle; W14 has none, so its bar is the RECOMMENDED plan (faded, tooltip "(recommended plan)")', JSON.stringify(bars) === JSON.stringify([[10, planned(10).load], [11, planned(11).load], [12, planned(12).load], [13, recLoad], [14, planned(14).load]]) && recLoad > 0 && JSON.stringify(srcs) === JSON.stringify([[10, 'saved', null], [11, 'saved', null], [12, 'saved', null], [13, 'rec', '0.45'], [14, 'saved', null]]) && /recommended plan/.test(await ev("document.querySelector('#ms-svg .ms-bar[data-w=\"13\"] title').textContent")), JSON.stringify([bars, srcs, recLoad])); }
  ok('target band = phys range 2600–3200, spans every week of the block, drawn behind the bars', await ev("(function(){var b=document.querySelector('#ms-svg .ms-band');var r=document.querySelector('#ms-svg .ms-bar');return b.dataset.lo==='2600'&&b.dataset.hi==='3200'&&+b.getAttribute('width')>=5*56-1&&b.compareDocumentPosition(r)&Node.DOCUMENT_POSITION_FOLLOWING})()"));
  { const ex = JSON.parse(await ev("JSON.stringify(Array.from(document.querySelectorAll('#ms-svg .ms-exec')).map(function(b){return [+b.dataset.w,+b.dataset.exec]}))"));
    ok('executed markers only for past + current weeks that have data (W11 = category mean; the future week W13 with a checkin is NOT shown)', JSON.stringify(ex) === JSON.stringify([[10, catExec(10).mean], [11, catExec(11).mean]].filter(x => x[1] !== null)) && !ex.some(x => x[0] === 12), JSON.stringify(ex)); }
  ok('the current week (W12) has an outline in the chart; week labels W11..W15 under the bars', await ev("(function(){var c=document.querySelectorAll('#ms-svg .ms-curcol');var t=Array.from(document.querySelectorAll('#ms-svg > text')).map(function(x){return x.textContent}).filter(function(x){return /^W\\d+$/.test(x)});return c.length===1&&c[0].dataset.w==='11'&&t.join()==='W11,W12,W13,W14,W15'})()"));
  ok('chart legend: Planned, Phase target range, Executed (category mean), Current week', (await ev("Array.from(document.querySelectorAll('#ms-legend span')).map(function(s){return s.textContent}).join('|')")) === 'Planned|Phase target range|Executed (category mean)|Current week');
  // ---- week cards
  ok('5 week cards (W11..W15), the current one (W12) highlighted and labelled', (await ev("Array.from(document.querySelectorAll('.ms-card')).map(function(c){return c.dataset.w}).join()")) === '10,11,12,13,14' && await ev("document.querySelectorAll('.ms-card.cur').length===1&&document.querySelector('.ms-card.cur').dataset.w==='11'&&/This week/.test(document.querySelector('.ms-card.cur').textContent)"));
  ok('card dates are Sunday–Saturday of the week', await ev("Array.from(document.querySelectorAll('.ms-card')).every(function(c){return /^\\d{1,2} [A-Z][a-z]{2} – \\d{1,2} [A-Z][a-z]{2}$/.test(c.querySelector('.ms-card-h bdi').textContent)})"));
  ok('suggested roles (SP block of 5 weeks): Build, Build, Build, Build, Deload — labelled "Suggested role"', (await ev("Array.from(document.querySelectorAll('.ms-card')).map(function(c){return c.querySelector('.ms-role').dataset.role}).join()")) === 'build,build,build,build,deload' && (await txt('.ms-card[data-w="14"] .ms-role')) === 'Suggested role: Deload');
  { const p = planned(10), p13 = planned(13);
    ok('planned AU + "min · avg RPE" on the card (W11), and "Not planned yet" for the week without a microcycle (W14)', (await txt('.ms-card[data-w="10"] [data-planned]')) === fmt(p.load) + ' AU' && (await txt('.ms-card[data-w="10"]')).indexOf(Math.round(p.min) + ' min · avg RPE ' + p.rpe.toFixed(1)) > -1 && !p13);
    ok('the week without a microcycle (W14) shows the recommended plan on its card - faded, data-src rec, tooltip "(recommended plan)" - not "Not planned yet"', (await ev("document.querySelector('.ms-card[data-w=\"13\"] [data-planned]').dataset.src")) === 'rec' && (await ev("document.querySelector('.ms-card[data-w=\"13\"] [data-planned]').classList.contains('rec')")) && /recommended plan/.test(await ev("document.querySelector('.ms-card[data-w=\"13\"] [data-planned]').title")) && !/Not planned yet/.test(await txt('.ms-card[data-w="13"]')) && (await ev("document.querySelector('.ms-card[data-w=\"10\"] [data-planned]').dataset.src")) === 'saved'); }
  { const e = catExec(11), p = planned(11);
    ok('executed AU = category mean (W12: ' + fmt(e.mean) + '), "n of N logged", % of plan', (await txt('.ms-card[data-w="11"] [data-executed]')).indexOf(fmt(e.mean) + ' AU') === 0 && /2 of 3 logged/.test(await txt('.ms-card[data-w="11"]')) && (await txt('.ms-card[data-w="11"] .ms-pct')) === Math.round(e.mean / p.load * 100) + '% of plan', await txt('.ms-card[data-w="11"]')); }
  ok('the week with data in the future (W13 has a checkin) shows "Not yet", no executed number and no %', /Not yet/.test(await txt('.ms-card[data-w="12"]')) && (await ev(card(12, '.ms-pct') + '===null')) && (await ev(card(12, '[data-executed]') + '===null')));
  ok('% of plan flagged outside 80–120% (W12: 750 AU vs ~' + fmt(planned(11).load) + ' AU)', (await ev(card(11, '.ms-pct') + '.dataset.flag')) === (catExec(11).mean / planned(11).load > 1.2 ? 'high' : catExec(11).mean / planned(11).load < 0.8 ? 'low' : ''));
  ok('events on the cards: W13 has the A competition badge, W14 the Camp badge; others "–"', (await ev("Array.from(document.querySelectorAll('.ms-card[data-w=\"12\"] [data-ev]')).map(function(x){return x.dataset.ev+':'+x.textContent}).join()")) === 'comp:A' && (await ev("Array.from(document.querySelectorAll('.ms-card[data-w=\"13\"] [data-ev]')).map(function(x){return x.dataset.ev+':'+x.textContent}).join()")) === 'camp:Camp');
  ok('priority of the week is read-only text from weekNotes (W12 "Speed work"; others "–"); the monitoring note is not shown; no inputs in the cards', (await ev(card(11, '[data-priority]') + '.dataset.priority')) === 'Speed work' && (await txt('.ms-card[data-w="11"]')).indexOf('Speed work') > -1 && !/private/.test(await txt('#ms-block')) && (await ev("document.querySelectorAll('.ms-card input,.ms-card textarea').length")) === 0 && (await ev(card(10, '[data-priority]') + '.dataset.priority')) === '');
  ok('links per card: "Open in ADA" (template + 0-based week) and "Weekly plan" (#week-N, N = the W number)', (await ev(card(11, 'a[data-link=ada]') + '.getAttribute("href")')) === '/fencing/coach-desktop.html?template=T1&week=11' && (await ev(card(11, 'a[data-link=weekly]') + '.getAttribute("href")')) === '/fencing-hub/periodization/weeks/#week-12' && (await txt('.ms-card[data-w="11"] a[data-link=ada]')) === 'Open in ADA' && (await txt('.ms-card[data-w="11"] a[data-link=weekly]')) === 'Weekly plan');
  ok('events list: competitions touching the block (Gulf Open A, Top 8 target) and the camp; Autumn Open (W9) and Riyadh Cup (W21) are not in this block',
    (await ev("Array.from(document.querySelectorAll('#ms-comps tbody tr')).map(function(r){return Array.from(r.children).map(function(c){return c.textContent.replace(/\\s+/g,' ').trim()}).join(' | ')}).join('##')")).replace(/\d{1,2} [A-Z][a-z]{2}( – \d{1,2} [A-Z][a-z]{2})?/, 'DATE') === 'DATE | Gulf OpenDoha | A | T8 – Top 8 | –' && (await ev("document.querySelectorAll('#ms-camps tbody tr').length")) === 1 && /Camp One/.test(await txt('#ms-camps')) && !/Autumn|Riyadh/.test(await txt('#ms-events')), await txt('#ms-events'));
  // ---- prev / next
  ok('Previous / Next buttons: texts "← Previous" / "Next →", both enabled in the middle', (await txt('#ms-prev')) === '← Previous' && (await txt('#ms-next')) === 'Next →' && await ev("!document.getElementById('ms-prev').disabled&&!document.getElementById('ms-next').disabled"));
  await ev("document.getElementById('ms-next').click(); true"); await sleep(250);
  ok('Next -> PC-1: header, status Upcoming, roles Taper,Taper,Peak, URL updated with ?cat=Senior&block=m_pc1', (await selKey()) === 'm_pc1' && (await txt('#ms-bhead h2')) === 'PC-1' && (await txt('#ms-status-pill')) === 'Upcoming' && (await ev("Array.from(document.querySelectorAll('.ms-card')).map(function(c){return c.dataset.role}).join()")) === 'taper,taper,peak' && (await ev('location.search')) === '?cat=Senior&block=m_pc1');
  ok('an upcoming block: every card says "Not yet" and the chart has no executed markers; objective empty -> "No objective written yet."', (await ev("Array.from(document.querySelectorAll('.ms-card')).every(function(c){return /Not yet/.test(c.textContent)})&&document.querySelectorAll('#ms-svg .ms-exec').length===0")) && (await txt('#ms-objtext')) === 'No objective written yet.' && (await txt('#ms-notestext')) === 'No notes.');
  await ev("document.querySelector('#ms-strip-in .ms-blk[data-key=\"m_gp2\"]').click(); true"); await sleep(250);
  { const e7 = catExec(7), p7 = planned(7);
    ok('clicking a strip block selects it: GP-2 is Completed, W7 executed = mean of the 2 athletes who logged (' + fmt(e7.mean) + ' AU, 2 of 3 logged)', (await selKey()) === 'm_gp2' && (await txt('#ms-status-pill')) === 'Completed' && (await txt('.ms-card[data-w="7"] [data-executed]')).indexOf(fmt(e7.mean) + ' AU') === 0 && /2 of 3 logged/.test(await txt('.ms-card[data-w="7"]')) && (await txt('.ms-card[data-w="7"] .ms-pct')) === Math.round(e7.mean / p7.load * 100) + '% of plan'); }
  ok('GP-2 (4 weeks, prep): Build,Build,Build,Deload; weeks without data show "–" (not 0)', (await ev("Array.from(document.querySelectorAll('.ms-card')).map(function(c){return c.dataset.role}).join()")) === 'build,build,build,deload' && (await txt('.ms-card[data-w="6"] [data-executed]')).indexOf('–') === 0);
  await ev("document.querySelector('#ms-strip-in .ms-blk[data-key=\"m_off\"]').click(); true"); await sleep(200);
  ok('first block: Previous is disabled; last block: Next is disabled', await ev("document.getElementById('ms-prev').disabled") && !(await ev("document.getElementById('ms-next').disabled")) && (await ev("document.querySelector('#ms-strip-in .ms-blk[data-key=\"m_t1\"]').click(); new Promise(function(r){setTimeout(function(){r(document.getElementById('ms-next').disabled&&!document.getElementById('ms-prev').disabled)},200)})")));
  ok('OFF block: tiles Rest / None / "< 300 AU" / 0–2 and roles Recover (T-1 too)', (await ev("document.querySelector('#ms-strip-in .ms-blk[data-key=\"m_off\"]').click(); new Promise(function(r){setTimeout(function(){r(Array.from(document.querySelectorAll('#ms-tiles .ms-tile b')).map(function(b){return b.textContent}).join('|'))},200)})")) === 'Rest|None|< 300 AU|0–2' && (await ev("Array.from(document.querySelectorAll('.ms-card')).every(function(c){return c.dataset.role==='recover'})")));
  await ev("document.getElementById('ms-prev').disabled || document.getElementById('ms-prev').click(); document.querySelector('#ms-strip-in .ms-blk[data-key=\"m_c1\"]').click(); true"); await sleep(250);
  ok('comp block C-1 (W19–W23) with the competition in W21: Maintain, Taper (week before), Compete, Maintain, Maintain', (await ev("Array.from(document.querySelectorAll('.ms-card')).map(function(c){return c.dataset.role}).join()")) === 'maintain,taper,compete,maintain,maintain', await ev("Array.from(document.querySelectorAll('.ms-card')).map(function(c){return c.dataset.w+':'+c.dataset.role}).join()"));
  // ---- the NEXT mesocycle in the weekly load chart (faded, after a divider) - only when every one of its weeks fits at the same minimum bar width
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  const pickBlk = async (k) => { await ev("document.querySelector('#ms-strip-in .ms-blk[data-key=\"" + k + "\"]').click(); true"); await sleep(250); };
  const nextInfo = () => ev("(function(){var s=document.getElementById('ms-svg'),n=s.querySelectorAll('.ms-next'),nb=s.querySelectorAll('.ms-nbar'),mb=s.querySelectorAll('.ms-bar'),nl=s.querySelector('.ms-nextlbl'),dv=s.querySelector('.ms-divider'),band=s.querySelector('.ms-band'),nband=s.querySelector('.ms-nband');var r=function(e){return e?e.getBoundingClientRect():null};return JSON.stringify({n:n.length,nbars:nb.length,mbars:mb.length,lbl:nl?nl.textContent:null,div:!!dv,ws:Array.from(n).map(function(g){return g.dataset.w}).join(),nfill:nb.length?nb[0].getAttribute('fill-opacity'):null,mfill:mb.length?mb[0].getAttribute('fill-opacity'):null,nbandLo:nband?+nband.dataset.lo:null,nbandHi:nband?+nband.dataset.hi:null,bandLo:+band.dataset.lo,tabs:Array.from(n).every(function(g){return g.getAttribute('tabindex')==='0'&&g.getAttribute('role')==='link'}),over:document.documentElement.scrollWidth>window.innerWidth+1,svgW:s.getBoundingClientRect().width,wrapW:s.parentNode.clientWidth,ratio:(function(){var a=mb[0],b=nb[0];return a&&b?(a.getAttribute('height')/a.dataset.planned)/(b.getAttribute('height')/b.dataset.planned):null})()})})()").then(JSON.parse);
  await pickBlk('m_off'); let nx = await nextInfo();
  ok('a 2-week block (OFF, W1–W2) with room: the NEXT block GP-1 (W3–W6) is drawn after a divider with the label "Next: GP-1"; 4 faded bars (opacity .4 vs the main bars), its own target band (prep), the SAME scale (bar height per AU identical); no horizontal overflow', nx.n === 4 && nx.ws === '2,3,4,5' && nx.div && nx.lbl === 'Next: GP-1' && nx.nfill === '0.4' && nx.mfill === null && nx.nbandLo === 2800 && nx.nbandHi === 3400 && nx.bandLo === 0 && (nx.ratio === null || Math.abs(nx.ratio - 1) < 0.01) && !nx.over && nx.tabs, JSON.stringify(nx));
  await ev("window.__go = null; window.weeklyUrl = function (w) { window.__go = w; return '#went-' + w; }; document.querySelector('#ms-svg .ms-next[data-w=\"3\"]').dispatchEvent(new MouseEvent('click', { bubbles: true })); true"); await sleep(150);
  ok('clicking a next-block bar opens that week (the same link as the week cards: Weekly plan, week index 3 = W4)', (await ev('window.__go')) === 3);
  await ev("window.__go = null; var g = document.querySelector('#ms-svg .ms-next[data-w=\"4\"]'); g.focus(); g.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); true"); await sleep(150);
  ok('keyboard: Enter on a focused next-block bar opens that week too', (await ev('window.__go')) === 4);
  ok('the main block keeps its own labels and bars (OFF: 2 bars at most, labels W1,W2 as direct svg texts)', (await ev("Array.from(document.querySelectorAll('#ms-svg > text')).map(function(x){return x.textContent}).filter(function(x){return /^W\\d+$/.test(x)}).join()")) === 'W1,W2');
  await pickBlk('m_t1'); nx = await nextInfo();
  ok('the LAST block of the season (T-1): nothing extra - no next bars, divider or label', nx.n === 0 && !nx.div && nx.lbl === null, JSON.stringify(nx));
  await send('Emulation.setDeviceMetricsOverride', { width: 520, height: 900, deviceScaleFactor: 1, mobile: false });
  await pickBlk('m_sp1'); nx = await nextInfo();
  ok('a block that fills the width (SP-1, 5 weeks + PC-1 3 weeks do not fit at the minimum bar width, 520px): nothing extra', nx.n === 0 && !nx.div && !nx.over && nx.svgW <= nx.wrapW + 1, JSON.stringify(nx));
  await pickBlk('m_off'); nx = await nextInfo();
  ok('the same viewport with room for a small pair (OFF + GP-1 = 6 weeks): the next block IS drawn, and the chart still scrolls inside its card rather than the page', nx.n === 4 && !nx.over, JSON.stringify(nx));
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await pickBlk('m_sp1');
  // ---- no writes so far
  ok('browsing only reads: no write of any kind so far', (await writes()).length === 0, JSON.stringify(await writes()));

  // ===================== editing (head coach) =====================
  await open('en');
  ok('head coach sees an Edit button on a saved block', (await txt('#ms-edit')) === 'Edit');
  await ev("document.getElementById('ms-edit').click(); true"); await sleep(200);
  ok('Edit shows the two fields (objective input max 200, notes textarea max 1000), Save and Cancel; the strip and Prev/Next are disabled meanwhile', await ev("document.getElementById('ms-f-obj').maxLength===200&&document.getElementById('ms-f-notes').maxLength===1000&&document.getElementById('ms-f-obj').value==='Develop speed'&&!!document.getElementById('ms-save')&&!!document.getElementById('ms-cancel')&&Array.from(document.querySelectorAll('#ms-strip-in .ms-blk')).every(function(b){return b.disabled})&&document.getElementById('ms-prev').disabled&&document.getElementById('ms-next').disabled"));
  await ev("document.getElementById('ms-f-obj').value='Speed and footwork'; document.getElementById('ms-f-notes').value='New notes'; document.getElementById('ms-cancel').click(); true"); await sleep(200);
  ok('Cancel discards the typed text and writes nothing', (await txt('#ms-objtext')) === 'Develop speed' && (await writes()).length === 0 && (await ev("!document.getElementById('ms-f-obj')")));
  await ev("document.getElementById('ms-edit').click(); true"); await sleep(150);
  await ev("document.getElementById('ms-f-obj').value='  Speed and footwork  '; document.getElementById('ms-f-notes').value='Fresh legs for W13'; document.getElementById('ms-save').click(); true");
  await waitFor("!document.getElementById('ms-f-obj')");
  { const w = await writes(); const orig = FX.saved;
    ok('Save writes exactly ONE update, on the template document, with only mesocycles + updatedAt + updatedBy', w.length === 1 && w[0].op === 'update' && w[0].path === 'seasonTemplates/o1/templates/T1' && JSON.stringify(Object.keys(w[0].data).sort()) === '["mesocycles","updatedAt","updatedBy"]' && w[0].data.updatedBy === 'u1' && /^\d{4}-\d\d-\d\dT/.test(w[0].data.updatedAt), JSON.stringify(w.map(x => [x.op, x.path, Object.keys(x.data || {})])));
    const sp = w[0].data.mesocycles;
    ok('inside mesocycles ONLY SP-1 changed, and only objective (trimmed) + notes; all other blocks identical', sp.length === orig.length && sp.every((b, i) => i === 3 ? (b.objective === 'Speed and footwork' && b.notes === 'Fresh legs for W13' && b.code === 'SP-1' && b.id === 'm_sp1' && b.startWeek === 10 && b.endWeek === 14 && b.phase === 'phys') : JSON.stringify(b) === JSON.stringify(orig[i])), JSON.stringify(sp[3])); }
  ok('the save ran inside ONE Firestore transaction (db.runTransaction) and nothing was written outside it', (await ev('window.__tx')) === 1, await ev('window.__tx'));
  ok('after saving: the page shows the new text and "Saved."; the template doc in the store keeps weekPhases / weekEvents / competitions', (await txt('#ms-objtext')) === 'Speed and footwork' && (await txt('#ms-notestext')) === 'Fresh legs for W13' && /Saved\./.test(await txt('#ms-msg')) && await ev("(function(){var t=window.__docs['seasonTemplates/o1/templates/T1'];return t.weekPhases.length===52&&!!t.weekEvents[12]&&t.competitions.length===3&&t.camps.length===1&&t.name==='Senior Plan'})()"));
  await ev("document.querySelector('#ms-cats .ms-chip:nth-child(2)').click(); true"); await waitFor("document.querySelector('#ms-cats .ms-chip.on').textContent==='U20'&&document.querySelectorAll('#ms-strip-in .ms-blk.sug').length>0");
  await ev("document.querySelector('#ms-cats .ms-chip:nth-child(1)').click(); true"); await waitFor("document.querySelector('#ms-cats .ms-chip.on').textContent==='Senior'&&document.getElementById('ms-objtext')");
  ok('switching category and back keeps the saved text (the cached template is updated after a save, not re-read stale)', (await txt('#ms-objtext')) === 'Speed and footwork' && (await writes()).length === 1);
  // a second save uses the new updatedAt (no false conflict)
  await ev("document.getElementById('ms-edit').click(); true"); await sleep(150);
  await ev("document.getElementById('ms-f-obj').value='Second edit'; document.getElementById('ms-save').click(); true"); await waitFor("!document.getElementById('ms-f-obj')");
  ok('a second save right after the first works (the page keeps the new updatedAt) and is again one update', (await writes()).length === 2 && (await txt('#ms-objtext')) === 'Second edit');
  // conflict: somebody else saved the template in between
  await ev("window.__docs['seasonTemplates/o1/templates/T1'].updatedAt='2099-01-01T00:00:00.000Z'; window.__docs['seasonTemplates/o1/templates/T1'].mesocycles[3].objective='ADA edit'; document.getElementById('ms-edit').click(); true"); await sleep(150);
  await ev("document.getElementById('ms-f-obj').value='Mine'; document.getElementById('ms-save').click(); true"); await waitFor("document.getElementById('ms-reload')");
  ok('conflict: updatedAt moved elsewhere -> save refused with the "changed elsewhere" message and a Reload button; nothing written; typed text kept', /changed elsewhere/.test(await txt('#ms-f-st')) && (await writes()).length === 2 && (await ev("document.getElementById('ms-f-obj').value")) === 'Mine' && (await txt('#ms-reload')) === 'Reload');
  await ev("document.getElementById('ms-reload').click(); true"); await waitFor("document.getElementById('ms-objtext')&&document.getElementById('ms-objtext').textContent==='ADA edit'");
  ok('Reload loads the latest template (shows the other edit) and leaves editing mode', (await txt('#ms-objtext')) === 'ADA edit' && (await ev("!document.getElementById('ms-f-obj')")) && (await writes()).length === 2, await txt('#ms-obj') + ' / ' + await txt('#ms-status') + ' / ' + await ev('document.getElementById("ms-body").style.display'));
  await ev("window.__docs['seasonTemplates/o1/templates/T1'].mesocycles=window.__docs['seasonTemplates/o1/templates/T1'].mesocycles.filter(function(b){return b.id!=='m_sp1'}); document.getElementById('ms-edit').click(); document.getElementById('ms-f-obj').value='x'; document.getElementById('ms-save').click(); true"); await waitFor("document.getElementById('ms-f-st')&&document.getElementById('ms-f-st').textContent");
  ok('the block was removed in the meantime (same updatedAt) -> refused with a message, nothing written', /no longer exists/.test(await txt('#ms-f-st')) && (await writes()).length === 2, await txt('#ms-f-st') + ' / ' + (await writes()).length);
  // ===================== suggested blocks (U20: no saved mesocycles) =====================
  await open('en', 'U20');
  ok('suggested blocks: banner "Suggested — not saved. Save them on the Season page.", dashed blocks, no Edit button, no write possible', (await txt('#ms-banner')) === 'Suggested — not saved. Save them on the Season page.' && await ev("document.getElementById('ms-banner').style.display==='block'&&document.querySelectorAll('#ms-strip-in .ms-blk.sug').length>=4&&!document.getElementById('ms-edit')&&!document.getElementById('ms-f-obj')"));
  ok('suggested blocks are keyed by code; the default is the one containing this week (U20: 20 prep weeks = 4 blocks of 5 -> GP-3, W11–W15)', (await selKey()) === 'GP-3' && /^W11–W15 · 5 weeks/.test(await txt('#ms-span')), await selKey() + ' ' + await txt('#ms-span'));
  ok('suggested view still shows targets, chart and cards (prep: High / Moderate / 2800–3400 AU / 5–6)', (await ev("Array.from(document.querySelectorAll('#ms-tiles .ms-tile b')).map(function(b){return b.textContent}).join('|')")) === 'High|Moderate|2800–3400 AU|5–6' && (await ev("document.querySelectorAll('.ms-card').length>=3&&!!document.getElementById('ms-svg')")));
  // ===================== deep links =====================
  await open('en', 'U20', '?cat=Senior&block=m_gp2');
  ok('deep link ?cat=Senior&block=<id> overrides the remembered category and selects that saved block (GP-2)', (await ev("document.querySelector('#ms-cats .ms-chip.on').textContent")) === 'Senior' && (await selKey()) === 'm_gp2' && (await txt('#ms-bhead h2')) === 'GP-2');
  await open('en', 'Senior', '?cat=Senior&block=PC-1');
  ok('deep link with a block CODE selects the block with that code', (await selKey()) === 'm_pc1');
  await open('en', 'Senior', '?cat=U20&block=GP-1');
  ok('deep link to a suggested block by code (U20, GP-1) works', (await ev("document.querySelector('#ms-cats .ms-chip.on').textContent")) === 'U20' && (await selKey()) === 'GP-1');
  await open('en', 'Senior', '?cat=Senior&block=does-not-exist');
  ok('unknown block in the link -> falls back to the default block (SP-1); invalid category -> remembered category', (await selKey()) === 'm_sp1');
  await open('en', 'U20', '?cat=Nobody&block=m_gp2');
  ok('an invalid ?cat= is ignored (remembered category U20 stays)', (await ev("document.querySelector('#ms-cats .ms-chip.on').textContent")) === 'U20');
  await send('Page.navigate', { url: BASE + '/fencing-hub/periodization/season/' }); await sleep(500); await ev("localStorage.setItem('ts:periodization:seasonCategory','Senior'); true");
  await send('Page.navigate', { url: BASE + '/fencing-hub/periodization/season/' }); await sleep(500); await waitFor("document.querySelectorAll('#sx-grid .sx-meso').length>0");
  ok('Season page: the mesocycle codes (strip lane + table) link to the Mesocycle page with that block', (await ev("Array.from(document.querySelectorAll('#sx-grid .sx-meso a.sx-mlink')).map(function(a){return a.textContent+'>'+a.getAttribute('href')}).join('|')")) === ['OFF', 'GP-1', 'GP-2', 'SP-1', 'PC-1', 'C-1', 'T-1'].map((c, i) => c + '>/fencing-hub/periodization/mesocycle/?cat=Senior&block=' + ['m_off', 'm_gp1', 'm_gp2', 'm_sp1', 'm_pc1', 'm_c1', 'm_t1'][i]).join('|') && (await ev("Array.from(document.querySelectorAll('#sx-mesotable tbody a.sx-mlink')).length")) === 7);
  await ev("document.querySelector('#sx-grid .sx-meso a.sx-mlink[href$=\"m_pc1\"]').click(); true"); await sleep(900); await waitFor("document.getElementById('ms-strip-in')&&document.querySelectorAll('#ms-strip-in .ms-blk').length>0");
  ok('clicking a code on the Season page opens the Mesocycle page with that block selected (PC-1)', /\/mesocycle\/\?cat=Senior&block=m_pc1/.test(await ev('location.href')) && (await selKey()) === 'm_pc1');
  // weekly plan link -> weekly plan page scrolled to that week
  await open('en', 'Senior', '?block=m_sp1');
  await ev("document.querySelector('.ms-card[data-w=\"11\"] a[data-link=weekly]').click(); true"); await sleep(900);
  await waitFor("document.querySelectorAll('#wk-board .wk-day').length===7"); await sleep(300);
  ok('"Weekly plan" link opens the Weekly plan editor on that week (#week-12): the week picker shows W12 and the 7-day board is drawn', (await ev('location.href')).indexOf('/weeks/#week-12')>-1 && await waitFor("document.getElementById('wk-week') && document.getElementById('wk-week').value==='11' && document.querySelectorAll('#wk-board .wk-day').length===7"));
  // ===================== assistant: view only =====================
  role = 'assistantCoach'; await open('en');
  ok('assistant coach: view only — no Edit button, "View only." shown, everything else visible', !(await ev("document.getElementById('ms-edit')")) && (await txt('#ms-obj')).indexOf('View only.') > -1 && (await ev("document.querySelectorAll('.ms-card').length")) === 5 && (await ev("document.querySelectorAll('input,textarea').length")) === 0);
  ok('assistant: no write of any kind', (await writes()).length === 0);
  role = 'coach';

  // ===================== Arabic =====================
  for (const lang of ['en', 'ar']) {
    await open(lang);
    ok(lang + ': <html dir="ltr">; ' + (lang === 'ar' ? 'status, headings, roles, tiles, legend and objective are translated; team names, codes and numbers stay Latin / Western digits' : 'English labels'), (await ev('document.documentElement.dir')) === 'ltr' && (lang === 'ar'
      ? /جارية/.test(await txt('#ms-status-pill')) && /الهدف والملاحظات/.test(await txt('#ms-obj h2')) && /الدور المقترح/.test(await txt('.ms-card .ms-role')) && /مستهدفات المرحلة/.test(await txt('#ms-targets h2')) && /المخطط/.test(await txt('#ms-legend')) && /تطوير القوة/.test(await txt('#ms-guide')) && (await txt('#ms-cats .ms-chip')) === 'Senior' && (await txt('#ms-bhead h2')) === 'SP-1' && !/[٠-٩]/.test(await ev('document.getElementById("ms-block").textContent'))
      : /Current/.test(await txt('#ms-status-pill'))));
    if (lang === 'ar') ok('ar: the chart aria-label and the suggested banner are Arabic', /مخطط الحمل الأسبوعي/.test(await ev("document.getElementById('ms-svg').getAttribute('aria-label')")));
    await ev("document.getElementById('ms-strip').scrollLeft=0; true");
    await PAR.grab('meso', lang, ['.hub-header', '.hub-subnav', '#ms-cats', '#ms-strip', '#ms-strip-in .ms-blk', '#ms-prev', '#ms-next', '#ms-bhead', '#ms-obj', '#ms-targets', '#ms-tiles .ms-tile', '#ms-chart', '#ms-svg', '#ms-cards', '.ms-card', '#ms-events']);
  }
  await open('ar', 'U20');
  ok('ar: suggested-blocks banner is translated', /مقترحة — غير محفوظة/.test(await txt('#ms-banner')));
  // ===================== 390px =====================
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  for (const lang of ['en', 'ar']) {
    await open(lang);
    ok('390px ' + lang + ': no horizontal page scroll', await ev('document.documentElement.scrollWidth <= window.innerWidth + 1'));
    ok('390px ' + lang + ': the block strip scrolls sideways inside its card (7 blocks do not shrink below 72px)', await ev("(function(){var s=document.getElementById('ms-strip');var b=Array.from(document.querySelectorAll('#ms-strip-in .ms-blk'));return s.scrollWidth>s.clientWidth+100&&b.every(function(x){return x.getBoundingClientRect().width>=71})})()"));
    ok('390px ' + lang + ': the selected block is scrolled into view', await ev("(function(){var s=document.getElementById('ms-strip').getBoundingClientRect(),b=document.querySelector('#ms-strip-in .ms-blk.sel').getBoundingClientRect();return b.left>=s.left-1&&b.right<=s.right+1})()"));
    ok('390px ' + lang + ': week cards stack in one column (same left edge, full width of the content)', await ev("(function(){var c=Array.from(document.querySelectorAll('.ms-card')).map(function(x){return x.getBoundingClientRect()});var p=document.getElementById('ms-cards').getBoundingClientRect();return c.length===5&&c.every(function(r){return Math.abs(r.left-c[0].left)<1&&Math.abs(r.width-p.width)<2})})()"));
    ok('390px ' + lang + ': the chart scrolls inside its card, never the page; target tiles 2 per row', await ev("(function(){var w=document.querySelector('.ms-chartwrap');var t=Array.from(document.querySelectorAll('#ms-tiles .ms-tile')).map(function(x){return Math.round(x.getBoundingClientRect().top)});return w.scrollWidth>=w.clientWidth&&document.documentElement.scrollWidth<=innerWidth+1&&new Set(t).size===2})()"));
    ok('390px ' + lang + ': tap targets >= 44px (chips, Prev/Next, strip blocks, card links, Edit)', await ev("Array.from(document.querySelectorAll('.ms-chip,#ms-prev,#ms-next,.ms-blk,.ms-link,#ms-edit')).every(function(e){var r=e.getBoundingClientRect();return r.height>=43.5&&r.width>=43.5})"));
    await PAR.subnavAligned('390px ' + lang + ' sub-nav');
    await PAR.grab('meso-390', lang, ['#ms-cats', '#ms-strip', '#ms-prev', '#ms-next', '#ms-bhead', '#ms-obj', '#ms-targets', '#ms-tiles .ms-tile', '#ms-chart', '.ms-card', '.ms-card .ms-link']);
  }
  await send('Emulation.clearDeviceMetricsOverride');

  PAR.compare({ meso: ['#ms-bhead', '#ms-obj', '#ms-guide', '.ms-card', '#ms-events', '#ms-cards'], 'meso-390': ['#ms-bhead', '#ms-obj', '.ms-card', '#ms-targets', '#ms-tiles .ms-tile', '.ms-card .ms-link', '#ms-chart'] }, { 'meso-390': ['#ms-chart'] });   // (first-card / first-tile TOP at 390px depends only on how many lines the text above wraps to)
  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the page', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
