// Real Chrome (CDP): Athlete Profiles - Roster (fencing-hub/athlete-profiles/) and Athlete Profile (.../athlete/?uid=) with a stubbed gate and a
// fake Firestore that records every read and write. Run with the repo served on :5500 (see home.js header).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9453; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 230))); };

function buildFixture() {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 70);
  var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - t0.getDay());   // the SUNDAY on or before
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  function ago(n) { return iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n)); }
  var y = mon.getFullYear(), key = y + '-' + String((y + 1) % 100).padStart(2, '0');
  var phases = []; function run(p, n) { for (var i = 0; i < n; i++) phases.push(p); }
  run('off', 2); run('prep', 8); run('phys', 5); run('precomp', 3); run('comp', 5); run('trans', 2); while (phases.length < 52) phases.push('none');
  var docs = {};
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'o1', assignedAthletes: null };
  docs['users/as1'] = { name: 'Assist Coach', role: 'assistantCoach', orgId: 'o1', coachId: 'u1' };
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC', location: 'Riyadh', templateId: 'T1', dob: '2005-03-04', hand: 'R', nationality: 'KSA', club: 'Riyadh FC', fieLicence: 'FIE-1', rankWorld: 120, rankNational: 3, heightCm: 181, reachCm: 185 };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'C', location: 'Dammam', templateId: 'T1' };
  docs['users/a3'] = { name: 'Cesar Forked', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC', location: 'Riyadh', templateId: 'T1' };
  docs['users/a4'] = { name: 'Dina Junior', role: 'athlete', orgId: 'o1', team: 'U20', programme: 'Academy', location: 'Dammam', templateId: null };
  docs['users/a5'] = { name: 'Eman Nogroup', role: 'athlete', orgId: 'o1', team: null, programme: null, location: null, templateId: 'GONE' };
  docs['users/a6'] = { name: 'Faisal Academy', role: 'athlete', orgId: 'o1', team: 'U17', programme: 'Academy', location: 'Riyadh', templateId: null };
  docs['seasonTemplates/o1/templates/T1'] = { name: 'Senior Plan', team: 'Senior', isDefault: false, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {},
    competitions: [{ id: 'c1', title: 'Gulf Open', location: 'Doha', startDate: wk(12, 4), endDate: wk(12, 6), importance: 5, priority: 'A' }, { id: 'c2', title: 'Riyadh Cup', startDate: wk(20, 2), endDate: wk(20, 3), importance: 3 }], camps: [{ id: 'k1', title: 'Team Camp', startDate: wk(5, 0), endDate: wk(5, 4) }, { id: 'k2', title: 'Removed Camp', startDate: wk(8, 0), endDate: wk(8, 2) }] };
  docs['seasonTemplates/o1/templates/T2'] = { name: 'Default Plan', team: 'U20', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'prep'; }), competitions: [], camps: [] };
  docs['athleteSeasonOverrides/a3'] = { name: 'Cesar fork', startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'comp'; }), competitions: [], camps: [] };
  docs['athleteAdjustments/o1/athletes/a1'] = { athleteUid: 'a1', addCompetitions: [{ id: 'own1', name: 'Home Open', date: wk(18, 2), priority: 'B' }], skipCompetitionIds: ['c2'], competitionPriority: { c1: 'B' }, skipCampIds: ['k2'], addCamps: [{ id: 'ic1', title: 'Own Camp', location: '', startDate: wk(15, 0), endDate: wk(15, 3) }], campOverrides: { k1: { title: 'Team Camp (edited)', location: '', startDate: wk(5, 0), endDate: wk(5, 4) } }, updatedBy: 'u1' };
  docs['athleteAdjustments/o1/athletes/a1/days/' + wk(4, 2)] = { athleteUid: 'a1', date: wk(4, 2), sessions: [], reason: 'Rest', updatedBy: 'u1' };
  docs['athleteAdjustments/o1/athletes/a4'] = { athleteUid: 'a4', addCompetitions: [{ id: 'own4', name: 'Junior Cup', date: wk(10, 3), priority: 'C' }], skipCompetitionIds: [], competitionPriority: {}, updatedBy: 'u1' };   // adjustments doc, no athletePlans doc
  var base = 'athletePlans/o1/athletes/';
  docs[base + 'a1/seasons/' + key] = { orgId: 'o1', athleteUid: 'a1', seasonKey: key, status: 'approved', approvedAt: { seconds: 1767225600 }, updatedAt: { seconds: 1767225600 }, updatedBy: 'u1',
    competitionObjectives: [{ text: 'Medal at the Gulf Open', competitionId: 'c1' }, { text: 'Top 16 at a World Cup', competitionId: null }],
    devPriorities: [{ pillar: 'physical', text: 'Leg power', target: 'CMJ +3 cm', reviewDate: wk(14, 1), status: 'on_track' }, { pillar: 'tactical', text: 'Counter-attack', target: 'Win 60% of priority bouts', reviewDate: '', status: 'at_risk' }] };
  docs[base + 'a2/seasons/' + key] = { orgId: 'o1', athleteUid: 'a2', seasonKey: key, status: 'draft', updatedAt: { seconds: 1767312000 }, updatedBy: 'u1', competitionObjectives: [{ text: 'Reach the final', competitionId: null }] };
  function rec(id, back, type, marks) { docs['attendance/o1/records/' + id] = { date: ago(back), time: '09:00', type: type, title: 'S ' + id, marks: marks }; }
  rec('f1', 2, 'fencing', { a1: { s: 'P' }, a2: { s: 'P' }, a3: { s: 'L' }, a4: { s: 'A' }, a5: { s: 'E' } });
  rec('f2', 4, 'fencing', { a1: { s: 'A' }, a2: { s: 'P' }, a3: { s: 'I' }, a4: { s: 'P' } });
  rec('s1', 3, 'sc', { a1: { s: 'P' }, a2: { s: 'E' }, a3: { s: 'A' } });
  rec('s2', 6, 'sc', { a1: { s: 'L' } });
  rec('old', 40, 'fencing', { a1: { s: 'A' }, a2: { s: 'A' } });
  return { docs: docs, key: key, wk: wk, ago: ago };
}
const FAKE_GATE = (role, uid) => `
(function () {
  var buildFixture = ${buildFixture.toString()};
  var FX = buildFixture();
  window.__docs = JSON.parse(JSON.stringify(FX.docs));
  window.__writes = []; window.__reads = []; window.__failNext = false;
  window.__confirms = []; window.__confirmAnswer = true; window.confirm = function (m) { window.__confirms.push(String(m)); return window.__confirmAnswer; };   // every confirm is recorded; the answer is set by the test
  function ser(d) { var o = {}; Object.keys(d).forEach(function (k) { var v = d[k]; o[k] = (v && v.isEqual && v.isEqual(firebase.firestore.FieldValue.delete())) ? '__DELETE__' : JSON.parse(JSON.stringify(v === undefined ? null : v)); }); return o; }   // FieldValue.delete() is recorded as '__DELETE__'
  function merged(base, o) { var m = Object.assign({}, base || {}); Object.keys(o).forEach(function (k) { if (o[k] === '__DELETE__') delete m[k]; else m[k] = o[k]; }); return m; }
  function snap(p, data) { return { id: p.split('/').pop(), exists: !!data, data: function () { return JSON.parse(JSON.stringify(data)); } }; }
  function direct(prefix) { return Object.keys(window.__docs).filter(function (k) { return k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0; }); }
  function mkdoc(p) { return { path: p, collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { window.__reads.push(p); return Promise.resolve(snap(p, window.__docs[p] || null)); },
    set: function () { window.__writes.push({ op: 'set', path: p }); return Promise.resolve(); },
    update: function (d) { var sd = ser(d); window.__writes.push({ op: 'update', path: p, data: sd });
      if (window.__failNext) { window.__failNext = false; return Promise.reject(new Error('network down')); }
      if (window.__denyAll || (window.__denyPlan && sd.templateId !== undefined) || (window.__denyCombined && sd.team !== undefined && typeof sd.templateId === 'string')) return Promise.reject({ code: 'permission-denied', message: 'Missing or insufficient permissions.' });   // what a project with older / stricter rules answers
      window.__docs[p] = merged(window.__docs[p], sd); return Promise.resolve(); },
    delete: function () { window.__writes.push({ op: 'delete', path: p }); return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + id); }, add: function () { window.__writes.push({ op: 'add', path: p }); return Promise.resolve(); },
      where: function (f, op, v) { return mkcol(p, wheres.concat([[f, op, v]])); }, orderBy: function () { return q; }, limit: function () { return q; },
      get: function () { window.__reads.push(p + '?' + JSON.stringify(wheres));
        var keys = direct(p).filter(function (k) { var x = window.__docs[k]; return wheres.every(function (w) { var a = x[w[0]]; return w[1] === '==' ? a === w[2] : w[1] === '>=' ? a >= w[2] : w[1] === '<=' ? a <= w[2] : true; }); });
        var docs = keys.map(function (k) { return snap(k, window.__docs[k]); }); return Promise.resolve({ docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }); } };
    return q; }
  window.db = { collection: function (c) { return mkcol(c); },
    runTransaction: function (fn) { var staged = []; var tx = { get: function (r) { return r.get(); }, set: function (r, d, o) { staged.push([r, d, o]); return tx; } };
      return Promise.resolve(fn(tx)).then(function (v) { return Promise.all(staged.map(function (x) { return x[0].set(x[1], x[2]); })).then(function () { return v; }); }); },
    batch: function () { var ops = []; return { set: function () {}, delete: function () {}, update: function (ref, d) { ops.push([ref.path, ser(d)]); }, commit: function () { ops.forEach(function (o) { window.__writes.push({ op: 'batchUpdate', path: o[0], data: o[1] }); window.__docs[o[0]] = merged(window.__docs[o[0]], o[1]); }); return Promise.resolve(); } }; } };
  window.ADA_USER = { uid: '${uid}', role: '${role}', orgId: 'o1', name: '${role === 'coach' ? 'Head Coach' : 'Assist Coach'}', email: 'c@x', discipline: 'fencing', assignedAthletes: null, coachId: ${role === 'coach' ? 'null' : "'u1'"} };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

const FX = buildFixture(), KEY = FX.key, AGO = FX.ago;
const todayISO = AGO(0);
const ageOf = (dob) => { const [y, m, d] = dob.split('-').map(Number), n = new Date(); let a = n.getFullYear() - y; if (n.getMonth() + 1 < m || (n.getMonth() + 1 === m && n.getDate() < d)) a--; return a; };

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpa-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {}; let role = 'coach'; const errors = [];
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data);
    if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
    if (m.method === 'Fetch.requestPaused') { const u = m.params.request.url;
      if (/auth-gate\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(FAKE_GATE(role, role === 'coach' ? 'u1' : 'as1')).toString('base64') });
      else if (/pwa-register|\/sw\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 404, body: '' });
      else send('Fetch.continueRequest', { requestId: m.params.requestId }); }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval error'); return r.result.result.value; };
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(150); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const PAR = require('./parity')(ev, ok);
  const ROSTER = BASE + '/fencing-hub/athlete-profiles/', PROFILE = BASE + '/fencing-hub/athlete-profiles/athlete/';
  const prep = async (lang, cat) => { await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(250); await ev("localStorage.clear(); localStorage.setItem('hub.lang','" + (lang || 'en') + "');" + (cat === undefined ? "localStorage.setItem('ts:periodization:seasonCategory','Senior');" : cat ? "localStorage.setItem('ts:periodization:seasonCategory','" + cat + "');" : '') + " true"); };
  const openRoster = async (lang, cat) => { await prep(lang, cat); await send('Page.navigate', { url: ROSTER }); await sleep(500); await waitFor("document.querySelectorAll('.rs-card').length>0 && !/…/.test(document.getElementById('rs-grid').textContent)", 20000); await sleep(200); };
  const openProfile = async (uid, lang, keep) => { if (!keep) await prep(lang); await send('Page.navigate', { url: PROFILE + '?uid=' + uid }); await sleep(500); await waitFor("document.getElementById('ap-body').style.display==='block' || /not found/i.test(document.getElementById('ap-status').textContent)", 20000); await sleep(200); };
  const exists = s => ev("!!document.querySelector('" + s + "')");
  const txt = s => ev("(document.querySelector('" + s + "')||{textContent:''}).textContent.replace(/\\s+/g,' ').trim()");
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const cards = () => ev("Array.from(document.querySelectorAll('.rs-card')).map(function(c){return c.querySelector('.rs-name').textContent}).join()");
  const setF = (id, v) => ev("(function(){var e=document.getElementById('" + id + "');e.value=" + JSON.stringify(v) + ";e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  const fld = name => "document.querySelector('#ap-form [name=\"" + name + "\"]')";
  const setFld = (name, v) => ev("(function(){var e=" + fld(name) + ";e.value=" + JSON.stringify(v) + ";e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");

  // ===================== Roster, head coach =====================
  role = 'coach'; await openRoster('en');
  ok('sub-nav "Roster | Groups": Roster is active and enabled (a link), Groups is a link; no "Coming soon" anywhere', (await ev("Array.from(document.querySelectorAll('.hub-tab')).map(function(a){return a.textContent.trim()+(a.classList.contains('active')?'*':'')+'@'+a.getAttribute('href')}).join('|')")) === 'Roster*@/fencing-hub/athlete-profiles/|Groups@/fencing-hub/athlete-profiles/groups/' && !/Coming soon/i.test(await txt('body')));
  await PAR.subnavAt(send, 'roster page sub-nav');
  ok('header: title "Athlete Profiles" + counts line: 6 athletes · by programme (SOTC 2 · Reserve 3 · No programme 1)', (await txt('.hub-title')) === 'Athlete Profiles' && (await txt('#rs-counts')) === '6 athletes · By programme: SOTC 2 · Reserve 3 · No programme 1', await txt('#rs-counts'));
  ok('filter bar: Team (All + Senior/U20/U17/U14 + No team), Programme, Location, name search, Reset; Team defaults to the shared remembered category (Senior)', (await ev("Array.from(document.querySelectorAll('#rs-team option')).map(function(o){return o.textContent}).join()")) === 'All,Senior,U20,U17,U14,No team' && (await ev("document.getElementById('rs-team').value")) === 'Senior' && (await ev("Array.from(document.querySelectorAll('#rs-prog option')).map(function(o){return o.textContent}).join()")) === 'All,SOTC,Reserve,No programme' && (await ev("Array.from(document.querySelectorAll('#rs-loc option')).map(function(o){return o.textContent}).join()")) === 'All,Dammam,Riyadh,No location' && await ev("!!document.getElementById('rs-q') && !!document.getElementById('rs-reset')"));
  ok('Team = Senior: the 3 Senior athletes, sorted by name; "Showing 3 of 6"', (await cards()) === 'Ali Senior,Bader Senior,Cesar Forked' && (await txt('#rs-shown')) === 'Showing 3 of 6');
  ok('card data: initials avatar, name, "team · location", programme tag', await ev("(function(){var c=document.querySelector('.rs-card[data-uid=a1]');return c.querySelector('.rs-av').textContent==='AS'&&c.querySelector('.rs-name').textContent==='Ali Senior'&&c.querySelector('.rs-sub').textContent==='Senior · Riyadh'&&c.querySelector('.rs-tag').textContent==='SOTC'})()"));
  const att = uid => ev("document.querySelector('.rs-card[data-uid=" + uid + "] .rs-att').textContent + '|' + document.querySelector('.rs-card[data-uid=" + uid + "] .rs-att').className");
  ok('attendance % (last 30 days, P / (P + A); I, T and legacy E left out, legacy L = P): Ali 75% (P,A,P,L), Bader 100% (P,P,E), Cesar 50% (L,I,A); the 40-day-old record is ignored; below 80% is highlighted', (await att('a1')) === '75%|rs-att low' && (await att('a2')) === '100%|rs-att' && (await att('a3')) === '50%|rs-att low', [await att('a1'), await att('a2'), await att('a3')]);
  ok('plan status from athletePlans of the current season: Ali Approved (date), Bader Draft (date), Cesar Not started (no date)', await ev("(function(){var s=function(u){return document.querySelector('.rs-card[data-uid='+u+'] .rs-chipst')};return s('a1').dataset.status==='approved'&&/Approved/.test(s('a1').textContent)&&/\\d/.test(s('a1').textContent)&&s('a2').dataset.status==='draft'&&/Draft/.test(s('a2').textContent)&&/\\d/.test(s('a2').textContent)&&s('a3').dataset.status==='none'&&s('a3').textContent==='Not started'})()"));
  ok('"Open profile" -> athlete/?uid=<uid>, >= 44px', await ev("Array.from(document.querySelectorAll('a.rs-open')).every(function(a,i){var r=a.getBoundingClientRect();return a.textContent==='Open profile'&&a.getAttribute('href')==='/fencing-hub/athlete-profiles/athlete/?uid='+['a1','a2','a3'][i]&&r.height>=43.5})"));
  const reads = await ev('JSON.stringify(window.__reads)').then(JSON.parse);
  ok('efficient loading: ONE users query, ONE attendance query for the 30 days (date >= and <=), one athletePlans doc read per athlete', reads.filter(r => /^users\?/.test(r)).length === 1 && reads.filter(r => /^attendance\/o1\/records\?/.test(r)).length === 1 && reads.filter(r => /^athletePlans\/o1\/athletes\/a\d\/seasons\/\d{4}-\d{2}$/.test(r)).length >= 5 && reads.filter(r => /^athletePlans/.test(r)).length <= 6 && /"date",">=","/.test(reads.filter(r => /^attendance/.test(r))[0]), reads.filter(r => /^attendance|^users\?/.test(r)).join(' | '));
  await setF('rs-team', ''); await sleep(100);
  ok('Team = All: all 6 athletes; no-group athlete shows "No team · No location", no programme tag text "No programme", attendance "–" when no P or A mark (a6 none, a5 only a legacy E)', (await cards()) === 'Ali Senior,Bader Senior,Cesar Forked,Dina Junior,Eman Nogroup,Faisal Academy' && (await txt('.rs-card[data-uid=a5] .rs-sub')) === 'No team · No location' && (await txt('.rs-card[data-uid=a5] .rs-tag')) === 'No programme' && (await att('a6')) === '–|rs-att' && (await att('a5')) === '–|rs-att');
  ok('an athlete without any plan (deleted template) shows "Not started"; a U20 athlete follows the default plan and is "Not started" as well', (await txt('.rs-card[data-uid=a5] .rs-chipst')) === 'Not started' && (await txt('.rs-card[data-uid=a4] .rs-chipst')) === 'Not started');
  await setF('rs-prog', 'Reserve'); ok('Programme = Reserve (legacy C and Academy read as Reserve): Bader, Dina and Faisal', (await cards()) === 'Bader Senior,Dina Junior,Faisal Academy' && (await txt('#rs-shown')) === 'Showing 3 of 6');
  await setF('rs-loc', 'Riyadh'); ok('+ Location = Riyadh: Faisal only (filters combine)', (await cards()) === 'Faisal Academy');
  await setF('rs-prog', ''); await setF('rs-loc', ''); await setF('rs-q', '  ESAR '); ok('name search is case-insensitive and trimmed: "ESAR" -> Cesar', (await cards()) === 'Cesar Forked');
  await setF('rs-q', 'zzz'); ok('no match: a message and no cards', (await cards()) === '' && /No athletes match/.test(await txt('#rs-status')));
  await ev("document.getElementById('rs-reset').click(); true"); await sleep(100);
  ok('Reset: all filters cleared (all 6 athletes)', (await cards()).split(',').length === 6 && (await ev("document.getElementById('rs-q').value+document.getElementById('rs-team').value")) === '');
  await setF('rs-team', '__none__'); ok('Team = No team: Eman', (await cards()) === 'Eman Nogroup');
  await setF('rs-team', 'U17'); ok('picking a team remembers it as the shared category (the Season / Weekly plan pages open on it)', (await ev("localStorage.getItem('ts:periodization:seasonCategory')")) === 'U17');
  ok('the roster page wrote nothing', (await writes()).length === 0);

  // ===================== Groups page sub-nav =====================
  await prep('en'); await send('Page.navigate', { url: BASE + '/fencing-hub/athlete-profiles/groups/' }); await sleep(900);
  ok('Groups page: sub-nav is "Roster | Groups", Roster is a working link to the roster, Groups is active; no "Coming soon" tag anywhere on the page', (await ev("Array.from(document.querySelectorAll('.hub-tab')).map(function(a){return a.textContent.trim()+(a.classList.contains('active')?'*':'')+'@'+(a.getAttribute('href')||'')+(a.getAttribute('aria-disabled')||'')}).join('|')")) === 'Roster@/fencing-hub/athlete-profiles/|Groups*@/fencing-hub/athlete-profiles/groups/' && !/Coming soon/i.test(await txt('body')) && (await ev("document.querySelectorAll('.ag-tab-tag').length")) === 0);
  await PAR.subnavAt(send, 'groups page sub-nav');
  ok('Home: the "Athlete Profiles" card opens the roster', await ev("fetch('/fencing-hub/').then(function(r){return r.text()}).then(function(t){return t.indexOf(\"href: '/fencing-hub/athlete-profiles/'\")>-1 && t.indexOf(\"id: 'athletes',     href: '/fencing-hub/athlete-profiles/groups/'\")<0})"));

  // ===================== Groups page: translated, behaviour and stored values unchanged =====================
  const openGroups = async (lang) => { await prep(lang); await send('Page.navigate', { url: BASE + '/fencing-hub/athlete-profiles/groups/' }); await sleep(500); await waitFor("document.querySelectorAll('#ag-body tr').length===6", 20000); await sleep(250); };
  const gtabs = () => ev("Array.from(document.querySelectorAll('.hub-tab')).map(function(a){return a.textContent.trim()+(a.classList.contains('active')?'*':'')}).join('|')");
  await openGroups('en');
  ok('Groups EN: <html lang="en" dir="ltr">, English words (title, tabs, count, table headers, bulk bar), the EN | عربي toggle is there', (await ev('document.documentElement.dir + document.documentElement.lang')) === 'ltren' && (await gtabs()) === 'Roster|Groups*' && (await txt('.hub-title')) === 'Athlete Profiles' && (await txt('#ag-count')) === '6 athletes · 1 unassigned' && (await ev("Array.from(document.querySelectorAll('.ag-table thead th')).slice(1).map(function(h){return h.textContent}).join()")) === 'Athlete,Team,Programme,Location' && /Apply to selected/.test(await txt('#ag-bulk-apply')) && (await ev("document.querySelectorAll('.hub-lang-btn').length")) === 2 && (await txt('#hub-subtitle')) === 'Epee Team · Head Coach view');
  ok('Groups EN: chips All · Senior · U20 · U17 · U14 · Unassigned; bulk selects "Team: (no change)", "Team: clear"', (await ev("Array.from(document.querySelectorAll('#ag-chips .ag-chip')).map(function(b){return b.textContent}).join()")) === 'All,Senior,U20,U17,U14,Unassigned' && (await ev("Array.from(document.querySelectorAll('#ag-bulk-team option')).slice(0,2).map(function(o){return o.textContent}).join()")) === 'Team: (no change),Team: clear');
  await ev("hubSetLang('ar'); true"); await sleep(400);
  ok('Groups AR (language toggle): <html lang="ar" dir="ltr">; Arabic title, tabs, counts, table headers, bulk bar, chips (All / Unassigned); names and team names stay Latin', (await ev('document.documentElement.dir + document.documentElement.lang')) === 'ltrar' && (await gtabs()) === 'القائمة|المجموعات*' && /ملفات اللاعبين/.test(await txt('.hub-title')) && (await txt('#ag-count')) === '6 لاعبًا · 1 غير معيّن' && (await ev("Array.from(document.querySelectorAll('.ag-table thead th')).slice(1).map(function(h){return h.textContent}).join()")) === 'اللاعب,الفريق,البرنامج,الموقع' && (await ev("Array.from(document.querySelectorAll('#ag-chips .ag-chip')).map(function(b){return b.textContent}).join()")) === 'الكل,Senior,U20,U17,U14,غير معيّن' && /تطبيق على المحدد/.test(await txt('#ag-bulk-apply')) && /Ali Senior/.test(await txt('#ag-row-a1')) && (await ev("Array.from(document.querySelectorAll('#ag-bulk-team option')).slice(0,2).map(function(o){return o.textContent}).join()")) === 'الفريق: (بلا تغيير),الفريق: مسح');
  ok('Groups AR: option LABELS are Arabic but the stored VALUES are unchanged (programme SOTC / Reserve, locations Dammam / Riyadh, teams)', (await ev("Array.from(document.querySelectorAll('#ag-sel-a1-programme option')).map(function(o){return o.value}).join()")) === ',SOTC,Reserve' && (await ev("Array.from(document.querySelectorAll('#ag-sel-a1-location option')).map(function(o){return o.value}).join()")) === ',Dammam,Riyadh' && (await ev("Array.from(document.querySelectorAll('#ag-sel-a1-team option')).map(function(o){return o.value}).join()")) === ',Senior,U20,U17,U14' && (await ev("document.getElementById('ag-sel-a1-programme').value")) === 'SOTC' && (await ev("document.getElementById('ag-sel-a1-location').selectedOptions[0].textContent")) !== 'Riyadh', await ev("document.getElementById('ag-sel-a1-location').selectedOptions[0].textContent"));
  await setF('ag-sel-a1-team', 'U20'); await waitFor('window.__writes.length===1'); await sleep(150);
  gwr = await writes();
  ok('Groups AR: changing a team writes the Latin stored value and the team\'s plan in ONE update() on users/a1 {team:"U20", templateId:"T2"} (after the Arabic individual-plan confirm); the row note is Arabic ("تم الحفظ")', gwr.length === 1 && gwr[0].op === 'update' && gwr[0].path === 'users/a1' && JSON.stringify(gwr[0].data) === '{"team":"U20","templateId":"T2"}' && (await ev('window.__confirms.length')) === 1 && /Senior Plan/.test(await ev('window.__confirms[0]')) && /Default Plan/.test(await ev('window.__confirms[0]')) && /[\u0600-\u06FF]/.test(await ev('window.__confirms[0]')) && /تم الحفظ/.test(await txt('#ag-state-a1')), JSON.stringify(gwr));
  await ev("document.querySelector('#ag-row-a2 input[type=checkbox]').click(); document.querySelector('#ag-row-a3 input[type=checkbox]').click(); true"); await setF('ag-bulk-prog', 'Reserve');
  ok('Groups AR: the bulk bar counts the selection in Arabic ("تم تحديد 2")', (await txt('#ag-bulk-n')) === 'تم تحديد 2');
  await ev("document.getElementById('ag-bulk-apply').click(); true"); await waitFor('window.__writes.length===3'); await sleep(200); gwr = await writes();
  ok('Groups AR: bulk apply writes the stored value for both athletes (programme "Reserve" only; team / location untouched) and the status is Arabic', gwr.length === 3 && gwr.slice(1).every(x => x.op === 'batchUpdate' && JSON.stringify(x.data) === '{"programme":"Reserve"}') && gwr.slice(1).map(x => x.path).sort().join() === 'users/a2,users/a3' && /تم حفظ 2 لاعبين/.test(await txt('#ag-bulk-status')), await txt('#ag-bulk-status'));
  await ev("hubSetLang('en'); true"); await sleep(300);
  ok('Groups: switching back to English re-translates the bulk status ("Saved 2 athletes.") and the selections keep their stored values', (await txt('#ag-bulk-status')) === 'Saved 2 athletes.' && (await ev("document.getElementById('ag-sel-a2-programme').value")) === 'Reserve' && (await txt('#ag-count')) === '6 athletes · 1 unassigned');
  await ev("hubSetLang('ar'); Array.from(document.querySelectorAll('#ag-chips .ag-chip')).pop().click(); true"); await sleep(250);
  ok('Groups AR: the "غير معيّن" (Unassigned) chip filters to athletes without a team; the count line says so in Arabic; the filter survives a language switch', (await ev("Array.from(document.querySelectorAll('#ag-body tr .ag-name')).map(function(n){return n.textContent}).join()")) === 'Eman Nogroup' && /عرض 1 \(غير معيّن\)/.test(await txt('#ag-count')) && (await ev("hubSetLang('en'); Array.from(document.querySelectorAll('#ag-body tr .ag-name')).length")) === 1);
  ok('Groups wrote only users team / programme updates (no other write)', (await writes()).every(x => /^users\/a\d$/.test(x.path) && (x.op === 'update' || x.op === 'batchUpdate')));
  await ev("hubSetLang('en'); true");

  // ===================== Groups: setting the Team attaches the athlete to that team's plan (templateId in the SAME write) =====================
  // fixture: plans T1 = Senior plan ("Senior Plan"), T2 = U20 plan and the org default ("Default Plan"); U17 / U14 have none. Ali (a1) has an individual plan (athleteAdjustments doc).
  const sortedJson = o => JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]]));
  const confirms = () => ev('JSON.stringify(window.__confirms)').then(JSON.parse);
  const setConfirm = v => ev('window.__confirmAnswer = ' + v + '; true');
  const selVal = (id) => ev("document.getElementById('" + id + "').value");
  const rdLog = () => ev('JSON.stringify(window.__reads)').then(JSON.parse);
  role = 'coach'; await openGroups('en');
  ok('Groups loads the plans and who has an individual plan (rdLog seasonTemplates + athleteAdjustments of the org)', (await rdLog()).some(x => x === 'seasonTemplates/o1/templates?[]') && (await rdLog()).some(x => x === 'athleteAdjustments/o1/athletes?[]'), (await rdLog()).join(' | '));
  await setF('ag-sel-a2-team', 'U20'); await waitFor('window.__writes.length===1'); await sleep(150);
  let gw = await writes();
  ok('single Team select (athlete without an individual plan): ONE update() users/a2 {team:"U20", templateId:"T2"}, no confirm', gw.length === 1 && gw[0].op === 'update' && gw[0].path === 'users/a2' && sortedJson(gw[0].data) === sortedJson({ team: 'U20', templateId: 'T2' }) && (await confirms()).length === 0 && /Saved/.test(await txt('#ag-state-a2')), JSON.stringify(gw));
  await setF('ag-sel-a3-team', 'U14'); await waitFor('window.__writes.length===2'); await sleep(150);
  gw = await writes();
  ok('a team WITHOUT a plan (U14): templateId is DELETED in the same update; the warning "U14 has no plan yet — Cesar Forked follows the default plan until you create one." stays on the row', gw.length === 2 && gw[1].path === 'users/a3' && sortedJson(gw[1].data) === sortedJson({ team: 'U14', templateId: '__DELETE__' }) && (await txt('#ag-state-a3')) === 'U14 has no plan yet — Cesar Forked follows the default plan until you create one.' && (await ev("document.getElementById('ag-state-a3').className")) === 'ag-state warn', JSON.stringify(gw[1]));
  ok('the in-memory athlete follows the write: a3 now has no templateId (a later move compares against it)', (await ev("findAthlete('a3').templateId === null && findAthlete('a2').templateId === 'T2'")));
  // individual-plan athlete: confirm; Cancel writes nothing and the select goes back
  await setConfirm(false); await setF('ag-sel-a1-team', 'U20'); await sleep(400);
  let cf = await confirms();
  ok('individual-plan athlete (Ali, Senior Plan -> U20 plan): the confirm says "Ali Senior has an individual plan based on the Senior Plan plan. Move to the Default Plan plan?"', cf.length === 1 && cf[0] === 'Ali Senior has an individual plan based on the Senior Plan plan. Move to the Default Plan plan?', cf[0]);
  ok('Cancel = nothing written (still 2 writes in total), the Team select is back at Senior, the athlete is unchanged', (await writes()).length === 2 && (await selVal('ag-sel-a1-team')) === 'Senior' && (await ev("findAthlete('a1').team === 'Senior' && findAthlete('a1').templateId === 'T1'")) && (await txt('#ag-state-a1')) === '');
  await setConfirm(true); await setF('ag-sel-a1-team', 'U20'); await waitFor('window.__writes.length===3'); await sleep(150);
  gw = await writes();
  ok('OK on the confirm writes team + templateId together: users/a1 {team:"U20", templateId:"T2"}', gw.length === 3 && gw[2].path === 'users/a1' && sortedJson(gw[2].data) === sortedJson({ team: 'U20', templateId: 'T2' }) && (await confirms()).length === 2, JSON.stringify(gw[2]));
  ok('programme / location changes never ask and never touch templateId: users/a2 {programme:"Reserve"} only', await (async () => { await setF('ag-sel-a2-programme', 'Reserve'); await waitFor('window.__writes.length===4'); const w = (await writes())[3]; return w.path === 'users/a2' && JSON.stringify(w.data) === '{"programme":"Reserve"}' && (await confirms()).length === 2; })());
  await setF('ag-sel-a2-team', ''); await waitFor('window.__writes.length===5'); await sleep(150);
  ok('clearing the Team writes {team:null, templateId:delete} in ONE update (no team = the org default); no confirm for an athlete without an individual plan, and no "no plan yet" warning', (await writes())[4].path === 'users/a2' && sortedJson((await writes())[4].data) === sortedJson({ team: null, templateId: '__DELETE__' }) && (await confirms()).length === 2 && (await ev("findAthlete('a2').team === null && findAthlete('a2').templateId === null")) && !/no plan yet/.test(await txt('#ag-state-a2')));
  // clearing the Team of an individual-plan athlete: same confirm as any plan move (fresh page: Ali is on the Senior plan T1, the default is T2)
  await openGroups('en'); await setConfirm(false); await setF('ag-sel-a1-team', ''); await sleep(400); cf = await confirms();
  ok('clearing the Team of an individual-plan athlete asks first: "Ali Senior has an individual plan based on the Senior Plan plan. Move to the Default Plan plan?"; Cancel = nothing written, the select is back at Senior', cf.length === 1 && cf[0] === 'Ali Senior has an individual plan based on the Senior Plan plan. Move to the Default Plan plan?' && (await writes()).length === 0 && (await selVal('ag-sel-a1-team')) === 'Senior', cf[0]);
  await setConfirm(true); await setF('ag-sel-a1-team', ''); await waitFor('window.__writes.length===1'); await sleep(150);
  ok('OK writes users/a1 {team:null, templateId:delete} in ONE update', (await writes())[0].path === 'users/a1' && sortedJson((await writes())[0].data) === sortedJson({ team: null, templateId: '__DELETE__' }) && (await ev("findAthlete('a1').templateId === null")));
  // ---- rules that refuse the one-write form (permission-denied): fallback to two writes, and a message that names the failing field
  const stateOf = id => ev("document.getElementById('ag-state-" + "' + " + JSON.stringify(id) + ").textContent");
  await openGroups('en'); await ev('window.__denyCombined = true; true'); await setF('ag-sel-a6-team', 'Senior'); await waitFor('window.__writes.length===3', 6000); await sleep(200);
  gw = await writes();
  ok('combined {team, templateId} refused (permission-denied) -> retried as TWO single-purpose writes: {team} then {templateId}; the row says Saved, no error, the athlete is updated',
    gw.length === 3 && sortedJson(gw[0].data) === sortedJson({ team: 'Senior', templateId: 'T1' }) && sortedJson(gw[1].data) === sortedJson({ team: 'Senior' }) && sortedJson(gw[2].data) === sortedJson({ templateId: 'T1' }) && /Saved/i.test(await stateOf('a6')) && (await ev("findAthlete('a6').team === 'Senior' && findAthlete('a6').templateId === 'T1'")), JSON.stringify(gw.map(w => w.data)) + ' | ' + await stateOf('a6'));
  await ev('window.__denyCombined = false; window.__denyAll = true; window.__writes.length = 0; true'); await setF('ag-sel-a4-team', 'Senior'); await waitFor("document.getElementById('ag-state-a4').className.indexOf('err')>=0", 6000);
  ok('every write refused: the retry names the narrowest failing field, "Permission denied on: Team" (not a bare "Missing or insufficient permissions"), and the select goes back to U20',
    /Permission denied on: Team\. /.test(await stateOf('a4')) && !/Missing or insufficient/.test(await stateOf('a4')) && (await selVal('ag-sel-a4-team')) === 'U20', await stateOf('a4'));
  await ev('window.__denyAll = false; window.__denyPlan = true; window.__writes.length = 0; true'); await setF('ag-sel-a4-team', 'Senior'); await waitFor("document.getElementById('ag-state-a4').className.indexOf('err')>=0", 6000);
  ok('team saved but the plan write refused: the row names "Plan (templateId)" and the select KEEPS the saved team (Senior)', /Permission denied on: Plan \(templateId\)/.test(await stateOf('a4')) && (await selVal('ag-sel-a4-team')) === 'Senior', await stateOf('a4'));
  await ev('window.__denyPlan = false; window.__denyAll = true; true');
  await setF('ag-sel-a2-programme', 'SOTC'); await waitFor("document.getElementById('ag-state-a2').className.indexOf('err')>=0", 6000);
  ok('a refused programme save names the field: "Permission denied on: Programme"', /Permission denied on: Programme/.test(await stateOf('a2')), await stateOf('a2'));
  await ev('window.__denyAll = false; true');
  // bulk
  await openGroups('en');
  await ev("['a1','a2'].forEach(function(u){document.querySelector('#ag-row-'+u+' input[type=checkbox]').click()}); true"); await setF('ag-bulk-team', 'U20'); await setF('ag-bulk-prog', 'Reserve'); await setConfirm(false);
  await ev("document.getElementById('ag-bulk-apply').click(); true"); await sleep(500); cf = await confirms();
  ok('bulk Team change: ONE confirm that lists the athletes with an individual plan separately (only Ali, with his current plan) and the target plan', cf.length === 1 && /1 selected athlete\(s\) have an individual plan based on another plan:\nAli Senior \(Senior Plan\)\n\nMove them to the Default Plan plan\? Cancel = nothing is saved\./.test(cf[0]) && cf[0].indexOf('Bader') < 0, cf[0]);
  ok('bulk Cancel = nothing written, the selection and the message "Cancelled — nothing was saved." stay', (await writes()).length === 0 && (await ev("document.querySelectorAll('#ag-body input:checked').length")) === 2 && (await txt('#ag-bulk-status')) === 'Cancelled — nothing was saved.');
  await setConfirm(true); await ev("document.getElementById('ag-bulk-apply').click(); true"); await waitFor('window.__writes.length===2'); await sleep(200); gw = await writes();
  ok('bulk OK: each athlete gets {team, programme, templateId} in ONE batch update (a1 and a2 -> U20 plan T2, programme Reserve)', gw.length === 2 && gw.every(x => x.op === 'batchUpdate' && sortedJson(x.data) === sortedJson({ team: 'U20', programme: 'Reserve', templateId: 'T2' })) && gw.map(x => x.path).sort().join() === 'users/a1,users/a2' && (await txt('#ag-bulk-status')) === 'Saved 2 athletes.');
  await openGroups('en');
  await ev("['a2','a3'].forEach(function(u){document.querySelector('#ag-row-'+u+' input[type=checkbox]').click()}); true"); await setF('ag-bulk-team', 'U14'); await setConfirm(true);
  await ev("document.getElementById('ag-bulk-apply').click(); true"); await waitFor('window.__writes.length===2'); await sleep(200); gw = await writes();
  ok('bulk to a team without a plan: templateId deleted for each; no confirm (no individual plan); the warning "U14 has no plan yet — 2 athletes follow the default plan until you create one."', gw.length === 2 && gw.every(x => sortedJson(x.data) === sortedJson({ team: 'U14', templateId: '__DELETE__' })) && (await confirms()).length === 0 && (await txt('#ag-bulk-status')) === 'U14 has no plan yet — 2 athletes follow the default plan until you create one.' && (await ev("document.getElementById('ag-bulk-status').className")) === 'ag-bulk-status ag-state warn');
  await openGroups('en');
  await ev("['a2','a3'].forEach(function(u){document.querySelector('#ag-row-'+u+' input[type=checkbox]').click()}); true"); await setF('ag-bulk-team', '__clear__');
  await ev("document.getElementById('ag-bulk-apply').click(); true"); await waitFor('window.__writes.length===2'); await sleep(200);
  ok('bulk "Team: clear" writes {team:null, templateId:delete} for each athlete in ONE batch update; no confirm (no individual plan), no "no plan" warning', (await writes()).length === 2 && (await writes()).every(x => x.op === 'batchUpdate' && sortedJson(x.data) === sortedJson({ team: null, templateId: '__DELETE__' })) && (await confirms()).length === 0 && !/no plan yet/.test(await txt('#ag-bulk-status')) && (await txt('#ag-bulk-status')) === 'Saved 2 athletes.');
  await openGroups('en');
  await ev("['a1','a2'].forEach(function(u){document.querySelector('#ag-row-'+u+' input[type=checkbox]').click()}); true"); await setF('ag-bulk-team', '__clear__'); await setConfirm(false);
  await ev("document.getElementById('ag-bulk-apply').click(); true"); await sleep(500); cf = await confirms();
  ok('bulk "Team: clear" with an individual-plan athlete: the same confirm lists only Ali with his plan and the default plan; Cancel = nothing written', cf.length === 1 && /1 selected athlete\(s\) have an individual plan based on another plan:\nAli Senior \(Senior Plan\)\n\nMove them to the Default Plan plan\?/.test(cf[0]) && (await writes()).length === 0, cf[0]);
  // assistant: same behaviour
  role = 'assistantCoach'; await openGroups('en');
  await setF('ag-sel-a2-team', 'U20'); await waitFor('window.__writes.length===1'); await sleep(150); gw = await writes();
  ok('assistant coach: the same combined write users/a2 {team:"U20", templateId:"T2"}', gw.length === 1 && sortedJson(gw[0].data) === sortedJson({ team: 'U20', templateId: 'T2' }));
  await setConfirm(false); await setF('ag-sel-a1-team', 'U20'); await sleep(400);
  ok('assistant coach: the individual-plan confirm is asked too; Cancel writes nothing', (await confirms()).length === 1 && (await writes()).length === 1 && (await selVal('ag-sel-a1-team')) === 'Senior');
  // HPD: read only
  role = 'hpd'; await openGroups('en');
  ok('HPD is read-only: every select disabled, no bulk bar, no plans / individual-plan rdLog, nothing written', (await ev("Array.from(document.querySelectorAll('#ag-body select')).every(function(s){return s.disabled})")) && (await ev("document.getElementById('ag-bulk').style.display")) === 'none' && !(await rdLog()).some(x => /seasonTemplates|athleteAdjustments/.test(x)) && (await writes()).length === 0);
  role = 'coach'; await setConfirm(true);

  // ===================== Profile: Ali (approved plan, full info) =====================
  await openProfile('a1', 'en');
  ok('back link "← Roster"; sub-nav Roster active', (await ev("document.querySelector('a.ap-back').getAttribute('href')")) === '/fencing-hub/athlete-profiles/' && /Roster/.test(await txt('a.ap-back')));
  await PAR.subnavAt(send, 'athlete profile page sub-nav');
  const info = await txt('#ap-info');
  ok('information card: avatar, name, team, programme, location, weapon Épée, date of birth with the computed age, hand, nationality, club, FIE licence, rankings, height, reach', await ev("document.querySelector('#ap-info .ap-av').textContent==='AS'") && /Ali Senior/.test(info) && /Team Senior/.test(info) && /Programme SOTC/.test(info) && /Location Riyadh/.test(info) && /Weapon Épée/.test(info) && new RegExp('Date of birth 4 Mar 2005 · ' + ageOf('2005-03-04') + ' years old').test(info) && /Hand Right/.test(info) && /Nationality KSA/.test(info) && /Club Riyadh FC/.test(info) && /FIE licence FIE-1/.test(info) && /World ranking 120/.test(info) && /National ranking 3/.test(info) && /Height 181 cm/.test(info) && /Reach 185 cm/.test(info), info.slice(0, 300));
  ok('team / programme / location are not editable here: a hint links to Groups', /edited in Groups/.test(info) && (await ev("document.querySelector('#ap-info .ap-hint a').getAttribute('href')")) === '/fencing-hub/athlete-profiles/groups/');
  // edit
  await ev("document.getElementById('ap-edit').click(); true"); await sleep(150);
  ok('"Edit information" opens an inline form with the 9 fields prefilled; inputs >= 44px', (await ev("document.querySelectorAll('#ap-form input,#ap-form select').length")) === 9 && (await ev(fld('club') + '.value')) === 'Riyadh FC' && (await ev(fld('rankWorld') + '.value')) === '120' && (await ev(fld('hand') + '.value')) === 'R' && await ev("Array.from(document.querySelectorAll('#ap-form input,#ap-form select')).every(function(e){return e.getBoundingClientRect().height>=43.5})"));
  await setFld('heightCm', '99'); await ev("document.getElementById('ap-save').click(); true"); await sleep(250);
  ok('invalid height (99): an error "Height: Enter a whole number from 100 to 250." and NO write', /Height: Enter a whole number from 100 to 250\./.test(await txt('#ap-info-errs')) && (await writes()).length === 0, await txt('#ap-info-errs'));
  await setFld('heightCm', '181'); await setFld('hand', 'X');
  await setFld('club', 'New Club'); await setFld('reachCm', '190'); await setFld('rankWorld', ''); await setFld('fieLicence', ' FIE-1 ');
  await ev(fld('hand') + ".value='R'; " + fld('hand') + ".dispatchEvent(new Event('change',{bubbles:true})); true");
  await ev("document.getElementById('ap-save').click(); true"); await waitFor('window.__writes.length===1'); await sleep(200);
  let w = await writes();
  ok('save: ONE update() on users/a1 with ONLY the changed fields: club, reachCm (number 190), rankWorld cleared -> null; the untouched ones (hand, heightCm, FIE licence trimmed-equal) are not written', w.length === 1 && w[0].op === 'update' && w[0].path === 'users/a1' && JSON.stringify(Object.keys(w[0].data).sort()) === JSON.stringify(['club', 'rankWorld', 'reachCm']) && w[0].data.club === 'New Club' && w[0].data.reachCm === 190 && w[0].data.rankWorld === null && typeof w[0].data.reachCm === 'number', JSON.stringify(w));
  ok('the card shows the saved values (club New Club, reach 190 cm, world ranking –) and a Saved note; the form is closed', (await ev("!document.getElementById('ap-form')")) && /Club New Club/.test(await txt('#ap-info')) && /Reach 190 cm/.test(await txt('#ap-info')) && /World ranking –/.test(await txt('#ap-info')) && /Saved/.test(await txt('#ap-info')));
  await ev("document.getElementById('ap-edit').click(); true"); await sleep(100); await setFld('club', 'Another'); await ev("window.__failNext=true; document.getElementById('ap-save').click(); true"); await sleep(300);
  ok('a failed save shows "Not saved: ..." and keeps the form open with the typed value; Cancel closes without a write', /Not saved/.test(await txt('#ap-info-st')) && (await ev(fld('club') + '.value')) === 'Another' && (await ev("document.getElementById('ap-cancel').click(); !document.getElementById('ap-form')")));
  w = await writes(); ok('no other write (the failed attempt is the only extra update call)', w.length === 2 && w.every(x => x.op === 'update' && x.path === 'users/a1'));
  // attendance card
  const aTxt = await txt('#ap-att');
  ok('attendance card: Fencing and S&C attended / counted (Fencing 1/2, S&C 2/2 by each record\'s type), then Total 75% over both (same rule as Reports), the Total highlighted below 80%', /Fencing 1\/2/.test(aTxt) && /S&C 2\/2/.test(aTxt) && /Total % 75%/.test(aTxt) && (await ev("document.querySelectorAll('#ap-att .ap-pct b').length")) === 3 && (await ev("document.querySelectorAll('#ap-att .ap-pct b.low').length")) === 1, aTxt.slice(0, 200));
  ok('last sessions as coloured cells: 4 sessions in date order L, A, P, P with the Reports colours; the old record is not shown; the legend lists the 5 marks', (await ev("Array.from(document.querySelectorAll('#ap-cells .ap-cell')).map(function(c){return c.className.replace('ap-cell ','')}).join('')")) === 'LAPP' && (await ev("getComputedStyle(document.querySelector('#ap-cells .ap-cell.P')).backgroundColor")) === 'rgb(32, 79, 53)' && (await ev("getComputedStyle(document.querySelector('#ap-cells .ap-cell.A')).backgroundColor")) === 'rgb(194, 65, 12)' && (await ev("document.querySelectorAll('#ap-att .ap-legend .ap-cell').length")) === 5);
  ok('"View in Reports" is there for the head coach -> /fencing-hub/attendance/reports/', (await ev("document.getElementById('ap-reports').getAttribute('href')")) === '/fencing-hub/attendance/reports/');
  // plan card
  const pTxt = await txt('#ap-plan');
  ok('season plan card: status Approved with a date, the competition objectives (linked competition with the athlete own label B (team A) and its date), the development priorities table (pillar, priority, target, review date, status)', (await ev("document.getElementById('ap-plan-status').dataset.status")) === 'approved' && /Season plan · /.test(pTxt) && /Medal at the Gulf Open/.test(pTxt) && /Gulf Open · /.test(pTxt) && (await ev("document.querySelectorAll('#ap-objs .ap-pri.B').length")) === 1 && /Top 16 at a World Cup/.test(pTxt) && (await ev("document.querySelectorAll('#ap-prios tbody tr').length")) === 2 && /Physical/.test(pTxt) && /Leg power/.test(pTxt) && /CMJ \+3 cm/.test(pTxt) && /On track/.test(pTxt) && /At risk/.test(pTxt), pTxt.slice(0, 250));
  ok('Individual plan card (athlete WITH objectives): heading "Individual plan", summary 1 own / 1 skipped / 1 priority change / 1 individual day, status Approved, button "Open individual plan"', (await txt('#ap-plan .ap-h3')).indexOf('Individual plan') === 0 && (await ev("var m=document.getElementById('ap-ind-summary');[m.dataset.own,m.dataset.skipped,m.dataset.changed,m.dataset.days].join()")) === '1,1,1,1' && /Own competitions 1 · skipped 1 · priority changes 1 · Individual days this season: 1/.test(await txt('#ap-ind-summary')) && (await txt('#ap-open-plan')) === 'Open individual plan' && !(await exists('#ap-create')));
  ok('buttons: "Open plan" -> individual/?uid=a1&season=' + KEY + ' and "Print PDF" -> individual/print/?uid=a1&season=' + KEY, (await ev("document.getElementById('ap-open-plan').getAttribute('href')")) === '/fencing-hub/periodization/individual/?uid=a1&season=' + KEY && (await ev("document.getElementById('ap-print-plan').getAttribute('href')")) === '/fencing-hub/periodization/individual/print/?uid=a1&season=' + KEY && (await txt('#ap-print-plan')) === 'Print PDF');
  const fTxt = await txt('#ap-follow');
  ok('plan & category line: follows Senior Plan (assigned plan); category plan Senior Plan; link to the Season page', /Follows Senior Plan \(assigned plan\)/.test(fTxt) && /Category plan Senior Plan/.test(fTxt) && (await ev("document.getElementById('ap-season-link').getAttribute('href')")) === '/fencing-hub/periodization/season/');
  ok('competitions row: 2 effective (Gulf Open + own Home Open; Riyadh Cup skipped), chips 1 own / 1 skipped / 1 priority change; individual days 1', (await ev("var c=document.getElementById('ap-comps');c.dataset.n+','+c.dataset.own+','+c.dataset.skipped+','+c.dataset.changed")) === '2,1,1,1' && (await ev("document.getElementById('ap-indiv').dataset.n")) === '1');
  ok('Season at a glance card (same page position: after the season plan card, before "Plan & category"): the template\'s 52-week phase strip + legend', (await ev("(function(){var g=document.getElementById('ap-glance'),p=document.getElementById('ap-plan'),f=document.getElementById('ap-follow');return !!g&&!!p&&!!f&&(p.compareDocumentPosition(g)&4)>0&&(g.compareDocumentPosition(f)&4)>0})()")) && (await ev("document.querySelectorAll('#ap-strip span').length")) === 52 && /Season at a glance/.test(await txt('#ap-glance h2')) && /Senior Plan/.test(await txt('#ap-glance')));
  ok('glance: the athlete\'s EFFECTIVE camps - the edited team camp and their own camp; the removed team camp and the team\'s old title are not shown', await ev("(function(){var t=Array.from(document.querySelectorAll('#ap-events .ap-tag')).map(function(x){return x.textContent});return t.some(function(x){return /Team Camp \\(edited\\)/.test(x)})&&t.some(function(x){return /Own Camp/.test(x)})&&!t.some(function(x){return /Removed Camp/.test(x)})&&!t.some(function(x){return /^CampTeam Camp \\u00b7|Team Camp \\u00b7/.test(x)&&!/edited/.test(x)})})()"));
  ok('glance: the athlete\'s EFFECTIVE competitions with THEIR labels - Gulf Open B (team A, "changed"), own Home Open B; the skipped Riyadh Cup is not there; individual days 1; no fork wording', (await ev("Array.from(document.querySelectorAll('#ap-events [data-comp]')).map(function(t){return t.dataset.comp+':'+t.dataset.prio}).join()")) === 'c1:B,own1:B' && /changed/.test(await txt('#ap-events [data-comp=c1]')) && !/Riyadh Cup/.test(await txt('#ap-events')) && (await ev("document.getElementById('ap-glance-days').dataset.n")) === '1' && !/fork/i.test(await txt('#ap-glance')), (await ev("Array.from(document.querySelectorAll('#ap-events > *')).map(function(t){return (t.dataset.comp||'')+':'+(t.dataset.prio||'')+':'+t.textContent}).join(' | ')")));
  // ---------- other athletes ----------
  await openProfile('a3', 'en', true);
  ok('athlete Cesar (has an ignored fork doc in the data) with no individual plan yet: "No individual plan yet", status Not started, "Create plan" -> the editor (head coach); follows the team plan (the fork is ignored); no Open plan / Print buttons', /No individual plan yet/.test(await txt('#ap-plan')) && (await ev("document.getElementById('ap-plan-status').dataset.status")) === 'none' && (await ev("document.getElementById('ap-create').tagName")) === 'BUTTON' && (await ev("!document.getElementById('ap-open-plan') && !document.getElementById('ap-print-plan')")) && /Follows Senior Plan \(assigned plan\)/.test(await txt('#ap-follow')) && !/fork/i.test(await txt('#ap-follow')));
  ok('NO plan at all (Cesar: no athleteAdjustments doc, no athletePlans doc): "No individual plan yet" + Create plan; no summary line', /No individual plan yet/.test(await txt('#ap-plan')) && (await exists('#ap-create')) && !(await exists('#ap-ind-summary')));
  await ev("window.addEventListener('beforeunload', function(){ try { localStorage.setItem('__w', JSON.stringify(window.__writes)); } catch (e) {} }); true");
  await ev("localStorage.removeItem('__w'); document.getElementById('ap-create').click(); true"); await sleep(1500);
  const cw = JSON.parse(await ev("localStorage.getItem('__w')||'[]'"));
  ok('Create plan (head coach) writes ONE set to athleteAdjustments/o1/athletes/a3 (the same document the Individual plans page creates) and opens that athlete\'s page', cw.length === 1 && cw[0].op === 'set' && cw[0].path === 'athleteAdjustments/o1/athletes/a3' && /periodization\/individual\/\?uid=a3/.test(await ev('location.href')), JSON.stringify(cw) + ' ' + await ev('location.href'));
  await openProfile('a4', 'en', true);
  ok('individual plan WITHOUT objectives (Dina: adjustments doc only): NOT "No individual plan yet"; "Individual plan" with the summary (1 own, 0 skipped, 0 changes, 0 days), status Not started, "Open individual plan"; no Create, no objectives list', !/No individual plan yet/.test(await txt('#ap-plan')) && (await ev("document.getElementById('ap-plan-status').dataset.status")) === 'none' && (await ev("var m=document.getElementById('ap-ind-summary');[m.dataset.own,m.dataset.skipped,m.dataset.changed,m.dataset.days].join()")) === '1,0,0,0' && (await txt('#ap-open-plan')) === 'Open individual plan' && /uid=a4&season=/.test(await ev("document.getElementById('ap-open-plan').getAttribute('href')")) && !(await exists('#ap-create')) && !(await exists('#ap-objs')), await txt('#ap-plan'));
  await openProfile('a2', 'en', true);
  ok('individual plan with a Draft athletePlans doc but NO adjustments doc (Bader) counts as an individual plan too: status Draft, summary 0/0/0, objectives shown, no Create', (await ev("document.getElementById('ap-plan-status').dataset.status")) === 'draft' && (await exists('#ap-ind-summary')) && (await exists('#ap-objs')) && !(await exists('#ap-create')));
  await openProfile('a2', 'en', true);
  ok('draft plan (Bader): status Draft; empty information fields show a dash; no height/reach text', (await ev("document.getElementById('ap-plan-status').dataset.status")) === 'draft' && /Date of birth –/.test(await txt('#ap-info')) && /Height –/.test(await txt('#ap-info')) && /Reach –/.test(await txt('#ap-info')));
  await openProfile('a5', 'en', true);
  ok('athlete with no plan at all (Eman): "No plan is assigned", no buttons; attendance with only a legacy excused mark = a dash', /No plan is assigned/.test(await txt('#ap-plan')) && (await ev("document.querySelectorAll('#ap-plan a.ap-btn').length")) === 0 && /Total %\s*–/.test(await txt('#ap-att')));
  await openProfile('a6', 'en', true);
  ok('athlete with no sessions: dashes and "No sessions marked"', /Total % –/.test(await txt('#ap-att')) && /No sessions marked/.test(await txt('#ap-att')));
  await openProfile('zzz', 'en', true);
  ok('unknown athlete: "Athlete not found."', /Athlete not found/.test(await txt('#ap-status')));
  ok('the profile page wrote nothing beyond the users/a1 edits', (await ev('window.__writes.length')) === 0);

  // ===================== assistant =====================
  role = 'assistantCoach'; await openRoster('en');
  ok('assistant: roster shows the same cards, attendance and plan status', (await cards()) === 'Ali Senior,Bader Senior,Cesar Forked' && (await att('a1')) === '75%|rs-att low' && (await txt('.rs-card[data-uid=a1] .rs-chipst')).indexOf('Approved') === 0);
  await openProfile('a3', 'en', true);
  ok('assistant profile: sees everything; NO "Create plan" and NO "View in Reports"; Edit information is available', (await ev("!document.getElementById('ap-create') && !document.getElementById('ap-reports')")) && await ev("!!document.getElementById('ap-edit')") && /No individual plan yet/.test(await txt('#ap-plan')) && /Total %/.test(await txt('#ap-att')));
  await ev("document.getElementById('ap-edit').click(); true"); await sleep(100); await setFld('nationality', 'KSA'); await setFld('rankNational', '7');
  await ev("document.getElementById('ap-save').click(); true"); await waitFor('window.__writes.length===1'); w = await writes();
  ok('assistant can edit the information: update() users/a3 with only nationality and rankNational (a number)', w.length === 1 && w[0].path === 'users/a3' && JSON.stringify(Object.keys(w[0].data).sort()) === JSON.stringify(['nationality', 'rankNational']) && w[0].data.nationality === 'KSA' && w[0].data.rankNational === 7);
  await openProfile('a1', 'en', true);
  ok('assistant sees the plan summary of an approved plan with Open plan and Print PDF (no Create)', await ev("!!document.getElementById('ap-open-plan') && !!document.getElementById('ap-print-plan')"));
  await openProfile('a4', 'en', true);
  ok('assistant, adjustments-only plan (Dina): sees the individual plan summary and Open individual plan, read-only (no Create)', (await exists('#ap-ind-summary')) && (await exists('#ap-open-plan')) && !(await exists('#ap-create')));

  // ===================== Arabic: words change, layout does not =====================
  role = 'coach';
  const rBoxes = ['.rs-counts', '.rs-panel', '#rs-team', '#rs-q', '#rs-grid', '.rs-card[data-uid=a1]', '.rs-card[data-uid=a1] .rs-av', '.rs-card[data-uid=a1] a.rs-open', '.rs-card[data-uid=a2]'];
  const gBoxes = ['.hub-subnav', '.ag-chips', '.ag-count', '.ag-bulk', '.ag-wrap', '.ag-table', '.ag-table thead th:nth-child(2)', '.ag-table thead th:nth-child(3)', '.ag-table thead th:nth-child(5)', '#ag-row-a1', '#ag-sel-a1-team', '#ag-sel-a1-programme', '#ag-sel-a1-location', '#ag-bulk-prog'];
  const pBoxes = ['#ap-info', '#ap-info .ap-head', '#ap-info .ap-grid', '#ap-att', '#ap-att .ap-pct', '#ap-cells', '#ap-plan', '#ap-plan .ap-actions', '#ap-follow', '#ap-follow .ap-grid2'];
  for (const lang of ['en', 'ar']) {
    await openRoster(lang);
    ok(lang + ' roster: <html dir="ltr">; ' + (lang === 'ar' ? 'Arabic words; names, team names and numbers stay Latin / Western' : 'English words'), (await ev('document.documentElement.dir')) === 'ltr' && (lang === 'ar' ? /ملفات اللاعبين/.test(await txt('.hub-title')) && /القائمة/.test(await txt('.hub-tab.active')) && /Ali Senior/.test(await cards()) && !/[٠-٩]/.test(await txt('#rs-grid')) && /فتح الملف/.test(await txt('a.rs-open')) : (await txt('.hub-title')) === 'Athlete Profiles'));
    await PAR.grab('roster', lang, rBoxes);
    await openProfile('a1', lang);
    ok(lang + ' profile: ' + (lang === 'ar' ? 'Arabic labels, Latin name, Western digits' : 'English labels'), (await ev('document.documentElement.dir')) === 'ltr' && (lang === 'ar' ? /المعلومات الفردية/.test(await txt('#ap-info')) && /Ali Senior/.test(await txt('#ap-info')) && !/[٠-٩]/.test(await txt('#ap-body')) : /Individual information/.test(await txt('#ap-info'))));
    await PAR.grab('profile', lang, pBoxes);
    await openGroups(lang);
    await PAR.grab('groups', lang, gBoxes);
  }
  await openProfile('a1', 'ar'); await ev("document.getElementById('ap-edit').click(); true"); await sleep(150);
  ok('ar: the edit form keeps its layout and stays usable (9 fields, Save / Cancel)', (await ev("document.querySelectorAll('#ap-form input,#ap-form select').length")) === 9 && /حفظ/.test(await txt('#ap-save')));
  await setFld('heightCm', '99'); await ev("document.getElementById('ap-save').click(); true"); await sleep(200);
  ok('ar: validation messages are Arabic too', /الطول/.test(await txt('#ap-info-errs')) && /100/.test(await txt('#ap-info-errs')));
  // ===================== 390px =====================
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  for (const lang of ['en', 'ar']) {
    await openRoster(lang, '');
    ok('390px ' + lang + ' roster: no horizontal page scroll; cards stack in one column; filters, search and buttons >= 44px', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1 && (function(){var c=document.querySelectorAll('.rs-card');return c.length>=2&&Math.abs(c[0].getBoundingClientRect().left-c[1].getBoundingClientRect().left)<2})() && Array.from(document.querySelectorAll('.rs-in,.rs-reset,a.rs-open')).every(function(e){return e.getBoundingClientRect().height>=43.5})"));
    await PAR.grab('roster-390', lang, ['.rs-counts', '.rs-panel', '#rs-grid', '.rs-card[data-uid=a1]']);
    await openProfile('a1', lang);
    ok('390px ' + lang + ' profile: no horizontal page scroll; cards stack (information grid 2 columns, plan table scrolls inside its card); buttons >= 44px', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1 && Array.from(document.querySelectorAll('#ap-body a.ap-btn,#ap-body button.ap-btn')).every(function(e){return e.getBoundingClientRect().height>=43.5})"));
    await ev("document.getElementById('ap-edit').click(); true"); await sleep(150);
    ok('390px ' + lang + ' edit form: no horizontal scroll; every input / select >= 44px', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1 && Array.from(document.querySelectorAll('#ap-form input,#ap-form select')).every(function(e){return e.getBoundingClientRect().height>=43.5})"));
    await ev("document.getElementById('ap-cancel').click(); true");
    await PAR.grab('profile-390', lang, ['#ap-info', '#ap-info .ap-head', '#ap-att', '#ap-att .ap-pct']);
    await openGroups(lang);
    ok('390px ' + lang + ' groups: no horizontal page scroll; the table scrolls inside its card; chips, selects, buttons >= 44px', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1 && document.querySelector('.ag-wrap').scrollWidth > document.querySelector('.ag-wrap').clientWidth && Array.from(document.querySelectorAll('.ag-chip,.ag-btn,.ag-sel')).every(function(e){return e.getBoundingClientRect().height>=43.5})"));
    await PAR.grab('groups-390', lang, ['.hub-subnav', '.ag-chips', '.ag-count', '.ag-wrap']);
  }
  await send('Emulation.clearDeviceMetricsOverride');
  PAR.compare({ groups: gBoxes, 'groups-390': ['.hub-subnav', '.ag-chips', '.ag-count', '.ag-wrap'], roster: rBoxes, profile: pBoxes, 'roster-390': ['.rs-counts', '.rs-panel', '#rs-grid', '.rs-card[data-uid=a1]'], 'profile-390': ['#ap-info', '#ap-info .ap-head', '#ap-att', '#ap-att .ap-pct'] });   // heights follow text wrap; left/width stay strict
  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the pages', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
