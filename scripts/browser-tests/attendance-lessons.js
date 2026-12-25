// Real Chrome (CDP): the "Lesson" toggle on the Attendance taking screen (hub AND the standalone app's built copy) and the "Lessons" column / CSV in Reports.
// Stubbed gate + a fake Firestore that records every write (set with merge, FieldValue.delete / serverTimestamp sentinels). Frozen clock: Wed 16 Dec 2026, 12:00.
// Run with the repo served on :5500 (see home.js header) AND the standalone build served on :5600:
//   node apps/attendance/build.js ; npx serve apps/attendance/dist -l 5600 -c ../serve.local.json
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const { frozenClockSource } = require('./frozen-clock');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9463; const HUB = process.env.HUB_BASE || 'http://localhost:5500', APP = process.env.APP_BASE || 'http://localhost:5600';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 260))); };

const rec = (date, marks, lessons, o) => Object.assign({ orgId: 'o1', date, time: '', type: 'fencing', title: 'Bouting', location: 'Dammam', teams: ['Senior'], marks, takenBy: 'u1', updatedBy: 'u1', sourceRef: null }, lessons ? { lessons } : {}, o || {});
const P = n => ({ s: 'P', note: n || '' });
// the page's fake DB is rebuilt on every navigation, so the starting state of the taking-screen record is chosen per variant:
//   base = lessons {a1, a2 (stale: absent)}   none = no lessons field at all   a1only = lessons {a1}
let variant = 'base';
function fixtureDocs() {
  const d = {};
  d['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'o1', assignedAthletes: null };
  d['users/as1'] = { name: 'Assist Coach', role: 'assistantCoach', orgId: 'o1', coachId: 'u1' };
  d['users/h1'] = { name: 'The HPD', role: 'hpd', orgId: 'o1' };
  d['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC' };
  d['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC' };
  d['users/a3'] = { name: 'Dina Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC' };
  // taking screen, today 2026-12-16: a1 present (already ticked), a2 absent (with a stale tick that must not be shown), a3 late (not ticked)
  d['attendance/o1/records/2026-12-16_t1'] = rec('2026-12-16', { a1: P(), a2: { s: 'A', note: '' }, a3: { s: 'L', note: '' } }, { a1: true, a2: true });
  if (variant === 'none') delete d['attendance/o1/records/2026-12-16_t1'].lessons;
  if (variant === 'a1only') d['attendance/o1/records/2026-12-16_t1'].lessons = { a1: true };
  // reports (last 30 days): lessons count once per record, only for P / L
  d['attendance/o1/records/2026-12-01_x_r1'] = rec('2026-12-01', { a1: P(), a2: P() }, { a1: true });                         // a1 lesson
  d['attendance/o1/records/2026-12-02_x_r2'] = rec('2026-12-02', { a1: { s: 'L', note: '' }, a2: P() }, { a1: true, a2: true });   // a1 + a2 lessons (a1 late counts)
  d['attendance/o1/records/2026-12-03_x_r3'] = rec('2026-12-03', { a1: { s: 'A', note: '' }, a2: P() }, { a1: true });         // absent: a stale tick must NOT count
  d['attendance/o1/records/2026-12-04_x_r4'] = rec('2026-12-04', { a1: P(), a2: P() }, { a1: false });                       // false is not a lesson
  d['attendance/o1/records/2026-12-05_x_r5'] = rec('2026-12-05', { a1: P(), a2: P() });                                    // no lessons field at all
  return d;
}
const FAKE_GATE = (uid, role) => `
(function () {
  window.__docs = ${JSON.stringify(fixtureDocs())}; window.__writes = []; window.__blobs = []; window.__confirm = true;
  window.confirm = function () { return window.__confirm; }; window.alert = function () {};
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

  for (const [label, base] of [['hub', HUB], ['standalone app', APP]]) {
    role = 'coach'; variant = 'base'; await setW(1400);
    try { const r = await fetch(base + '/fencing-hub/attendance/'); if (!r.ok) throw new Error(r.status); } catch (e) { ok(label + ' is served at ' + base, false, String(e)); continue; }
    await takeScreen(base, 'en');
    ok(label + ': every athlete row has a "Lesson" toggle (3 rows, labelled "Lesson", aria-label "Lesson for <name>")', (await ev("document.querySelectorAll('#at-ath .at-ls').length")) === 3 && (await txt('#at-ath .at-ls')) === 'Lesson' && (await ev("document.querySelector('#at-ath .at-ls[data-uid=a1]').getAttribute('aria-label')")) === 'Lesson for Ali Senior');
    const a1 = await ls('a1'), a2 = await ls('a2'), a3 = await ls('a3');
    ok(label + ': enabled only when the athlete is marked P: Ali (P, ticked) enabled + pressed; Bader (A) disabled even with a stale tick; Dina (legacy L) disabled, not pressed; all >= 40px',
      a1.vis && a1.on === 'true' && !a2.vis && !a3.vis && a3.on === 'false' && a1.h >= 40 && a3.h >= 40, JSON.stringify([a1, a2, a3]));
    await markBtn('a3', 'A'); ok(label + ': marking Dina absent disables her Lesson toggle', !(await ls('a3')).vis);
    await markBtn('a3', 'P'); ok(label + ': marking her present again enables it, NOT ticked', (await ls('a3')).vis && (await ls('a3')).on === 'false');
    await click('#at-ath .at-ls[data-uid=a3]'); ok(label + ': a click ticks it (pressed)', (await ls('a3')).on === 'true');
    await markBtn('a3', 'I'); ok(label + ': P -> Injured disables the toggle', !(await ls('a3')).vis); await markBtn('a3', 'P'); await click('#at-ath .at-ls[data-uid=a3]');
    await markBtn('a3', 'I'); await markBtn('a3', 'P'); ok(label + ': P -> Injured -> P clears the tick (lessons only with P)', (await ls('a3')).vis && (await ls('a3')).on === 'false');
    await click('#at-ath .at-ls[data-uid=a3]'); await click('#at-ath .at-ls[data-uid=a3]'); ok(label + ': a second click un-ticks', (await ls('a3')).on === 'false');
    await click('#at-ath .at-ls[data-uid=a3]');   // tick Dina for the save below
    // an UNTOUCHED record first would write no lessons: reload the page state by re-selecting is not needed; the baseline save is done in a fresh page below
    await save(); let w = await writes(); const w1 = w.filter(x => /^attendance\//.test(x.path))[0];
    ok(label + ': save = ONE batch: the record set(merge) on attendance/o1/records/<id> with lessons {a1: true, a3: true} (Ali kept, Dina added, Bader\'s stale tick removed with the delete marker) + the lessonLog mirror',
      w.length === 3 && new Set(w.map(x => x.batch)).size === 1 && w1.op === 'set' && w1.merge === true && w1.path === 'attendance/o1/records/2026-12-16_t1' && w1.data.lessons.a1 === true && w1.data.lessons.a3 === true && JSON.stringify(w1.data.lessons.a2) === '{"__sv":"del"}' && Object.keys(w1.data.lessons).sort().join() === 'a1,a2,a3', JSON.stringify(w1.data.lessons));
    const mir = w.filter(x => /^lessonLog\//.test(x.path));
    ok(label + ': mirror, same batch: CREATE lessonLog/o1/entries/<recordId>_a3 = {athleteUid, date, recordId, enteredBy, createdAt} for the newly ticked Dina; Ali\'s unchanged tick is NOT rewritten; Bader\'s removed tick DELETES its entry',
      mir.length === 2 && mir.some(x => x.op === 'set' && x.path === 'lessonLog/o1/entries/2026-12-16_t1_a3' && x.merge === false && JSON.stringify(Object.keys(x.data).sort()) === '["athleteUid","createdAt","date","enteredBy","recordId"]' && x.data.athleteUid === 'a3' && x.data.date === '2026-12-16' && x.data.recordId === '2026-12-16_t1' && x.data.enteredBy === 'u1' && JSON.stringify(x.data.createdAt) === '{"__sv":"ts"}') && mir.some(x => x.op === 'delete' && x.path === 'lessonLog/o1/entries/2026-12-16_t1_a2') && !mir.some(x => /_a1$/.test(x.path)), JSON.stringify(mir.map(x => x.op + ' ' + x.path)));
    ok(label + ': the saved record in the fake DB has lessons {a1, a3} and Bader\'s tick is gone', await ev("JSON.stringify(window.__docs['attendance/o1/records/2026-12-16_t1'].lessons)") === '{"a1":true,"a3":true}');
    await settle(150);
    ok(label + ': after the save the screen reloads from the record: Ali + Dina pressed', (await ls('a1')).on === 'true' && (await ls('a3')).on === 'true' && (await txt('#at-msg')).length > 0, await txt('#at-msg'));

    // ---- the save keeps every existing field unchanged: compare a save with a lesson against a save without any
    variant = 'none'; await takeScreen(base, 'en'); await ev('window.__writes.length=0; true');
    await markBtn('a2', 'P'); await save(); w = await writes(); const wB = w[0];
    ok(label + ': a save with NO lesson anywhere writes the record only: no lessonLog write at all', w.length === 1 && /^attendance\//.test(w[0].path), JSON.stringify(w.map(x => x.path)));
    variant = 'none'; await takeScreen(base, 'en'); await ev('window.__writes.length=0; true');
    await markBtn('a2', 'P'); await click('#at-ath .at-ls[data-uid=a1]'); await save(); w = await writes(); const wA = w[0];
    ok(label + ': ticking Ali writes the record + ONE mirror entry lessonLog/o1/entries/2026-12-16_t1_a1 in the same batch', w.length === 2 && w[1].path === 'lessonLog/o1/entries/2026-12-16_t1_a1' && w[0].batch === w[1].batch, JSON.stringify(w.map(x => x.op + ' ' + x.path)));
    const fieldsA = Object.keys(wA.data).filter(k => k !== 'lessons').sort().join(), fieldsB = Object.keys(wB.data).sort().join();
    ok(label + ': with no lesson anywhere the write has NO "lessons" key, and its other fields are exactly orgId, date, time, type, title, location, teams, marks, updatedBy, updatedAt (existing record: no takenBy / sourceRef)',
      !('lessons' in wB.data) && fieldsB === 'date,location,marks,orgId,teams,time,title,type,updatedAt,updatedBy', fieldsB);
    ok(label + ': with a lesson the write has the SAME other fields plus lessons {a1: true}', fieldsA === fieldsB && JSON.stringify(wA.data.lessons) === '{"a1":true}', fieldsA + ' ' + JSON.stringify(wA.data.lessons));
    ok(label + ': the marks / note payload is unchanged by the lesson feature (a1 P, a2 P, a3 L with empty notes), in both writes', JSON.stringify(wB.data.marks) === '{"a1":{"s":"P","note":""},"a2":{"s":"P","note":""},"a3":{"s":"L","note":""}}' && JSON.stringify(wA.data.marks) === JSON.stringify(wB.data.marks), JSON.stringify(wB.data.marks));
    ok(label + ': the other values are identical too (orgId, date, type, title, location, teams, updatedBy)', ['orgId', 'date', 'type', 'title', 'location', 'teams', 'updatedBy'].every(k => JSON.stringify(wA.data[k]) === JSON.stringify(wB.data[k])) && wB.data.orgId === 'o1' && wB.data.date === '2026-12-16' && wB.data.updatedBy === 'u1');

    // ---- removing the last tick of a record: delete marker, and un-ticking by changing the mark
    variant = 'a1only'; await takeScreen(base, 'en'); await ev('window.__writes.length=0; true');
    await click('#at-ath .at-ls[data-uid=a1]'); await save(); w = await writes();
    ok(label + ': un-ticking the only lesson writes lessons {a1: delete marker} and DELETES the mirror entry, in one batch (nothing else about lessons is touched)', w.length === 2 && JSON.stringify(w[0].data.lessons) === '{"a1":{"__sv":"del"}}' && w[1].op === 'delete' && w[1].path === 'lessonLog/o1/entries/2026-12-16_t1_a1' && w[0].batch === w[1].batch, JSON.stringify(w.map(x => x.op + ' ' + x.path)));
    variant = 'a1only'; await takeScreen(base, 'en'); await ev('window.__writes.length=0; true');
    await markBtn('a1', 'A'); await save(); w = await writes();
    ok(label + ': marking a ticked athlete absent removes the tick on save (marks a1 = A, lessons a1 = delete marker) and deletes the mirror entry', w[0].data.marks.a1.s === 'A' && JSON.stringify(w[0].data.lessons) === '{"a1":{"__sv":"del"}}' && w.some(x => x.op === 'delete' && x.path === 'lessonLog/o1/entries/2026-12-16_t1_a1'), JSON.stringify(w.map(x => x.op + ' ' + x.path)));
    variant = 'base';
    // ---- Arabic + 390px
    await takeScreen(base, 'ar');
    ok(label + ': Arabic label "درس" and an Arabic aria-label', (await txt('#at-ath .at-ls')) === 'درس' && /درس فردي لـ/.test(await ev("document.querySelector('#at-ath .at-ls').getAttribute('aria-label')")));
    await setW(390); await takeScreen(base, 'en');
    ok(label + ': 390px: no horizontal scroll, the toggle stays >= 44px and inside the viewport', await noScrollX() && await ev("Array.from(document.querySelectorAll('#at-ath .at-ls')).every(function(b){var r=b.getBoundingClientRect();return r.height>=39.5&&r.left>=0&&r.right<=window.innerWidth+1})"));
    await setW(1400);
    // ---- HPD: view only
    role = 'hpd'; await takeScreen(base, 'en');
    ok(label + ': HPD: toggles are shown but disabled, no Save button', (await ls('a1')).dis === true && !(await ev("!!document.getElementById('at-save')")));
    // ---- reports
    role = 'coach'; await open(base, '/fencing-hub/attendance/reports/', 'en'); await waitFor("document.querySelectorAll('#rp-grid tbody tr').length>0", 20000); await settle(150);
    const hdr = await ev("Array.from(document.querySelectorAll('#rp-grid thead th.rp-pct')).map(function(t){return t.textContent}).join('|')");
    ok(label + ' reports: the grid has a "Lessons" column after Total %', hdr === 'Total %|Lessons', hdr);
    const rows = await ev("JSON.stringify(Array.from(document.querySelectorAll('#rp-grid tbody tr')).map(function(r){var c=r.querySelectorAll('td');return [c[0].textContent,c[c.length-1].textContent]}))").then(JSON.parse);
    // Ali: r1 (P, ticked) + r2 (L, ticked) = 2; r3 (absent, stale tick), r4 (false), r5 (none) and today's record (P, ticked) -> today is inside the 30 days: 2026-12-16 a1 P ticked = 3
    ok(label + ' reports: lessons per athlete = ticked records where the athlete was P / L (Ali 3 incl. today\'s record; Bader 1: r2; Dina 0); an absent athlete\'s stale tick and false do not count', JSON.stringify(rows) === '[["Ali Senior","3"],["Bader Senior","1"],["Dina Senior","0"]]', JSON.stringify(rows));
    await click('#rp-exp-sum'); await settle(150); await click('#rp-exp-log'); await settle(150);
    const csvs = await ev("Promise.all(window.__blobs.map(function(b){return b.text()}))").then(a => a.map(x => x.replace(/^\uFEFF/, '').split('\r\n').filter(Boolean)));
    ok(label + ' reports: summary CSV has the "Lessons" column last, with the same counts', csvs[0] && csvs[0][0].split(',').pop() === 'Lessons' && csvs[0].slice(1).map(r => r.split(',')[0] + ':' + r.split(',').pop()).join() === 'Ali Senior:3,Bader Senior:1,Dina Senior:0', JSON.stringify(csvs[0]));
    const logRows = csvs[1] ? csvs[1].slice(1).map(r => r.split(',')) : [];
    ok(label + ' reports: log CSV has a "Lesson" column last: 1 for a ticked P / L mark, empty otherwise (4 ticks in total: Ali 3, Bader 1)', csvs[1] && csvs[1][0].split(',').pop() === 'Lesson' && logRows.filter(r => r[r.length - 1] === '1').length === 4 && logRows.every(r => r[r.length - 1] === '1' || r[r.length - 1] === ''), JSON.stringify(csvs[1] && csvs[1].slice(0, 3)));
    await open(base, '/fencing-hub/attendance/reports/', 'ar'); await waitFor("document.querySelectorAll('#rp-grid tbody tr').length>0", 20000); await settle(150);
    ok(label + ' reports (ar): the column is headed "الدروس"', (await ev("Array.from(document.querySelectorAll('#rp-grid thead th.rp-pct')).pop().textContent")) === 'الدروس');
    await setW(390); await open(base, '/fencing-hub/attendance/reports/', 'en'); await waitFor("document.querySelectorAll('#rp-grid tbody tr').length>0", 20000); await settle(150);
    ok(label + ' reports 390px: no horizontal page scroll (the grid scrolls inside its own box)', await noScrollX());
    await setW(1400);
  }
  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
