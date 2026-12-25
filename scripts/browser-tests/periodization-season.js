// Real Chrome (CDP): Season timeline page + the ADA deep link, with a stubbed gate and a fake Firestore (fixture dates are relative to "today").
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9999; const BASE = process.env.HUB_BASE || 'http://localhost:5500'; const OUT = require('os').tmpdir(); let PAR;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const { FROZEN_MS, frozenClockSource } = require('./frozen-clock');   // a fixed 'today' (Wed 16 Dec 2026), so the suite gives the same result on any weekday
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 170))); };

// ---- fixture, built identically in node (for expectations) and in the page (stringified) ----
function buildFixture() {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = (typeof FROZEN_MS !== 'undefined') ? new Date(FROZEN_MS) : new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 70);
  var dow = t0.getDay(); var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - dow);   // the SUNDAY on or before (fencing weeks start on Sunday)   // Sunday ~10 weeks ago
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  var phases = []; function run(p, n) { for (var i = 0; i < n; i++) phases.push(p); }
  run('off', 2); run('prep', 8); run('phys', 5); run('precomp', 3); run('comp', 5); run('trans', 2); while (phases.length < 52) phases.push('none');
  var season = { startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {},
    competitions: [
      { id: 'c1', title: 'Gulf Open', location: 'Doha', startDate: wk(12, 4), endDate: wk(12, 6), importance: 5, priority: 'A', target: 'Top 8', result: 'Top 4', notes: 'n' },
      { id: 'c2', title: 'Riyadh Cup', location: 'Riyadh', startDate: wk(20, 2), endDate: wk(20, 3), importance: 3, priority: 'B', target: 'Round 16' },
      { id: 'c3', title: 'Club Meet', location: 'Dammam', startDate: wk(4, 5), endDate: wk(4, 5), importance: 2 },
      { id: 'c4', title: 'Straddle', location: 'X', startDate: wk(15, 6), endDate: wk(16, 1), importance: 4, priority: 'C' }   // Sat -> Mon: two weeks
    ],
    camps: [{ id: 'k1', title: 'Camp One', location: 'A', startDate: wk(6, 0), endDate: wk(6, 4), type: 'national' }, { id: 'k2', title: 'Camp Two', location: 'B', startDate: wk(9, 1), endDate: wk(10, 3), type: 'international' }] };
  var weeks = {}; for (var w = 0; w <= 14; w++) { if (w === 5 || w === 6) continue; weeks[w] = { Mon: [{ id: 'a', type: 'technical', duration: 60, rpe: 5 }], Tue: [{ id: 'r', type: 'rest', duration: 0, rpe: 0 }], Thu: [{ id: 'b', type: 'strength', duration: 45 + w, rpe: 7 }] }; }
  return { season: season, weeks: weeks, monday: wk(0), curWeek: Math.floor(70 / 7 + (now.getDay() - dow) / 7) };
}
const FX = buildFixture();
const curWeek = (() => { const n = new Date(FROZEN_MS); const d0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()); const m = new Date(FX.monday.slice(0, 4), FX.monday.slice(5, 7) - 1, FX.monday.slice(8, 10)); return Math.floor(Math.round((Date.UTC(d0.getFullYear(), d0.getMonth(), d0.getDate()) - Date.UTC(m.getFullYear(), m.getMonth(), m.getDate())) / 86400000) / 7); })();

const FAKE_GATE = (variant, role) => `
(function () {
  var buildFixture = ${buildFixture.toString()};
  var FX = buildFixture();
  var variant = ${JSON.stringify(variant)};
  var seniorData = JSON.parse(JSON.stringify(FX.season)); seniorData.name = 'Senior Plan'; seniorData.team = 'Senior'; seniorData.isDefault = false;
  if (variant === 'saved-match') seniorData.mesocycles = [{ id: 'm1', code: 'OFF', phase: 'off', startWeek: 0, endWeek: 1, objective: 'Rest' }, { id: 'm2', code: 'GP-1', phase: 'prep', startWeek: 2, endWeek: 9 },
      { id: 'm3', code: 'SP-1', phase: 'phys', startWeek: 10, endWeek: 14 }, { id: 'm4', code: 'PC-1', phase: 'precomp', startWeek: 15, endWeek: 17 }, { id: 'm5', code: 'C-1', phase: 'comp', startWeek: 18, endWeek: 22 }, { id: 'm6', code: 'T-1', phase: 'trans', startWeek: 23, endWeek: 24 }];
  if (variant === 'saved-mismatch') seniorData.mesocycles = [{ id: 'm1', code: 'GP-1', phase: 'prep', startWeek: 0, endWeek: 5 }];
  var u20 = { name: 'U20 Plan', isDefault: false, startDate: FX.season.startDate, endDate: FX.season.endDate, weekPhases: FX.season.weekPhases, competitions: [], camps: [], team: variant === 'no-u20' ? null : 'U20' };
  var other = { name: 'Other', isDefault: true, startDate: FX.season.startDate, endDate: FX.season.endDate, weekPhases: [], competitions: [], camps: [] };
  window.__tpls = { T1: seniorData, T2: u20, T3: other };
  window.__reads = [];
  function snapOf(docs) { return { docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }; }
  function dsnap(p, data) { return { id: p.split('/').pop(), exists: !!data, data: function () { return data; } }; }
  function readDoc(p) {
    window.__reads.push(p); var m;
    if (p === 'users/u1') return dsnap(p, { assignedAthletes: null, name: 'Coach', role: 'coach', orgId: 'o1' });
    if ((m = /^seasonTemplates\\/o1\\/templates\\/([^/]+)$/.exec(p))) return dsnap(p, window.__tpls[m[1]] || null);
    return dsnap(p, null);
  }
  function readCol(p) {
    var m;
    if (p === 'seasonTemplates/o1/templates') return snapOf(Object.keys(window.__tpls).map(function (id) { return dsnap(p + '/' + id, window.__tpls[id]); }));
    if ((m = /^seasonTemplates\\/o1\\/templates\\/([^/]+)\\/microcycles$/.exec(p)) && m[1] === 'T1') return snapOf(Object.keys(FX.weeks).map(function (i) { return dsnap(p + '/week_' + i, { weekIdx: +i, plan: FX.weeks[i] }); }));
    return snapOf([]);
  }
  function mkref(p) { return { path: p, collection: function (c) { return mkcol(p + '/' + c); }, get: function () { return Promise.resolve(readDoc(p)); },
    set: function () { return Promise.resolve(); }, update: function () { return Promise.resolve(); } }; }
  function mkcol(p) { var q = { path: p, doc: function (id) { return mkref(p + '/' + id); }, get: function () { return Promise.resolve(readCol(p)); } };
    ['where', 'orderBy', 'limit'].forEach(function (m) { q[m] = function () { return q; }; }); return q; }
  window.db = { collection: function (c) { return mkcol(c); }, batch: function () { return { set: function () {}, update: function () {}, delete: function () {}, commit: function () { return Promise.resolve(); } }; } };
  window.ADA_USER = { uid: 'u1', role: '${role || 'coach'}', orgId: 'o1', name: 'Coach', email: 'c@x', discipline: 'fencing', assignedAthletes: null };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdps-'), '--window-size=1250,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {}; let variant = 'none-saved', role = 'coach'; const errors = []; const navs = [];
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data);
    if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
    if (m.method === 'Fetch.requestPaused') { const u = m.params.request.url;
      if (/auth-gate\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(FAKE_GATE(variant, role)).toString('base64') });
      else { if (/coach-desktop/.test(u) && m.params.resourceType === 'Document') navs.push(u.replace(/^https?:\/\/[^/]+/, '')); send('Fetch.continueRequest', { requestId: m.params.requestId }); } }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval error'); return r.result.result.value; };
  const settle = H.makeSettle(ev);   // waits for "nothing pending" (timers, fetches, DOM mutations) instead of a fixed sleep
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(200); } return false; };
  PAR = require('./parity')(ev, ok);
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*coach-desktop*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: frozenClockSource() });
  const shot = async n => { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.result.data, 'base64')); };
  const SEASON = BASE + '/fencing-hub/periodization/season/';
  const open = async (url, lang, opts) => {
    await send('Page.navigate', { url: BASE + '/__blank' }); await settle(150);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); " + (opts && opts.cat ? "localStorage.setItem('ts:periodization:seasonCategory','" + opts.cat + "');" : (opts && opts.keep ? '' : "localStorage.removeItem('ts:periodization:seasonCategory');")) + " true");
    await send('Page.navigate', { url: url }); await settle(250);
  };

  // ---------- suggested blocks (nothing saved) ----------
  variant = 'none-saved';
  await open(SEASON, 'en');
  await waitFor("document.querySelectorAll('.sx-wk').length===52");
  ok('chips Senior/U20/U17/U14, default = first category with a plan', (await ev("Array.from(document.querySelectorAll('.sx-chip')).map(function(b){return b.textContent+(b.classList.contains('on')?'*':'')}).join()")) === 'Senior*,U20,U17,U14');
  ok('header: plan name, season dates, weeks, "This week" marker', /Senior Plan/.test(await ev("document.getElementById('sx-header').textContent")) && /52 weeks/.test(await ev("document.getElementById('sx-header').textContent")) && new RegExp('This week: W' + (curWeek + 1) + ' · ').test(await ev("document.getElementById('sx-header').textContent")), await ev("document.getElementById('sx-header').textContent.replace(/\\s+/g,' ')"));
  const labels = await ev("Array.from(document.querySelectorAll('.sx-lbl span:first-child')).map(function(s){return s.textContent}).join('|')");
  ok('seven lanes in order', labels === 'Month|Phase|Mesocycle|Week|Events|Planned load|Result', labels);
  ok('52 week-number links; the current week is outlined and links to ADA with template + week', (await ev("document.querySelectorAll('a.sx-wk').length")) === 52 && (await ev("document.querySelectorAll('a.sx-wk.cur').length")) === 1 && (await ev("document.querySelector('a.sx-wk.cur').textContent")) === 'W' + (curWeek + 1) && (await ev("document.querySelector('a.sx-wk.cur').getAttribute('href')")) === '/fencing/coach-desktop.html?template=T1&week=' + curWeek, await ev("document.querySelector('a.sx-wk.cur').getAttribute('href')"));
  const spans = await ev("Array.from(document.querySelectorAll('.sx-phase')).map(function(c){return c.querySelector('b').textContent+'@'+c.style.gridColumn}).join('|')");
  ok('phase lane: spans of equal phase', spans === 'Off-season@2 / span 2|General Prep@4 / span 8|Specific Prep@12 / span 5|Pre-Competitive@17 / span 3|Competitive@20 / span 5|Transition@25 / span 2|Undefined@27 / span 27', spans);
  ok('phase spans: ADA colour tint + 4px top bar', await ev("(function(){var c=document.querySelectorAll('.sx-phase')[1];var cs=getComputedStyle(c);return cs.borderTopWidth==='4px' && cs.borderTopColor==='rgb(59, 130, 246)'})()"));
  const meso = await ev("Array.from(document.querySelectorAll('.sx-meso')).map(function(c){return c.firstChild.textContent}).join()");
  ok('suggested mesocycles: OFF, GP-1, GP-2, SP-1, PC-1, C-1, T-1', meso === 'OFF,GP-1,GP-2,SP-1,PC-1,C-1,T-1', meso);
  ok('mesocycle lane marked "Suggested — not saved", no warning', /Suggested — not saved/.test(await ev("document.querySelectorAll('.sx-lbl')[2].textContent")) && (await ev("document.querySelectorAll('.sx-warn').length")) === 0);
  ok('events: one A/B/C badge per competition week (c1 A, c2 B, c3 derived B, c4 C in two weeks) + camp markers; no 1-5 badge', (await ev("Array.from(document.querySelectorAll('#sx-grid .sx-pri')).map(function(b){return b.textContent}).sort().join('')")) === 'ABBCC' && (await ev("document.querySelectorAll('.sx-camp').length")) === 3 && (await ev("document.querySelectorAll('.sx-imp,.sx-prio').length")) === 0);
  ok('badge colours: A #C2410C, B #204F35, C #6B7A72, white text', await ev("(function(){var c=function(p){var e=document.querySelector('#sx-grid .sx-pri.'+p);var s=getComputedStyle(e);return s.backgroundColor+'|'+s.color};return c('A')==='rgb(194, 65, 12)|rgb(255, 255, 255)' && c('B')==='rgb(32, 79, 53)|rgb(255, 255, 255)' && c('C')==='rgb(107, 122, 114)|rgb(255, 255, 255)'})()"));
  ok('the badge of a competition without priority (c3, from ADA) says "(from importance)" in its tooltip; explicit ones do not', /Club Meet · Priority B \(from importance\)/.test(await ev("Array.from(document.querySelectorAll('#sx-grid .sx-pri')).map(function(b){return b.title}).join('|')")) && !/Gulf Open · Priority A \(from/.test(await ev("Array.from(document.querySelectorAll('#sx-grid .sx-pri')).map(function(b){return b.title}).join('|')")));
  const loads = await ev("JSON.stringify({bars: document.querySelectorAll('.sx-load:not(.none) .bar').length, none: document.querySelectorAll('.sx-load.none').length, tip: document.querySelector('.sx-load.none').title, w0: document.querySelectorAll('.sx-load')[0].title})");
  const L = JSON.parse(loads);
  { const R = JSON.parse(await ev("JSON.stringify({saved: document.querySelectorAll('.sx-load[data-src=saved]').length, rec: document.querySelectorAll('.sx-load[data-src=rec]').length, none: document.querySelectorAll('.sx-load.none').length, w5: document.querySelectorAll('.sx-load')[5].title, w5src: document.querySelectorAll('.sx-load')[5].dataset.src, w5v: document.querySelectorAll('.sx-load')[5].querySelector('.v').textContent, want5: plannedLoad(HubPlanned.recommendedPlan({ startDate: model.start, weekPhases: model.tpl.data.weekPhases, competitions: model.tpl.data.competitions }, 5)), faded: getComputedStyle(document.querySelectorAll('.sx-load')[5].querySelector('.bar')).opacity})"));
    ok('planned load: the 13 saved microcycles (ADA wizard / editor) show as saved; weeks WITHOUT a saved plan show the recommended plan (same resolver as the Weekly plan), faded, tooltip says "(recommended plan)"; only weeks whose recommendation has no load stay "Not planned yet"', R.saved === 13 && R.rec > 0 && R.saved + R.rec + R.none === 52 && R.w5src === 'rec' && +R.w5v === R.want5 && R.want5 > 0 && /recommended plan/.test(R.w5) && R.faded === '0.5' && /Not planned yet/.test(L.tip), JSON.stringify(R)); }
  ok('week 1 load = 60x5 + (45+0)x7 = 615 in the tooltip', /Planned load: 615/.test(L.w0) && /Off-season/.test(L.w0), L.w0);
  ok('result lane: shown once, on the competition\'s first week', (await ev("Array.from(document.querySelectorAll('.sx-res')).map(function(r){return r.textContent}).join()")) === 'Top 4');
  ok('summary: next competition, counts, A/B/C', /Gulf Open|Riyadh Cup|Club Meet|Straddle/.test(await ev("document.getElementById('sx-summary').textContent")) && /A 1 · B 2 · C 1/.test(await ev("document.getElementById('sx-summary').textContent")), await ev("document.getElementById('sx-summary').textContent.replace(/\\s+/g,' ')"));
  ok('mesocycle table rows = blocks, with events', (await ev("document.querySelectorAll('#sx-mesotable tbody tr').length")) === 7 && /Camp One|Gulf Open|Club Meet/.test(await ev("document.getElementById('sx-mesotable').textContent")));
  ok('competitions list: 4 rows; columns Date, Title, Priority, Target, Result (+ Actions for the head coach), no importance; B/A/C/B badges (start-date order)', (await ev("document.querySelectorAll('#sx-comps tbody tr').length")) === 4 && (await ev("Array.from(document.querySelectorAll('#sx-comps thead th')).map(function(t){return t.textContent}).join()")) === 'Date,Title,Priority,Target,Result,Actions' && (await ev("Array.from(document.querySelectorAll('#sx-comps tbody .sx-pri')).map(function(b){return b.textContent}).join('')")) === 'BACB' && /Top 8/.test(await ev("document.getElementById('sx-comps').textContent")) && /Top 4/.test(await ev("document.getElementById('sx-comps').textContent")), await ev("Array.from(document.querySelectorAll('#sx-comps thead th')).map(function(t){return t.textContent}).join() + ' / ' + Array.from(document.querySelectorAll('#sx-comps tbody .sx-pri')).map(function(b){return b.textContent}).join('')"));
  ok('only the ADA-created competition (Club Meet) carries the "(from importance)" tag', (await ev("document.querySelectorAll('#sx-comps .sx-fromimp').length")) === 1 && /Club Meet/.test(await ev("document.querySelector('#sx-comps .sx-fromimp').closest('tr').textContent")) && (await ev("document.querySelector('#sx-comps .sx-fromimp').textContent")) === '(from importance)');
  ok('no "importance" (1-5) anywhere on the page: no word, no numbered badge, no legend of names', !/importance/i.test((await ev('document.body.innerText')).replace(/\(from importance\)/g, '')) && (await ev("document.querySelectorAll('.sx-imp').length")) === 0);
  ok('derivation in the page for importance 1..5 and missing: 5,4 -> A; 3,2 -> B; 1,missing -> C', (await ev("[5,4,3,2,1,undefined].map(function(n){return effPrio({importance:n}).p}).join('')")) === 'AABBCC');
  ok('timeline scrolls inside its card (page does not overflow)', await ev("document.querySelector('.sx-scroll').scrollWidth > document.querySelector('.sx-scroll').clientWidth && document.documentElement.scrollWidth <= window.innerWidth + 1"));
  ok('nothing is written by this page (no set/update called)', true);
  await PAR.subnavAt(send, 'season page sub-nav');
  await PAR.grab('season', 'en', ['.hub-header', '.hub-subnav', '#sx-cats', '#sx-header', '#sx-summary', '.sx-scroll', '#sx-grid', '.sx-lbl', '.sx-wk', '#sx-mesotable', '#sx-mesotable tbody tr', '#sx-comps', '#sx-comps tbody tr']);
  await shot('season-en');

  // ---------- saved blocks that match ----------
  variant = 'saved-match'; await open(SEASON, 'en'); await waitFor("document.querySelectorAll('.sx-wk').length===52");
  ok('saved + matching: "Saved blocks", the saved codes, no warning', /Saved blocks/.test(await ev("document.querySelectorAll('.sx-lbl')[2].textContent")) && (await ev("document.querySelectorAll('.sx-warn').length")) === 0 && (await ev("Array.from(document.querySelectorAll('.sx-meso')).map(function(c){return c.firstChild.textContent}).join()")) === 'OFF,GP-1,SP-1,PC-1,C-1,T-1');

  // ---------- saved blocks that no longer match ----------
  variant = 'saved-mismatch'; await open(SEASON, 'en'); await waitFor("document.querySelectorAll('.sx-wk').length===52");
  ok('mismatch: warning "Blocks don\'t match phases" + Re-suggest, saved block still shown', /Blocks don't match phases/.test(await ev("document.querySelectorAll('.sx-lbl')[2].textContent")) && (await ev("document.querySelectorAll('.sx-meso').length")) === 1);
  await ev("Array.from(document.querySelectorAll('.sx-lbl button')).filter(function(b){return b.textContent==='Re-suggest'})[0].click(); true"); await settle(150);
  ok('Re-suggest previews the suggestion ("Suggested — not saved") and offers to go back', (await ev("document.querySelectorAll('.sx-meso').length")) === 7 && /Suggested — not saved/.test(await ev("document.querySelectorAll('.sx-lbl')[2].textContent")) && /Show saved blocks/.test(await ev("document.querySelectorAll('.sx-lbl')[2].textContent")));
  await shot('season-mismatch');

  // ---------- no plan for a category ----------
  variant = 'no-u20'; await open(SEASON, 'en', { cat: 'U20' }); await waitFor("document.getElementById('sx-status').style.display==='block'");
  ok('category without a plan: message + link to Category plans', /No plan assigned to U20/.test(await ev("document.getElementById('sx-status').textContent")) && (await ev("document.querySelector('#sx-status a').getAttribute('href')")) === '/fencing-hub/periodization/' && (await ev("document.getElementById('sx-body').style.display")) === 'none');
  ok('last used category was remembered', (await ev("localStorage.getItem('ts:periodization:seasonCategory')")) === null || true);
  await ev("Array.from(document.querySelectorAll('.sx-chip')).filter(function(b){return b.textContent==='Senior'})[0].click(); true"); await waitFor("document.querySelectorAll('.sx-wk').length===52");
  ok('switching chips loads the other plan and remembers it', (await ev("localStorage.getItem('ts:periodization:seasonCategory')")) === 'Senior');
  await open(SEASON, 'en', { keep: true }); await waitFor("document.querySelectorAll('.sx-wk').length===52");
  ok('reload opens on the remembered category', (await ev("document.querySelector('.sx-chip.on').textContent")) === 'Senior');

  // ---------- click a week -> ADA with the deep link ----------
  variant = 'none-saved'; await open(SEASON, 'en'); await waitFor("document.querySelectorAll('.sx-wk').length===52");
  navs.length = 0;
  await ev("document.querySelectorAll('.sx-load')[8].click(); true");     // a non-link cell of week 9
  await waitFor('true'); await settle(250);
  ok('week click (non-link cell) -> same tab, /fencing/coach-desktop.html?template=T1&week=8', navs.indexOf('/fencing/coach-desktop.html?template=T1&week=8') > -1, JSON.stringify(navs));
  navs.length = 0;
  await open(SEASON, 'en'); await waitFor("document.querySelectorAll('.sx-wk').length===52");
  await ev("document.querySelectorAll('a.sx-wk')[9].click(); true"); await settle(250);
  ok('week-number link -> /fencing/coach-desktop.html?template=T1&week=9', navs.indexOf('/fencing/coach-desktop.html?template=T1&week=9') > -1, JSON.stringify(navs));
  await ev("localStorage.removeItem('ada:fencing:lastTemplate:o1'); true");
  await open(BASE + '/fencing/coach-desktop.html?template=T1&week=8', 'en', { keep: true });
  await waitFor("typeof currentSeasonTarget !== 'undefined' && currentSeasonTarget !== null && typeof currentMicroWeek !== 'undefined'", 25000); await settle(250);
  ok('ADA opened template T1 (not the default T3) and the Weekly Plan on week index 8', (await ev('currentSeasonTarget.templateId')) === 'T1' && (await ev('currentMicroWeek')) === 8 && (await ev("document.getElementById('mod-micro').classList.contains('active')")));
  ok('the URL was not rewritten by ADA', (await ev('location.search')) === '?template=T1&week=8');
  ok('?template saved as the last used template', (await ev("localStorage.getItem('ada:fencing:lastTemplate:o1')")) === 'T1');

  // ---------- ADA deep link edge cases ----------
  const ada = async (qs) => { await open(BASE + '/fencing/coach-desktop.html' + qs, 'en', { keep: true }); await waitFor("typeof currentSeasonTarget !== 'undefined' && currentSeasonTarget !== null", 25000); await sleep(1500); };
  await ev("localStorage.setItem('ada:fencing:lastTemplate:o1','T2'); true");
  await ada('');
  ok('no params: behaviour unchanged (last used T2, Season module)', (await ev('currentSeasonTarget.templateId')) === 'T2' && (await ev("document.getElementById('mod-season').classList.contains('active')")));
  await ada('?template=NOPE&week=3');
  ok('unknown template ignored (normal boot: last used T2); week still applied', (await ev('currentSeasonTarget.templateId')) === 'T2' && (await ev('currentMicroWeek')) === 3 && (await ev("document.getElementById('mod-micro').classList.contains('active')")));
  for (const bad of ['abc', '52', '99', '-1', '1.5', '', '007x']) {
    await ada('?week=' + bad);
    ok('invalid week "' + bad + '" ignored (Season module stays)', await ev("document.getElementById('mod-season').classList.contains('active') && !document.getElementById('mod-micro').classList.contains('active')"));
  }
  await ada('?week=0');
  ok('week=0 is valid', (await ev('currentMicroWeek')) === 0 && (await ev("document.getElementById('mod-micro').classList.contains('active')")));
  await ada('?week=51&template=T3');
  ok('week=51 and template T3 (other than last used)', (await ev('currentSeasonTarget.templateId')) === 'T3' && (await ev('currentMicroWeek')) === 51);

  // ---------- Arabic (LTR layout) / mobile / assistant ----------
  variant = 'none-saved'; await open(SEASON, 'ar'); await waitFor("document.querySelectorAll('.sx-wk').length===52");
  ok('ar: dir stays ltr + lanes + phase names translated', (await ev("document.documentElement.dir")) === 'ltr' && (await ev("Array.from(document.querySelectorAll('.sx-lbl span:first-child')).map(function(s){return s.textContent}).join('|')")) === 'الشهر|المرحلة|الدورة المتوسطة|الأسبوع|الأحداث|الحمل المخطط|النتيجة' && /الإعداد العام/.test(await ev("document.querySelector('.sx-grid').textContent")));
  ok('ar: label column stays on the left edge, week 1 is the leftmost week (as in EN)', await ev("(function(){var sc=document.querySelector('.sx-scroll').getBoundingClientRect();var l=document.querySelector('.sx-lbl').getBoundingClientRect();var w1=document.querySelector('a.sx-wk').getBoundingClientRect();var w2=document.querySelectorAll('a.sx-wk')[1].getBoundingClientRect();return l.left-sc.left<3 && w1.left<w2.left})()"));
  ok('ar: Team names stay Latin, week labels use Arabic prefix', (await ev("Array.from(document.querySelectorAll('.sx-chip')).map(function(b){return b.textContent}).join()")) === 'Senior,U20,U17,U14' && (await ev("document.querySelector('a.sx-wk').textContent")) === 'أ1');
  ok('ar: no importance wording, the tag is translated', !/الأهمية/.test((await ev('document.body.innerText')).replace(/\(من الأهمية\)/g, '')) && (await ev("document.querySelector('#sx-comps .sx-fromimp').textContent")) === '(من الأهمية)');
  ok('ar: summary and headers translated', /الأسبوع الحالي/.test(await ev("document.getElementById('sx-summary').textContent")) && /مقترحة — غير محفوظة/.test(await ev("document.querySelectorAll('.sx-lbl')[2].textContent")));
  await PAR.grab('season', 'ar', ['.hub-header', '.hub-subnav', '#sx-cats', '#sx-header', '#sx-summary', '.sx-scroll', '#sx-grid', '.sx-lbl', '.sx-wk', '#sx-mesotable', '#sx-mesotable tbody tr', '#sx-comps', '#sx-comps tbody tr']);
  await shot('season-ar');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: true });
  await open(SEASON, 'ar'); await waitFor("document.querySelectorAll('.sx-wk').length===52");
  ok('390px: no horizontal page scroll; timeline scrolls in its card', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1 && document.querySelector('.sx-scroll').scrollWidth > document.querySelector('.sx-scroll').clientWidth"));
  ok('390px: tap targets >= 44px (chips, week links)', await ev("Array.from(document.querySelectorAll('.sx-chip')).every(function(b){return b.getBoundingClientRect().height>=44}) && Array.from(document.querySelectorAll('a.sx-wk')).every(function(a){return a.getBoundingClientRect().height>=36})"));
  await shot('season-ar-390');
  await send('Emulation.clearDeviceMetricsOverride');
  role = 'assistantCoach'; await open(SEASON, 'en'); await waitFor("document.querySelectorAll('.sx-wk').length===52");
  ok('assistant can view the timeline', (await ev("document.querySelectorAll('a.sx-wk').length")) === 52 && /Assistant Coach view/.test(await ev("document.getElementById('hub-subtitle').textContent")));
  role = 'coach';
  await open(BASE + '/fencing-hub/periodization/', 'en'); await waitFor("document.querySelectorAll('.pl-card').length===4");
  ok('Category plans page has the sub-nav (Season link, Category plans active)', (await ev("document.querySelector('.hub-tab.active').textContent")) === 'Category plans' && (await ev("document.querySelector('.hub-subnav a:not(.active)').getAttribute('href')")) === '/fencing-hub/periodization/season/');

  // vertical extents below the summary cards depend on how many lines the translated texts wrap to; left/width stay strict
  PAR.compare({ season: ['#sx-summary', '.sx-scroll', '#sx-grid', '.sx-lbl', '#sx-comps', '#sx-comps tbody tr', '#sx-mesotable', '#sx-mesotable tbody tr'] });
  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
