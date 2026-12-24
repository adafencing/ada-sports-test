// Real Chrome (CDP): Weekly plan editor (fencing-hub/periodization/weeks/) with a stubbed gate and a fake Firestore (transactions, range queries) that records every write.
// Run with the repo served on :5500 (see home.js header for the serve config).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9450; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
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
  // attendance of week 9: Sun AM Speed 2/3 (P, L, A), Sun PM none, Mon Strength (no AM/PM in the saved plan) 2/3 (P, P, E) in the LEGACY record {date}_day_sc
  docs['attendance/o1/records/' + wk(9, 0) + '_am_fencing'] = { date: wk(9, 0), teams: ['Senior'], orgId: 'o1', marks: { a1: { s: 'P' }, a2: { s: 'L' }, a3: { s: 'A' }, a4: { s: 'P' } } };
  docs['attendance/o1/records/' + wk(9, 1) + '_day_sc'] = { date: wk(9, 1), teams: ['Senior'], orgId: 'o1', marks: { a1: { s: 'P' }, a2: { s: 'P' }, a3: { s: 'E' } } };
  // executed per day (week 9, Monday): a1 300, a2 500 -> mean 400, 2 of 3 logged; Thursday a1 200
  docs['checkins/a1/sessions/' + wk(9, 1)] = { date: wk(9, 1), sessions: [{ tl: 200 }, { tl: 100 }] }; docs['checkins/a2/sessions/' + wk(9, 1)] = { date: wk(9, 1), tl: 500 };
  docs['checkins/a1/sessions/' + wk(9, 4)] = { date: wk(9, 4), tl: 200 };
  // a future record (week 11 Sunday): it must NOT show a badge, the date is after today
  docs['attendance/o1/records/' + wk(11, 0) + '_am_fencing'] = { date: wk(11, 0), teams: ['Senior'], orgId: 'o1', marks: { a1: { s: 'P' }, a2: { s: 'P' } } };
  // one saved week template of the head coach
  docs['seasonTemplates/o1/weekTemplates/WT1'] = { name: 'Heavy week', createdBy: 'u1', updatedAt: '2026-01-05T00:00:00.000Z', plan: { Sun: [{ id: 'h1', type: 'strength', label: 'AM Strength', duration: 60, rpe: 8, recommended: false, note: 'tpl note' }], Mon: [{ id: 'h2', type: 'technical', label: 'PM Bouting', duration: 90, rpe: 8, recommended: false }], Tue: REST(), Wed: REST(), Thu: REST(), Fri: REST(), Sat: REST() } };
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
    delete: function () { window.__writes.push({ op: 'delete', path: p }); delete window.__docs[p]; return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + (id || ('auto' + (window.__auto = (window.__auto || 0) + 1)))); },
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
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpwk-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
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
  const PAR = require('./parity')(ev, ok);
  const URL = BASE + '/fencing-hub/periodization/weeks/';
  const setW = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h || 900, deviceScaleFactor: 1, mobile: w < 600 });
  const open = async (lang, o) => {
    o = o || {};
    await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(250);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); localStorage.setItem('ts:periodization:seasonCategory','" + (o.cat || 'Senior') + "'); " + (o.keepWeek ? '' : "localStorage.removeItem('ts:periodization:weeklyWeek'); ") + "true");
    await send('Page.navigate', { url: URL + (o.query || '') + (o.hash || '') }); await sleep(500);
    await waitFor("document.getElementById('wk-body').style.display==='block' && document.querySelectorAll('#wk-board .wk-day').length===7");
  };
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const txt = sel => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");return e?e.textContent.replace(/\\s+/g,' ').trim():null})()");
  const modalOk = async () => { await click('#wk-m-ok'); await sleep(100); };
  const day = d => '#wk-board .wk-day[data-day="' + d + '"]';
  const cell = (d, s) => '#wk-board .wk-cell[data-day="' + d + '"][data-slot="' + s + '"]';
  // cards of one cell as "name|type line|meta" (type line empty when it is not shown)
  const cardsIn = (d, s) => ev("Array.from(document.querySelectorAll('" + cell(d, s) + " .wk-card')).map(function(c){var tt=c.title.split(' · ');return c.querySelector('.wk-c-name').textContent+'|'+(tt[1]||'')+'|'+c.querySelector('.wk-c-mr').textContent})");
  const allCards = () => ev("document.querySelectorAll('#wk-board .wk-card').length");
  const click = sel => ev("document.querySelector(" + JSON.stringify(sel) + ").click(); true");
  const setVal = (idv, v) => ev("(function(){var e=document.getElementById('" + idv + "');e.value=" + JSON.stringify(String(v)) + ";e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  const weekLabel = () => ev("document.getElementById('wk-week').options[document.getElementById('wk-week').selectedIndex].textContent");
  const goNext = async () => { await click('#wk-next'); await sleep(150); await waitFor("document.getElementById('wk-body').style.display==='block'"); await sleep(150); };
  const goWeek = async n => { await ev("(function(){var s=document.getElementById('wk-week');s.value='" + n + "';s.dispatchEvent(new Event('change'));return true})()"); await waitFor("document.getElementById('wk-week').value==='" + n + "' && document.getElementById('wk-body').style.display==='block'"); await sleep(250); };
  const menuItems = () => ev("Array.from(document.querySelectorAll('.wk-menu .wk-mi')).map(function(b){return b.firstChild.textContent})");
  const menuClick = async act => { await click('.wk-menu [data-act="' + act + '"]'); await sleep(120); };
  const modalOpen = () => ev("!!document.getElementById('wk-sess-ov')");
  const openModalAt = async (d, s, i) => { await click(cell(d, s) + ' .wk-card:nth-of-type(' + ((i || 0) + 1) + ')'); await waitFor("!!document.getElementById('wk-sess-ov')"); await sleep(60); };
  const addAt = async (d, s) => { await click(cell(d, s) + ' .wk-add'); await waitFor("!!document.getElementById('wk-sess-ov')"); await sleep(60); };
  const dirtyText = () => ev("(function(){var b=document.getElementById('wk-dirtybar');return b.hidden?null:b.querySelector('#wk-dirtytext').textContent})()");
  const planDay = (w, d) => ev("JSON.stringify(wk.plan['" + d + "'])").then(JSON.parse);
  const drag = (srcSel, dstSel, mods) => ev("(function(){var s=document.querySelector(" + JSON.stringify(srcSel) + "),d=document.querySelector(" + JSON.stringify(dstSel) + ");var dt=new DataTransfer();var o=function(t,x){return new DragEvent(t,Object.assign({bubbles:true,cancelable:true,dataTransfer:dt},x||{}))};var m=" + (mods || '{}') + ";s.dispatchEvent(o('dragstart'));d.dispatchEvent(o('dragenter',m));d.dispatchEvent(o('dragover',m));d.dispatchEvent(o('drop',m));s.dispatchEvent(o('dragend'));return true})()");

  // ===================== head coach, Senior, EN =====================
  role = 'coach'; await open('en');
  ok('5 sub-nav tabs: Category plans | Season | Mesocycle | Weekly plan (active) | Individual plans', (await ev("Array.from(document.querySelectorAll('.hub-tab')).map(function(a){return a.textContent.trim()+(a.classList.contains('active')?'*':'')}).join('|')")) === 'Category plans|Season|Mesocycle|Weekly plan*|Individual plans');
  await PAR.subnavAt(send, 'weekly plan page sub-nav');
  ok('the template is the Senior DEFAULT ("Zulu Senior"), not the first by name; phase pill; week rule gone from the bar', (await txt('#wk-top .wk-meta span')) === 'Zulu Senior' && (await txt('#wk-phase')) === 'Specific Prep');
  ok('opens on the current week (W11) with a week picker 1-52 with dates', (await weekLabel()).indexOf('W11 · ') === 0 && (await ev("document.getElementById('wk-week').options.length")) === 52);
  ok('mesocycle pill + a competition-free week (no A/B/C pill, no camp)', (await txt('#wk-meso')) === 'Mesocycle SP-1' && (await ev("document.querySelectorAll('#wk-events .wk-pri, #wk-events .wk-camp').length")) === 0);
  ok('header: week nav + picker, "Build week ▾" and "⋯" buttons; NO always-visible Save, no per-day "+ Add session" / "Reset day" buttons',
    (await txt('#wk-build')) === 'Build week ▾' && !!(await ev("document.getElementById('wk-more')")) && !(await ev("document.getElementById('wk-save')")) && (await ev("document.getElementById('wk-dirtybar').hidden")) === true && (await ev("Array.from(document.querySelectorAll('button')).filter(function(b){return /\\+ Add session|^Reset day$/.test(b.textContent.trim())}).length")) === 0);

  // ---- the header card: ONE row with three columns (info | nav | actions); the nav is exactly centred in the card
  const bar = () => ev("(function(){var r=function(s){var e=document.querySelector(s);return e?e.getBoundingClientRect():null};var c=r('#wk-top'),ks=Array.from(document.querySelectorAll('#wk-top .wk-nav > *')).map(function(x){return x.getBoundingClientRect()}),a={left:Math.min.apply(null,ks.map(function(q){return q.left})),top:Math.min.apply(null,ks.map(function(q){return q.top})),bottom:Math.max.apply(null,ks.map(function(q){return q.bottom}))},z={right:Math.max.apply(null,ks.map(function(q){return q.right}))},tw=r('#wk-thisweek'),b=r('#wk-build'),m=r('#wk-more'),i=r('#wk-top .wk-meta'),bar=document.querySelector('#wk-top .wk-bar'),cs=getComputedStyle(bar);return JSON.stringify({cLeft:c.left,cC:(c.left+c.right)/2,navC:(a.left+z.right)/2,navL:a.left,navR:z.right,navMid:(a.top+a.bottom)/2,twC:(tw.left+tw.right)/2,navTop:a.top,navBottom:a.bottom,buildL:b?b.left:null,buildMid:b?(b.top+b.bottom)/2:null,moreR:m?m.right:null,cRight:c.right,iL:i.left,iR:i.right,iTop:i.top,iBottom:i.bottom,iMid:(i.top+i.bottom)/2,aTop:Math.min(b?b.top:1e9,m?m.top:1e9),aBottom:Math.max(b?b.bottom:0,m?m.bottom:0),cols:cs.gridTemplateColumns.split(' ').length,ai:cs.alignItems,infoParentIsBar:document.querySelector('#wk-top .wk-meta').parentNode===bar,metaCount:document.querySelectorAll('#wk-top .wk-meta').length})})()").then(JSON.parse);
  { const b = await bar();
    ok('header card = ONE grid row with three columns (info | nav | actions), items vertically centred; the info line is a column of the bar, not a second line under it', b.cols === 3 && b.ai === 'center' && b.infoParentIsBar && b.metaCount === 1 && b.iBottom <= b.navBottom + 8, JSON.stringify(b));
    ok('the nav group (←, week picker, →, This week) is exactly centred in the card (centre within 2px of the card centre)', Math.abs(b.navC - b.cC) <= 2, JSON.stringify(b));
    ok('left column: the info (template name, phase pill, mesocycle pill, competitions) is LEFT of the nav on the same row, left-aligned at the card\'s padding', b.iR <= b.navL + 1 && b.iL - b.cLeft <= 24 && Math.abs(b.iMid - b.navMid) <= 8, JSON.stringify(b));
    ok('right column: Build week ▾ and ⋯ are RIGHT of the nav on the same row, right-aligned at the card\'s padding', b.buildL >= b.navR - 1 && b.cRight - b.moreR <= 24 && b.cRight - b.moreR >= 8 && Math.abs(b.buildMid - b.navMid) <= 8, JSON.stringify(b)); }
  ok('no stray "–" and no competitions element when the week has no competition; the info reads "Zulu Senior | Specific Prep | Mesocycle SP-1"', (await ev("!document.getElementById('wk-events')")) && !/–/.test(await txt('#wk-top .wk-meta')) && (await ev("Array.from(document.querySelectorAll('#wk-top .wk-meta > *')).map(function(x){return x.textContent.trim()}).join(' | ')")) === 'Zulu Senior | Specific Prep | Mesocycle SP-1');
  // ---- the grid: rows AM / PM (no Day row), columns Sun..Sat
  ok('rows AM and PM (no "Day" row while every session has a slot); columns Sunday..Saturday', eq(await ev("Array.from(document.querySelectorAll('#wk-board .wk-rowlab')).map(function(r){return r.textContent})"), ['AM', 'PM']) && eq(await ev("Array.from(document.querySelectorAll('#wk-board .wk-day')).map(function(d){return d.dataset.day})"), DAYS));
  ok('it is a real grid: 7 day columns left to right, AM row above PM row, header row above both; the board fits the page',
    await ev("(function(){var r=function(s){return document.querySelector(s).getBoundingClientRect()};var days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];var am=days.map(function(d){return r('#wk-board .wk-cell[data-day=\"'+d+'\"][data-slot=\"AM\"]')}),pm=days.map(function(d){return r('#wk-board .wk-cell[data-day=\"'+d+'\"][data-slot=\"PM\"]')}),h=days.map(function(d){return r('#wk-board .wk-day[data-day=\"'+d+'\"] .wk-dayhead')});var cols=am.every(function(x,i){return i===0||x.left>am[i-1].left}),sameTop=am.every(function(x){return Math.abs(x.top-am[0].top)<2})&&pm.every(function(x){return Math.abs(x.top-pm[0].top)<2});return cols&&sameTop&&pm[0].top>=am[0].bottom-1&&am[0].top>=h[0].bottom-1&&document.documentElement.scrollWidth<=window.innerWidth+1})()"));
  ok('today\'s column is highlighted: its header and its AM + PM cells (and only those)', (await ev("document.querySelectorAll('#wk-board .wk-dayhead.today').length")) === 1 && (await ev("document.querySelectorAll('#wk-board .wk-cell.today').length")) === 2 && (await ev("document.querySelector('#wk-board .wk-dayhead.today').parentNode.dataset.day")) === TODAY_KEY);
  ok('an empty slot is a dashed cell with a "+" (Tuesday AM); a day without sessions says "Rest" in its header (Friday)', (await txt(cell('Tue', 'AM') + ' .wk-add')) === '+' && (await ev("getComputedStyle(document.querySelector('" + cell('Tue', 'AM') + " .wk-add')).borderTopStyle")) === 'dashed' && (await txt(day('Fri') + ' .wk-dload')) === 'Rest' && (await txt(day('Mon') + ' .wk-dload')) === '820 AU');
  ok('compact cards: name, "50′ · 8"; the type label appears ONLY when it differs from the name (Speed -> Technical; Strength / Tactical none)',
    eq(await cardsIn('Sun', 'AM'), ['Speed|Technical|40′ · 8']) && eq(await cardsIn('Mon', 'AM'), ['Strength||50′ · 8']) && eq(await cardsIn('Mon', 'PM'), ['Tactical||60′ · 7']));
  ok('cards carry NO buttons (the attendance badge is a link only when there is one); each has a type colour stripe: Strength = S&C red, Speed = fencing blue',
    (await ev("document.querySelectorAll('#wk-board .wk-card button').length")) === 0 && (await ev("getComputedStyle(document.querySelector('" + cell('Mon', 'AM') + " .wk-card')).borderInlineStartColor")) === 'rgb(239, 68, 68)' && (await ev("getComputedStyle(document.querySelector('" + cell('Sun', 'AM') + " .wk-card')).borderInlineStartColor")) === 'rgb(59, 130, 246)' && (await ev("getComputedStyle(document.querySelector('" + cell('Sun', 'AM') + " .wk-card')).borderInlineStartWidth")) === '5px');
  ok('current week, today or earlier but no attendance record yet: no badge at all (nothing on untaken sessions)', (await ev("document.querySelectorAll('#wk-board .wk-link').length")) === 0);
  // ---- summary strip + load bars
  const WTL = await ev('HUB_PHASE_TARGETS.phys.wtl');
  ok('summary strip under the week bar: planned AU / phase target (1140 / ' + WTL + ' AU, "Below target"), 3 sessions, executed "–", attendance "–"',
    (await ev("document.getElementById('wk-s-plan').dataset.load")) === '1140' && (await ev("document.getElementById('wk-s-plan').dataset.target")) === String(WTL) && /1140 \/ .+ AU/.test(await txt('#wk-s-plan')) && (await ev("document.getElementById('wk-targetst').dataset.status")) === 'below'
    && (await ev("document.getElementById('wk-s-sess').dataset.n")) === '3' && !(await ev("document.getElementById('wk-s-exec')")) && (await ev("document.getElementById('wk-s-att').dataset.pct")) === '');
  ok('the strip sits between the week bar and the board', await ev("(function(){var r=function(s){return document.querySelector(s).getBoundingClientRect()};return r('#wk-sum').top>=r('#wk-top').bottom-1&&r('#wk-sum').bottom<=r('#wk-board').top+1})()"));
  ok('day header: the thin load bar replaces the separate "Daily load" row - bar per day (Sun 320, Mon 820, rest 0) scaled to the week max (Mon 100%, Sun 39%); no #wk-bars row and no "Daily load" text anywhere',
    eq(await ev("Array.from(document.querySelectorAll('#wk-board .wk-day')).map(function(d){return +d.querySelector('.wk-dbar').dataset.load})"), [320, 820, 0, 0, 0, 0, 0]) && (await ev("document.querySelector('" + day('Mon') + " .wk-dbarfill').dataset.pct")) === '100' && (await ev("document.querySelector('" + day('Sun') + " .wk-dbarfill').dataset.pct")) === '39'
    && !(await ev("document.getElementById('wk-bars')")) && !/Daily load/.test(await ev("document.body.innerText")) && await ev("(function(){var b=document.querySelector('" + day('Wed') + " .wk-dbar').getBoundingClientRect(),h=document.querySelector('" + day('Wed') + " .wk-dayhead').getBoundingClientRect();return b.width>20&&b.bottom<=h.bottom+1})()"));
  ok('the week line under the header: planned AU / target (coloured when above/below), session count - and the attendance % only when there is attendance; all on ONE line', await ev("(function(){var s=document.getElementById('wk-sum'),k=Array.from(s.children).map(function(c){return c.id});var r=s.getBoundingClientRect(),h=document.getElementById('wk-top').getBoundingClientRect();return k.indexOf('wk-s-plan')===0&&k.indexOf('wk-s-sess')===1&&r.height<60&&r.top>=h.bottom-1&&getComputedStyle(document.getElementById('wk-targetst')).color!==getComputedStyle(document.getElementById('wk-s-plan')).color})()"));
  ok('nothing is written just by opening a week (no write, no transaction)', (await writes()).length === 0 && (await ev('window.__tx')) === 0);

  // ---- past week with ADA extras + attendance + executed per day
  await click('#wk-prev'); await waitFor("document.getElementById('wk-week').value==='9'"); await sleep(250);
  ok('previous week (W10) loads; the picker follows', (await weekLabel()).indexOf('W10 · ') === 0 && (await ev("document.getElementById('wk-week').value")) === '9');
  const AT = a => '/fencing-hub/attendance/?date=' + wk(9, a[0]) + '&team=Senior&slot=' + a[1];
  ok('attendance badge only where a record exists on a date up to today: Sun AM Speed "2/3" (present = P + L, Senior only), Mon Strength "2/3"; Sun PM Technical has no record -> no badge',
    (await txt(cell('Sun', 'AM') + ' .wk-link')) === '✓ 2/3' && (await ev("document.querySelectorAll('" + cell('Sun', 'PM') + " .wk-link').length")) === 0 && (await txt(day('Mon') + ' .wk-link')) === '✓ 2/3' && (await ev("document.querySelectorAll('#wk-board .wk-link').length")) === 2);
  ok('clicking the badge still deep-links to Attendance on that date, team and slot', (await ev("document.querySelector('" + cell('Sun', 'AM') + " .wk-link').getAttribute('href')")) === AT([0, 'am_fencing']) && (await ev("document.querySelector('" + day('Mon') + " .wk-link').getAttribute('href')")) === AT([1, 'am_sc']));
  ok('clicking the badge does NOT open the session modal (it only follows the link)', await (async () => { await ev("document.querySelector('" + cell('Sun', 'AM') + " .wk-link').addEventListener('click', function (e) { e.preventDefault(); }, true); document.querySelector('" + cell('Sun', 'AM') + " .wk-link').click(); true"); await sleep(120); return !(await modalOpen()); })());
  ok('executed per day (category mean): Monday 400 AU (a1 300 + a2 500 -> mean, 2 of 3 logged); Thursday 200; Wednesday none',
    (await ev("document.querySelector('" + day('Mon') + " .wk-dexec').dataset.exec")) === '400' && /2 of 3 logged/.test(await txt(day('Mon') + ' .wk-dexec')) && (await ev("document.querySelector('" + day('Thu') + " .wk-dexec').dataset.exec")) === '200' && !(await ev("document.querySelector('" + day('Wed') + " .wk-dexec')")));
  ok('summary: executed 500 AU (2 of 3 logged), attendance 67% (4 of 6 marks present) - the U20 mark and the future week do not count', (await ev("document.getElementById('wk-s-exec').dataset.exec")) === '500' && /2 of 3 logged/.test(await txt('#wk-s-exec')) && (await ev("document.getElementById('wk-s-att').dataset.pct")) === '67' && /4\/6/.test(await txt('#wk-s-att')));
  ok('executed marker sits on the day load bar (Monday 400 of the biggest day of the week = 68.97%), only where something was logged', (await ev("document.querySelectorAll('#wk-board .wk-dbarx').length")) === 2 && (await ev("document.querySelector('" + day('Mon') + " .wk-dbarx').style.left")).indexOf('68.9') === 0 && (await ev("document.querySelectorAll('" + day('Wed') + " .wk-dbarx').length")) === 0);
  { await send('Emulation.setFocusEmulationEnabled', { enabled: true }); const q = JSON.parse(await ev("(function(){var a=document.querySelector('#wk-board .wk-cell:not(.has) .wk-add'),m=document.querySelector('#wk-board .wk-daymenu');var o1=+getComputedStyle(a).opacity,o2=+getComputedStyle(m).opacity;a.focus();var o3=+getComputedStyle(a).opacity;m.focus();var o4=+getComputedStyle(m).opacity;a.blur();m.blur();return JSON.stringify([o1,o2,o3,o4])})()"));
    ok('quiet controls: the empty-slot "+" and the day menu are faint until hover/focus (full opacity on focus)', q[0] < 0.5 && q[1] < 0.5 && q[2] === 1 && q[3] === 1, JSON.stringify(q)); }
  ok('week notes show the saved text of this week', (await ev("document.querySelector('textarea[data-f=weekPriority]').value")) === 'Build volume' && (await ev("document.querySelector('textarea[data-f=monitoringNote]').value")) === 'Watch the left knee');

  // ---- the session modal (ADA-style): centred dialog, same fields in the same order, nothing changes until Save
  const mLabels = () => ev("Array.from(document.querySelectorAll('#wk-sess-ov .wk-mlabel')).map(function(l){return l.textContent.replace(/\\s+/g,' ').trim()})");
  const mFooter = () => ev("Array.from(document.querySelectorAll('#wk-sess-ov .wk-mfoot .wk-btn')).map(function(b){return b.textContent})");
  const mState = () => ev("(function(){var g=function(i){return document.getElementById(i)};return [g('wk-m-type').value,g('wk-m-label').value,g('wk-m-dur').dataset.v,(document.querySelector('#wk-m-rpe .wk-rbtn.on')||{dataset:{}}).dataset.rpe,g('wk-m-load').dataset.v].join('|')})()");
  await openModalAt('Sun', 'PM', 0);
  ok('clicking a card opens ONE centred dialog (a modal, not a side panel); focus goes to the first field (Session Type); the board behind is unchanged',
    (await ev("document.querySelectorAll('#wk-sess-ov').length")) === 1 && (await ev("document.activeElement.id")) === 'wk-m-type' && (await ev("document.getElementById('wk-sess-ov').getAttribute('role')")) === 'dialog'
    && await ev("(function(){var m=document.querySelector('#wk-sess-ov .wk-modal').getBoundingClientRect(),w=document.documentElement.clientWidth;return Math.abs((m.left+m.right)/2-w/2)<3&&Math.abs((m.top+m.bottom)/2-window.innerHeight/2)<60&&m.width>=440&&m.width<=530})()")
    && (await ev("document.querySelectorAll('#wk-board .wk-card').length")) === 3 && (await dirtyText()) === null);
  ok('the modal has ADA\'s fields in ADA\'s order and with its labels: Session Type, Session Objective, Duration, RPE — <label>, then the "TRAINING LOAD = Duration × RPE" card',
    eq(await mLabels(), ['Session Type', 'Session Objective', 'Duration', 'RPE — Moderate']) && /TRAINING LOAD = Duration × RPE/.test(await txt('#wk-sess-ov .wk-lcap')));
  ok('RPE buttons (—, 1-10): one row of 11 EQUAL-width buttons in a CSS grid (11 columns, 6px gap); none spans or stretches wider than the others; the colours and the pressed state are kept',
    await ev("(function(){var g=document.getElementById('wk-m-rpe'),b=Array.from(g.querySelectorAll('.wk-rbtn')),cs=getComputedStyle(g),w=b.map(function(x){return x.getBoundingClientRect().width}),t=b.map(function(x){return Math.round(x.getBoundingClientRect().top)});return cs.display==='grid'&&cs.gridTemplateColumns.split(' ').length===11&&cs.columnGap==='6px'&&b.length===11&&b[0].textContent==='—'&&b[10].textContent==='10'&&Math.max.apply(null,w)-Math.min.apply(null,w)<0.5&&t.every(function(v){return v===t[0]})&&b.filter(function(x){return x.getAttribute('aria-pressed')==='true'}).length===1&&b[5].style.background!==''})()"));
  ok('title "Edit Session — <day>" and a subtitle with the week, date, slot and phase (like ADA\'s "W11 · dates · phase")', /^Edit Session — /.test(await txt('#wk-sess-ov .wk-mtitle')) && /^W10 · .* · PM · General Prep$/.test(await txt('#wk-m-sub')), await txt('#wk-m-sub'));
  ok('the type list is ADA\'s: Technical, Tactical, Strength, Conditioning, Sparring, Competition, Recovery (Rest Day = an empty day, not a type)', eq(await ev("Array.from(document.querySelectorAll('#wk-m-type option')).map(function(o){return o.textContent})"), ['Technical', 'Tactical', 'Strength', 'Conditioning', 'Sparring', 'Competition', 'Recovery']));
  ok('the form is filled in from the card: type technical, objective "Technical" (without the PM prefix), 60 min, RPE 5 pressed, load 300', (await mState()) === 'technical|Technical|60|5|300');
  ok('footer: Delete (left), then Duplicate, Move to…, Cancel, Save (right)', eq(await mFooter(), ['Delete', 'Duplicate', 'Move to…', 'Cancel', 'Save']) && await ev("(function(){var r=function(i){return document.getElementById(i).getBoundingClientRect()};return r('wk-m-del').left<r('wk-m-dup').left&&r('wk-m-dup').left<r('wk-m-move').left&&r('wk-m-move').left<r('wk-m-cancel').left&&r('wk-m-cancel').left<r('wk-m-ok').left&&r('wk-m-ok').right<=document.querySelector('#wk-sess-ov .wk-modal').getBoundingClientRect().right&&Math.abs(r('wk-m-del').top-r('wk-m-ok').top)<6})()"));
  await click('#wk-m-dplus'); await click('#wk-m-dplus'); await click('#wk-m-rpe [data-rpe="7"]');
  ok('Duration − / + moves in 5-minute steps (60 → 70 min) and the RPE buttons set the RPE (7 = "Hard"); the load is duration × RPE = 490 and updates live',
    (await txt('#wk-m-dur')) === '70 min' && (await txt('#wk-m-rpelab')) === 'Hard' && (await mState()) === 'technical|Technical|70|7|490' && /490/.test(await txt('#wk-m-load')));
  ok('...but the board and the dirty state do NOT change before Save', eq(await cardsIn('Sun', 'PM'), ['Technical||60′ · 5']) && (await dirtyText()) === null);
  for (let k = 0; k < 40; k++) await click('#wk-m-dminus');
  ok('Duration is limited to 15–300 min like ADA (a long run of "−" stops at 15)', (await txt('#wk-m-dur')) === '15 min');
  for (let k = 0; k < 70; k++) await click('#wk-m-dplus');
  ok('...and a long run of "+" stops at 300', (await txt('#wk-m-dur')) === '300 min');
  await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); true"); await sleep(120);
  ok('Esc = Cancel: the modal closes, nothing changed, nothing written, no unsaved bar', !(await modalOpen()) && eq(await cardsIn('Sun', 'PM'), ['Technical||60′ · 5']) && (await dirtyText()) === null && (await writes()).length === 0);
  await openModalAt('Sun', 'PM', 0); await click('#wk-m-dplus');
  await ev("document.getElementById('wk-sess-ov').dispatchEvent(new MouseEvent('mousedown',{bubbles:true})); true"); await sleep(120);
  ok('a click outside the dialog = Cancel (nothing changed)', !(await modalOpen()) && eq(await cardsIn('Sun', 'PM'), ['Technical||60′ · 5']) && (await dirtyText()) === null);
  await openModalAt('Sun', 'PM', 0); await click('#wk-m-dplus'); await click('#wk-m-cancel'); await sleep(100);
  ok('the Cancel button = Cancel too', !(await modalOpen()) && eq(await cardsIn('Sun', 'PM'), ['Technical||60′ · 5']) && (await dirtyText()) === null);
  // ---- edit + Save
  await openModalAt('Sun', 'PM', 0); await click('#wk-m-dplus'); await click('#wk-m-dplus'); await click('#wk-m-rpe [data-rpe="6"]'); await click('#wk-m-ok'); await sleep(120);
  ok('Save applies the edit: the card shows 70′ · 6, the day load is 40x7 + 70x6 = 700, the bar and summary follow, the modal closes, the sticky bar says "1 unsaved change"; nothing written yet',
    !(await modalOpen()) && eq(await cardsIn('Sun', 'PM'), ['Technical||70′ · 6']) && (await ev("document.querySelector('" + day('Sun') + " .wk-dload').dataset.load")) === '700' && (await ev("document.querySelector('" + day('Sun') + " .wk-dbar').dataset.load")) === '700' && (await ev("document.getElementById('wk-s-plan').dataset.load")) === String(700 + 420) && (await dirtyText()) === '1 unsaved change' && (await writes()).length === 0);
  await openModalAt('Sun', 'PM', 0); await setVal('wk-m-type', 'tactical'); await setVal('wk-m-label', 'Footwork');
  ok('changing the type of an EXISTING session does not touch its duration / RPE (only a new session takes the type\'s defaults)', (await mState()) === 'tactical|Footwork|70|6|420');
  await click('#wk-m-ok'); await sleep(100);
  ok('type + objective saved: card "Footwork" with type line "Tactical"; "2 unsaved changes"', eq(await cardsIn('Sun', 'PM'), ['Footwork|Tactical|70′ · 6']) && (await dirtyText()) === '2 unsaved changes');
  await openModalAt('Sun', 'PM', 0); await setVal('wk-m-type', 'technical'); await setVal('wk-m-label', 'Technical'); await click('#wk-m-dplus'); await click('#wk-m-ok'); await sleep(100);
  ok('edited back to Technical, 75 min, RPE 6 (3 unsaved changes)', eq(await cardsIn('Sun', 'PM'), ['Technical||75′ · 6']) && (await dirtyText()) === '3 unsaved changes');
  // ---- a session without AM/PM sits in the AM row and is written as AM when it is edited and saved
  ok('there is NO Day row: the board has only AM and PM, even with a session that has no AM/PM (Monday "Strength" is shown in AM, none in PM)',
    eq(await ev("Array.from(document.querySelectorAll('#wk-board .wk-rowlab')).map(function(r){return r.textContent})"), ['AM', 'PM']) && eq(await cardsIn('Mon', 'AM'), ['Strength||60′ · 7']) && (await cardsIn('Mon', 'PM')).length === 0 && (await planDay(9, 'Mon'))[0].label === 'Strength');
  await openModalAt('Mon', 'AM', 0);
  ok('its modal is filled in (objective "Strength", 60 min, RPE 7), the subtitle says AM, and there is no "Day" choice anywhere (Move to… offers AM and PM only)', (await mState()) === 'strength|Strength|60|7|420' && /· AM ·/.test(await txt('#wk-m-sub')));
  await click('#wk-m-move'); await sleep(80);
  ok('Move to… opens a day + slot row inside the modal: slots AM / PM only, the day list is Sunday..Saturday', eq(await ev("Array.from(document.querySelectorAll('#wk-m-slot option')).map(function(o){return o.textContent})"), ['AM', 'PM']) && (await ev("document.querySelectorAll('#wk-m-day option').length")) === 7 && (await ev("document.getElementById('wk-m-moverow').hidden")) === false && (await ev("document.getElementById('wk-m-slot').value")) === 'AM');
  await click('#wk-m-move'); await click('#wk-m-dplus'); await click('#wk-m-dminus'); await click('#wk-m-ok'); await sleep(100);
  ok('Save on that session writes it as AM in ADA\'s format: label "AM Strength" (id, duration 60 and RPE 7 unchanged); it stays in the AM cell', (await planDay(9, 'Mon'))[0].label === 'AM Strength' && (await planDay(9, 'Mon'))[0].id === 's3' && eq(await cardsIn('Mon', 'AM'), ['Strength||60′ · 7']) && (await dirtyText()) === '4 unsaved changes');
  ok('nothing was written while editing', (await writes()).length === 0 && (await ev('window.__tx')) === 0);
  await click('#wk-save'); await waitFor("window.__tx>=1"); await sleep(250);
  { const doc = JSON.parse(await ev("JSON.stringify(window.__docs['" + D9 + "'])")), w = await writes();
    ok('Save = ONE transaction, ONE update of the microcycle doc: plan + weekIdx + updatedAt + updatedBy only (runGuardedUpdate)', (await ev('window.__tx')) === 1 && w.length === 1 && w[0].op === 'update' && w[0].path === D9 && eq(Object.keys(w[0].data).sort(), ['plan', 'updatedAt', 'updatedBy', 'weekIdx']), JSON.stringify(w.map(x => [x.op, x.path, Object.keys(x.data || {})])));
    ok('saved: the edited session changed, its extra fields (note, exercises) and the document\'s extra field (adaExtra) are kept even though the modal has no field for them; other sessions are unchanged; ids kept', doc.plan.Sun[1].duration === 75 && doc.plan.Sun[1].rpe === 6 && doc.plan.Sun[1].note === 'keep me' && doc.plan.Sun[1].exercises[0].name === 'Lunge' && doc.plan.Sun[1].id === 's2' && doc.plan.Sun[1].recommended === false && doc.plan.Sun[1].label === 'PM Technical' && doc.adaExtra.keep === true && eq(doc.plan.Sun[0], D[D9].plan.Sun[0]) && doc.updatedBy === 'u1' && doc.updatedAt !== '2026-02-01T10:00:00.000Z');
    ok('the no-slot session is saved as "AM Strength" (the ADA AM format) with its id, 60 min, RPE 7, type strength', doc.plan.Mon.length === 1 && doc.plan.Mon[0].label === 'AM Strength' && doc.plan.Mon[0].id === 's3' && doc.plan.Mon[0].duration === 60 && doc.plan.Mon[0].rpe === 7 && doc.plan.Mon[0].type === 'strength' && doc.plan.Mon[0].recommended === false);
    ok('saved plan has all 7 days in ADA shape (id, type, label, duration, rpe, recommended)', DAYS.every(d => Array.isArray(doc.plan[d]) && doc.plan[d].length >= 1) && ['id', 'type', 'label', 'duration', 'rpe', 'recommended'].every(k => k in doc.plan.Mon[0])); }
  ok('after saving: "Saved." message, the sticky bar is gone again', (await txt('#wk-msg')) === 'Saved.' && (await ev("document.getElementById('wk-dirtybar').hidden")) === true);

  // ---- "+" in an empty slot: the same modal, day + slot preset; a type fills its default duration + RPE
  await addAt('Tue', 'AM');
  ok('"+" in an empty slot opens the modal straight away: "Add Session — <Tue>", the subtitle names the slot (AM); technical, 75 min, RPE 6, load 450 (the defaults of ADA); only Cancel and Save in the footer (nothing to delete yet)',
    /^Add Session — /.test(await txt('#wk-sess-ov .wk-mtitle')) && /Tue/.test(await txt('#wk-sess-ov .wk-mtitle')) && /· AM ·/.test(await txt('#wk-m-sub')) && (await mState()) === 'technical||75|6|450' && eq(await mFooter(), ['Cancel', 'Save']) && (await ev("document.activeElement.id")) === 'wk-m-type');
  const defaults = { strength: '60|8|480', conditioning: '45|6|270', match: '90|8|720', competition: '120|10|1200', recovery: '40|2|80', tactical: '60|7|420', technical: '75|6|450' };
  const seen = {}; for (const t of Object.keys(defaults)) { await setVal('wk-m-type', t); const [ty, , d, r, l] = (await mState()).split('|'); seen[t] = d + '|' + r + '|' + l; }
  ok('picking a type fills its default duration + RPE (live load): technical 75/6, tactical 60/7, strength 60/8, conditioning 45/6, sparring 90/8, competition 120/10, recovery 40/2 (= the type defaults of ADA)', eq(seen, defaults), JSON.stringify(seen));
  await setVal('wk-m-type', 'recovery'); await click('#wk-m-cancel'); await sleep(100);
  ok('Cancel adds nothing: Tuesday AM stays empty (a dashed "+"), no unsaved bar', !(await modalOpen()) && (await cardsIn('Tue', 'AM')).length === 0 && (await dirtyText()) === null);
  await addAt('Tue', 'AM'); await setVal('wk-m-type', 'tactical'); await setVal('wk-m-label', 'Bouting rounds'); await click('#wk-m-ok'); await sleep(100);
  ok('Save adds ONE session to that slot: Tuesday AM "Bouting rounds" (Tactical) 60′ · 7, stored as "AM Bouting rounds" with a new id; "1 unsaved change"',
    eq(await cardsIn('Tue', 'AM'), ['Bouting rounds|Tactical|60′ · 7']) && (await planDay(9, 'Tue'))[0].label === 'AM Bouting rounds' && !!(await planDay(9, 'Tue'))[0].id && (await planDay(9, 'Tue'))[0].recommended === false && (await dirtyText()) === '1 unsaved change' && (await writes()).length === 1);
  await addAt('Tue', 'PM'); await setVal('wk-m-type', 'strength'); await click('#wk-m-ok'); await sleep(100);
  ok('"+" in a PM cell presets PM: a session without an objective is "PM" in the plan and its card shows the type name (Strength 60′ · 8)', eq(await cardsIn('Tue', 'PM'), ['Strength||60′ · 8']) && (await planDay(9, 'Tue'))[1].label === 'PM');
  ok('an occupied cell keeps a small "+" under its cards', (await ev("document.querySelectorAll('" + cell('Tue', 'AM') + " .wk-add').length")) === 1);
  await addAt('Tue', 'AM'); await setVal('wk-m-label', 'Second block'); await click('#wk-m-ok'); await sleep(100);
  ok('the small "+" under an existing card adds a SECOND session in the same slot (two cards in Tuesday AM, the first untouched)', eq(await cardsIn('Tue', 'AM'), ['Bouting rounds|Tactical|60′ · 7', 'Second block|Technical|75′ · 6']));
  // ---- Duplicate / Move to… / Delete from the modal
  await openModalAt('Tue', 'PM', 0); await click('#wk-m-dup'); await sleep(120);
  ok('Duplicate (modal): a second identical card appears in the cell and the modal closes', !(await modalOpen()) && (await cardsIn('Tue', 'PM')).length === 2 && (await cardsIn('Tue', 'PM'))[0] === (await cardsIn('Tue', 'PM'))[1]);
  await openModalAt('Tue', 'AM', 0); await click('#wk-m-move'); await setVal('wk-m-day', 'Fri'); await setVal('wk-m-slot', 'PM'); await click('#wk-m-movego'); await sleep(120);
  ok('Move to… (modal): Friday PM holds it as "PM Bouting rounds"; Tuesday AM keeps only the second block; the Friday header no longer says "Rest"; toast "Session moved"',
    !(await modalOpen()) && eq(await cardsIn('Fri', 'PM'), ['Bouting rounds|Tactical|60′ · 7']) && eq(await cardsIn('Tue', 'AM'), ['Second block|Technical|75′ · 6']) && (await txt(day('Fri') + ' .wk-dload')) === '420 AU' && (await txt('#wk-toast')).indexOf('Session moved') === 0);
  await click('#wk-undo'); await sleep(100);
  ok('Undo puts it back on Tuesday AM', (await cardsIn('Tue', 'AM')).length === 2 && (await cardsIn('Fri', 'PM')).length === 0);
  await click(cell('Tue', 'AM') + ' .wk-card'); await waitFor("!!document.getElementById('wk-sess-ov')");
  await ev('window.__confirms=[]; true');
  await click('#wk-m-del'); await sleep(150);
  ok('Delete (modal): immediate, NO confirm dialog; the session is gone, the modal closed, an Undo toast appears', !(await modalOpen()) && (await ev('window.__confirms.length')) === 0 && (await cardsIn('Tue', 'AM')).length === 1 && (await txt('#wk-toast')).indexOf('Session deleted') === 0);
  await click('#wk-undo'); await sleep(100);
  ok('Undo brings the deleted session back', (await cardsIn('Tue', 'AM')).length === 2 && (await ev("document.getElementById('wk-toast').hidden")) === true);
  await ev("window.__writes=[]; true");

  // ---- drag and drop (desktop): drag moves, Alt / Ctrl-drag copies
  ok('on desktop cards are draggable', (await ev("document.querySelector('" + cell('Mon', 'AM') + " .wk-card').draggable")) === true);
  await drag(cell('Mon', 'AM') + ' .wk-card', cell('Wed', 'PM'));
  ok('drag Monday AM Strength onto Wednesday PM: it MOVES there (label "PM Strength"), Monday AM is empty again; toast "Session moved"', eq(await cardsIn('Wed', 'PM'), ['Strength||60′ · 7']) && (await cardsIn('Mon', 'AM')).length === 0 && (await planDay(9, 'Wed')).some(s => s.label === 'PM Strength') && (await txt('#wk-toast')).indexOf('Session moved') === 0);
  await click('#wk-undo'); await sleep(120);
  ok('Undo puts the dragged card back on Monday AM', eq(await cardsIn('Mon', 'AM'), ['Strength||60′ · 7']) && (await cardsIn('Wed', 'PM')).length === 0);
  await drag(cell('Sun', 'AM') + ' .wk-card', cell('Thu', 'PM'), '{altKey:true}');
  ok('Alt-drag COPIES: the original stays on Sunday AM, a copy ("PM Speed", new id, same duration / RPE) is on Thursday PM; toast "Session copied"',
    (await cardsIn('Sun', 'AM'))[0] === 'Speed|Technical|40′ · 7' && eq(await cardsIn('Thu', 'PM'), ['Speed|Technical|40′ · 7']) && await ev("(function(){var a=wk.plan.Sun[0],b=wk.plan.Thu.filter(function(x){return x.label==='PM Speed'})[0];return !!b&&a.id!==b.id&&a.label==='AM Speed'})()") && (await txt('#wk-toast')).indexOf('Session copied') === 0);
  await drag(cell('Sun', 'PM') + ' .wk-card', cell('Fri', 'AM'), '{ctrlKey:true}');
  ok('Ctrl-drag copies as well (Friday AM gets "AM Technical", Sunday PM keeps its card)', eq(await cardsIn('Fri', 'AM'), ['Technical||75′ · 6']) && (await cardsIn('Sun', 'PM')).length === 1);
  await drag(cell('Fri', 'AM') + ' .wk-card', cell('Fri', 'AM'));
  ok('dropping a card on its own cell changes nothing', (await cardsIn('Fri', 'AM')).length === 1);
  const tuePM0 = (await cardsIn('Tue', 'PM')).length;
  await ev("(function(){var s=document.querySelector('" + cell('Sun', 'AM') + " .wk-card'),d=document.querySelector('" + cell('Tue', 'PM') + "');var dt=new DataTransfer();d.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));return true})()");
  ok('a drop that did not start from a card (a file, a link) is ignored', (await cardsIn('Tue', 'PM')).length === tuePM0);
  ok('drag-and-drop states are cleaned up (no stuck "over" / "dragging" class)', (await ev("document.querySelectorAll('.wk-cell.over, .wk-card.dragging').length")) === 0);

  // ---- Build week / ⋯ / day menus
  await click('#wk-build'); await sleep(100);
  ok('"Build week ▾" menu: Apply recommended 5+1, Copy previous week, Apply my template…, Save as my template…, Clear week', eq(await menuItems(), ['Apply recommended 5+1', 'Copy previous week', 'Apply my template…', 'Save as my template…', 'Clear week']));
  await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); true"); await sleep(80);
  ok('Escape closes the menu', (await ev("document.querySelectorAll('.wk-menu').length")) === 0);
  await click('#wk-more'); await sleep(100);
  ok('"⋯" menu: Print week', eq(await menuItems(), ['Print week']));
  await ev("document.querySelector('#wk-board').dispatchEvent(new MouseEvent('mousedown',{bubbles:true})); true"); await sleep(80);
  ok('clicking elsewhere closes the menu', (await ev("document.querySelectorAll('.wk-menu').length")) === 0);
  await click(day('Mon') + ' .wk-daymenu'); await sleep(100);
  ok('day header menu: Reset day to recommended, Clear day', eq(await menuItems(), ['Reset day to recommended', 'Clear day']));
  await ev('window.__confirms=[]; true'); await menuClick('clearDay');
  ok('Clear day: immediate (no confirm), Monday is "Rest", Undo toast', (await ev('window.__confirms.length')) === 0 && (await txt(day('Mon') + ' .wk-dload')) === 'Rest' && (await allCards()) > 0 && (await txt('#wk-toast')).indexOf('Day cleared') === 0);
  await click('#wk-undo'); await sleep(100);
  ok('Undo restores Monday (AM Strength)', (await cardsIn('Mon', 'AM')).length === 1);
  await click(day('Mon') + ' .wk-daymenu'); await menuClick('resetDay');
  ok('Reset day to recommended: immediate, Monday = the 5+1 pattern for a Specific Prep week (AM + PM sessions, Undo available)', (await ev('window.__confirms.length')) === 0 && (await ev("wk.plan.Mon.filter(function(s){return s.type!=='rest'}).length")) === 2 && (await txt('#wk-toast')).indexOf('Day reset') === 0);
  await click('#wk-undo'); await sleep(100);
  await click('#wk-build'); await menuClick('apply');
  ok('Apply recommended 5+1: immediate, no confirm, the whole week is the General Prep pattern (3390 AU), Undo toast', (await ev('window.__confirms.length')) === 0 && (await ev("document.getElementById('wk-s-plan').dataset.load")) === '3390' && (await txt('#wk-toast')).indexOf('Recommended 5+1 applied') === 0);
  await click('#wk-undo'); await sleep(100);
  ok('Undo (one level) restores the week as it was before Apply (not the pattern)', (await ev("document.getElementById('wk-s-plan').dataset.load")) !== '3390');
  await click('#wk-build'); await menuClick('copy');
  await waitFor("/Previous week copied/.test(document.getElementById('wk-toast').textContent)");
  ok('Copy previous week (W9 of the data = week index 8, unsaved -> its recommended plan): applied at once, no confirm, toast with Undo', (await ev('window.__confirms.length')) === 0 && /Previous week copied/.test(await txt('#wk-toast')) && !!(await ev("document.getElementById('wk-undo')")));
  await click('#wk-undo'); await sleep(100);
  await ev('window.__confirmAnswer=false; window.__confirms=[]; true');
  await click('#wk-build'); await menuClick('clearWeek');
  ok('Clear week is the one action that asks first; "Cancel" changes nothing', (await ev('window.__confirms.length')) === 1 && /Remove all sessions/.test(await ev('window.__confirms[0]')) && (await allCards()) > 0);
  await ev('window.__confirmAnswer=true; window.__confirms=[]; true');
  await click('#wk-build'); await menuClick('clearWeek');
  ok('confirmed: every day is "Rest", no cards, an Undo toast', (await allCards()) === 0 && (await ev("document.getElementById('wk-s-sess').dataset.n")) === '0' && (await txt('#wk-toast')).indexOf('Week cleared') === 0);
  await click('#wk-undo'); await sleep(100);
  ok('Undo brings the whole week back', (await allCards()) > 0);

  // ---- my week templates
  await ev("window.__writes=[]; true");
  await click('#wk-build'); await menuClick('tplSave'); await waitFor("!!document.getElementById('wk-tpl-name')");
  await setVal('wk-tpl-name', 'x'.repeat(61)); await click('#wk-m-ok'); await sleep(150);
  ok('Save as my template: a 61-character name is refused with a message, the dialog stays open, nothing is written', (await txt('#wk-tpl-err')).indexOf('1–60') > -1 && !!(await ev("document.getElementById('wk-tpl-name')")) && (await writes()).length === 0);
  await setVal('wk-tpl-name', '   '); await click('#wk-m-ok'); await sleep(100);
  ok('...and a blank name too', !!(await ev("document.getElementById('wk-tpl-name')")) && (await writes()).length === 0);
  await setVal('wk-tpl-name', '  Taper   week '); await click('#wk-m-ok'); await sleep(250);
  { const w = await writes(), x = w[0];
    ok('a valid name saves ONE doc seasonTemplates/o1/weekTemplates/<id> with set({name, plan, createdBy, updatedAt}, merge): exactly those four fields, name cleaned, createdBy = the head coach',
      w.length === 1 && x.op === 'set' && /^seasonTemplates\/o1\/weekTemplates\/[^/]+$/.test(x.path) && eq(Object.keys(x.data).sort(), ['createdBy', 'name', 'plan', 'updatedAt']) && x.data.name === 'Taper week' && x.data.createdBy === 'u1' && !!x.data.updatedAt && x.opts && x.opts.merge === true, JSON.stringify(w).slice(0, 220));
    ok('the template plan is the week\'s Sun..Sat map (7 days, no dates, extra session fields kept); microcycle docs are untouched', DAYS.every(d => Array.isArray(x.data.plan[d])) && !/\d{4}-\d{2}-\d{2}/.test(JSON.stringify(x.data.plan)) && JSON.stringify(x.data.plan).indexOf('keep me') > -1 && !w.some(y => /microcycles/.test(y.path)));
    ok('"Template saved" message', /Template "Taper week" saved\./.test(await txt('#wk-msg'))); }
  const savedTplPath = (await writes())[0].path;
  await ev("window.__writes=[]; true");
  await click('#wk-build'); await menuClick('tplSave'); await waitFor("!!document.getElementById('wk-tpl-name')");
  await setVal('wk-tpl-name', 'TAPER WEEK'); await click('#wk-m-ok'); await sleep(250);
  { const w = await writes();
    ok('saving again under the same name (any case) UPDATES that template (same path), createdBy kept', w.length === 1 && w[0].path === savedTplPath && w[0].data.createdBy === 'u1' && eq(Object.keys(w[0].data).sort(), ['createdBy', 'name', 'plan', 'updatedAt'])); }
  await ev("window.__writes=[]; true");
  await click('#wk-build'); await menuClick('tplApply'); await waitFor("!!document.getElementById('wk-tpl-list')"); await sleep(100);
  ok('Apply my template…: lists the saved templates by name (Heavy week, TAPER WEEK - the second save renamed it) with Apply and Delete', eq(await ev("Array.from(document.querySelectorAll('#wk-tpl-list .wk-trow .nm')).map(function(n){return n.textContent})"), ['Heavy week', 'TAPER WEEK']) && (await ev("document.querySelectorAll('#wk-tpl-list .wk-trow [data-act=\"apply\"]').length")) === 2);
  await click('#wk-tpl-list .wk-trow[data-id="WT1"] [data-act="apply"]'); await sleep(200);
  ok('Apply "Heavy week": the week is replaced at once (Sunday AM Strength 60/8, Monday PM Bouting 90/8, other days Rest), new session ids, Undo toast, NOT saved yet',
    eq(await cardsIn('Sun', 'AM'), ['Strength||60′ · 8']) && eq(await cardsIn('Mon', 'PM'), ['Bouting|Technical|90′ · 8']) && (await allCards()) === 2 && (await writes()).length === 0 && (await ev("wk.plan.Sun[0].id!=='h1' && wk.plan.Sun[0].note==='tpl note' && wk.plan.Sun[0].recommended===false")) && /Template "Heavy week" applied/.test(await txt('#wk-toast')) && (await dirtyText()) !== null);
  await click('#wk-undo'); await sleep(100);
  ok('Undo restores the week before the template', (await allCards()) > 2);
  await click('#wk-build'); await menuClick('tplApply'); await waitFor("!!document.getElementById('wk-tpl-list')"); await sleep(100);
  await ev('window.__confirmAnswer=false; window.__confirms=[]; true');
  await click('#wk-tpl-list .wk-trow[data-id="WT1"] [data-act="delete"]'); await sleep(150);
  ok('deleting a template asks first; "Cancel" deletes nothing', (await ev('window.__confirms.length')) === 1 && /Heavy week/.test(await ev('window.__confirms[0]')) && (await writes()).length === 0);
  await ev('window.__confirmAnswer=true; true'); await click('#wk-tpl-list .wk-trow[data-id="WT1"] [data-act="delete"]'); await sleep(250);
  { const w = await writes();
  ok('confirmed: ONE delete of seasonTemplates/o1/weekTemplates/WT1, the row disappears; the other template stays', w.length === 1 && w[0].op === 'delete' && w[0].path === 'seasonTemplates/o1/weekTemplates/WT1' && eq(await ev("Array.from(document.querySelectorAll('#wk-tpl-list .wk-trow .nm')).map(function(n){return n.textContent})"), ['TAPER WEEK'])); }
  await click('#wk-m-cancel'); await sleep(80);
  // discard
  ok('the sticky bar shows the number of changes with Save and Discard', (await dirtyText()) !== null && (await txt('#wk-save')) === 'Save' && (await txt('#wk-discard')) === 'Discard');
  await ev('window.__writes=[]; true'); await click('#wk-discard'); await sleep(150);
  ok('Discard: the week returns to the saved version, the bar disappears, nothing written', (await ev("document.getElementById('wk-dirtybar').hidden")) === true && eq(await cardsIn('Sun', 'PM'), ['Technical||75′ · 6']) && eq(await cardsIn('Tue', 'AM'), []) && (await writes()).length === 0 && (await ev("document.getElementById('wk-toast').hidden")) === true);

  // ---- future date with a record: no badge
  await goWeek(11);
  ok('a record on a FUTURE date (W12 Sunday) shows no badge, and the summary attendance stays "–"', (await ev("document.querySelectorAll('#wk-board .wk-link').length")) === 0 && (await ev("document.getElementById('wk-s-att').dataset.pct")) === '');
  // ---- recommended plan, first edit saves the full week
  ok('an unsaved week (W12) shows the recommended plan with the badge "Recommended — not saved"; Friday is "Rest"; the 5+1 total 3165 AU is inside the phys target',
    (await txt('#wk-recbadge')) === 'Recommended — not saved' && eq(await cardsIn('Sun', 'AM'), ['Speed|Technical|40′ · 8']) && eq(await cardsIn('Sun', 'PM'), ['Technical||45′ · 6']) && (await txt(day('Fri') + ' .wk-dload')) === 'Rest' && (await ev("document.getElementById('wk-s-plan').dataset.load")) === '3165' && (await ev("document.getElementById('wk-targetst').dataset.status")) === 'in');
  ok('nothing is saved by viewing it (no document for week 12); no sticky bar', (await ev("window.__docs['" + D11 + "']===undefined")) === true && (await ev("document.getElementById('wk-dirtybar').hidden")) === true);
  await addAt('Fri', 'AM'); await setVal('wk-m-label', 'Lesson'); for (let k = 0; k < 6; k++) await click('#wk-m-dminus'); await click('#wk-m-ok'); await sleep(100);
  ok('first edit (a Lesson preset on Friday AM): the badge stays until saved, the sticky bar appears, still nothing written', !!(await ev("document.getElementById('wk-recbadge')")) && (await dirtyText()) === '1 unsaved change' && (await ev("window.__docs['" + D11 + "']===undefined")) === true);
  const tx0 = await ev('window.__tx'); await click('#wk-save'); await waitFor("window.__docs['" + D11 + "']!==undefined"); await sleep(250);
  { const doc = JSON.parse(await ev("JSON.stringify(window.__docs['" + D11 + "'])"));
    ok('Save creates the document for the FULL week in one transaction: 7 days, weekIdx 11, Friday "AM Lesson" 45/6, the pattern for the rest', (await ev('window.__tx')) === tx0 + 1 && doc.weekIdx === 11 && DAYS.every(d => Array.isArray(doc.plan[d])) && doc.plan.Fri[0].label === 'AM Lesson' && doc.plan.Fri[0].duration === 45 && doc.plan.Fri[0].rpe === 6 && doc.plan.Fri[0].type === 'technical' && doc.plan.Fri[0].recommended === false && doc.plan.Mon.length === 2 && doc.updatedBy === 'u1' && !!doc.updatedAt, JSON.stringify(doc).slice(0, 160));
    ok('the recommended badge is gone after saving', !(await ev("document.getElementById('wk-recbadge')"))); }

  // ---- conflict: another tool (ADA) saved this week while it was open
  await goWeek(10);
  await openModalAt('Sun', 'AM', 0); for (let k = 0; k < 12; k++) await click('#wk-m-dplus'); await click('#wk-m-ok'); await sleep(100);
  await ev("window.__docs['" + D10 + "'] = Object.assign({}, window.__docs['" + D10 + "'], { updatedAt: '2026-03-03T00:00:00.000Z', updatedBy: 'ada-user' }); window.__writes = []; true");
  await click('#wk-save'); await waitFor("!!document.getElementById('wk-reload')");
  ok('conflict (updatedAt changed mid-edit): "This week was changed elsewhere (e.g. ADA). Reload to see the latest." + Reload; nothing written; the document is untouched', (await txt('#wk-msg')).indexOf('This week was changed elsewhere (e.g. ADA). Reload to see the latest.') > -1 && (await writes()).length === 0 && (await ev("window.__docs['" + D10 + "'].plan.Sun[0].duration")) === 40 && (await ev("window.__docs['" + D10 + "'].updatedBy")) === 'ada-user');
  ok('the unsaved edit is still on screen after the conflict (the sticky bar stays, Save enabled)', (await cardsIn('Sun', 'AM'))[0].indexOf('100′') > -1 && (await ev("document.getElementById('wk-save').disabled")) === false);
  await click('#wk-reload'); await waitFor("document.getElementById('wk-dirtybar').hidden && !document.getElementById('wk-reload')"); await sleep(300);
  ok('Reload shows the latest saved week and discards the local edit', (await cardsIn('Sun', 'AM'))[0] === 'Speed|Technical|40′ · 8' && !(await modalOpen()));

  // ---- unsaved-changes guard
  await addAt('Tue', 'AM'); await click('#wk-m-ok'); await sleep(100);
  await ev('window.__confirms=[]; window.__confirmAnswer=false; true'); await click('#wk-next'); await sleep(250);
  ok('navigating away with unsaved changes asks first; "Cancel" stays on the week', (await ev('window.__confirms.length')) === 1 && (await ev("document.getElementById('wk-week').value")) === '10');
  await ev("window.__confirms=[]; true"); await ev("(function(){var s=document.getElementById('wk-week');s.value='12';s.dispatchEvent(new Event('change'));return true})()"); await sleep(250);
  ok('the week picker and the category chips are guarded too', (await ev('window.__confirms.length')) === 1 && (await ev("document.getElementById('wk-week').value")) === '10');
  await ev("window.__confirms=[]; true"); await click('#wk-cats .wk-chip:nth-child(2)'); await sleep(200);
  ok('category chip is guarded as well (still Senior)', (await ev('window.__confirms.length')) === 1 && (await txt('#wk-cats .wk-chip.on')) === 'Senior');
  await ev('window.__confirmAnswer=true; true'); await click('#wk-next'); await waitFor("document.getElementById('wk-week').value==='11'"); await sleep(250);
  ok('confirming leaves the week; the discarded edit was never written', (await ev("document.getElementById('wk-week').value")) === '11' && (await ev("window.__docs['" + D10 + "'].plan.Sun[0].duration")) === 40 && (await ev("document.getElementById('wk-dirtybar').hidden")) === true);

  // ---- competition week
  await goNext();
  ok('W13 (Gulf Open, A): competition pill A on the week bar; Wednesday = Activation; Thu/Fri/Sat hold the competition; the recommended badge', (await ev("document.querySelector('#wk-events .wk-pri.A')!==null")) && /Activation/.test(await txt(day('Wed'))) && /Gulf Open/.test(await txt(day('Thu'))) && /Gulf Open/.test(await txt(day('Sat'))) && !!(await ev("document.getElementById('wk-recbadge')")));
  { const b = await bar(); ok('W13 (competition pills make the info column wider): the nav is STILL exactly centred in the card, the info still left of it', Math.abs(b.navC - b.cC) <= 2 && b.iR <= b.navL + 1, JSON.stringify(b)); }
  ok('the competition week sits in a Specific Prep week: phase pill and the phys target in the summary', (await txt('#wk-phase')) === 'Specific Prep' && /\d+ \/ .+ AU/.test(await txt('#wk-s-plan')));

  // ---- deep link + remembered week + category
  await open('en', { hash: '#week-12' });
  ok('#week-12 opens W12 (the Mesocycle page links here)', (await weekLabel()).indexOf('W12 · ') === 0);
  await open('en', { keepWeek: true });
  ok('the last week shown is remembered (W12) when there is no hash', (await weekLabel()).indexOf('W12 · ') === 0);
  await open('en', { cat: 'U20' });
  ok('remembered category U20 -> its default template "U20 Plan", prep phase', (await txt('#wk-top .wk-meta span')) === 'U20 Plan' && (await txt('#wk-phase')) === 'General Prep');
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
    await click(cell('Sun', 'AM') + ' .wk-card'); await sleep(150);
    await PAR.grab('weeks', lang, ['.hub-header', '.hub-subnav', '#wk-cats', '#wk-top', '#wk-sum', '#wk-board', '#wk-board .wk-dayhead', '#wk-board .wk-cell', '#wk-board .wk-card', '#wk-sess-ov .wk-modal', '#wk-notes']);
  }
  await open('ar', { hash: '#week-10' });
  ok('ar: row labels, summary, "Rest", "Build week" and the badge area are Arabic; stored values stay Latin', /صباحًا/.test(await txt('#wk-board .wk-rowlab')) && /مساءً/.test(await txt('#wk-board')) && /راحة/.test(await txt('#wk-board')) && /بناء الأسبوع/.test(await txt('#wk-build')) && /الحضور/.test(await txt('#wk-sum')) && !/[٠-٩]/.test(await txt('#wk-board')));
  ok('ar: the grid keeps the English orientation (Sunday column left of Saturday, AM row above PM, no mirroring); the week bar too', await ev("(function(){var r=function(s){return document.querySelector(s).getBoundingClientRect()};return r('#wk-board .wk-cell[data-day=\"Sun\"][data-slot=\"AM\"]').left<r('#wk-board .wk-cell[data-day=\"Sat\"][data-slot=\"AM\"]').left&&r('#wk-board .wk-cell[data-day=\"Sun\"][data-slot=\"AM\"]').top<r('#wk-board .wk-cell[data-day=\"Sun\"][data-slot=\"PM\"]').top&&r('#wk-prev').left<r('#wk-next').left})()"));
  await click('#wk-build'); await sleep(100);
  ok('ar: the Build week menu is in Arabic', /تطبيق قالبي/.test((await menuItems()).join('|')) && /مسح الأسبوع/.test((await menuItems()).join('|')));
  await ev("document.querySelector('#wk-board').dispatchEvent(new MouseEvent('mousedown',{bubbles:true})); true"); await sleep(80);
  await click(cell('Sun', 'AM') + ' .wk-card'); await sleep(150);
  ok('ar: the session modal is in Arabic (ADA field labels, Duplicate / Move / Delete, RPE words) and keeps the English layout (Delete at the left, Save at the right)', /نوع الحصة/.test(await txt('#wk-sess-ov')) && /هدف الحصة/.test(await txt('#wk-sess-ov')) && /تكرار/.test(await txt('#wk-sess-ov')) && /حذف/.test(await txt('#wk-sess-ov')) && /حمل التدريب/.test(await txt('#wk-sess-ov')) && /\d+ د/.test(await txt('#wk-m-dur')) && await ev("(function(){var r=function(i){return document.getElementById(i).getBoundingClientRect()};return r('wk-m-del').left<r('wk-m-ok').left&&r('wk-m-dminus').left<r('wk-m-dplus').left})()"));
  await ev("document.querySelector('.hub-lang-btn[data-lang=\"en\"]').click(); true"); await sleep(300);
  ok('switching language re-renders the board without losing the week', (await weekLabel()).indexOf('W10 · ') === 0 && /AM/.test(await txt('#wk-board .wk-rowlab')));

  // ---- print: the AM / PM grid on one A4 landscape page
  await open('en', { hash: '#week-10' });
  await click(cell('Sun', 'AM') + ' .wk-card'); await sleep(100);
  await send('Emulation.setEmulatedMedia', { media: 'print' }); await sleep(200);
  ok('print: menus, header, sub-nav, "+" cells, day menus, the session modal and the sticky bar are hidden; the printed title is shown',
    await ev("(function(){var h=function(s){var e=document.querySelector(s);return !e||getComputedStyle(e).display==='none'};return h('.hub-header')&&h('.hub-subnav')&&h('.wk-bar')&&h('.wk-chips')&&h('.wk-add')&&h('.wk-daymenu')&&h('#wk-sess-ov')&&h('#wk-dirtybar')&&h('#wk-toast')&&getComputedStyle(document.getElementById('wk-printhead')).display==='block'})()"));
  ok('print: the AM / PM grid - a label column plus 7 day columns, AM row above PM row, row labels visible', await ev("(function(){var g=getComputedStyle(document.getElementById('wk-board')).gridTemplateColumns.split(' ').length;var r=function(s){return document.querySelector(s).getBoundingClientRect()};var lab=Array.from(document.querySelectorAll('#wk-board .wk-rowlab')).map(function(x){return getComputedStyle(x).display!=='none'&&x.textContent});return g===8&&lab.join()==='AM,PM'&&r('#wk-board .wk-cell[data-day=\"Sun\"][data-slot=\"AM\"]').top<r('#wk-board .wk-cell[data-day=\"Sun\"][data-slot=\"PM\"]').top&&r('#wk-board .wk-cell[data-day=\"Sun\"][data-slot=\"AM\"]').left<r('#wk-board .wk-cell[data-day=\"Sat\"][data-slot=\"AM\"]').left})()"));
  ok('print: all seven day columns are printed (a narrow-screen collapsed day would still show) and the week line + the day load bars are kept', (await ev("Array.from(document.querySelectorAll('#wk-board .wk-cell')).every(function(c){return getComputedStyle(c).display!=='none'})")) === true && (await ev("getComputedStyle(document.getElementById('wk-sum')).display")) !== 'none' && (await ev("getComputedStyle(document.querySelector('#wk-board .wk-dbar')).display")) !== 'none');
  ok('print title: plan, category, week number and dates', /Zulu Senior · Senior · W10 · /.test(await txt('#wk-printhead')));
  ok('print: the stylesheet declares A4 landscape', await ev("Array.from(document.styleSheets).some(function(s){try{return (function f(rs){return Array.from(rs).some(function(r){return (r.type===6&&/size:\\s*A4 landscape/i.test(r.cssText))||(r.cssRules&&f(r.cssRules))})})(s.cssRules)}catch(e){return false}})"));
  { const pdf = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true }); const buf = Buffer.from(pdf.result.data, 'base64'), s = buf.toString('latin1');
    const mb = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(s);
    ok('print to PDF: one A4 landscape page (841.9 x 595.3 pt)', !!mb && Math.abs(+mb[1] - 841.9) < 2 && Math.abs(+mb[2] - 595.3) < 2 && (s.match(/\/Type\s*\/Page[^s]/g) || []).length === 1, mb ? mb.slice(1, 3).join('x') + ' pages ' + (s.match(/\/Type\s*\/Page[^s]/g) || []).length : 'no mediabox'); }
  await send('Emulation.setEmulatedMedia', { media: '' });

  // ---- <= 900px: row 1 = the nav centred; row 2 = info (left) and actions (right)
  await setW(800, 900); await open('en');
  { const b = await bar();
    ok('800px: row 1 is the nav, centred in the card; row 2 holds the info on the left and Build week ▾ / ⋯ on the right, below the nav', Math.abs(b.navC - b.cC) <= 2 && b.iTop >= b.navBottom - 1 && b.aTop >= b.navBottom - 1 && Math.abs(b.iMid - b.buildMid) <= 8 && b.iR <= b.buildL + 1 && b.iL - b.cLeft <= 24 && b.cRight - b.moreR <= 24 && b.cols === 2, JSON.stringify(b));
    ok('800px: no horizontal scroll', await ev("document.documentElement.scrollWidth<=window.innerWidth+1")); }
  // ---- 390px: one day per row, AM and PM stacked inside each day, today first
  for (const lang of ['en', 'ar']) {
    await setW(390, 900); await open(lang);
    ok(lang + ' 390px: no horizontal scroll', await ev("document.documentElement.scrollWidth<=window.innerWidth+1"), await ev("document.documentElement.scrollWidth+'/'+window.innerWidth"));
    { const b = await bar();
      ok(lang + ' 390px: header = three rows: the nav centred, then the info (left), then Build week ▾ / ⋯ (right), each on its own row', Math.abs(b.navC - b.cC) <= 2 && b.iTop >= b.navBottom - 1 && b.aTop >= b.iBottom - 1 && b.iL - b.cLeft <= 24 && b.cRight - b.moreR <= 24 && b.cols === 1 && Math.abs(b.twC - b.cC) <= 2, JSON.stringify(b)); }
    ok(lang + ' 390px: one day per row (days stacked, same left edge), today first', await ev("(function(){var d=Array.from(document.querySelectorAll('#wk-board .wk-day'));var l=d.map(function(x){return Math.round(x.getBoundingClientRect().left)});return l.every(function(v){return v===l[0]})&&d.every(function(x){return x.getBoundingClientRect().height>0})&&d.slice().sort(function(a,b){return a.getBoundingClientRect().top-b.getBoundingClientRect().top})[0].classList.contains('today')})()"));
    ok(lang + ' 390px: today expanded, the other six collapsed (aria-expanded)', eq(await ev("Array.from(document.querySelectorAll('#wk-board .wk-day')).map(function(d){return d.dataset.day+':'+d.querySelector('.wk-dayhead .wk-dh').getAttribute('aria-expanded')}).filter(function(x){return /true/.test(x)}).map(function(x){return x.split(':')[0]})"), [TODAY_KEY]));
    ok(lang + ' 390px: inside the open day the AM cell is stacked ABOVE the PM cell (same left, full width), each with its AM / PM tag', await ev("(function(){var d=document.querySelector('#wk-board .wk-day." + 'today' + "');var a=d.querySelector('.wk-cell[data-slot=\"AM\"]').getBoundingClientRect(),p=d.querySelector('.wk-cell[data-slot=\"PM\"]').getBoundingClientRect();var w=d.getBoundingClientRect();return p.top>=a.bottom-1&&Math.abs(a.left-p.left)<2&&a.width>w.width*0.85&&d.querySelector('.wk-cell[data-slot=\"AM\"] .wk-cslot').offsetParent!==null})()"));
    const other = DAYS.find(d => d !== TODAY_KEY);
    await click(day(other) + ' .wk-dayhead .wk-dh'); await sleep(100);
    ok(lang + ' 390px: tapping a day header expands it', (await ev("document.querySelector('" + day(other) + " .wk-dayhead .wk-dh').getAttribute('aria-expanded')")) === 'true' && (await ev("document.querySelector('" + day(other) + "').classList.contains('collapsed')")) === false);
    ok(lang + ' 390px: touch targets (day header, "+" cells, menu buttons, week bar buttons) are >= 44px', await ev("Array.from(document.querySelectorAll('#wk-board .wk-dh, #wk-board .wk-add, #wk-board .wk-daymenu, #wk-top .wk-btn')).filter(function(b){return b.offsetParent!==null}).every(function(b){return b.getBoundingClientRect().height>=43.5})"));
    ok(lang + ' 390px: cards are not draggable (phones use Move to… in the modal)', (await ev("Array.from(document.querySelectorAll('#wk-board .wk-card')).every(function(c){return c.draggable===false})")) === true);
    await ev("(function(){var d=document.querySelector('#wk-board .wk-day[data-day=Sun]');if(d.classList.contains('collapsed'))d.querySelector('.wk-dh').click();return true})()"); await click('#wk-board .wk-day[data-day=Sun] .wk-card'); await waitFor("!!document.getElementById('wk-sess-ov')"); await sleep(150);
    ok(lang + ' 390px: the modal is full-width at the bottom (left 0, right = screen, anchored to the bottom, within the screen height, scrollable)', await ev("(function(){var o=document.getElementById('wk-sess-ov'),r=o.querySelector('.wk-modal').getBoundingClientRect();return Math.abs(r.left)<2&&Math.abs(r.right-document.documentElement.clientWidth)<2&&Math.abs(r.bottom-window.innerHeight)<2&&r.height<=window.innerHeight&&document.documentElement.scrollWidth<=window.innerWidth+1})()"));
    ok(lang + ' 390px: RPE buttons = a 6-column grid, two rows (— 1 2 3 4 5 / 6 7 8 9 10), all 11 buttons the same width, the second row left-aligned (not stretched), nothing wider than the grid', await ev("(function(){var g=document.getElementById('wk-m-rpe'),b=Array.from(g.querySelectorAll('.wk-rbtn')),cs=getComputedStyle(g),r=b.map(function(x){return x.getBoundingClientRect()}),w=r.map(function(q){return q.width});var gr=g.getBoundingClientRect();return cs.gridTemplateColumns.split(' ').length===6&&b.length===11&&Math.max.apply(null,w)-Math.min.apply(null,w)<0.5&&r.slice(0,6).every(function(q){return Math.abs(q.top-r[0].top)<1})&&r.slice(6).every(function(q){return Math.abs(q.top-r[6].top)<1})&&r[6].top>r[0].bottom-1&&Math.abs(r[6].left-r[0].left)<1&&Math.abs(r[10].left-r[4].left)<1&&r[10].right<r[5].right-1&&Math.abs(r[5].right-gr.right)<1&&b.map(function(x){return x.textContent}).join('')==='—12345678910'})()"));
    ok(lang + ' 390px: every control in the modal (type, objective, - / +, the 11 RPE buttons, footer buttons) is >= 44px and nothing overflows sideways', await ev("Array.from(document.querySelectorAll('#wk-sess-ov select, #wk-sess-ov .wk-dbtn, #wk-sess-ov .wk-rbtn, #wk-sess-ov .wk-mfoot .wk-btn')).filter(function(b){return b.offsetParent!==null}).every(function(b){var q=b.getBoundingClientRect();return q.height>=43.5&&q.right<=document.documentElement.clientWidth+1})&&document.querySelectorAll('#wk-sess-ov .wk-rbtn').length===11"));
    ok(lang + ' 390px: the footer keeps Delete first and Save last (stacked), Cancel / Save present', (await mFooter()).length === 5 && await ev("(function(){var r=function(i){return document.getElementById(i).getBoundingClientRect()};return r('wk-m-del').top<=r('wk-m-ok').top})()"));
    await click('#wk-m-cancel'); await sleep(100);
    await PAR.subnavAligned('390px ' + lang + ' sub-nav');
    await PAR.grab('weeks-390', lang, ['#wk-cats', '#wk-top', '#wk-sum', '#wk-board .wk-day', '#wk-board .wk-cell', '#wk-notes']);
  }
  await send('Emulation.clearDeviceMetricsOverride');

  // ===================== assistant coach: read only =====================
  role = 'assistantCoach'; await open('en', { hash: '#week-10' });
  ok('assistant: no edit controls at all (hidden, not disabled): no Build week / ⋯ / day menus / "+" cells / Save bar / note fields',
    await ev("!document.getElementById('wk-build') && !document.getElementById('wk-more') && !document.getElementById('wk-save') && document.querySelectorAll('.wk-add, .wk-daymenu, textarea').length===0 && document.getElementById('wk-dirtybar').hidden"));
  ok('assistant: sees the board, the grid, summary, bars, the attendance badges, a plain Print button (no menu), the "view only" note, and the notes as text', (await allCards()) > 0 && (await ev("document.querySelectorAll('.wk-link').length")) > 0 && !!(await ev("document.getElementById('wk-print')")) && /View only/.test(await txt('#wk-top')) && (await txt('[data-note="weekPriority"]')) === 'Build volume' && !!(await ev("document.getElementById('wk-sum').children.length>=2")));
  await openModalAt('Sun', 'AM', 0);
  ok('assistant: a card opens the modal READ-ONLY - every field and the - / + / RPE buttons are disabled, the footer has only Close (no Save / Delete / Duplicate / Move)', await ev("Array.from(document.querySelectorAll('#wk-sess-ov select, #wk-sess-ov textarea, #wk-sess-ov .wk-dbtn, #wk-sess-ov .wk-rbtn')).every(function(e){return e.disabled})") && eq(await mFooter(), ['Close']) && /^Edit Session/.test(await txt('#wk-sess-ov .wk-mtitle')) && (await mState()) === 'technical|Speed|40|7|280');
  await ev("window.__writes=[]; true");
  ok('assistant: cards are not draggable, a drag-and-drop attempt changes nothing and nothing is written', (await ev("document.querySelector('" + cell('Sun', 'AM') + " .wk-card').draggable")) === false && await (async () => { const before = await cardsIn('Sun', 'AM'); await drag(cell('Sun', 'AM') + ' .wk-card', cell('Wed', 'PM')); await drag(cell('Sun', 'AM') + ' .wk-card', cell('Wed', 'PM'), '{altKey:true}'); return eq(await cardsIn('Sun', 'AM'), before) && (await cardsIn('Wed', 'PM')).length === 0 && (await writes()).length === 0 && (await ev("document.getElementById('wk-dirtybar').hidden")) === true; })());
  await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); true"); await sleep(100);
  ok('assistant: Esc closes the read-only modal; nothing changed, nothing written', !(await modalOpen()) && (await writes()).length === 0);
  await goNext(); await goNext();
  ok('assistant: an unsaved week shows the recommended plan, still read only (no controls, nothing written)', !!(await ev("document.getElementById('wk-recbadge')")) && (await ev("document.querySelectorAll('.wk-add, .wk-daymenu, [data-act]').length")) === 0 && (await writes()).length === 0);
  role = 'coach';
  // attendance not readable: no badges, no error banner
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__denyAttendance=true" });
  await open('en', { hash: '#week-10' });
  ok('attendance not readable (rules): the page still works, the cards just have no badge, no error banner', (await allCards()) > 0 && (await ev("document.querySelectorAll('.wk-link').length")) === 0 && (await ev("document.getElementById('hub-error').style.display")) === 'none');

  ws.close(); chrome.kill();
  PAR.compare({ weeks: ['#wk-sess-ov .wk-modal', '#wk-top', '#wk-sum', '#wk-board', '#wk-board .wk-cell', '#wk-board .wk-card', '#wk-notes', '#wk-board .wk-dayhead'], 'weeks-390': ['#wk-top', '#wk-sum', '#wk-board .wk-day', '#wk-board .wk-cell', '#wk-notes'] });
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the page', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
