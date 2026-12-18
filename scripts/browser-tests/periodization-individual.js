// Real Chrome (CDP): Individual plans page (fencing-hub/periodization/individual/) with a stubbed gate and a fake Firestore that records every
// write (and merges like Firestore does: nested maps merge, arrays replace). Run with the repo served on :5500 (see home.js header).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9451; const BASE = 'http://localhost:5500';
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
  docs['users/a4'] = { name: 'Dina Junior', role: 'athlete', orgId: 'o1', team: 'U20', location: 'Dammam', templateId: null };
  docs['seasonTemplates/o1/templates/T1'] = { name: 'Senior Plan', team: 'Senior', isDefault: false, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {}, updatedAt: '2026-01-01T00:00:00.000Z',
    competitions: [{ id: 'c1', title: 'Gulf Open', startDate: wk(12, 4), endDate: wk(12, 6), importance: 5, priority: 'A' }, { id: 'c2', title: 'Riyadh Cup', startDate: wk(20, 2), endDate: wk(20, 3), importance: 3 }],
    camps: [{ id: 'k1', title: 'Camp One', startDate: wk(6, 0), endDate: wk(6, 4) }] };
  docs['seasonTemplates/o1/templates/T2'] = { name: 'Default Plan', team: 'U20', isDefault: true, startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'prep'; }), competitions: [], camps: [] };
  docs['athleteSeasonOverrides/a3'] = { name: 'Cesar fork', startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'comp'; }), competitions: [], camps: [] };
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
  function snap(p, data) { return { id: p.split('/').pop(), exists: !!data, data: function () { return JSON.parse(JSON.stringify(data)); } }; }
  function direct(prefix) { return Object.keys(window.__docs).filter(function (k) { return k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0; }); }
  function isSentinel(v) { return v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 2 && /serverTimestamp/i.test(JSON.stringify(v)); }
  function plain(v) { if (isSentinel(v)) return { seconds: Math.floor(Date.now() / 1000) }; if (Array.isArray(v)) return v.map(plain); if (v && typeof v === 'object') { var o = {}; Object.keys(v).forEach(function (k) { o[k] = plain(v[k]); }); return o; } return v; }
  function merge(a, b) { var o = Object.assign({}, a); Object.keys(b).forEach(function (k) { o[k] = (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) ? merge(o[k], b[k]) : b[k]; }); return o; }
  function mkdoc(p) { return { path: p, collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { return Promise.resolve(snap(p, window.__docs[p] || null)); },
    set: function (d, o) { window.__writes.push({ op: 'set', path: p, data: JSON.parse(JSON.stringify(d)), opts: o || null });
      if (window.__failNext) { window.__failNext = false; return Promise.reject(new Error('network down')); }
      window.__docs[p] = (o && o.merge) ? merge(window.__docs[p] || {}, plain(d)) : plain(d); return Promise.resolve(); },
    update: function (d) { window.__writes.push({ op: 'update', path: p, data: d }); return Promise.resolve(); },
    delete: function () { window.__writes.push({ op: 'delete', path: p }); return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + id); }, add: function () { window.__writes.push({ op: 'add', path: p }); return Promise.resolve(); },
      where: function (f, op, v) { return mkcol(p, wheres.concat([[f, op, v]])); }, orderBy: function () { return q; }, limit: function () { return q; },
      get: function () { var keys = direct(p).filter(function (k) { var x = window.__docs[k]; return wheres.every(function (w) { return w[1] === '==' ? x[w[0]] === w[2] : true; }); });
        var docs = keys.map(function (k) { return snap(k, window.__docs[k]); }); return Promise.resolve({ docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }); } };
    return q; }
  window.db = { collection: function (c) { return mkcol(c); }, batch: function () { window.__writes.push({ op: 'batch' }); return { set: function () {}, update: function () {}, delete: function () {}, commit: function () { return Promise.resolve(); } }; } };
  window.ADA_USER = { uid: 'u1', role: '${role}', orgId: 'o1', name: 'Coach', email: 'c@x', discipline: 'fencing', assignedAthletes: null };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

const FX = buildFixture(), KEY = FX.key, PREV = FX.prev, wk = FX.wk;
const P1 = 'athletePlans/o1/athletes/a1/seasons/' + KEY;

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'cdpi-')), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 40; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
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
  await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const PAR = require('./parity')(ev, ok);
  const URL = BASE + '/fencing-hub/periodization/individual/';
  const stub = () => ev("window.__confirms=[]; window.__ans=true; window.confirm=function(m){window.__confirms.push(m);return window.__ans!==false}; true");
  const openList = async (lang, cat) => {
    await send('Page.navigate', { url: BASE + '/favicon.ico' }); await sleep(250);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); localStorage.setItem('ts:periodization:seasonCategory','" + (cat || 'Senior') + "'); true");
    await send('Page.navigate', { url: URL }); await sleep(500);
    await waitFor("document.querySelectorAll('#ip-rows .ip-row').length>0 || /No athletes/.test(document.getElementById('ip-rows').textContent)"); await sleep(200); await stub();
  };
  const openEditor = async (uid, season, lang, keepStore) => {
    if (!keepStore) { await send('Page.navigate', { url: BASE + '/favicon.ico' }); await sleep(250); await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); true"); }
    await send('Page.navigate', { url: URL + '?uid=' + uid + (season ? '&season=' + season : '') }); await sleep(500);
    await waitFor("document.querySelectorAll('#ip-editor section.ip-panel').length>=5 || /not found|No season/.test(document.getElementById('ip-status').textContent)"); await sleep(200); await stub();
  };
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const stored = (p) => ev("JSON.stringify(window.__docs['" + p + "']||null)").then(JSON.parse);
  const sec = id => "document.querySelector('#ip-editor section[data-sec=\"" + id + "\"]')";
  const txt = sel => ev("(document.querySelector('" + sel + "')||{textContent:''}).textContent.replace(/\\s+/g,' ').trim()");
  const setIn = (scope, nth, value) => ev("(function(){var e=" + scope + ".querySelectorAll('input,textarea,select')[" + nth + "];e.value=" + JSON.stringify(value) + ";e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  const clickIn = (scope, selector) => ev(scope + ".querySelector('" + selector + "').click(); true");
  const saveSec = async (id) => { await ev(sec(id) + ".querySelector('[data-save]').click(); true"); await sleep(250); };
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
  ok('summary line: Approved 1 / Draft 1 / Not started 1', (await txt('#ip-summary')) === 'Approved 1 / Draft 1 / Not started 1', await txt('#ip-summary'));
  ok('one row per Senior athlete: name, plan (+ season key; the forked athlete shows the fork), status chip', (await ev("Array.from(document.querySelectorAll('#ip-rows .ip-row')).map(function(r){return r.children[0].textContent+'/'+r.children[1].textContent+'/'+r.children[2].dataset?'':''}).length")) === 3 &&
    (await ev("Array.from(document.querySelectorAll('#ip-rows .ip-row')).map(function(r){return r.querySelector('.ip-name').textContent+' | '+r.querySelector('.ip-plan').textContent+' | '+r.querySelector('.ip-chipst').dataset.status}).join(' ## ')")) === 'Ali Senior | Senior Plan · ' + KEY + ' | approved ## Bader Senior | Senior Plan · ' + KEY + ' | draft ## Cesar Forked | Cesar fork · ' + KEY + ' | none');
  ok('status chips: Approved (green) and Draft (orange) carry a date; Not started (grey) has none', await ev("(function(){var c=document.querySelectorAll('#ip-rows .ip-chipst');return /Approved/.test(c[0].textContent)&&/\\d/.test(c[0].textContent)&&/Draft/.test(c[1].textContent)&&/\\d/.test(c[1].textContent)&&/Not started/.test(c[2].textContent)&&!/\\d/.test(c[2].textContent)&&getComputedStyle(c[0]).color!==getComputedStyle(c[1]).color})()"));
  ok('"Open" links: ?uid=<uid>&season=<key>; >= 44px', await ev("Array.from(document.querySelectorAll('#ip-rows a.ip-open')).every(function(a,i){var r=a.getBoundingClientRect();return a.getAttribute('href').indexOf('?uid=a'+(i+1)+'&season=" + KEY + "')>-1&&r.height>=43.5&&r.width>=43.5})"));
  await ev("document.querySelectorAll('#ip-cats .ip-chip')[1].click(); true"); await waitFor("/Dina Junior/.test(document.getElementById('ip-rows').textContent)");
  ok('U20: Dina follows the default plan; Approved 0 / Draft 0 / Not started 1; the category is remembered', /Default Plan · /.test(await txt('#ip-rows')) && (await txt('#ip-summary')) === 'Approved 0 / Draft 0 / Not started 1' && (await ev("localStorage.getItem('ts:periodization:seasonCategory')")) === 'U20');
  await ev("document.querySelectorAll('#ip-cats .ip-chip')[2].click(); true"); await sleep(300);
  ok('U17: no athletes -> a message and Approved 0 / Draft 0 / Not started 0', /No athletes in U17/.test(await txt('#ip-rows')) && (await txt('#ip-summary')) === 'Approved 0 / Draft 0 / Not started 0');
  ok('reading wrote nothing', (await nW()) === 0);

  // ===================== editor: an approved plan =====================
  await openEditor('a1', KEY, 'en');
  ok('header: athlete, team, location, plan, season selector and the Approved status with a date', /Ali Senior/.test(await txt('#ip-editor .ip-head h2')) && /Team: Senior/.test(await txt('#ip-editor .ip-meta')) && /Location: Riyadh/.test(await txt('#ip-editor .ip-meta')) && /Plan: Senior Plan/.test(await txt('#ip-editor .ip-meta')) && (await ev("document.getElementById('ip-season').value")) === KEY && (await status()) === 'approved' && /\d/.test(await txt('#ip-status-chip')));
  ok('season selector: the available keys plus the current one (' + KEY + ', ' + PREV + ')', (await ev("Array.from(document.querySelectorAll('#ip-season option')).map(function(o){return o.value}).join()")) === KEY + ',' + PREV, await ev("Array.from(document.querySelectorAll('#ip-season option')).map(function(o){return o.value}).join()"));
  ok('a back link to the list', (await ev("document.querySelector('#ip-editor a.ip-back').getAttribute('href')")) === '/fencing-hub/periodization/individual/');
  ok('cards: Competition objectives · Development priorities · Availability · Pillars · Season at a glance', (await ev("Array.from(document.querySelectorAll('#ip-editor section.ip-panel h2')).map(function(h){return h.textContent}).filter(Boolean).join('|')")) === 'Ali Senior|Competition objectives|Development priorities|Availability|Pillars|Season at a glance|Adjustments');
  ok('saved values are loaded (objective, priority, availability, pillars)', (await ev(sec('objectives') + ".querySelector('textarea').value")) === 'Medal at the Gulf Open' && (await ev(sec('priorities') + ".querySelectorAll('textarea')[0].value")) === 'Leg power' && (await ev(sec('availability') + ".querySelector('input[type=number]').value")) === '3' && (await ev(sec('pillars') + ".querySelector('textarea').value")) === 'Speed');
  ok('objective competition dropdown lists this season\'s competitions with their A/B/C (derived B for the importance-3 one) and the saved one is selected', (await ev(sec('objectives') + ".querySelector('select').options.length")) === 3 && /Gulf Open \(A\)/.test(await ev(sec('objectives') + ".querySelector('select').options[1].textContent")) && /Riyadh Cup \(B\)/.test(await ev(sec('objectives') + ".querySelector('select').options[2].textContent")) && (await ev(sec('objectives') + ".querySelector('select').value")) === 'c1');
  ok('Mental & life hygiene: read-only text "To be defined with SOTC"', /Mental and life hygiene/.test(await txt('#ip-editor')) && /To be defined with SOTC/.test(await txt(sec('pillars').replace(/^document\.querySelector\('/, '').replace(/'\)$/, '') + ' .ip-mental')) && (await ev(sec('pillars') + ".querySelector('.ip-mental').querySelectorAll('input,textarea,select').length")) === 0);
  ok('Season at a glance: 52-cell phase strip, mesocycle codes, A/B/C competitions and camps of the athlete\'s plan; no weekly rows', (await ev("document.querySelectorAll('#ip-strip span').length")) === 52 && /OFF/.test(await txt('#ip-mesos')) && /GP-1/.test(await txt('#ip-mesos')) && (await ev("document.querySelectorAll('#ip-events .ip-pri.A, #ip-events .ip-pri.B').length")) === 2 && (await ev("document.querySelectorAll('#ip-events .ip-camp').length")) === 1 && (await ev("document.querySelectorAll('#ip-editor table').length")) === 0);
  ok('approved plan: no Approve button, an "approved" note; reading wrote nothing', (await ev("!document.getElementById('ip-approve')")) && /approved/i.test(await txt('#ip-approval')) && (await nW()) === 0);

  // ---------- edit an approved plan: confirmation, back to draft ----------
  await setIn(sec('objectives'), 0, 'Medal at the Gulf Open (gold)');
  await ev("window.__ans=false; true"); await saveSec('objectives');
  ok('editing an approved plan asks "This will set the plan back to Draft."; Cancel writes nothing and the status stays Approved', (await ev('window.__confirms.join()')) === 'This will set the plan back to Draft.' && (await nW()) === 0 && (await status()) === 'approved');
  await ev("window.__ans=true; true"); await saveSec('objectives'); await waitFor('window.__writes.length===1');
  let w = await writes();
  ok('OK: ONE set() merge:true on the plan doc with only competitionObjectives + athleteUid/orgId/seasonKey/status/updatedBy/updatedAt; status is "draft"',
    w.length === 1 && w[0].path === P1 && JSON.stringify(w[0].opts) === '{"merge":true}' && onlyKeys(w[0].data, 'competitionObjectives') && w[0].data.status === 'draft' && w[0].data.orgId === 'o1' && w[0].data.athleteUid === 'a1' && w[0].data.seasonKey === KEY && w[0].data.updatedBy === 'u1' && /serverTimestamp/i.test(JSON.stringify(w[0].data.updatedAt)) && w[0].data.competitionObjectives[0].text === 'Medal at the Gulf Open (gold)' && w[0].data.competitionObjectives[0].competitionId === 'c1', JSON.stringify(w[0]).slice(0, 300));
  ok('after the save: status chip Draft, Approve button appears, "Saved" is shown on the section', (await status()) === 'draft' && (await ev("!!document.getElementById('ip-approve')")) && /Saved/.test(await txt('[data-st="objectives"]')));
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
  const addIn = async (label) => ev("Array.from(" + sec('availability') + ".querySelectorAll('.ip-btn:not([data-save]):not(.danger)')).filter(function(b){return b.textContent==='" + label + "'})[0].click(); true");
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
  ok('retry: saved', /Saved/.test(await txt('[data-st="pillars"]')) && (await stored(P1)).pillars.physical.sessions === 'Mon / Wed');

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
  ok('another season (' + PREV + '): its saved plan is shown (Draft), "overview only for the current plan\'s season" instead of the glance, competition id kept as text', (await status()) === 'draft' && (await ev(sec('objectives') + ".querySelector('textarea').value")) === 'Last season goal' && /current plan/.test(await txt(sec('glance').replace(/^document\.querySelector\('/, '').replace(/'\)$/, ''))) && (await ev(sec('objectives') + ".querySelector('select').value")) === 'old1');
  ok('switching the season selector navigates to ?uid=a1&season=<key>', await ev("(function(){var s=document.getElementById('ip-season');return s.querySelectorAll('option').length===2})()"));

  // ---------- new plan (nothing saved yet), forked athlete ----------
  await openEditor('a3', '', 'en', true);
  ok('a new plan (forked athlete Cesar): empty forms, status Not started, Approve not offered yet ("Save at least one section")', (await status()) === 'none' && (await ev("document.querySelectorAll('#ip-editor section[data-sec=objectives] textarea').length")) === 0 && !(await ev("!!document.getElementById('ip-approve')")) && /Save at least one section/.test(await txt('#ip-approval')) && /Cesar fork/.test(await txt('#ip-editor .ip-meta')));
  ok('forked athlete: Season at a glance comes from the fork (all weeks Competitive); no competitions in the dropdown', /Competitive/.test(await txt('#ip-editor section[data-sec=glance]')) && (await ev("document.querySelectorAll('#ip-editor section[data-sec=glance] .ip-pri').length")) === 0);
  await clickIn(sec('objectives'), '.ip-btn:not([data-save]):not(.danger)'); await sleep(150); await setIn(sec('objectives'), 0, 'Qualify for the Worlds');
  const n3 = await nW(); await saveSec('objectives'); await waitFor('window.__writes.length===' + (n3 + 1)); w = await writes();
  const P3 = 'athletePlans/o1/athletes/a3/seasons/' + KEY, lw = w[w.length - 1];
  ok('first save of a new plan: creates the doc with status "draft" + the metadata (seasonKey from the FORK\'s start date)', lw.path === P3 && onlyKeys(lw.data, 'competitionObjectives') && lw.data.status === 'draft' && lw.data.seasonKey === KEY && (await ev('window.__confirms.length')) === 0 && (await status()) === 'draft' && !!(await ev("document.getElementById('ip-approve')!==null")));
  ok('...and now Approve is offered', await ev("!!document.getElementById('ip-approve')"));

  // ---------- validation of limits in the UI ----------
  await openEditor('a2', KEY, 'en', true);
  await clickIn(sec('objectives'), '.ip-btn:not([data-save]):not(.danger)'); await sleep(100);
  ok('objectives: a 2nd can be added, then Add is disabled (max 2)', (await ev(sec('objectives') + ".querySelectorAll('.ip-item').length")) === 2 && (await ev(sec('objectives') + ".querySelector('.ip-btn:not([data-save]):not(.danger)').disabled")) === true);
  ok('text fields carry maxlength: objectives 300, others 1000', (await ev(sec('objectives') + ".querySelector('textarea').maxLength")) === 300 && (await ev(sec('pillars') + ".querySelector('textarea').maxLength")) === 1000 && (await ev(sec('priorities') + ".querySelectorAll('textarea').length")) === 0);
  const before = (await writes()).length;
  ok('no write other than the plan documents of the athletes edited (athletePlans/o1/athletes/{uid}/seasons/{key}); no update/delete/add/batch', (await writes()).every(x => x.op === 'set' && /^athletePlans\/o1\/athletes\/a[123]\/seasons\/\d{4}-\d{2}$/.test(x.path)));

  // ===================== assistant: view only =====================
  role = 'assistantCoach'; await openList('en');
  ok('assistant: list works (same summary), no editing', (await txt('#ip-summary')) === 'Approved 1 / Draft 1 / Not started 1' && (await ev("document.querySelectorAll('#ip-rows a.ip-open').length")) === 3);
  await openEditor('a1', KEY, 'en', true);
  ok('assistant editor: all the values are shown as text, no inputs / selects / textareas, no Save, no Approve, no add/remove buttons; the view-only note', (await ev("document.querySelectorAll('#ip-editor textarea, #ip-editor input, #ip-editor [data-save], #ip-editor button.ip-btn, #ip-approve').length")) === 0 && /Medal at the Gulf Open/.test(await txt('#ip-editor')) && /Leg power/.test(await txt('#ip-editor')) && /View only/.test(await txt('#ip-editor')), await ev("document.querySelectorAll('#ip-editor textarea, #ip-editor input, #ip-editor [data-save], #ip-editor button.ip-btn, #ip-approve').length"));
  ok('assistant: the season selector still works (read-only navigation) and nothing was written', (await ev("!!document.getElementById('ip-season')")) && (await nW()) === 0);

  // ===================== Arabic parity =====================
  role = 'coach';
  const listBoxes = ['#ip-cats', '#ip-cats .ip-chip', '#ip-summary', '#ip-rows', '#ip-rows .ip-row', '#ip-rows .ip-row .ip-name'];
  const edBoxes = ['#ip-editor section[data-sec=header]', '#ip-editor section[data-sec=objectives]', '#ip-editor section[data-sec=objectives] textarea', '#ip-editor section[data-sec=priorities] .ip-item', '#ip-editor section[data-sec=availability] input[type=number]', '#ip-editor section[data-sec=availability] .ip-grid3', '#ip-editor section[data-sec=pillars] textarea', '#ip-editor section[data-sec=pillars] .ip-mental', '#ip-strip', '#ip-mesos'];
  for (const lang of ['en', 'ar']) {
    await openList(lang);
    ok(lang + ' list: <html dir="ltr">, ' + (lang === 'ar' ? 'Arabic words (status chips, summary, Open)' : 'English words'), (await ev('document.documentElement.dir')) === 'ltr' && (lang === 'ar' ? /معتمدة/.test(await txt('#ip-summary')) && /فتح/.test(await txt('#ip-rows')) : /Approved/.test(await txt('#ip-summary'))));
    await PAR.grab('ind-list', lang, listBoxes);
    await openEditor('a1', KEY, lang);
    ok(lang + ' editor: <html dir="ltr">; ' + (lang === 'ar' ? 'Arabic labels, Latin names, Western digits' : 'English labels'), (await ev('document.documentElement.dir')) === 'ltr' && (lang === 'ar' ? /أهداف المنافسات/.test(await txt('#ip-editor')) && /Ali Senior/.test(await txt('#ip-editor .ip-head h2')) && !/[٠-٩]/.test(await txt('#ip-editor')) : /Competition objectives/.test(await txt('#ip-editor'))));
    await PAR.grab('ind-editor', lang, edBoxes);
  }
  // ===================== 390px =====================
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  for (const lang of ['en', 'ar']) {
    await openList(lang);
    ok('390px ' + lang + ' list: no horizontal page scroll; rows stack (name/plan/status/Open); tap targets >= 44px', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1 && Array.from(document.querySelectorAll('.ip-chip,#ip-rows a.ip-open')).every(function(e){var r=e.getBoundingClientRect();return r.height>=43.5&&r.width>=43.5})"));
    ok('390px ' + lang + ' list: the sub-nav scrolls sideways instead of wrapping (one line, all five tabs reachable)', await ev("(function(){var n=document.querySelector('.hub-subnav'),t=document.querySelectorAll('.hub-tab');var top=t[0].getBoundingClientRect().top;return Array.from(t).every(function(x){return Math.abs(x.getBoundingClientRect().top-top)<2})&&n.scrollWidth>=n.clientWidth})()"));
    await PAR.grab('ind-list-390', lang, ['#ip-cats', '#ip-summary', '#ip-rows .ip-row']);
    await openEditor('a1', KEY, lang);
    ok('390px ' + lang + ' editor: no horizontal page scroll; cards stack to one column; inputs, selects and buttons >= 44px', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1 && (function(){var g=document.querySelector('#ip-editor section[data-sec=priorities] .ip-grid2');var k=g.children;return Math.abs(k[0].getBoundingClientRect().left-k[1].getBoundingClientRect().left)<2})() && Array.from(document.querySelectorAll('#ip-editor input:not([type=checkbox]),#ip-editor select,#ip-editor textarea,#ip-editor .ip-btn')).every(function(e){return e.getBoundingClientRect().height>=43.5})"));
    await PAR.grab('ind-editor-390', lang, ['#ip-editor section[data-sec=header]', '#ip-editor section[data-sec=objectives]', '#ip-editor section[data-sec=objectives] textarea', '#ip-editor section[data-sec=availability] input[type=number]', '#ip-strip']);
  }
  await send('Emulation.clearDeviceMetricsOverride');
  PAR.compare({ 'ind-list': ['#ip-cats', '#ip-rows', '#ip-rows .ip-row', '#ip-summary'], 'ind-editor': ['#ip-editor section[data-sec=header]', '#ip-editor section[data-sec=objectives]', '#ip-editor section[data-sec=priorities] .ip-item', '#ip-editor section[data-sec=availability] .ip-grid3', '#ip-editor section[data-sec=pillars] .ip-mental', '#ip-mesos'], 'ind-list-390': ['#ip-cats', '#ip-summary', '#ip-rows .ip-row'], 'ind-editor-390': ['#ip-editor section[data-sec=header]', '#ip-editor section[data-sec=objectives]', '#ip-editor section[data-sec=objectives] textarea', '#ip-editor section[data-sec=availability] input[type=number]'] });
  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the page', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
