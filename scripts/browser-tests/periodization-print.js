// Real Chrome (CDP): Individual plan PDF report (fencing-hub/periodization/individual/print/) with a stubbed gate and a fake Firestore.
// Renders a single report and bundles, generates REAL PDFs with Page.printToPDF (A4 landscape, CSS page size) and checks them (pdf-text.js).
// Sample PDFs are written to scripts/browser-tests/output/ (gitignored). Run with the repo served on :5500 (see home.js header).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const PDF = require('./pdf-text');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9452; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const OUT = path.join(__dirname, 'output');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 230))); };

function buildFixture() {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 70);
  var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - t0.getDay());   // the SUNDAY on or before
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  var y = mon.getFullYear(), key = y + '-' + String((y + 1) % 100).padStart(2, '0');
  var phases = []; function run(p, n) { for (var i = 0; i < n; i++) phases.push(p); }
  run('off', 2); run('prep', 8); run('phys', 5); run('precomp', 3); run('comp', 5); run('trans', 2); while (phases.length < 52) phases.push('none');
  var docs = {}, long = 'A very long note that has to wrap inside its cell and must never be cut off or run past the page edge: ' + 'footwork and distance work with the coach, ';
  docs['users/u1'] = { name: 'Head Coach', role: 'coach', orgId: 'o1', assignedAthletes: null };
  docs['users/as1'] = { name: 'Assist Coach', role: 'assistantCoach', orgId: 'o1', coachId: 'u1' };
  docs['users/a1'] = { name: 'Ali Senior', role: 'athlete', orgId: 'o1', team: 'Senior', location: 'Riyadh', programme: 'SOTC', templateId: 'T1' };
  docs['users/a2'] = { name: 'Bader Senior', role: 'athlete', orgId: 'o1', team: 'Senior', location: 'Dammam', programme: 'C', templateId: 'T1' };
  docs['users/a3'] = { name: 'Cesar Forked', role: 'athlete', orgId: 'o1', team: 'Senior', location: 'Riyadh', programme: 'SOTC', templateId: 'T1' };
  docs['users/a5'] = { name: 'Eman Senior', role: 'athlete', orgId: 'o1', team: 'Senior', location: 'Dammam', programme: 'Academy', templateId: 'T1' };
  docs['seasonTemplates/o1/templates/T1'] = { name: 'Senior Plan', team: 'Senior', isDefault: false, startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {}, updatedAt: '2026-01-01T00:00:00.000Z',
    competitions: [{ id: 'c1', title: 'Gulf Open', location: 'Doha', startDate: wk(12, 4), endDate: wk(12, 6), importance: 5, priority: 'A', target: 'Top 8', result: 'Top 4' }, { id: 'c2', title: 'Riyadh Cup', location: 'Riyadh', startDate: wk(20, 2), endDate: wk(20, 3), importance: 3, target: 'Round 16' },
                   { id: 'c3', title: 'Early Open', location: 'Cairo', startDate: wk(10, 5), endDate: wk(10, 5), importance: 1, priority: 'C' }],
    camps: [{ id: 'k1', title: 'Camp One', location: 'Jeddah', type: 'national', startDate: wk(6, 0), endDate: wk(6, 4) }, { id: 'k2', title: 'Camp Two', location: 'Paris', type: 'international', startDate: wk(9, 1), endDate: wk(10, 3) },
            { id: 'k3', title: 'Camp Three', location: 'Rome', startDate: wk(14, 0), endDate: wk(14, 2) }, { id: 'k4', title: 'Camp Four', location: 'Madrid', startDate: wk(16, 0), endDate: wk(16, 2) }] };
  // a fork doc is left in the data on purpose: fencing ignores it (the report shows the team plan + the individual plan)
  docs['athleteSeasonOverrides/a3'] = { name: 'Cesar fork', startDate: wk(0), endDate: wk(52), weekPhases: phases.map(function () { return 'comp'; }), competitions: [], camps: [] };
  docs['athleteAdjustments/o1/athletes/a1'] = { athleteUid: 'a1', addCompetitions: [{ id: 'own1', name: 'Home Open', date: wk(18, 2), endDate: wk(18, 3), priority: 'B', location: 'Amman' }, { id: 'iCopy1', name: 'Spring Masters', date: wk(10, 5), priority: 'C', location: 'Cairo', fromTeamId: 'c3', fromTeamName: 'Early Open' }], skipCompetitionIds: ['c3'], campOverrides: { k2: { title: 'Camp Two (Ali)', location: 'Lyon', startDate: wk(9, 1), endDate: wk(10, 3) } }, addCamps: [{ id: 'ic1', title: 'Solo Camp', location: 'Cairo', startDate: wk(14, 0), endDate: wk(14, 2) }], competitionPriority: { c1: 'B' }, phaseOverrides: { '5': 'comp', '6': 'comp' }, competitionResults: { c1: { target: 'Final', result: 'Top 4', notes: 'Semi loss' }, own1: { target: '', result: 'Round 32', notes: '' } }, updatedBy: 'u1' };
  docs['athleteAdjustments/o1/athletes/a1/days/' + wk(4, 2)] = { athleteUid: 'a1', date: wk(4, 2), sessions: [{ type: 'recovery', duration: 40, rpe: 2, label: 'Light swim' }], reason: 'Travel back', updatedBy: 'u1' };
  for (var w = 0; w <= 12; w++) { if (w === 3) continue; docs['seasonTemplates/o1/templates/T1/microcycles/week_' + w] = { weekIdx: w, plan: { Mon: [{ type: 'technical', duration: 60, rpe: 5 }], Thu: [{ type: 'strength', duration: 45 + w, rpe: 7 }] } };
    docs['athleteSeasonOverrides/a3/microcycles/week_' + w] = { weekIdx: w, plan: { Sun: [{ type: 'technical', duration: 30, rpe: 4 }] } }; }
  function ck(uid, w, d, o) { var date = wk(w, d); docs['checkins/' + uid + '/sessions/' + date] = Object.assign({ date: date }, o); }
  ck('a1', 1, 1, { sessions: [{ tl: 300 }, { tl: 100 }] }); ck('a1', 1, 3, { tl: 200 }); ck('a1', 2, 2, { sessions: [{ tl: 300 }] }); ck('a1', 10, 0, { tl: 150 }); ck('a3', 1, 5, { tl: 90 });
  var base = 'athletePlans/o1/athletes/';
  function plan(uid, status, extra) { return Object.assign({ orgId: 'o1', athleteUid: uid, seasonKey: key, status: status, updatedAt: { seconds: 1767312000 }, updatedBy: 'u1' }, status === 'approved' ? { approvedAt: { seconds: 1767225600 } } : {}, extra || {}); }
  docs[base + 'a1/seasons/' + key] = plan('a1', 'approved', {
    competitionObjectives: [{ text: 'Medal at the Gulf Open', competitionId: 'c1' }, { text: 'Top 16 at a World Cup', competitionId: null }],
    devPriorities: [{ pillar: 'physical', text: 'Leg power', target: 'CMJ +3 cm', reviewDate: wk(14, 1), status: 'on_track' }, { pillar: 'tactical', text: 'Counter-attack', target: long, reviewDate: '', status: 'at_risk' }],
    availability: { lessonsPerWeek: 3, boutingPerWeek: 2, scPerWeek: 2, scTestingDates: [wk(3, 2), wk(25, 2)], schoolWork: 'Mornings at school, exams in January', exams: [{ label: 'Finals', from: wk(30, 0), to: wk(31, 0) }], ramadan: { from: wk(40, 0), to: wk(44, 0), notes: 'Evening sessions only' }, travel: [{ label: 'Doha', from: wk(12, 3), to: wk(12, 6) }], breaks: [{ type: 'full', from: wk(50, 0), to: wk(51, 0) }, { type: 'active', from: wk(47, 0), to: wk(47, 3) }] },
    pillars: { physical: { quality: 'Speed', sessions: 'Mon/Thu', progressCheck: 'Monthly' }, technical: { action: 'Fleche', practice: 'Lessons', mustHoldUp: 'Fatigue', scope: 'individual' }, tactical: { situation: 'Priority', constraint: 'Left-handers', successMeasure: '60% touches', videoAnalysis: true, scope: 'both' } } });
  docs[base + 'a2/seasons/' + key] = plan('a2', 'draft', { competitionObjectives: [{ text: 'Reach the final', competitionId: null }], devPriorities: [], availability: { lessonsPerWeek: 2 } });
  docs[base + 'a3/seasons/' + key] = plan('a3', 'approved', { competitionObjectives: [{ text: 'Qualify for the Worlds', competitionId: null }] });
  // a5: no plan saved -> never in a bundle
  docs['weekNotes/o1/targets/ath_a1/weeks/week_4'] = { weekPriority: '', monitoringNote: 'OWNNOTE athlete week five', adjustment: '', orgId: 'o1' };
  docs['weekNotes/o1/targets/ath_a1/weeks/week_2'] = { weekPriority: 'Own priority wk3', monitoringNote: long + long, adjustment: 'Cut Thursday strength', orgId: 'o1' };
  docs['weekNotes/o1/targets/tpl_T1/weeks/week_4'] = { weekPriority: 'CATPRIORITY build volume', monitoringNote: 'CATNOTE should lose to the own note', adjustment: 'CATADJUST add speed', orgId: 'o1' };
  docs['weekNotes/o1/targets/tpl_T1/weeks/week_5'] = { weekPriority: '', monitoringNote: 'CATONLY week six', adjustment: '', orgId: 'o1' };
  return { docs: docs, key: key, wk: wk };
}
const FAKE_GATE = (role, uid) => `
(function () {
  var buildFixture = ${buildFixture.toString()};
  var FX = buildFixture();
  window.__docs = JSON.parse(JSON.stringify(FX.docs));
  window.__writes = []; window.__prints = 0;
  window.print = function () { window.__prints++; };
  function snap(p, data) { return { id: p.split('/').pop(), exists: !!data, data: function () { return JSON.parse(JSON.stringify(data)); } }; }
  function direct(prefix) { return Object.keys(window.__docs).filter(function (k) { return k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0; }); }
  function mkdoc(p) { return { path: p, collection: function (c) { return mkcol(p + '/' + c); }, get: function () { return Promise.resolve(snap(p, window.__docs[p] || null)); },
    set: function (d) { window.__writes.push({ op: 'set', path: p }); return Promise.resolve(); }, update: function () { window.__writes.push({ op: 'update', path: p }); return Promise.resolve(); }, delete: function () { window.__writes.push({ op: 'delete', path: p }); return Promise.resolve(); } }; }
  function mkcol(p, wheres) { wheres = wheres || [];
    var q = { path: p, doc: function (id) { return mkdoc(p + '/' + id); }, add: function () { window.__writes.push({ op: 'add', path: p }); return Promise.resolve(); },
      where: function (f, op, v) { return mkcol(p, wheres.concat([[f, op, v]])); }, orderBy: function () { return q; }, limit: function () { return q; },
      get: function () { var keys = direct(p).filter(function (k) { var x = window.__docs[k]; return wheres.every(function (w) { var a = x[w[0]]; return w[1] === '==' ? a === w[2] : w[1] === '>=' ? a >= w[2] : w[1] === '<=' ? a <= w[2] : true; }); });
        var docs = keys.map(function (k) { return snap(k, window.__docs[k]); }); return Promise.resolve({ docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }); } };
    return q; }
  window.db = { collection: function (c) { return mkcol(c); }, batch: function () { window.__writes.push({ op: 'batch' }); return { set: function () {}, update: function () {}, delete: function () {}, commit: function () { return Promise.resolve(); } }; } };
  window.ADA_USER = { uid: '${uid}', role: '${role}', orgId: 'o1', name: '${role === 'coach' ? 'Head Coach' : 'Assist Coach'}', email: 'c@x', discipline: 'fencing', assignedAthletes: null, coachId: ${role === 'coach' ? 'null' : "'u1'"} };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

const FX = buildFixture(), KEY = FX.key;
const TITLE = 'Individual Periodization & Performance Plan';
const footerOf = (name) => 'Team Saudi Fencing · ' + name + ' · ' + KEY + ' · Generated by ADA Sports';
const norm = t => t.replace(/\s+/g, ' ');
const ARABIC = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpr-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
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
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 20000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(150); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const PAR = require('./parity')(ev, ok);
  const open = async (query, lang) => {
    await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(250);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); true");
    await send('Page.navigate', { url: BASE + '/fencing-hub/periodization/individual/print/?' + query }); await sleep(500);
    const ready = await waitFor("document.documentElement.dataset.ready==='1' || /./.test(document.getElementById('rp-status').textContent) && document.getElementById('rp-status').style.display!=='none' && document.getElementById('rp-status').className.indexOf('err')>-1", 25000);
    await sleep(300); return ready;
  };
  const toPdf = async (name) => {
    const r = await send('Page.printToPDF', { landscape: true, preferCSSPageSize: true, printBackground: true });
    const buf = Buffer.from(r.result.data, 'base64'); fs.writeFileSync(path.join(OUT, name + '.pdf'), buf);
    const p = PDF.read(buf); p.all = norm(p.pages.map(x => x.text).join(' ')); p.bytes = buf.length; return p;
  };
  const pagesWith = (p, s) => p.pages.filter(x => norm(x.text).indexOf(s) > -1).length;
  const nW = () => ev('window.__writes.length');

  // ===================== single report, head coach =====================
  role = 'coach';
  ok('single report: loads (data and fonts ready, toolbar shown), A1 name in the title area', await open('uid=a1&season=' + KEY, 'en') && await ev("document.getElementById('rp-toolbar').classList.contains('ready')") && await ev("document.fonts.ready.then(function(){return document.fonts.status==='loaded'})"));
  ok('the print dialog is NOT opened automatically; the toolbar has "Print / Save as PDF" and "Back"; the buttons work (print() called once on click)', (await ev('window.__prints')) === 0 && /Print \/ Save as PDF/.test(await ev("document.getElementById('rp-print').textContent")) && /Back/.test(await ev("document.getElementById('rp-back').textContent")) && (await ev("document.getElementById('rp-print').click(); window.__prints")) === 1 && (await ev("document.getElementById('rp-back').getAttribute('href')")) === '/fencing-hub/periodization/individual/?uid=a1&season=' + KEY);
  const langInfo = () => ev("JSON.stringify(Array.from(document.querySelectorAll('#rp-toolbar .hub-lang-btn')).map(function(b){var r=b.getBoundingClientRect(),cs=getComputedStyle(b),bg=cs.backgroundColor;return {l:b.dataset.lang,t:b.textContent,w:Math.round(r.width),h:Math.round(r.height),on:b.classList.contains('on'),color:cs.color,bg:bg,ff:cs.fontFamily}}))").then(JSON.parse);
  const li0 = await langInfo();
  ok('language toggle (screen): BOTH "EN" and "عربي" are visible next to Back (real size, text colour differs from its background - not white on white), EN is the active one', li0.length === 2 && li0[0].t === 'EN' && li0[1].t === 'عربي' && li0.every(b => b.w >= 44 && b.h >= 44 && b.color !== b.bg) && li0[0].on && !li0[1].on && (await ev("(function(){var l=document.querySelector('#rp-toolbar .hub-lang').getBoundingClientRect(),b=document.getElementById('rp-back').getBoundingClientRect(),t=document.getElementById('rp-toolbar').getBoundingClientRect();return l.right<=t.right&&l.left>=t.left&&b.right<=t.right})()")), JSON.stringify(li0));
  await ev("document.querySelector('#rp-toolbar .hub-lang-btn[data-lang=ar]').click(); true"); await sleep(600);
  const li1 = await langInfo();
  ok('language toggle: clicking "عربي" switches the report to Arabic (html lang ar, Arabic toolbar title, stored hub.lang) and the active button follows; the Arabic font is used; EN switches back', (await ev('document.documentElement.lang')) === 'ar' && /[\u0600-\u06FF]/.test(await ev("document.getElementById('rp-print').textContent")) && (await ev("localStorage.getItem('hub.lang')")) === 'ar' && li1[1].on && !li1[0].on && /IBM Plex Sans Arabic/.test(li1[1].ff) && /Arabic|Tajawal|Cairo|Noto/i.test(await ev("getComputedStyle(document.getElementById('rp-root')).fontFamily + ' ' + getComputedStyle(document.body).fontFamily")) && (await ev("document.documentElement.dir")) === 'ltr' && await (async () => { await ev("document.querySelector('#rp-toolbar .hub-lang-btn[data-lang=en]').click(); true"); await sleep(600); return (await ev('document.documentElement.lang')) === 'en' && (await langInfo())[0].on; })(), JSON.stringify(li1));
  const txt = (s) => ev("(document.querySelector('" + s + "')||{textContent:''}).textContent.replace(/\\s+/g,' ').trim()");
  const root = await txt('#rp-root');
  ok('header block: logo, title, athlete, team, programme, location, plan, season + dates, head coach, status Approved + date, generated date', await ev("!!document.querySelector('.rp-head img.rp-logo[src*=\"team-saudi-logo\"]')") && root.indexOf(TITLE) > -1 && /Athlete Ali Senior/.test(root) && /Team Senior/.test(root) && /Programme SOTC/.test(root) && /Location Riyadh/.test(root) && /Plan Senior Plan/.test(root) && new RegExp('Season ' + KEY + ' · ').test(root) && /Head coach Head Coach/.test(root) && /Status Approved \d/.test(root) && /Generated \S/.test(root), root.slice(0, 400));
  { const secs = await ev("Array.from(document.querySelectorAll('#rp-root .rp-sec')).slice(0,3).map(function(x){return x.textContent.replace(/\\s+/g,' ')})"), c = secs[1] || '', d = secs[0] || '';
    ok('PDF section 1: team competitions + the own one, the changed priority shown; the skipped one (deleted in the athlete\'s ADA season) is NOT listed', /Gulf Open/.test(c) && /Riyadh Cup/.test(c) && /Home Open \(Own\)/.test(c) && /changed/.test(c) && (await ev("document.querySelectorAll('#rp-root .rp-sk').length")) === 0 && (await ev("Array.from(document.querySelectorAll('#rp-root .rp-sec')[1].querySelectorAll('tbody tr td:nth-child(2)')).filter(function(t){return /^Early Open/.test(t.textContent)}).length")) === 0 && /Spring Masters – Individual \(was Early Open\)/.test(c), c.slice(0, 300));
    { const hd = await ev("Array.from(document.querySelectorAll('#rp-root .rp-sec')[1].querySelectorAll('thead th')).map(function(t){return t.textContent}).join('|')"), rowsT = await ev("JSON.stringify(Array.from(document.querySelectorAll('#rp-root .rp-sec')[1].querySelectorAll('tbody tr')).map(function(r){return Array.from(r.children).map(function(c){return c.textContent.replace(/\\s+/g,' ').trim()})}))").then(JSON.parse);
      const byName = (n) => rowsT.filter(r => r[1].indexOf(n) === 0)[0] || [];
      ok('PDF section 1 has Target and Result columns; Gulf Open shows the athlete\'s own target / result / notes (not the team Top 8 / Top 4)', /\|Target\|Result\|/.test(hd) && /F – Final/.test(byName('Gulf Open')[4]) && /T4 – Top 4/.test(byName('Gulf Open')[5]) && /Semi loss/.test(byName('Gulf Open')[5]), JSON.stringify(rowsT));
      ok('PDF: a team competition without an own target shows the team target as "Team: R16 – Round 16" (grey class); the result stays empty (never inherited); an own competition shows its own result', /Team: R16 – Round 16/.test(byName('Riyadh Cup')[4]) && byName('Riyadh Cup')[5] === '–' && /R32 – Round 32/.test(byName('Home Open')[5]) && (await ev("!!document.querySelector('#rp-root .rp-teamtgt')")), JSON.stringify(rowsT)); }
    ok('PDF: no "Individual days" section any more (its sessions and reasons are not printed); the first section is the Season timeline with the athlete\'s own phase weeks and changed/own competitions in purple', !/Light swim 40/.test(root) && !/Individual days/.test(await ev("Array.from(document.querySelectorAll('#rp-root .rp-h2')).map(function(h){return h.textContent}).join('|')")) && /Season timeline/.test(d) && (await ev("document.querySelectorAll('.rp-strip .ph[data-individual]').length")) === 2 && (await ev("document.querySelectorAll('.rp-strip .mk .rp-pri[data-individual]').length")) >= 1, d.slice(0, 120)); }
  ok('sections in order: Season timeline · Competitions · Objectives & priorities · Availability · Pillars · 52-week plan · Weekly sessions', (await ev("Array.from(document.querySelectorAll('#rp-root .rp-h2')).map(function(h){return h.textContent}).join('|')")) === 'Season timeline|Competitions|Objectives & priorities|Availability|Pillars|52-week plan|Weekly sessions');
  ok('objectives: the linked competition shows date, A/B/C and the target of the athlete (own Final, not the team Top 8); the development priorities table has pillar, priority, target, review date, status', /Gulf Open/.test(root) && /Target Final/.test(root) && (await ev("document.querySelectorAll('#rp-root .rp-sec')[1].querySelector('.rp-pri.A')!==null")) && /Leg power/.test(root) && /On track/.test(root) && /At risk/.test(root));
  ok('season timeline: 52 week numbers + 52 phase cells, mesocycle codes under them, A/B/C and camp markers, the current week marked; competitions and camps tables; the camps table; the SOTC note (4 camps > 3)', (await ev("document.querySelectorAll('.rp-strip .wn').length")) === 52 && (await ev("document.querySelectorAll('.rp-strip .ph').length")) === 52 && (await ev("document.querySelectorAll('.rp-strip .ms').length")) >= 5 && (await ev("document.querySelectorAll('.rp-strip .mk .rp-pri').length")) >= 3 && (await ev("document.querySelectorAll('.rp-strip .mk .camp').length")) >= 4 && (await ev("document.querySelectorAll('.rp-strip .wn.cur, .rp-strip .ph.cur').length")) === 2 && /Riyadh Cup/.test(root) && /Camp Two \(Ali\)/.test(root) && /Lyon/.test(root) && /Solo Camp/.test(root) && /International/.test(root) && /SOTC limit: max 3 camps of 1 week\./.test(root));
  ok('availability: every field with formatted ranges (lessons 3, bouting 2, S&C 2, testing dates, school, exams, Ramadan + notes, travel, breaks full/active)', /Lessons per week 3/.test(root) && /Bouting per week 2/.test(root) && /S&C per week 2/.test(root) && /Mornings at school/.test(root) && /Finals: .* – /.test(root) && /Evening sessions only/.test(root) && /Doha: .* – /.test(root) && /Full break: .* – /.test(root) && /Active break: .* – /.test(root));
  ok('pillars: physical, technical, tactical with all fields, scope and video analysis; Mental and life hygiene: To be defined with SOTC', /Quality to develop Speed/.test(root) && /Technical action Fleche/.test(root) && /Must hold up under Fatigue/.test(root) && /Scope Individual/.test(root) && /Success measure 60% touches/.test(root) && /Video analysis Yes/.test(root) && /Scope Both/.test(root) && /Mental and life hygiene: To be defined with SOTC/.test(root));
  ok('52-week table: 52 rows with week, dates, phase, mesocycle, events, priority, planned (load + min + avg RPE), executed, % of plan, notes, adjustment', (await ev("document.querySelectorAll('.rp-wk tbody tr').length")) === 52 && (await ev("Array.from(document.querySelectorAll('.rp-wk thead th')).map(function(h){return h.textContent}).join('|')")) === 'Week|Phase|Mesocycle|Events|Priority of the week|Planned|Executed|% of plan|Monitoring notes|Adjustment');
  const rowTxt = w => ev("document.querySelector('.rp-wk tbody tr[data-w=\"" + w + "\"]').textContent.replace(/\\s+/g,' ')");
  const r1 = await rowTxt(1), r4 = await rowTxt(4), r5 = await rowTxt(5), r2 = await rowTxt(2);
  ok('planned and executed: W2 planned 622 AU / 106 min / avg RPE; executed 600 AU; % of plan shown', /622 AU/.test(r1) && /106 min · avg RPE 5\.9/.test(r1) && /600 AU/.test(r1) && /96%/.test(r1), r1);
  ok('notes: the athlete\'s own note wins (W5 monitoring "OWNNOTE"), the category note fills only EMPTY fields and is marked "(category)" in grey italics (W5 priority + adjustment, W6 monitoring)', /OWNNOTE athlete week five/.test(r4) && !/CATNOTE/.test(r4) && /CATPRIORITY build volume \(category\)/.test(r4) && /CATADJUST add speed \(category\)/.test(r4) && !/OWNNOTE.*\(category\)/.test(r4.replace(/CAT[A-Z]+.*$/, '')) && /CATONLY week six \(category\)/.test(r5) && (await ev("document.querySelectorAll('.rp-wk tbody tr[data-w=\"4\"] .rp-cat').length")) === 4 && !/\(category\)/.test(r2), r4);
  ok('long text wraps (never cut off): the long monitoring note of W3 is fully present in the DOM; the cell neither clips nor truncates nor refuses to wrap', /coach, A very long note.*coach,/.test(r2) && await ev("(function(){var c=document.querySelector('.rp-wk tbody tr[data-w=\"2\"]').children[8];var s=getComputedStyle(c);return s.textOverflow!=='ellipsis'&&s.overflow!=='hidden'&&s.whiteSpace!=='nowrap'&&c.scrollWidth<=c.clientWidth+1})()"));
  ok('an approved plan has no DRAFT watermark', (await ev("document.querySelectorAll('.rp-wm').length")) === 0 && (await ev("document.querySelector('.rp-wrap').dataset.status")) === 'approved');
  // print-media layout: nothing wider than the A4 landscape content box
  await send('Emulation.setEmulatedMedia', { media: 'print' }); await send('Emulation.setDeviceMetricsOverride', { width: 1032, height: 740, deviceScaleFactor: 1, mobile: false }); await sleep(300);
  ok('print media: the whole toolbar incl. the EN | عربي toggle is hidden (display none, not in the printed page)', await ev("getComputedStyle(document.querySelector('#rp-toolbar .hub-lang')).display==='none' && getComputedStyle(document.getElementById('rp-toolbar')).display==='none'"));
  ok('print media: toolbar and status are hidden; no horizontal overflow at the A4 landscape content width (1032px): no element wider than the page', await ev("getComputedStyle(document.getElementById('rp-toolbar')).display==='none' && document.documentElement.scrollWidth<=1033 && Array.from(document.querySelectorAll('#rp-root *')).filter(function(e){return !e.classList.contains('rp-wm')}).every(function(e){var r=e.getBoundingClientRect();return r.right<=1033&&r.left>=-1})"));
  ok('print media: colours print exactly (print-color-adjust: exact); the A4 landscape @page rule is present', await ev("getComputedStyle(document.documentElement).getPropertyValue('print-color-adjust')==='exact' && Array.from(document.styleSheets).some(function(s){try{return Array.from(s.cssRules).some(function(r){return r instanceof CSSPageRule && /A4 landscape/i.test(r.cssText)})}catch(e){return false}})"));
  await send('Emulation.clearDeviceMetricsOverride'); await send('Emulation.setEmulatedMedia', { media: '' });
  const single = await toPdf('single-a1-en');
  ok('PDF single: ' + single.count + ' pages, A4 landscape (842 x 595 pt), several pages (the 52-week table spans them)', single.count >= 3 && single.pages.every(p => Math.round(p.w) === 842 && Math.round(p.h) === 595), single.pages.map(p => Math.round(p.w) + 'x' + Math.round(p.h)).join());
  ok('PDF single: title and athlete only once at the start; the footer "Team Saudi Fencing · Ali Senior · ' + KEY + ' · Generated by ADA Sports" is on EVERY page', pagesWith(single, TITLE) === 1 && single.pages[0].text.indexOf(TITLE) > -1 && single.pages.every(p => norm(p.text).indexOf(footerOf('Ali Senior')) > -1), pagesWith(single, footerOf('Ali Senior')) + '/' + single.count);
  const hdrPages = single.pages.map((p, i) => /monitoring\s*notes/i.test(norm(p.text)) && /%\s*of\s*plan/i.test(norm(p.text)) ? i : -1).filter(i => i >= 0);
  const sessPg = single.pages.map((p, i) => /Weekly\s*sessions/.test(norm(p.text)) ? i : -1).filter(i => i >= 0)[0];
  ok('PDF single: the 52-week table spans ' + hdrPages.length + ' pages and its header row repeats on every one of them (no page without it, up to the page where the Weekly sessions section starts)', hdrPages.length >= 3 && sessPg !== undefined && (hdrPages[hdrPages.length - 1] === sessPg - 1 || hdrPages[hdrPages.length - 1] === sessPg) && hdrPages.every((v, i) => i === 0 || v === hdrPages[i - 1] + 1), hdrPages.join() + ' sessions@' + sessPg);
  ok('PDF single: all 52 weeks are in the PDF, in order, none cut off; the long note is complete; "(category)" is marked; no DRAFT; the toolbar is not in the PDF', Array.from({ length: 52 }, (_, i) => i + 1).every(n => new RegExp('\\bW' + n + '\\b').test(single.all)) && /footwork and distance work with the coach,/.test(single.all) && /\(category\)/.test(single.all) && !/DRAFT/.test(single.all) && single.all.indexOf('Print / Save as PDF') < 0);
  ok('PDF single: content check (sections, mesocycle codes, camps and the SOTC note, objectives, availability, pillars, mental card)', /Objectives/.test(single.all) && /Season timeline/.test(single.all) && /Availability/.test(single.all) && /Pillars/.test(single.all) && /52-week plan/.test(single.all) && /GP-1/.test(single.all) && /SOTC limit/.test(single.all) && /Medal at the Gulf Open/.test(single.all) && /Evening sessions only/.test(single.all) && /To be defined with SOTC/.test(single.all));

  // ===================== Weekly sessions (effective week = team week or recommended plan, + the athlete's individual days) =====================
  const blocksOf = () => ev("JSON.stringify(Array.from(document.querySelectorAll('.rp-wkb')).map(function(b){return +b.dataset.w}))").then(JSON.parse);
  await open('uid=a1&season=' + KEY + '&range=season', 'en');
  const seasonBlocks = await blocksOf();
  const row = i => ev("document.querySelector('.rp-wk tbody tr[data-w=\"" + i + "\"]').textContent.replace(/\\s+/g,' ')");
  const blockTxt = i => ev("document.querySelector('.rp-wkb[data-w=\"" + i + "\"]').textContent.replace(/\\s+/g,' ')");
  ok('range=season: a Weekly sessions block for every one of the 52 weeks, in order', seasonBlocks.length === 52 && seasonBlocks.every((v, i) => v === i), seasonBlocks.length);
  const rw4 = await row(4), rw3 = await row(3), b4 = await blockTxt(4), b3 = await blockTxt(3);
  ok('W5 (team Mon technical 60x5 + Thu strength 49x7 = 643 AU; the athlete\'s Tue individual day recovery 40x2 = +80): the overview shows 723 AU planned, from the effective week', /723 AU/.test(rw4) && !/643 AU/.test(rw4) && /723 AU/.test(b4), rw4.slice(0, 160));
  ok('W5 block lists the individual day: "Light swim" 40\u2032 RPE 2, marked Individual, with the reason "Travel back"; the team sessions are there too', /Light swim/.test(b4) && /40\u2032/.test(b4) && /RPE 2/.test(b4) && /Individual/.test(b4) && /Travel back/.test(b4) && /Technical/.test(b4) && /Strength/.test(b4) && !/Recommended/.test(b4), b4.slice(0, 260));
  ok('the individual day replaces the team Tuesday for this athlete (no team Tue session left on that date) and its line is purple (.rp-sl.ind)', (await ev("document.querySelectorAll('.rp-wkb[data-w=\"4\"] .rp-sl.ind').length")) === 1 && (await ev("getComputedStyle(document.querySelector('.rp-wkb[data-w=\"4\"] .rp-sl.ind')).color")) === 'rgb(91, 33, 182)');
  ok('W4 (no saved team microcycle): the overview says "(recommended)" instead of "Not planned yet" and has planned numbers; the block is marked Recommended and lists ADA\'s recommended sessions', /\(recommended\)/.test(rw3) && !/Not planned yet/.test(rw3) && /\d+ AU/.test(rw3) && /Recommended/.test(b3) && (await ev("document.querySelector('.rp-wkb[data-w=\"3\"]').dataset.src")) === 'rec' && (await ev("document.querySelectorAll('.rp-wkb[data-w=\"3\"] .rp-sl').length")) >= 3, b3.slice(0, 200));
  ok('the recommended week equals HubPlanned.recommendedPlan of the template for that week (session count and total load)', await ev("(function(){var p=reports[0].plan, t={startDate:p.start,weekPhases:p.data.weekPhases,competitions:p.data.competitions||[]}, rp=HubPlanned.recommendedPlan(t,3), n=0; DAY_KEYS.forEach(function(k){n+=(rp[k]||[]).filter(function(x){return x.type!=='rest'}).length}); return document.querySelectorAll('.rp-wkb[data-w=\"3\"] .rp-sl .d:not(:empty)').length>0 && Math.round(planStats(rp).load)===reports[0].micro[3].load && n===document.querySelectorAll('.rp-wkb[data-w=\"3\"] .rp-sl').length})()"));
  ok('a saved week with no individual day is not marked Recommended or Individual (W6 = week index 5)', !/Recommended|Individual/.test(await blockTxt(5)) && !/\(recommended\)/.test(await row(5)));
  const pSeason = await toPdf('weekly-sessions-season');
  ok('PDF range=season: "Light swim" and "Travel back" are in the PDF text, all 52 weeks have a block (W1..W52 after the table), ' + pSeason.count + ' pages', /Light swim/.test(pSeason.all) && /Travel back/.test(pSeason.all) && pSeason.count > single.count, pSeason.count + ' vs default ' + single.count);
  // the pages of the sessions section: no week block is split between two pages (each block's header and its last line are on the same page)
  const splitCheck = await ev("(function(){var bad=[];Array.from(document.querySelectorAll('.rp-wkb')).forEach(function(b){var cs=getComputedStyle(b);if(!/avoid/.test(cs.breakInside||cs.pageBreakInside))bad.push(b.dataset.w)});return bad.join()})()");
  ok('week blocks are break-inside:avoid (never split across pages) and the heading is keep-with-next', splitCheck === '' && (await ev("getComputedStyle(document.querySelector('.rp-wkb-h')).breakAfter")) === 'avoid');
  await open('uid=a1&season=' + KEY, 'en');   // default = current mesocycle
  const mesoBlocks = await blocksOf(), cwk = await ev("weekIndexForDate(reports[0].plan.start, today())");
  ok('default range = the current mesocycle: only that block\'s consecutive weeks (' + mesoBlocks.length + ' of 52), containing the current week W' + (cwk + 1) + '; the overview table still has 52 rows', mesoBlocks.length >= 1 && mesoBlocks.length <= 8 && mesoBlocks.every((v, i) => i === 0 || v === mesoBlocks[i - 1] + 1) && mesoBlocks.indexOf(cwk) > -1 && (await ev("document.querySelectorAll('.rp-wk tbody tr').length")) === 52, mesoBlocks.join());
  ok('range=meso block weeks = the weeks of the mesocycle shown in the overview for the current week (same code on every week of the block)', await ev("(function(){var cw=" + cwk + ", rows=reports[0].rows, code=rows[cw].meso; return Array.from(document.querySelectorAll('.rp-wkb')).every(function(b){return rows[+b.dataset.w].meso===code}) && rows.filter(function(x){return x.meso===code}).length===document.querySelectorAll('.rp-wkb').length})()"));
  const pMeso = await toPdf('weekly-sessions-meso');
  ok('PDF range=meso is shorter than range=season (' + pMeso.count + ' vs ' + pSeason.count + ' pages) and, for this block, has no "Light swim" (week 5 is in another mesocycle)', pMeso.count < pSeason.count && !/Light swim/.test(pMeso.all) && /Weekly sessions/.test(pMeso.all), pMeso.count + ' vs ' + pSeason.count);
  await open('uid=a1&season=' + KEY + '&range=bogus', 'en');
  ok('an unknown range value falls back to the current mesocycle', (await blocksOf()).length === mesoBlocks.length);
  await open('uid=a3&season=' + KEY + '&range=season', 'en');
  const t5 = await row(4), tb4 = await blockTxt(4);
  ok('team-only athlete (no individual days): W5 = 643 AU (the team week alone), no Individual line, no purple line anywhere', /643 AU/.test(t5) && !/Individual|Light swim|Travel back/.test(tb4) && (await ev("document.querySelectorAll('.rp-sl.ind').length")) === 0, t5.slice(0, 120));
  await open('uid=a1&season=' + KEY + '&range=season', 'ar');
  const arB = await blockTxt(4);
  ok('Arabic: the sessions section heading, the Individual and Recommended marks are Arabic words; the session names and numbers stay Latin / Western', /الجلسات الأسبوعية/.test(await txt('#rp-root')) && /فردي/.test(arB) && /Light swim/.test(arB) && /40\u2032/.test(arB) && /موصى بها/.test(await blockTxt(3)) && !/[٠-٩]/.test(await txt('#rp-root')) && (await ev("document.documentElement.dir")) === 'ltr');
  await open('uid=a1&season=' + KEY, 'en');

  // ===================== bundles =====================
  ok('bundle (approved only, default): loads; two athletes (Ali, Cesar) sorted by name; the draft athlete and the one without a plan are left out', await open('team=Senior&season=' + KEY, 'en') && (await ev("Array.from(document.querySelectorAll('.rp-wrap')).map(function(w){return w.dataset.uid}).join()")) === 'a1,a3');
  const bApproved = await toPdf('bundle-approved-en');
  await open('uid=a3&season=' + KEY, 'en'); const sA3 = await toPdf('single-a3-en');
  ok('PDF bundle (approved): pages = pages of each report added up (' + bApproved.count + ' = ' + single.count + ' + ' + sA3.count + '): every athlete starts on a NEW page', bApproved.count === single.count + sA3.count, [bApproved.count, single.count, sA3.count]);
  ok('PDF bundle: pages of athlete 1 carry Ali\'s footer, pages of athlete 2 carry Cesar\'s; each report\'s title is on its own first page; sorted by name', bApproved.pages.slice(0, single.count).every(p => norm(p.text).indexOf(footerOf('Ali Senior')) > -1 && norm(p.text).indexOf('Cesar') < 0 || norm(p.text).indexOf('Cesar Forked') < 0 || /Ali/.test(p.text)) && bApproved.pages.slice(0, single.count).every(p => norm(p.text).indexOf(footerOf('Ali Senior')) > -1) && bApproved.pages.slice(single.count).every(p => norm(p.text).indexOf(footerOf('Cesar Forked')) > -1) && bApproved.pages[0].text.indexOf(TITLE) > -1 && bApproved.pages[single.count].text.indexOf(TITLE) > -1 && pagesWith(bApproved, TITLE) === 2);
  ok('PDF bundle (approved): no DRAFT anywhere', !/DRAFT/.test(bApproved.all));
  await open('team=Senior&season=' + KEY + '&status=all', 'en');
  ok('bundle with drafts (status=all): three athletes sorted by name: Ali (approved), Bader (draft), Cesar (approved)', (await ev("Array.from(document.querySelectorAll('.rp-wrap')).map(function(w){return w.dataset.uid+':'+w.dataset.status}).join()")) === 'a1:approved,a2:draft,a3:approved');
  const bAll = await toPdf('bundle-all-en');
  await open('uid=a2&season=' + KEY, 'en'); const sA2 = await toPdf('single-a2-draft-en');
  ok('PDF bundle (all): ' + bAll.count + ' pages = ' + single.count + ' + ' + sA2.count + ' + ' + sA3.count + ' (a new page per athlete)', bAll.count === single.count + sA2.count + sA3.count, [bAll.count, single.count, sA2.count, sA3.count]);
  const d0 = single.count, d1 = single.count + sA2.count;
  ok('PDF bundle (all): the DRAFT watermark is on EVERY page of Bader (the draft) and on no page of Ali or Cesar', bAll.pages.slice(d0, d1).every(p => /DRAFT/.test(p.text) && norm(p.text).indexOf(footerOf('Bader Senior')) > -1) && bAll.pages.slice(0, d0).every(p => !/DRAFT/.test(p.text)) && bAll.pages.slice(d1).every(p => !/DRAFT/.test(p.text)) && sA2.pages.every(p => /DRAFT/.test(p.text)), bAll.pages.map(p => /DRAFT/.test(p.text) ? 'D' : '-').join(''));
  ok('PDF single draft (Bader): status Draft in the header, watermark on all ' + sA2.count + ' page(s); a plan without weekly data for other seasons is fine', /Draft/.test(sA2.pages[0].text) && sA2.pages.every(p => /DRAFT/.test(p.text)));
  ok('on screen the draft is flagged (status pill Draft) and the watermark is only for print', await ev("document.querySelector('.rp-pill.draft')!==null && getComputedStyle(document.querySelector('.rp-wm')).display==='none'"));
  ok('an athlete without a saved plan is not in any bundle; opening one directly shows a "Not started" report without a watermark', await open('uid=a5&season=' + KEY, 'en') && /Not started/.test(await txt('.rp-meta')) && (await ev("document.querySelectorAll('.rp-wm').length")) === 0);

  // ===================== Arabic =====================
  await open('uid=a1&season=' + KEY, 'ar');
  const rootAr = await txt('#rp-root');
  ok('Arabic report: <html dir="ltr" lang="ar">; Arabic words (title, sections, headers); athlete name, team names and numbers stay Latin / Western digits', (await ev('document.documentElement.dir')) === 'ltr' && (await ev('document.documentElement.lang')) === 'ar' && /خطة التخطيط الدوري/.test(rootAr) && /Ali Senior/.test(rootAr) && !/[٠-٩]/.test(rootAr) && (await ev("document.querySelector('.rp-wk thead th').textContent")) === 'الأسبوع');
  const sAr = await toPdf('single-a1-ar');
  ok('PDF Arabic: Arabic glyphs are in the PDF (title, sections, table headers) and the footer is the Arabic one with the athlete name', ARABIC.test(sAr.all) && (sAr.all.match(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length > 300 && sAr.pages.every(p => /Ali Senior/.test(p.text)) && sAr.all.indexOf('Print / Save as PDF') < 0 && sAr.count >= 3, (sAr.all.match(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length);
  await open('team=Senior&season=' + KEY + '&status=all', 'ar'); const bArAll = await toPdf('bundle-all-ar');
  await send('Page.navigate', { url: 'data:text/html;charset=utf-8,<meta charset=utf-8><p style="font:20pt sans-serif">%D9%85%D8%B3%D9%88%D8%AF%D8%A9</p>' }); await sleep(400);
  const refPdf = PDF.read(Buffer.from((await send('Page.printToPDF', { landscape: true })).result.data, 'base64')); const MASWADA = norm(refPdf.pages[0].text).trim().normalize('NFKC'); const hasMark = t => { const n = t.normalize('NFKC'); return n.indexOf(MASWADA) > -1 || n.indexOf(MASWADA.split('').reverse().join('')) > -1; };
  await open('uid=a2&season=' + KEY, 'ar'); const sA2ar = await toPdf('single-a2-draft-ar');
  ok('PDF Arabic bundle (all): new page per athlete (' + bArAll.count + ' pages), every page has its own athlete footer; the Arabic DRAFT mark is on every page of the draft athlete only', ARABIC.test(bArAll.all) && MASWADA.length >= 4 && bArAll.count > 6 && bArAll.pages.every(p => /(Senior|Forked)/.test(p.text)) &&
    sA2ar.pages.every(p => hasMark(p.text)) && bArAll.pages.filter(p => /Bader/.test(p.text)).every(p => hasMark(p.text)) && bArAll.pages.filter(p => !/Bader/.test(p.text)).every(p => !hasMark(p.text)) && Math.abs(sA2ar.count - sA2.count) <= 1, [MASWADA, sA2ar.count, sA2.count, bArAll.pages.map(p => (/Bader/.test(p.text) ? 'B' : '-') + (hasMark(p.text) ? 'M' : '.')).join(' '), sA2ar.pages.map(p => hasMark(p.text) ? 'M' : '.').join('')]);
  await open('uid=a1&season=' + KEY, 'en'); const enBoxes = ['.rp-head', '.rp-meta', '.rp-strip', '.rp-cards', '.rp-wk', '.rp-wk thead th:nth-child(5)', '.rp-wk thead th:nth-child(9)', '.rp-wk tbody tr[data-w="4"] td:nth-child(9)'];
  for (const lang of ['en', 'ar']) { await open('uid=a1&season=' + KEY, lang); await PAR.grab('print', lang, enBoxes); }
  PAR.compare({ print: enBoxes });   // positions below wrapped text blocks move with the line count; left/width stay strict

  // ===================== assistant, entry buttons, read-only =====================
  role = 'assistantCoach';
  ok('assistant coach can open the report; the head coach name is read from the coach record', await open('uid=a1&season=' + KEY, 'en') && /Head coach Head Coach/.test(await txt('.rp-meta')) && (await ev("document.querySelectorAll('.rp-wk tbody tr').length")) === 52);
  const sAs = await toPdf('single-a1-assistant-en');
  ok('assistant can print: same pages and footer as the head coach\'s PDF', sAs.count === single.count && sAs.pages.every(p => norm(p.text).indexOf(footerOf('Ali Senior')) > -1));
  ok('assistant: a bundle works too', await open('team=Senior&season=' + KEY, 'en') && (await ev("document.querySelectorAll('.rp-wrap').length")) === 2);
  ok('the report page never wrote anything (all runs)', (await nW()) === 0);
  role = 'coach';
  await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(250); await ev("localStorage.setItem('hub.lang','en'); localStorage.setItem('ts:periodization:seasonCategory','Senior'); true");
  await send('Page.navigate', { url: BASE + '/fencing-hub/periodization/individual/?uid=a1&season=' + KEY }); await sleep(500); await waitFor("!!document.getElementById('ip-print-one')");
  ok('editor header has "Print / Save PDF" -> print/?uid=a1&season=' + KEY, (await ev("document.getElementById('ip-print-one').textContent")) === 'Print / Save PDF' && (await ev("document.getElementById('ip-print-one').getAttribute('href')")) === '/fencing-hub/periodization/individual/print/?uid=a1&season=' + KEY + '&range=meso');
  await send('Page.navigate', { url: BASE + '/fencing-hub/periodization/individual/' }); await sleep(500); await waitFor("document.querySelectorAll('#ip-rows .ip-row').length>0");
  ok('list view: "Print category (PDF)" -> print/?team=Senior&season=<key> (approved only); the "Include drafts" checkbox adds &status=all', (await ev("document.getElementById('ip-print-cat').textContent")) === 'Print category (PDF)' && (await ev("document.getElementById('ip-print-cat').getAttribute('href')")) === '/fencing-hub/periodization/individual/print/?team=Senior&season=' + KEY + '&range=meso' && (await ev("document.getElementById('ip-incl-drafts').click(); document.getElementById('ip-print-cat').getAttribute('href')")) === '/fencing-hub/periodization/individual/print/?team=Senior&season=' + KEY + '&status=all&range=meso' && /Include drafts/.test(await txt('#ip-printbar')));
  ok('an incomplete link shows a message instead of a report', await open('team=Nope&season=' + KEY, 'en') === true && /incomplete/.test(await txt('#rp-status')));

  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the page', real.length === 0);
  console.log('sample PDFs: ' + fs.readdirSync(OUT).filter(f => /\.pdf$/.test(f)).join(', ') + '  (in ' + OUT + ')');
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
