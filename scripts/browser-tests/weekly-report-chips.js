// Real Chrome (CDP): ADA fencing desktop WEEKLY PLAN REPORT CHIPS (a chip per planned session + popover); ATHLETE MODE - the Season grid / Weekly Plan of one athlete (right Season dropdown). Team base + athleteAdjustments = the athlete's season;
// every edit writes athleteAdjustments only, never the team season doc or microcycles. Same fake Firestore as adjustments.js.
// Run with the repo served on :5500 (see home.js header). Head coach uid == orgId (u1), as in production (the rules compare them).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9475; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 300))); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function buildFixture() {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14);
  var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - t0.getDay());           // the Sunday on/before: season week 0 (week 2 = the current week, week 1 = last week, all past)
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  var phases = []; for (var i = 0; i < 52; i++) phases.push(i < 20 ? 'prep' : 'comp');
  var REST = function () { return [{ id: 'rest', type: 'rest', duration: 0, rpe: 0, label: '', recommended: true }]; };
  var docs = {};
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'u1', assignedAthletes: ['a1', 'a2', 'a3'] };
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'u1', team: 'Senior' };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'u1', team: 'Senior' };
  docs['users/a3'] = { name: 'Cesar Senior', role: 'athlete', orgId: 'u1', team: 'Senior' };
  docs['seasonTemplates/u1/templates/T1'] = { name: 'Senior Plan', team: 'Senior', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {}, camps: [], updatedAt: '2026-01-01T00:00:00.000Z', competitions: [] };
  // last week (week 1): Sunday has TWO sessions, Tuesday one (nobody reports it), Monday is rest
  docs['seasonTemplates/u1/templates/T1/microcycles/week_1'] = { weekIdx: 1, updatedAt: '2026-02-02T10:00:00.000Z', updatedBy: 'ada-user', plan: {
    Sun: [{ id: 'p0', type: 'technical', label: 'AM Speed', duration: 60, rpe: 6, recommended: false }, { id: 'p1', type: 'strength', label: 'PM Strength', duration: 50, rpe: 8, recommended: false }],
    Mon: REST(), Tue: [{ id: 'p2', type: 'technical', label: 'AM Bouting', duration: 45, rpe: 6, recommended: false }], Wed: REST(), Thu: REST(), Fri: REST(), Sat: REST() } };
  docs['seasonTemplates/u1/templates/T1/microcycles/week_3'] = { weekIdx: 3, updatedAt: '2026-02-02T10:00:00.000Z', updatedBy: 'ada-user', plan: {
    Sun: [{ id: 'f0', type: 'technical', label: 'AM Future', duration: 60, rpe: 6, recommended: false }], Mon: REST(), Tue: REST(), Wed: REST(), Thu: REST(), Fri: REST(), Sat: REST() } };
  // Bader has an individual Sunday: ONE technical session instead of the team's two (so the strength session expects only Ali + Cesar)
  docs['athleteAdjustments/u1/athletes/a2/days/' + wk(1, 0)] = { athleteUid: 'a2', date: wk(1, 0), sessions: [{ id: 'x1', type: 'technical', label: 'AM Footwork', duration: 30, rpe: 4, recommended: false }], reason: 'Load', updatedBy: 'u1' };
  // reports of last Sunday: Ali both sessions (RPE 7 / 10), Bader his individual one (RPE 3); Cesar nothing. Monday (rest): Cesar reports an extra recovery session.
  docs['checkins/a1/sessions/' + wk(1, 0)] = { date: wk(1, 0), sessions: [
    { type: 'technical', name: 'Speed', rpe: 7, duration: 60, tl: 420, plannedId: 'p0', note: 'felt heavy' }, { type: 'strength', name: 'Strength', rpe: 10, duration: 50, tl: 500, plannedId: 'p1' }] };
  docs['checkins/a2/sessions/' + wk(1, 0)] = { date: wk(1, 0), sessions: [{ type: 'technical', name: 'Footwork', rpe: 3, duration: 30, tl: 90, plannedId: 'x1' }] };
  docs['checkins/a3/sessions/' + wk(1, 1)] = { date: wk(1, 1), sessions: [{ type: 'recovery', name: 'Easy', rpe: 4, duration: 20, tl: 80, note: 'pool' }] };
  return { docs: docs, wk: wk, phases: phases };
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
  function applySet(p, d, o) { window.__docs[p] = (o && o.merge) ? Object.assign({}, window.__docs[p] || {}, stamp(d)) : stamp(d); }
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
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdprc-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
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
  await setW(1400, 1000);


  const DESK = '/fencing/coach-desktop.html';
  const SUN = wk(1, 0), MON = wk(1, 1), TUE = wk(1, 2);
  const chip = (iso, k) => txt('.mc-rep-chip[data-iso="' + iso + '"][data-k="' + k + '"]');
  const popOpen = () => ev("!!document.getElementById('rep-pop')");
  const popHead = () => txt('#rep-pop .rp-h span');
  const popRows = () => ev("JSON.stringify(Array.prototype.map.call(document.querySelectorAll('#rep-pop tr.rp-row'),function(r){return Array.prototype.map.call(r.children,function(c){return c.textContent.trim()})}))").then(JSON.parse);
  const openWeek = async (n, sel) => { await ev("navigateToMicro(" + n + "); true"); await waitFor("document.getElementById('mod-micro').classList.contains('active') && document.querySelectorAll('#mc-week-grid > *').length === 7"); await settle(150); if (sel) await waitFor(sel); await settle(150); };

  role = 'coach';
  ok('desktop loads', await open(DESK, 'en', "typeof renderReportChips === 'function' && document.querySelectorAll('#full-season-grid .s-week-block').length === 52"));
  await settle(250);
  await openWeek(1, "document.querySelectorAll('.mc-rep-chip').length >= 3");

  ok('the stacked per-athlete "Reported" cards are gone; the old delete helper too', (await ev("document.getElementById('mc-week-grid').textContent.indexOf('Reported')")) === -1 && (await ev("typeof deleteAthleteCheckin")) === 'undefined');
  ok('week total unchanged by the chips (planned TL 360 + 400 + 270 = 1030)', (await txt('#weekly-tl-total')) === '1030', await txt('#weekly-tl-total'));
  ok('chip, session 1 (two athletes reported of three expected: Ali 7, Bader 3 -> avg RPE 5.0, avg TL (420+90)/2 = 255)', (await chip(SUN, 0)) === '\u2713 2/3 \u00b7 RPE 5.0 \u00b7 TL 255', await chip(SUN, 0));
  ok('chip, session 2 (Bader\'s individual day has no strength session: expected = Ali + Cesar; only Ali reported RPE 10, TL 500)', (await chip(SUN, 1)) === '\u2713 1/2 \u00b7 RPE 10.0 \u00b7 TL 500', await chip(SUN, 1));
  ok('chip, a session nobody reported: grey "0/3" (class none)', (await chip(TUE, 0)) === '0/3' && (await ev("document.querySelector('.mc-rep-chip[data-iso=\"" + TUE + "\"]').classList.contains('none')")) === true, await chip(TUE, 0));
  ok('a rest day has no chip', (await count('.mc-rep-chip[data-iso="' + MON + '"]')) === 0);

  // popover of session 1
  await click('.mc-rep-chip[data-iso="' + SUN + '"][data-k="0"]'); await settle(100);
  ok('popover opens: header "{title} \u00b7 dd/mm"', (await popOpen()) && (await popHead()) === 'AM Speed \u00b7 ' + SUN.slice(8) + '/' + SUN.slice(5, 7), await popHead());
  ok('popover summary line: planned min / RPE / TL and "n of m reported"', (await txt('#rep-pop .rp-s')) === 'Planned 60 min \u00b7 RPE 6 \u00b7 TL 360 \u00b7 2 of 3 reported', await txt('#rep-pop .rp-s'));
  let rows = await popRows();
  ok('popover table: sorted by RPE desc, Min, RPE, vs plan (+1 vs team 6; \u22121 vs Bader\'s own planned 4), TL', eq(rows, [['Ali Senior', '60', '7', '+1', '420'], ['Bader Senior', '30', '3', '\u22121', '90']]), JSON.stringify(rows));
  ok('popover: "Not reported: Cesar Senior"', (await txt('#rep-pop .rp-nr')) === 'Not reported: Cesar Senior', await txt('#rep-pop .rp-nr'));
  ok('RPE colours: 7 amber, 3 green', (await ev("Array.prototype.map.call(document.querySelectorAll('#rep-pop tr.rp-row td:nth-child(3) b'),function(b){return b.style.color}).join('|')")) === 'rgb(224, 161, 0)|rgb(31, 157, 85)');
  await ev("document.querySelector('#rep-pop tr.rp-row .rp-name').click(); true");
  ok('clicking a name shows that athlete\'s note inline (and the second click hides it)', (await ev("var n=document.querySelector('#rep-pop tr.rp-note');n.style.display!=='none'&&n.textContent.trim()")) === 'felt heavy');
  await ev("document.querySelector('#rep-pop tr.rp-row .rp-name').click(); true");
  ok('second click on the name hides the note', (await ev("document.querySelector('#rep-pop tr.rp-note').style.display")) === 'none');
  await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})); true");
  ok('Esc closes the popover', !(await popOpen()));
  await click('.mc-rep-chip[data-iso="' + SUN + '"][data-k="1"]'); await settle(100);
  rows = await popRows();
  ok('popover of session 2: Ali RPE 10 vs plan 8 = +2, shown red; Not reported: Cesar', eq(rows, [['Ali Senior', '50', '10', '+2', '500']]) && (await ev("document.querySelector('#rep-pop .rp-vs').style.color")) === 'rgb(214, 69, 69)' && (await txt('#rep-pop .rp-nr')) === 'Not reported: Cesar Senior', JSON.stringify(rows));
  await click('#rep-pop .rp-x'); await settle(50);
  ok('\u2715 closes the popover', !(await popOpen()));
  await click('.mc-rep-chip[data-iso="' + TUE + '"][data-k="0"]'); await settle(100);
  ok('popover of an unreported session: no table, all three listed as not reported', (await count('#rep-pop table')) === 0 && (await txt('#rep-pop .rp-nr')) === 'Not reported: Ali Senior, Bader Senior, Cesar Senior', await txt('#rep-pop .rp-nr'));
  await ev("document.getElementById('mc-week-grid').dispatchEvent(new MouseEvent('mousedown',{bubbles:true})); true");
  ok('a click outside closes the popover', !(await popOpen()));

  // extra sessions
  ok('extra line under the day that has a report matching no session', (await txt('.mc-rep-extra-host[data-iso="' + MON + '"]')) === '+ 1 extra session reported \u203a' && (await count('.mc-rep-extra-host[data-iso="' + SUN + '"] button')) === 0, await txt('.mc-rep-extra-host[data-iso="' + MON + '"]'));
  await click('.mc-rep-extra-host[data-iso="' + MON + '"] button'); await settle(100);
  const xr = await ev("JSON.stringify(Array.prototype.map.call(document.querySelectorAll('#rep-pop table tr'),function(r){return Array.prototype.map.call(r.children,function(c){return c.textContent.trim()})}).filter(function(r){return r[0]!=='Athlete'&&r.length>1}))").then(JSON.parse);
  ok('extras popover: athlete, type, min, RPE, TL', eq(xr[0], ['Cesar Senior', 'Recovery', '20', '4', '80']) && /^Extra sessions/.test(await popHead()), JSON.stringify(xr));
  await ev("closeRepPop(); true");

  // future day: no chip at all
  await openWeek(3);
  ok('a future week: session cards but no chip and no extra line', (await count('#mc-week-grid .mc-sess-card')) >= 1 && (await count('.mc-rep-chip')) === 0 && (await count('.mc-rep-extra')) === 0);

  // athlete mode
  await ev("navigateBackToSeason(); true"); await settle(150);
  const pickAth = async (uid) => { await ev("var s=document.getElementById('indiv-select'); s.value='" + uid + "'; indivPick('" + uid + "'); true"); await waitFor("isAthleteMode() && seasonMode.uid==='" + uid + "'"); await sleep(300); };
  await pickAth('a1'); await openWeek(1, "document.querySelectorAll('.mc-rep-chip').length >= 2");
  ok('athlete mode (Ali): chips show that athlete only: "\u2713 RPE 7 \u00b7 planned 6" and "\u2713 RPE 10 \u00b7 planned 8"', (await chip(SUN, 0)) === '\u2713 RPE 7 \u00b7 planned 6' && (await chip(SUN, 1)) === '\u2713 RPE 10 \u00b7 planned 8', (await chip(SUN, 0)) + ' | ' + (await chip(SUN, 1)));
  ok('athlete mode: an unreported session says "Not reported"', (await chip(TUE, 0)) === 'Not reported', await chip(TUE, 0));
  await click('.mc-rep-chip[data-iso="' + SUN + '"][data-k="0"]'); await settle(100);
  const ap = await txt('#rep-pop');
  ok('athlete mode popover: duration, RPE, TL and the note', /Duration 60 min/.test(ap) && /RPE 7/.test(ap) && /TL 420/.test(ap) && /Note: felt heavy/.test(ap), ap);
  await ev("closeRepPop(); true");
  await ev("navigateBackToSeason(); true"); await settle(100);
  await pickAth('a2'); await openWeek(1, "document.querySelectorAll('.mc-rep-chip').length >= 1");
  ok('athlete mode (Bader, individual Sunday): one card, chip against HIS planned RPE 4', (await count('.mc-rep-chip[data-iso="' + SUN + '"]')) === 1 && (await chip(SUN, 0)) === '\u2713 RPE 3 \u00b7 planned 4', await chip(SUN, 0));
  ok('no uncaught page errors', errors.length === 0, errors[0]);

  console.log(results.filter(Boolean).length + '/' + results.length + ' passed');
  chrome.kill(); process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error('crashed', e); process.exit(1); });
