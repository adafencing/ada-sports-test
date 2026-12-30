// Real Chrome (CDP): Fencing | S&C per session on the hub Attendance taking screen (default, switch, lessons hidden, Fencing -> S&C removes record lessons + lessonLog entries, chip tag)
// and in Reports (Fencing / S&C attended / counted, Total %, CSV columns, Register header tag) with mixed old / new records. Same fake Firestore as attendance-lessons.js. Frozen clock: Wed 16 Dec 2026, 12:00.
// Run with the repo served on :5500 (see home.js header).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const { frozenClockSource } = require('./frozen-clock');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9466; const HUB = process.env.HUB_BASE || 'http://localhost:5500', APP = process.env.APP_BASE || 'http://localhost:5600';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 260))); };

const rec = (date, marks, lessons, o) => Object.assign({ orgId: 'o1', date, time: '', type: 'fencing', title: 'Bouting', location: 'Dammam', teams: ['Senior'], marks, takenBy: 'u1', updatedBy: 'u1', sourceRef: null }, lessons ? { lessons } : {}, o || {});
const P = n => ({ s: 'P', note: n || '' });
// the page's fake DB is rebuilt on every navigation, so the starting state of the taking-screen record is chosen per variant:
//   base = lessons {a1, a2 (stale: absent)}   none = no lessons field at all   a1only = lessons {a1}
let variant = 'take';
function fixtureDocs() {
  const d = {};
  d['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'o1', assignedAthletes: null };
  d['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC' };
  d['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC' };
  d['users/a3'] = { name: 'Dina Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC' };
  if (variant === 'take') {
    // today: Training 1 not taken; Training 2 saved as S&C; an old record (fencing) with a lesson for a1 (and its lessonLog mirror)
    d['attendance/o1/records/2026-12-16_t2'] = rec('2026-12-16', { a1: P(), a2: P() }, null, { type: 'sc', title: 'Training 2' });
    d['attendance/o1/records/2026-12-16_x_old'] = rec('2026-12-16', { a1: P(), a2: P() }, { a1: true }, { title: 'Old bout', time: '17:00' });
    d['lessonLog/o1/entries/2026-12-16_x_old_a1'] = { athleteUid: 'a1', date: '2026-12-16', recordId: '2026-12-16_x_old', enteredBy: 'u1' };
  } else {
    // reports: mixed OLD and NEW records (every type spelling): rate = P / (P + A) (legacy L = P; I, T and a legacy E are left out)
    d['attendance/o1/records/2026-12-10_am_fencing'] = rec('2026-12-10', { a1: P(), a2: { s: 'A', note: '' } }, null, { title: 'Old AM' });                       // old, fencing
    d['attendance/o1/records/2026-12-11_pm_sc'] = rec('2026-12-11', { a1: P(), a2: P(), a3: { s: 'L', note: '' } }, null, { type: 'sc', title: 'Old PM S&C' });   // old, sc
    d['attendance/o1/records/2026-12-12_t1'] = rec('2026-12-12', { a1: P(), a2: { s: 'I', note: '' }, a3: { s: 'E', note: '' } }, { a1: true }, { title: 'Training 1' });   // new, fencing
    d['attendance/o1/records/2026-12-12_t2'] = rec('2026-12-12', { a1: { s: 'A', note: '' }, a2: P(), a3: { s: 'T', note: '' } }, null, { type: 'sc', title: 'Training 2' });   // a3 = Travel: neither present nor absent                 // new, sc
    d['attendance/o1/records/2026-12-13_x_notype'] = rec('2026-12-13', { a1: P(), a2: { s: 'T', note: '' } }, null, { title: 'No type' }); delete d['attendance/o1/records/2026-12-13_x_notype'].type;   // no type field = fencing
  }
  return d;
}
const FAKE_GATE = (uid, role) => `
(function () {
  window.__docs = ${JSON.stringify(fixtureDocs())}; window.__writes = []; window.__blobs = []; window.__confirm = true;
  window.__confirms = []; window.confirm = function (m) { window.__confirms.push(m); return window.__confirm; }; window.alert = function () {};
  try { firebase.firestore.FieldValue = { serverTimestamp: function () { return { __sv: 'ts' }; }, delete: function () { return { __sv: 'del' }; } }; } catch (e) {}
  var origCreate = URL.createObjectURL.bind(URL); URL.createObjectURL = function (b) { window.__blobs.push(b); return origCreate(b); };
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function snap(p, data) { return { id: p.split('/').pop(), exists: !!data, data: function () { return clone(data); } }; }
  function merge(old, d) { var o = Object.assign({}, old || {}); Object.keys(d).forEach(function (k) { var v = d[k];
    if (v && v.__sv === 'del') delete o[k]; else if (v && v.__sv === 'ts') o[k] = 'TS';
    else if (v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) o[k] = merge(o[k], v);
    else if (v && typeof v === 'object' && !Array.isArray(v)) o[k] = merge({}, v); else o[k] = v; }); return o; }
  function direct(prefix) { return Object.keys(window.__docs).filter(function (k) { return k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0; }); }
  function mkdoc(p) { return { path: p, id: p.split('/').pop(), collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { return Promise.resolve(snap(p, window.__docs[p] || null)); },
    set: function (d, o) { window.__writes.push({ op: 'set', path: p, merge: !!(o && o.merge), data: clone(d) }); window.__docs[p] = (o && o.merge) ? merge(window.__docs[p], d) : merge({}, d); return Promise.resolve(); },
    update: function (d) { window.__writes.push({ op: 'update', path: p, data: clone(d) }); window.__docs[p] = merge(window.__docs[p], d); return Promise.resolve(); },
    delete: function () { window.__writes.push({ op: 'delete', path: p }); delete window.__docs[p]; return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + id); }, where: function (f, op, v) { return mkcol(p, wheres.concat([[f, op, v]])); }, orderBy: function () { return q; }, limit: function () { return q; },
      get: function () { var keys = direct(p).filter(function (k) { var x = window.__docs[k]; return wheres.every(function (w) { var a = x[w[0]]; return w[1] === '==' ? a === w[2] : w[1] === '>=' ? a >= w[2] : w[1] === '<=' ? a <= w[2] : true; }); });
        var docs = keys.map(function (k) { return snap(k, window.__docs[k]); }); return Promise.resolve({ docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }); } };
    return q; }
  var nb = 0;
  window.db = { collection: function (c) { return mkcol(c); },
    batch: function () { var ops = [], id = ++nb; return { set: function (ref, d, o) { ops.push({ op: 'set', path: ref.path, d: d, o: o }); }, delete: function (ref) { ops.push({ op: 'delete', path: ref.path }); },
      commit: function () { ops.forEach(function (x) { if (x.op === 'set') { window.__writes.push({ op: 'set', path: x.path, merge: !!(x.o && x.o.merge), data: clone(x.d), batch: id }); window.__docs[x.path] = (x.o && x.o.merge) ? merge(window.__docs[x.path], x.d) : merge({}, x.d); } else { window.__writes.push({ op: 'delete', path: x.path, batch: id }); delete window.__docs[x.path]; } }); return Promise.resolve(); } }; } };
  window.ADA_USER = { uid: '${uid}', role: '${role}', orgId: 'o1', name: 'Tester', email: 'c@x', discipline: 'fencing', assignedAthletes: null };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;
const ROLE_UID = { coach: 'u1', assistantCoach: 'as1', hpd: 'h1' };

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpl-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {}; let role = 'coach'; const errors = [];
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data);
    if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
    if (m.method === 'Fetch.requestPaused') { const u = m.params.request.url;
      if (/auth-gate\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(FAKE_GATE(ROLE_UID[role], role)).toString('base64') });
      else if (/pwa-register|\/sw\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 404, body: '' });
      else send('Fetch.continueRequest', { requestId: m.params.requestId }); }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval error'); return r.result.result.value; };
  const settle = H.makeSettle(ev);   // waits for "nothing pending" (timers, fetches, DOM mutations) instead of a fixed sleep
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(120); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: frozenClockSource() });
  const setW = w => send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 600 });
  const open = async (base, pth, lang) => { await send('Page.navigate', { url: base + '/__blank' }); await settle(150); await ev("localStorage.clear(); localStorage.setItem('hub.lang','" + (lang || 'en') + "'); true"); await send('Page.navigate', { url: base + pth }); await sleep(500); };
  const takeScreen = async (base, lang) => { await open(base, '/fencing-hub/attendance/', lang); await waitFor("document.querySelectorAll('#at-sess .at-sc').length>0", 20000); await ev("document.querySelector('#at-sess .at-sc').click(); true"); await waitFor("document.querySelectorAll('#at-ath .at-ath').length===3", 10000); await sleep(150); };
  const txt = s => ev("(document.querySelector('" + s + "')||{textContent:''}).textContent.replace(/\\s+/g,' ').trim()");
  const click = s => ev("(function(){var e=document.querySelector('" + s + "');if(!e)return false;e.click();return true})()");
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const ls = uid => ev("(function(){var b=document.querySelector('#at-ath .at-ls[data-uid=" + uid + "]');if(!b)return null;return JSON.stringify({vis:!b.disabled,on:b.getAttribute('aria-pressed'),dis:b.disabled,h:Math.round(b.getBoundingClientRect().height)})})()").then(x => x && JSON.parse(x));
  const markBtn = (uid, code) => ev("(function(){var rows=document.querySelectorAll('#at-ath .at-ath');for(var i=0;i<rows.length;i++){var b=rows[i].querySelector('.at-ls');if(b&&b.dataset.uid==='" + uid + "'){var s=rows[i].querySelector('.at-st." + code + "');s.click();return true}}return false})()");
  const noScrollX = () => ev('document.documentElement.scrollWidth <= window.innerWidth + 1');
  const save = async () => { await click('#at-save'); await sleep(350); };

  const chips = () => ev("JSON.stringify(Array.from(document.querySelectorAll('#at-sess .at-sc')).map(function(c){return c.textContent}))").then(JSON.parse);
  const segOn = () => ev("(document.querySelector('#at-type button.on')||{dataset:{}}).dataset.type");
  const lessonsShown = () => ev("Array.from(document.querySelectorAll('#at-ath .at-ls')).filter(function(b){return getComputedStyle(b).display!=='none'}).length");
  const pick = async rid => { await click('#at-sess .at-sc[data-record="2026-12-16_' + rid + '"]'); await settle(150); await waitFor("document.querySelectorAll('#at-ath .at-ath').length===3", 10000); };
  const typeBtn = t => click('#at-type button[data-type=' + t + ']');
  const confirms = () => ev('JSON.stringify(window.__confirms)').then(JSON.parse);
  const open0 = async (lang) => { variant = 'take'; await open(HUB, '/fencing-hub/attendance/', lang || 'en'); await waitFor("document.querySelectorAll('#at-sess .at-sc').length>0 && document.querySelectorAll('#at-ath .at-ath').length===3", 20000); await settle(150); };
  const recW = w => w.find(x => /^attendance\//.test(x.path));
  try { const r = await fetch(HUB + '/fencing-hub/attendance/'); if (!r.ok) throw new Error(r.status); } catch (e) { ok('hub is served at ' + HUB, false, String(e)); process.exit(2); }
  role = 'coach'; await setW(1400);

  // ---------- taking screen
  await open0('en');
  ok('chips: Training 1 (not taken), Training 2 with its S&C tag + tick (saved as S&C), the old fencing record with its tick and NO tag', JSON.stringify(await chips()) === '["Training 1","Training 2 · S&C ✓","Old bout ✓"]', JSON.stringify(await chips()));
  ok('new session (Training 1): the Fencing | S&C switch is above the athlete list, default Fencing; the Lesson buttons are there (3)', (await segOn()) === 'fencing' && (await ev("document.querySelectorAll('#at-type button').length")) === 2 && (await ev("var s=document.getElementById('at-type'),l=document.getElementById('at-ath');!!(s.compareDocumentPosition(l)&4)")) === true && (await lessonsShown()) === 3, await segOn());
  ok('switch labels EN: "Fencing" and "S&C"', (await ev("Array.from(document.querySelectorAll('#at-type button')).map(function(b){return b.textContent}).join('|')")) === 'Fencing|S&C');
  await typeBtn('sc'); await settle(100);
  ok('Fencing -> S&C (no lessons yet): no question asked, the lesson buttons are gone, the chip shows "Training 1 · S&C", the switch shows S&C', (await confirms()).length === 0 && (await lessonsShown()) === 0 && (await segOn()) === 'sc' && (await chips())[0] === 'Training 1 · S&C', JSON.stringify(await chips()));
  await click('#at-all'); await ev('window.__writes.length=0; true'); await save(); let w = await writes(); const r1 = recW(w);
  ok('save as S&C: ONE write, attendance/o1/records/2026-12-16_t1 with type "sc", no lessons key, no lessonLog write', w.length === 1 && r1.path === 'attendance/o1/records/2026-12-16_t1' && r1.data.type === 'sc' && !('lessons' in r1.data) && r1.data.marks.a1.s === 'P', JSON.stringify(w.map(x => x.path + ':' + (x.data && x.data.type))));
  ok('after the save the session reloads as S&C: chip "Training 1 · S&C ✓", switch on S&C, still no lesson buttons', (await chips())[0] === 'Training 1 · S&C ✓' && (await segOn()) === 'sc' && (await lessonsShown()) === 0, JSON.stringify(await chips()));
  await pick('t2');
  ok('Training 2 (saved as S&C) opens on S&C with no lesson buttons', (await segOn()) === 'sc' && (await lessonsShown()) === 0);
  await typeBtn('fencing'); await settle(100);
  ok('S&C -> Fencing: no question; the lesson buttons are back (3); chip loses the tag', (await confirms()).length === 0 && (await segOn()) === 'fencing' && (await lessonsShown()) === 3 && (await chips())[1] === 'Training 2 ✓', JSON.stringify(await chips()));
  await ev('window.__writes.length=0; true'); await save(); w = await writes();
  ok('saved back as Fencing: the record type is "fencing"', recW(w).data.type === 'fencing' && recW(w).path.endsWith('_t2'), JSON.stringify(recW(w).data.type));
  // Fencing -> S&C with lessons
  await pick('x_old');
  ok('old record with a lesson: opens on Fencing, Ali\'s lesson pressed', (await segOn()) === 'fencing' && (await ls('a1')).on === 'true');
  await ev('window.__confirm = false; window.__confirms.length = 0; true'); await typeBtn('sc'); await settle(100);
  ok('Fencing -> S&C with lessons asks "Remove lessons for this session?"; Cancel keeps Fencing, the lesson stays pressed and its button visible', JSON.stringify(await confirms()) === '["Remove lessons for this session?"]' && (await segOn()) === 'fencing' && (await ls('a1')).on === 'true' && (await lessonsShown()) === 3, JSON.stringify(await confirms()));
  await ev('window.__confirm = true; true'); await typeBtn('sc'); await settle(100);
  ok('confirmed: S&C, the lesson buttons are hidden, chip "Old bout · S&C ✓"', (await segOn()) === 'sc' && (await lessonsShown()) === 0 && (await chips())[2] === 'Old bout · S&C ✓', JSON.stringify(await chips()));
  await ev('window.__writes.length=0; true'); await save(); w = await writes(); const r2 = recW(w), mir = w.filter(x => /^lessonLog\//.test(x.path));
  ok('save: ONE batch: the record has type "sc" and lessons {a1: delete marker} (removed from the lessons map) AND the lessonLog entry lessonLog/o1/entries/2026-12-16_x_old_a1 is deleted', w.length === 2 && new Set(w.map(x => x.batch)).size === 1 && r2.data.type === 'sc' && JSON.stringify(r2.data.lessons) === '{"a1":{"__sv":"del"}}' && mir.length === 1 && mir[0].op === 'delete' && mir[0].path === 'lessonLog/o1/entries/2026-12-16_x_old_a1', JSON.stringify(w.map(x => x.op + ' ' + x.path)));
  ok('in the stored data: the record has no lessons for Ali and the lessonLog entry is gone (lesson counts / SE stay correct)', (await ev("JSON.stringify(window.__docs['attendance/o1/records/2026-12-16_x_old'].lessons || {})")) === '{}' && (await ev("!!window.__docs['lessonLog/o1/entries/2026-12-16_x_old_a1']")) === false && (await ev("window.__docs['attendance/o1/records/2026-12-16_x_old'].type")) === 'sc');
  // Arabic
  await open0('ar');
  ok('Arabic: the switch reads "مبارزة | لياقة", the chip tag is "لياقة"', (await ev("Array.from(document.querySelectorAll('#at-type button')).map(function(b){return b.textContent}).join('|')")) === 'مبارزة|لياقة' && (await chips()).some(c => /· لياقة/.test(c)), JSON.stringify(await chips()));
  await pick('x_old'); await ev('window.__confirms.length = 0; true'); await typeBtn('sc'); await settle(50);
  ok('Arabic: the question is "إزالة الدروس لهذه الحصة؟"', JSON.stringify(await confirms()) === '["إزالة الدروس لهذه الحصة؟"]', JSON.stringify(await confirms()));
  await setW(390); await open0('en');
  ok('390px: no horizontal scroll, switch buttons >= 40px high', await noScrollX() && await ev("Array.from(document.querySelectorAll('#at-type button')).every(function(b){return b.getBoundingClientRect().height>=39.5})"));
  await setW(1400);

  // ---------- reports: mixed old / new records
  variant = 'reports'; await open(HUB, '/fencing-hub/attendance/reports/', 'en'); await waitFor("document.querySelectorAll('#rp-grid tbody tr').length>0", 20000); await settle(200);
  const heads = await ev("Array.from(document.querySelectorAll('#rp-grid thead th')).filter(function(t){return t.rowSpan===2}).map(function(t){return t.textContent}).join('|')");
  ok('Reports register: after the sessions the columns are Fencing | S&C | Total % | Lessons', heads === 'Athlete|Fencing|S&C|Total %|Lessons', heads);
  const rr = await ev("JSON.stringify(Array.from(document.querySelectorAll('#rp-grid tbody tr')).map(function(r){return [r.querySelector('.rp-name').textContent,r.querySelector('.rp-f-ac').textContent,r.querySelector('.rp-sc-ac').textContent,r.querySelector('td.rp-pct:not(.rp-les)').textContent,r.querySelector('.rp-les').textContent]}))").then(JSON.parse);
  ok('per athlete (old + new, old by their stored type, a record without type = Fencing): attended/counted Fencing, S&C, then Total % over both: Ali 3/3 · 1/2 · 80%, Bader 0/1 · 2/2 · 67%, Dina 0/0 · 1/1 · 100% (P / (P + A): I, T, legacy E left out; legacy L = P); Lessons unchanged (Ali 1)', JSON.stringify(rr) === '[["Ali Senior","3/3","1/2","80%","1"],["Bader Senior","0/1","2/2","67%","0"],["Dina Senior","0/0","1/1","100%","0"]]', JSON.stringify(rr));
  const tags = await ev("JSON.stringify(Array.from(document.querySelectorAll('#rp-grid thead th.rp-sess')).map(function(t){var g=t.querySelector('.rp-tag');return [t.firstChild.textContent, g?g.textContent:'']}))").then(JSON.parse);
  ok('Register header: the two S&C sessions (old _pm_sc, new _t2) carry a small "S&C" tag under the session number; the Fencing ones and the no-type record do not', tags.length === 5 && tags.filter(t => t[1] === 'S&C').length === 2 && tags[0][1] === '' && tags[1][1] === 'S&C' && tags[2][1] === '' && tags[3][1] === 'S&C' && tags[4][1] === '' && tags[3][0] === '2', JSON.stringify(tags));
  await click('#rp-exp-sum'); await settle(150); await click('#rp-exp-log'); await settle(150);
  const csvs = await ev("Promise.all(window.__blobs.map(function(b){return b.text()}))").then(a => a.map(x => x.replace(/^\uFEFF/, '').split('\r\n').filter(Boolean)));
  ok('summary CSV columns: Athlete, Team, Programme, Location, Fencing attended, Fencing counted, S&C attended, S&C counted, Total %, P, L, I, E, A, T, Lessons', csvs[0] && csvs[0][0] === 'Athlete,Team,Programme,Location,Fencing attended,Fencing counted,S&C attended,S&C counted,Total %,P,L,I,E,A,T,Lessons', csvs[0] && csvs[0][0]);
  ok('summary CSV rows carry the split (Ali 3,3,1,2 then 80.0; Bader 0,1,2,2,66.7; Dina 0,0,1,1,100.0), P/L/I/E/A/T counts and Lessons', csvs[0] && csvs[0][1] === 'Ali Senior,Senior,SOTC,,3,3,1,2,80.0,4,0,0,0,1,0,1' && csvs[0][2] === 'Bader Senior,Senior,SOTC,,0,1,2,2,66.7,2,0,1,0,1,1,0' && csvs[0][3] === 'Dina Senior,Senior,SOTC,,0,0,1,1,100.0,0,1,0,1,0,1,0', JSON.stringify(csvs[0] && csvs[0].slice(1)));
  const lg = csvs[1] ? csvs[1].map(r => r.split(',')) : [];
  ok('log CSV has a Type column (Fencing / S&C by the record\'s type) next to the session title', lg[0] && lg[0].slice(0, 4).join() === 'Date,Session title,Type,Athlete' && lg.slice(1).filter(r => r[2] === 'S&C').length === 6 && lg.slice(1).filter(r => r[2] === 'Fencing').length === 7 && lg.slice(1).every(r => r[2] === 'S&C' || r[2] === 'Fencing'), JSON.stringify(lg.slice(0, 3)));
  await open(HUB, '/fencing-hub/attendance/reports/', 'ar'); await waitFor("document.querySelectorAll('#rp-grid tbody tr').length>0", 20000); await settle(200);
  ok('Reports (ar): headers "مبارزة" / "لياقة", the register tag reads "لياقة", Total % header Arabic', (await ev("Array.from(document.querySelectorAll('#rp-grid thead th.rp-ac')).map(function(t){return t.textContent}).join('|')")) === 'مبارزة|لياقة' && (await ev("document.querySelector('#rp-grid .rp-tag').textContent")) === 'لياقة');
  await setW(390); await open(HUB, '/fencing-hub/attendance/reports/', 'en'); await waitFor("document.querySelectorAll('#rp-grid tbody tr').length>0", 20000); await settle(150);
  ok('Reports 390px: no horizontal page scroll', await noScrollX());
  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  const f = results.filter(x => !x).length + (real.length ? 1 : 0); console.log((results.length - results.filter(x => !x).length) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
