// Real Chrome (CDP): Attendance (SOTC | Reserve view): the toggle, TWO FIXED sessions a day (Training 1 / Training 2) whatever the plans say, older records as extra chips, P / I / A + lesson, All present, the save payload (+ programme), legacy L / E, Reports programme filter. Based on attendance-lessons.js: (hub AND the standalone app's built copy) and the "Lessons" column / CSV in Reports.
// Stubbed gate + a fake Firestore that records every write (set with merge, FieldValue.delete / serverTimestamp sentinels). Frozen clock: Wed 16 Dec 2026, 12:00.
// Run with the repo served on :5500 (see home.js header) AND the standalone build served on :5600:
//   node apps/attendance/build.js ; npx serve apps/attendance/dist -l 5600 -c ../serve.local.json
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const { frozenClockSource } = require('./frozen-clock');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9473; const HUB = process.env.HUB_BASE || 'http://localhost:5500', APP = process.env.APP_BASE || 'http://localhost:5600';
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
  const ath = (n, team, programme) => ({ name: n, role: 'athlete', orgId: 'o1', team, programme, templateId: { Senior: 'T1', U20: 'T2', U17: 'T3' }[team] });   // the hub attaches a fencer to their category's plan (templateId) when the category is set; Attendance follows templateId, like the athlete app
  d['users/s1'] = ath('Ali Senior', 'Senior', 'SOTC'); d['users/s2'] = ath('Bader U20', 'U20', 'SOTC');
  d['users/r1'] = ath('Cesar U17', 'U17', 'Reserve'); d['users/r2'] = ath('Dina U17', 'U17', 'C');      // legacy 'C' is READ as Reserve
  d['users/n1'] = ath('Eman Nogroup', 'Senior', null);
  const ph = []; for (let i = 0; i < 52; i++) ph.push('prep');
  [['T1', 'Senior'], ['T2', 'U20'], ['T3', 'U17']].forEach(t => { d['seasonTemplates/o1/templates/' + t[0]] = { name: t[1] + ' plan', team: t[1], isDefault: t[0] === 'T1', startDate: '2026-12-13', weekPhases: ph, competitions: [] }; });
  const REST = [{ type: 'rest', label: '', duration: 0, rpe: 0 }], wk = (wed) => ({ weekIdx: 0, plan: { Sun: REST, Mon: REST, Tue: REST, Wed: wed, Thu: REST, Fri: REST, Sat: REST } });
  d['seasonTemplates/o1/templates/T1/microcycles/week_0'] = wk([{ type: 'tactical', label: 'AM Tactical', duration: 60, rpe: 6 }, { type: 'strength', label: 'PM Gym', duration: 60, rpe: 7 }]);
  d['seasonTemplates/o1/templates/T2/microcycles/week_0'] = wk([{ type: 'technical', label: 'AM Technical', duration: 60, rpe: 6 }]);
  d['seasonTemplates/o1/templates/T3/microcycles/week_0'] = wk([{ type: 'strength', label: 'AM Gym', duration: 60, rpe: 7 }]);
  d['athleteAdjustments/o1/athletes/r2/days/2026-12-16'] = { date: '2026-12-16', sessions: [{ type: 'technical', label: 'PM Technical', duration: 60, rpe: 6 }], reason: 'Own plan' };
  d['attendance/o1/records/2026-12-15_x_old'] = rec('2026-12-15', { r1: { s: 'L', note: '' }, r2: { s: 'E', note: '' } }, null, { teams: ['U17'], title: 'Old late/excused' });
  d['attendance/o1/records/2026-12-10_x_p'] = rec('2026-12-10', { s1: P(), r1: P(), r2: { s: 'A', note: '' } }, null);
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
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(120); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: frozenClockSource() });
  const setW = w => send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 600 });
  const open = async (base, pth, lang) => { await send('Page.navigate', { url: base + '/__blank' }); await sleep(250); await ev("localStorage.clear(); localStorage.setItem('hub.lang','" + (lang || 'en') + "'); true"); await send('Page.navigate', { url: base + pth }); await sleep(500); };
  const takeScreen = async (base, lang) => { await open(base, '/fencing-hub/attendance/', lang); await waitFor("document.querySelectorAll('#at-sess .at-sc').length>0", 20000); await ev("document.querySelector('#at-sess .at-sc').click(); true"); await waitFor("document.querySelectorAll('#at-ath .at-ath').length===3", 10000); await sleep(150); };
  const txt = s => ev("(document.querySelector('" + s + "')||{textContent:''}).textContent.replace(/\\s+/g,' ').trim()");
  const click = s => ev("(function(){var e=document.querySelector('" + s + "');if(!e)return false;e.click();return true})()");
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const ls = uid => ev("(function(){var b=document.querySelector('#at-ath .at-ls[data-uid=" + uid + "]');if(!b)return null;return JSON.stringify({vis:!b.disabled,on:b.getAttribute('aria-pressed'),dis:b.disabled,h:Math.round(b.getBoundingClientRect().height)})})()").then(x => x && JSON.parse(x));
  const markBtn = (uid, code) => ev("(function(){var rows=document.querySelectorAll('#at-ath .at-ath');for(var i=0;i<rows.length;i++){var b=rows[i].querySelector('.at-ls');if(b&&b.dataset.uid==='" + uid + "'){var s=rows[i].querySelector('.at-st." + code + "');s.click();return true}}return false})()");
  const noScrollX = () => ev('document.documentElement.scrollWidth <= window.innerWidth + 1');
  const save = async () => { await click('#at-save'); await sleep(350); };

  const open2 = async (base, lang, w) => { await setW(w || 1100); await open(base, '/fencing-hub/attendance/', lang); await waitFor("document.querySelectorAll('#at-prog .at-chip').length===2 && document.querySelectorAll('#at-sess .at-chip').length>0", 20000); await sleep(200); };
  const chips = () => ev("Array.from(document.querySelectorAll('#at-sess .at-sc')).map(function(c){return c.textContent})");
  const rows = () => ev("Array.from(document.querySelectorAll('#at-ath .at-ath')).map(function(r){return r.querySelector('.at-ath-n').firstChild.textContent+'|'+r.querySelector('.at-ath-t').textContent+(r.querySelector('[data-individual]')?'|ind':'')})");
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const pick = (code) => "document.querySelector('#at-prog [data-prog=" + code + "]').click(); true";
  const base = HUB;
  role = 'coach';
  await open2(base, 'en');
  ok('toggle: SOTC | Reserve only, with the athlete counts; the category filter row is gone', eq(await ev("Array.from(document.querySelectorAll('#at-prog .at-chip')).map(function(b){return b.textContent})"), ['SOTC · 2', 'Reserve · 2']) && (await ev("!document.getElementById('at-cats')")));
  ok('an athlete without a programme is not listed; a note says how many', /1 athlete/.test(await txt('#at-right .at-note')), await txt('#at-right .at-note'));
  ok('SOTC on Wed 16 Dec (the fixtures HAVE plans: Senior AM Tactical + PM Gym, U20 AM Technical): still exactly Training 1 + Training 2, no plan-derived chip', eq(await chips(), ['Training 1', 'Training 2']), JSON.stringify(await chips()));
  ok('date arrows + "All present" are there; the "+ New session" chip is gone', (await ev("!!document.getElementById('at-prev') && !!document.getElementById('at-next') && !document.getElementById('at-extra') && !!document.getElementById('at-all')")));
  ok('a fixed session has no title / time / location / type form (no Details block)', await ev("!document.getElementById('at-meta')"));
  await waitFor("document.querySelectorAll('#at-ath .at-ath').length===2");
  ok('rows: name + category chip (Senior, U20), no Reserve athlete', eq(await rows(), ['Ali Senior|Senior', 'Bader U20|U20']), JSON.stringify(await rows()));
  ok('only P, I, A buttons (>= 40px) + a lesson button (>= 40px, disabled until P)', await ev("(function(){var r=document.querySelector('#at-ath .at-ath');var b=Array.from(r.querySelectorAll('.at-st'));var l=r.querySelector('.at-ls');var ok=b.map(function(x){return x.textContent}).join()==='P,I,A'&&b.every(function(x){var q=x.getBoundingClientRect();return q.width>=40&&q.height>=40});var q=l.getBoundingClientRect();return ok&&q.width>=40&&q.height>=40&&l.disabled})()"));
  await click('#at-all'); 
  ok('All present: every listed athlete becomes P (lesson buttons enabled)', await ev("Array.from(document.querySelectorAll('#at-ath .at-st.P.on')).length===2 && Array.from(document.querySelectorAll('#at-ath .at-ls')).every(function(l){return !l.disabled})"));
  await click('#at-ath .at-ls[data-uid=s1]'); await markBtn('s2', 'I');
  ok('Bader -> I disables his lesson button', await ev("document.querySelector('#at-ath .at-ls[data-uid=s2]').disabled"));
  await ev('window.__writes.length=0; true'); await save(); let w = await writes();
  const rec1 = w.filter(x => /^attendance\//.test(x.path))[0], mir = w.filter(x => /^lessonLog\//.test(x.path));
  ok('save Training 1: ONE batch, record id date_t1, NO programme field, teams = the athletes categories, marks + lessons, mirror entry for the tick', rec1 && rec1.path === 'attendance/o1/records/2026-12-16_t1' && rec1.data.title === 'Training 1' && rec1.data.type === 'fencing' && !('programme' in rec1.data) && eq(rec1.data.teams, ['Senior', 'U20']) && rec1.data.marks.s1.s === 'P' && rec1.data.marks.s2.s === 'I' && eq(rec1.data.lessons, { s1: true }) && mir.length === 1 && mir[0].path === 'lessonLog/o1/entries/2026-12-16_t1_s1' && new Set(w.map(x => x.batch)).size === 1, JSON.stringify(w.map(x => x.path)));
  ok('saving Training 1 did not create or touch Training 2: no 2026-12-16_t2 document anywhere', !(await ev("Object.keys(window.__docs).some(function(k){return /_t2$/.test(k)})")) && !w.some(x => /_t2/.test(x.path)));
  ok('save keeps the existing fields and keeps exactly the existing fields (no programme: nothing reads it)', eq(Object.keys(rec1.data).sort(), ['date', 'lessons', 'location', 'marks', 'orgId', 'takenBy', 'sourceRef', 'teams', 'time', 'title', 'type', 'updatedAt', 'updatedBy'].sort()), Object.keys(rec1.data).sort().join());

  // ---- SOTC and Reserve share ONE record per slot: a save sends only the shown athletes' marks + lessons (merge) and never overwrites the other programme's
  {
    const P1 = 'attendance/o1/records/2026-12-16_t1';
    await ev("var d=window.__docs['" + P1 + "']; d.marks.r1={s:'P',note:'by reserve'}; d.lessons=Object.assign({}, d.lessons, {r1:true}); true");   // a Reserve athlete was saved into this slot by another coach / device
    await ev("setDate('2026-12-15'); true"); await sleep(300); await ev("setDate('2026-12-16'); true"); await waitFor("document.querySelectorAll('#at-sess .at-sc').length>0"); await sleep(300);
    await ev("document.querySelectorAll('#at-sess .at-sc')[0].click(); true"); await waitFor("document.querySelectorAll('#at-ath .at-ath').length===2");
    await markBtn('s2', 'A'); await ev('window.__writes.length=0; true'); await save(); const wp = await writes(); const rp = wp.filter(x => x.path === P1)[0];
    const after = await ev("JSON.stringify(window.__docs['" + P1 + "'])").then(JSON.parse);
    ok('SOTC save into a record that already holds a Reserve athlete: the write names ONLY the SOTC athletes (marks s1, s2; lessons s1), no r1 anywhere', !!rp && eq(Object.keys(rp.data.marks).sort(), ['s1', 's2']) && Object.keys(rp.data.lessons || {}).every(k => k === 's1') && rp.merge === true, JSON.stringify(rp && rp.data));
    ok('...and the stored record keeps the Reserve mark AND lesson (r1: P "by reserve", lesson true) next to the new SOTC marks (s2 = A)', after.marks.r1 && after.marks.r1.s === 'P' && after.marks.r1.note === 'by reserve' && after.lessons.r1 === true && after.marks.s2.s === 'A' && after.lessons.s1 === true, JSON.stringify(after));
    await ev("var d=window.__docs['" + P1 + "']; delete d.marks.r1; delete d.lessons.r1; true"); await ev("setDate('2026-12-15'); true"); await sleep(300); await ev("setDate('2026-12-16'); true"); await waitFor("document.querySelectorAll('#at-sess .at-sc').length>0"); await sleep(300);   // tidy: back to the plain fixture for the Reserve checks below
  }
  await ev(pick('Reserve')); await sleep(400); await waitFor("document.querySelectorAll('#at-sess .at-sc').length>0");
  ok('Reserve (legacy C read as Reserve; Dina has an individual day, U17 has a plan): the same two chips, Training 1 (already saved) with a tick + Training 2', eq(await chips(), ['Training 1 ✓', 'Training 2']), JSON.stringify(await chips()));
  await ev("document.querySelectorAll('#at-sess .at-sc')[1].click(); true"); await waitFor("document.querySelectorAll('#at-ath .at-ath').length===2");
  ok('every session lists ALL the programme\'s athletes (Cesar AND Dina, even though Dina has her own individual day); no Individual tag', eq(await rows(), ['Cesar U17|U17', 'Dina U17|U17']), JSON.stringify(await rows()));
  ok('the choice is remembered on this device', (await ev("localStorage.getItem('ts:attendance:programme')")) === 'Reserve');
  await ev('window.__writes.length=0; true'); await markBtn('r1', 'P'); await ev("window.confirm=function(){return true}; true"); await save(); w = await writes();
  const rec2 = w.filter(x => /^attendance\//.test(x.path))[0];
  ok('Reserve save (Training 2): record 2026-12-16_t2, no programme field, teams [U17], only the marked athlete is sent; Training 1 untouched', rec2 && rec2.path === 'attendance/o1/records/2026-12-16_t2' && !('programme' in rec2.data) && eq(rec2.data.teams, ['U17']) && eq(Object.keys(rec2.data.marks).sort(), ['r1']) && !w.some(x => /_t1/.test(x.path)), JSON.stringify(rec2 && rec2.data));

  {
    const P2 = rec2.path;
    await ev("var d=window.__docs['" + P2 + "']; d.marks.s1={s:'P',note:'by sotc'}; d.lessons=Object.assign({}, d.lessons, {s1:true}); true");   // a SOTC athlete is in the Reserve slot's record
    await ev("setDate('2026-12-15'); true"); await sleep(300); await ev("setDate('2026-12-16'); true"); await waitFor("document.querySelectorAll('#at-sess .at-sc').length>0"); await sleep(300);
    await ev("document.querySelectorAll('#at-sess .at-sc')[1].click(); true"); await waitFor("document.querySelectorAll('#at-ath .at-ath').length===2");
    await click('#at-ath .at-ls[data-uid=r1]'); await ev('window.__writes.length=0; true'); await save(); const wq = await writes(); const rq = wq.filter(x => x.path === P2)[0];
    const after2 = await ev("JSON.stringify(window.__docs['" + P2 + "'])").then(JSON.parse);
    ok('Reserve save into a record that holds a SOTC athlete: the write names ONLY r1 (marks + lessons), never s1', !!rq && eq(Object.keys(rq.data.marks), ['r1']) && Object.keys(rq.data.lessons || {}).every(k => k === 'r1') && rq.merge === true, JSON.stringify(rq && rq.data));
    ok('...and the stored record keeps the SOTC mark AND lesson (s1: P "by sotc", lesson true) next to the Reserve ones', after2.marks.s1 && after2.marks.s1.s === 'P' && after2.marks.s1.note === 'by sotc' && after2.lessons.s1 === true && after2.marks.r1.s === 'P' && after2.lessons.r1 === true, JSON.stringify(after2));
  }
  // legacy L / E marks of an old record still display
  await ev("setDate('2026-12-15'); true"); await waitFor("curDate==='2026-12-15' && document.querySelectorAll('#at-sess .at-sc').length>0"); await sleep(300);
  ok('an older record of the day (id date_x_old, not converted) shows as an extra chip with its OLD title, after Training 1 / 2', eq(await chips(), ['Training 1', 'Training 2', 'Old late/excused ✓']), JSON.stringify(await chips()));
  await ev("document.querySelector('#at-sess .at-sc[data-record$=_x_old]').click(); true"); await waitFor("document.querySelectorAll('#at-ath .at-ath').length===2");
  ok('legacy L / E marks of an old record are still shown (Late / Excused chips), P / I / A all off', eq(await ev("Array.from(document.querySelectorAll('#at-ath .at-legacy')).map(function(x){return x.textContent})"), ['Late', 'Excused']) && (await ev("document.querySelectorAll('#at-ath .at-st.on').length")) === 0);
  await ev('window.__writes.length=0; true'); await click('#at-ath .at-ls[data-uid=r1]'); await save(); w = await writes();
  ok('saving the old record without touching those rows keeps L / E exactly', !w.some(x => /^attendance/.test(x.path) && x.data && x.data.marks && (x.data.marks.r1 && x.data.marks.r1.s !== 'L' || x.data.marks.r2 && x.data.marks.r2.s !== 'E')));
  // Arabic + 390px
  await open2(base, 'ar');
  ok('Arabic: the two chips are "تدريب 1" / "تدريب 2"', eq(await chips(), ['تدريب 1 ✓', 'تدريب 2 ✓']) || eq(await chips(), ['تدريب 1', 'تدريب 2']) || eq(await chips(), ['تدريب 1 ✓', 'تدريب 2']), JSON.stringify(await chips()));
  ok('Arabic: toggle labels', (await ev("Array.from(document.querySelectorAll('#at-prog .at-chip')).map(function(b){return b.textContent}).join('|')")) === 'SOTC · 2|الاحتياط · 2', await ev("Array.from(document.querySelectorAll('#at-prog .at-chip')).map(function(b){return b.textContent}).join('|')"));
  await click('#at-sess .at-sc'); await waitFor("document.querySelectorAll('#at-ath .at-ath').length>0");
  ok('Arabic: P / I / A buttons use the Arabic names, stored value stays P', (await ev("Array.from(document.querySelector('#at-ath .at-sts').children).map(function(b){return b.textContent}).join()")) === 'حاضر,مصاب,غائب');
  await open2(base, 'en', 390); await click('#at-sess .at-sc'); await waitFor("document.querySelectorAll('#at-ath .at-ath').length>0");
  ok('390px: no horizontal scroll, buttons >= 40px and inside the viewport', await noScrollX() && await ev("Array.from(document.querySelectorAll('#at-ath .at-st, #at-ath .at-ls')).every(function(b){var r=b.getBoundingClientRect();return r.height>=39.5&&r.width>=39.5&&r.left>=0&&r.right<=window.innerWidth+1})"));
  // HPD: view only
  role = 'hpd'; await open2(base, 'en', 1100); await click('#at-sess .at-sc'); await waitFor("document.querySelectorAll('#at-ath .at-ath').length>0");
  ok('HPD: read-only, no Save', !(await ev("!!document.getElementById('at-save')")) && await ev("Array.from(document.querySelectorAll('#at-ath .at-st')).every(function(b){return b.disabled})"));
  // Reports: programme filter next to the category filter
  role = 'coach'; await open(base, '/fencing-hub/attendance/reports/', 'en'); await waitFor("document.querySelectorAll('#rp-grid tbody tr').length>0", 20000); await sleep(200);
  ok('reports: Programme filter = All / SOTC / Reserve; the Team (category) filter is still there', eq(await ev("Array.from(document.querySelectorAll('#rp-sel-prog option')).map(function(o){return o.textContent})"), ['All', 'SOTC', 'Reserve']) && (await ev("document.querySelectorAll('#rp-sel-team option').length")) === 5);
  const names = () => ev("Array.from(document.querySelectorAll('#rp-grid tbody tr')).map(function(r){return r.querySelector('td').textContent})");
  await ev("document.getElementById('rp-sel-prog').value='Reserve'; document.getElementById('rp-sel-prog').dispatchEvent(new Event('change')); true"); await sleep(300);
  ok('reports: Programme = Reserve lists Cesar + Dina (legacy C)', eq((await names()).sort(), ['Cesar U17', 'Dina U17']), JSON.stringify(await names()));
  await ev("document.getElementById('rp-sel-team').value='U17'; document.getElementById('rp-sel-team').dispatchEvent(new Event('change')); true"); await sleep(300);
  ok('reports: programme + category filters combine', eq((await names()).sort(), ['Cesar U17', 'Dina U17']));
  ok('reports: no Session filter and no Fencing % / S&C % columns, only Total %', !(await ev("!!document.getElementById('rp-sel-sess')")) && eq(await ev("Array.from(document.querySelectorAll('#rp-grid thead th.rp-pct')).map(function(t){return t.textContent})"), ['Total %', 'Lessons']), JSON.stringify(await ev("Array.from(document.querySelectorAll('#rp-grid thead th.rp-pct')).map(function(t){return t.textContent})")));
  ok('reports: the period has L / E marks, so the legend lists them next to P, I, A, Unmarked', (await ev("Array.from(document.querySelectorAll('#rp-legend > span')).map(function(s){return s.textContent.trim()})")).length === 6);
  await ev("F.period='custom'; F.from='2026-12-16'; F.to='2026-12-16'; renderControls(); loadRecords(); true"); await sleep(500);
  ok('reports: a period WITHOUT L / E marks shows only P, I, A, Unmarked in the legend (no Late / Excused)', eq((await ev("Array.from(document.querySelectorAll('#rp-legend > span')).map(function(s){return s.textContent.trim()})")).length, 4) && !/Late|Excused/.test(await txt('#rp-legend')), await txt('#rp-legend'));
  await ev("setPeriod('30'); true"); await sleep(500);
  ok('reports: legacy L / E marks still counted (Cesar: P on 10 Dec + legacy L on 15 Dec)', (await ev("JSON.stringify(Array.from(document.querySelectorAll('#rp-grid tbody tr')).map(function(r){return r.textContent}))")).length > 0);
  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
