// Real Chrome (CDP) visual + behaviour test of EN/AR on the three pages. The auth gate and Firestore are stubbed
// (Fetch interception replaces /assets/auth-gate.js); everything else is the real page code, CSS and fonts.
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const OUT = require('os').tmpdir();
let PAR;
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9444; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const results = []; const ok = (n, c, x) => { results.push([c ? 'PASS' : 'FAIL', n, x === undefined ? '' : String(x)]); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 140))); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const FAKE_GATE = (role) => `
(function () {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); }
  var today = new Date();
  function daysAgo(n) { var d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - n); return iso(d); }
  var ATH = [
    ['a1','Khalid Al-Harbi','Senior','Dammam','SOTC'], ['a2','Omar Al-Qahtani','Senior','Riyadh','Reserve'], ['a3','فهد العتيبي','U20','Dammam','SOTC'],
    ['a4','Yousef Al-Dosari','U17','Riyadh','Reserve'], ['a5','Sultan Al-Otaibi','U17','Dammam','Reserve'], ['a6','Nasser Al-Shehri','U14','Dammam','Reserve'],
    ['a7','Mazen Al-Zahrani',null,null,null]
  ];
  var CODES = ['P','P','L','P','E','I','A','P'];
  var RECS = {};
  for (var k = 0; k < 12; k++) {
    var date = daysAgo(k);
    var marks = {};
    ATH.forEach(function (a, i) { var c = CODES[(k*3 + i*2) % CODES.length]; if ((k + i) % 5 !== 4) marks[a[0]] = { s: c, note: (c === 'A' ? 'sick' : '') }; });
    RECS[date + '_x_s' + k] = { date: date, title: (k % 3 === 0 ? 'Evening bout' : 'Footwork'), type: k % 2 ? 'sc' : 'fencing', time: '1' + (k % 8) + ':00', location: k % 2 ? 'Riyadh' : 'Dammam',
      teams: (k % 4 === 0 ? ['Senior','U20','U17','U14'] : k % 4 === 1 ? ['Senior'] : k % 4 === 2 ? ['U17'] : ['U20','U14']), marks: marks, orgId: 'o1' };
  }
  // NEW-style records ({date}_t1 / {date}_t2, title 'Training n') next to the 12 old-style ones above: the Reports count ALL of them
  RECS[daysAgo(1) + '_t1'] = { date: daysAgo(1), title: 'Training 1', type: 'fencing', time: '', location: 'Dammam', teams: ['Senior'], marks: { a1: { s: 'P', note: '' }, a3: { s: 'A', note: '' } }, orgId: 'o1' };
  RECS[daysAgo(2) + '_t2'] = { date: daysAgo(2), title: 'Training 2', type: 'fencing', time: '', location: 'Dammam', teams: ['Senior'], marks: { a1: { s: 'P', note: '' } }, orgId: 'o1' };
  // ---- Weekly plan fixtures: this week's Sunday = day 0; the Senior / U20 plans start 14 days before it, so SUN+7 is week 3 (a plain prep week)
  var SUN = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay());
  window.__dd = function (n) { return iso(new Date(SUN.getFullYear(), SUN.getMonth(), SUN.getDate() + n)); };
  var PH = []; for (var p = 0; p < 52; p++) PH.push('prep');
  var TPL = {
    T1: { name: 'Senior Plan', team: 'Senior', isDefault: false, startDate: window.__dd(-14), weekPhases: PH, competitions: [{ id: 'c1', title: 'Riyadh Open', startDate: window.__dd(23), endDate: window.__dd(23), priority: 'A' }] },
    T2: { name: 'U20 Plan', team: 'U20', isDefault: true, startDate: window.__dd(-14), weekPhases: PH, competitions: [] },
    T3: { name: 'General', team: null, isDefault: false, startDate: window.__dd(-14), weekPhases: PH, competitions: [] }
  };
  var REST = [{ type: 'rest', label: '', duration: 0, rpe: 0 }];
  var MICRO = { 'T2/week_3': { weekIdx: 3, plan: { Sun: REST, Mon: [{ type: 'tactical', label: 'Tactical', duration: 45, rpe: 6 }], Tue: REST, Wed: REST, Thu: [{ type: 'strength', label: 'Gym', duration: 60, rpe: 7 }], Fri: REST, Sat: REST } } };
  window.__reads = { tpl: 0, micro: {} }; window.__sets = []; window.__denyPlan = false;
  function planDb(name) {
    return { doc: function () { return { collection: function () { return {
      get: function () { window.__reads.tpl++; if (window.__denyPlan) return Promise.reject({ code: 'permission-denied', message: 'Missing or insufficient permissions.' });
        return Promise.resolve({ docs: Object.keys(TPL).map(function (id) { return { id: id, data: function () { return TPL[id]; } }; }) }); },
      doc: function (id) { return { collection: function () { return { doc: function (wk) { return { get: function () {
        var key = id + '/' + wk; window.__reads.micro[key] = (window.__reads.micro[key] || 0) + 1;
        if (window.__denyPlan) return Promise.reject({ code: 'permission-denied' });
        var m = MICRO[key]; return Promise.resolve({ exists: !!m, data: function () { return m; } }); } }; } }; } }; }
    }; } }; } };
  }
  // saved records that relate to the plan (all in the future, so the old fixtures above are untouched)
  RECS[window.__dd(8) + '_am_sc'] = { date: window.__dd(8), title: 'AM Strength', type: 'sc', time: '', location: 'Dammam', teams: ['Senior'], marks: { a1: { s: 'P', note: '' } }, orgId: 'o1' };
  RECS[window.__dd(8) + '_pm_tactical_old'] = { date: window.__dd(8), title: 'Old plan slot', type: 'fencing', time: '', location: 'Dammam', teams: ['Senior'], marks: { a2: { s: 'L', note: '' } }, orgId: 'o1' };
  RECS[window.__dd(12) + '_x_zz'] = { date: window.__dd(12), title: 'Extra bout', type: 'fencing', time: '17:00', location: 'Dammam', teams: ['Senior'], marks: {}, orgId: 'o1' };
  // an OLD record: the Saturday Recovery of the Senior plan has no AM/PM (key am_sc now); this record was saved when single sessions were keyed day_*
  RECS[window.__dd(13) + '_day_sc'] = { date: window.__dd(13), title: 'Recovery', type: 'sc', time: '', location: 'Dammam', teams: ['Senior'], marks: { a1: { s: 'P', note: '' }, a2: { s: 'L', note: '' } }, orgId: 'o1' };
  function docs(filter) { return Object.keys(RECS).filter(function (id) { return filter(RECS[id]); }).map(function (id) { return { id: id, data: function () { return RECS[id]; } }; }); }
  function query(f) { var q = { w: function (field, op, v) { var p = f; return query(function (r) { return p(r) && (op === '==' ? r[field] === v : op === '>=' ? r[field] >= v : r[field] <= v); }); } };
    return { where: function (a, b, c) { return q.w(a, b, c); }, orderBy: function () { return this; }, get: function () { return Promise.resolve({ docs: docs(f) }); } }; }
  window.db = { batch: function () { var ops = []; return { set: function (ref, d, o) { ops.push(function () { return ref.set(d, o); }); }, delete: function () {}, commit: function () { ops.forEach(function (x) { x(); }); return Promise.resolve(); } }; }, collection: function (name) {
    if (name === 'users') return { doc: function () { return { get: function () { return Promise.resolve({ exists: true, data: function () { return { assignedAthletes: null }; } }); } }; },
      where: function () { return { where: function () { return { get: function () { return Promise.resolve({ docs: ATH.map(function (a) { return { id: a[0], data: function () { return { name: a[1], team: a[2], location: a[3], programme: a[4], role: 'athlete', orgId: 'o1' }; } }; }) }); } }; } }; } };
    if (name === 'seasonTemplates') return planDb(name);
    return { doc: function () { return { collection: function () { var base = query(function () { return true; }); base.doc = function (id) { return { set: function (data, opts) { window.__sets.push({ id: id, data: data, opts: opts }); return Promise.resolve(); } }; }; return base; } }; } };
  } };
  window.ADA_USER = { uid: 'u1', role: '${role}', orgId: 'o1', name: '${role === 'coach' ? 'Marko Head' : 'Assistant One'}' };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

(async () => {
  const profile = H.profileDir('cdpv-');
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--window-size=1100,1000', 'about:blank'], { stdio: 'ignore' });
  let targets; for (let i = 0; i < 160; i++) { try { targets = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (targets.some(t => t.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pending = {}; const errors = []; let role = 'coach';
  ws.addEventListener('message', async ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending[m.id]) { pending[m.id](m); delete pending[m.id]; }
    if (m.method === 'Fetch.requestPaused') {
      const u = m.params.request.url;
      if (/\/assets\/auth-gate\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(FAKE_GATE(role)).toString('base64') });
      else if (/\/sw\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 404, body: '' });
      else send('Fetch.continueRequest', { requestId: m.params.requestId });
    }
    if (m.method === 'Runtime.exceptionThrown') errors.push('EXC ' + (m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails.text));
  });
  const send = (method, params) => new Promise(r => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || '').slice(0, 300)); return r.result && r.result.result && r.result.result.value; };
  const waitFor = async (e, ms) => { const t = Date.now(); while (Date.now() - t < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(250); } return false; };
  PAR = require('./parity')(ev, ok);
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const nav = async (url, lang) => {
    await send('Page.navigate', { url: 'about:blank' }); await sleep(200);
    await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(300);
    await ev("localStorage.setItem('hub.lang','" + lang + "'); localStorage.setItem('ts:attendance:category','All'); true");
    await send('Page.navigate', { url }); await sleep(800);
  };
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64')); };
  const setW = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h || 900, deviceScaleFactor: 1, mobile: w < 600 });

  const TAKE = BASE + '/fencing-hub/attendance/', REP = BASE + '/fencing-hub/attendance/reports/', LOGIN = BASE + '/apps/attendance/login.html';

  for (const lang of ['en', 'ar']) {
    await setW(1100, 900);
    // ---------- reports ----------
    await nav(REP, lang);
    ok(lang + ' reports: data rendered', await waitFor("document.querySelectorAll('#rp-grid tbody tr').length>0"));
    ok(lang + ' reports: totals over MIXED old + new records: 12 old ({date}_x_*) + Training 1 + Training 2 = 14 sessions held, 14 register columns, no Fencing / S&C columns or filter', (await ev("document.querySelectorAll('.rp-card-v')[1].textContent")) === '14' && (await ev("document.querySelectorAll('#rp-grid thead th.rp-sess').length")) === 14 && (await ev("document.querySelectorAll('#rp-grid thead th.rp-pct').length")) === 2 && !(await ev("!!document.getElementById('rp-sel-sess')")));
    const hdrs = await ev("JSON.stringify({days: Array.from(document.querySelectorAll('#rp-grid thead tr:first-child th.rp-day')).map(function(t){return [t.textContent, t.colSpan]}), sess: Array.from(document.querySelectorAll('#rp-grid thead tr:nth-child(2) th')).map(function(t){return [t.textContent, t.title]}), ds: document.querySelectorAll('#rp-grid thead .rp-ds').length, dsBody: document.querySelectorAll('#rp-grid tbody tr:first-child td.rp-ds').length})").then(JSON.parse);
    const two = hdrs.days.filter(d => d[1] === 2);
    ok(lang + ' reports: two-row header: 12 day headers (weekday + dd/mm, spanning that day\'s sessions: 2 + 2 + ten single), 14 session cells in row 2', hdrs.days.length === 12 && two.length === 2 && hdrs.days.reduce((n, d) => n + d[1], 0) === 14 && hdrs.sess.length === 14 && hdrs.days.every(d => /\d\d\/\d\d$/.test(d[0])) && (lang === 'ar' ? hdrs.days.every(d => /[\u0600-\u06FF]/.test(d[0])) : hdrs.days.every(d => /^[A-Z][a-z]{2}\d\d\/\d\d$/.test(d[0]))), JSON.stringify(hdrs.days));
    ok(lang + ' reports: session numbers "1" then "2" / old record by its time; the old record\'s full title is in the tooltip; Training 1 sorts before the old record of its day', hdrs.sess.some(s => s[0] === '1' && /Training 1|تدريب 1/.test(s[1])) && hdrs.sess.some(s => s[0] === '2' && /Training 2|تدريب 2/.test(s[1])) && hdrs.sess.some(s => /^\d\d:00$/.test(s[0]) && /Footwork|Evening bout/.test(s[1])), JSON.stringify(hdrs.sess.slice(0, 6)));
    ok(lang + ' reports: divider before each day except the first (11 day headers + 11 first-session cells, and the body cells line up); none between sessions of one day', hdrs.ds === 22 && hdrs.dsBody === 11, JSON.stringify([hdrs.ds, hdrs.dsBody]));
    const leg = await ev("Array.from(document.querySelectorAll('#rp-legend > span')).map(function(s){return s.textContent})");
    ok(lang + ' reports: legend = P, I, A, T, (L, E only because this period has such marks), Unmarked', leg.length === 7 && leg.some(x => /Late|متأخر/.test(x)) && leg.some(x => /Excused|بعذر/.test(x)), JSON.stringify(leg));
    ok(lang + ' reports: dir stays ltr', await ev("document.documentElement.dir==='ltr'"));
    const sel = await ev("Array.from(document.querySelectorAll('#rp-sel-period option,#rp-sel-loc option,#rp-sel-prog option')).map(o=>o.textContent).join('|')");
    ok(lang + ' reports: dropdown labels', lang === 'ar' ? sel === 'آخر 30 يومًا|هذا الأسبوع|هذا الشهر|مخصصة|الكل|الدمام|الرياض|الكل|SOTC|الاحتياط' : /Last 30 days\|This week/.test(sel), sel);
    // sticky athlete column stays at the left edge in both languages
    const geo = await ev("(function(){var sc=document.querySelector('.rp-scroll').getBoundingClientRect(), n=document.querySelector('.rp-grid th.rp-name').getBoundingClientRect(); return [Math.round(n.left-sc.left), Math.round(sc.right-n.right)]})()");
    ok(lang + ' reports: athlete column at the left edge', geo[0] <= 2, JSON.stringify(geo));
    ok(lang + ' reports: cards + percentages LTR numerals', await ev("Array.from(document.querySelectorAll('.rp-card-v')).every(function(e){return /^[0-9–%]+$/.test(e.textContent)})"));
    ok(lang + ' reports: cell labels', (await ev("document.querySelector('.rp-cell.P') ? document.querySelector('.rp-cell.P').textContent : ''")) === (lang === 'ar' ? 'ح' : 'P'));
    const grp = await ev("Array.from(document.querySelectorAll('#rp-groups .rp-bar-h span:first-child')).map(s=>s.textContent).join('|')");
    ok(lang + ' reports: group labels (team Latin, location translated)', lang === 'ar' ? /U17 الدمام/.test(grp) || /U17 الرياض/.test(grp) : /U17 Dammam|U17 Riyadh/.test(grp), grp);
    await PAR.grab('reports', lang, ['.hub-header', '.hub-subnav', '#rp-filters', '#rp-cards', '.rp-scroll', '#rp-grid', '#rp-grid tbody tr', '#rp-groups']);
    if (lang === 'en') await PAR.subnavAt(send, 'reports page sub-nav');
    await shot('reports-' + lang);
    // switch language on reports: filter selection kept, no reload
    await ev("window.__marker = 7; F.team = 'Senior'; renderControls(); render(); true");
    await ev("document.querySelector('.hub-lang-btn[data-lang=\"" + (lang === 'ar' ? 'en' : 'ar') + "\"]').click(); true"); await sleep(400);
    ok(lang + ' reports: switch keeps filters + page', (await ev('window.__marker')) === 7 && (await ev("document.getElementById('rp-sel-team').value")) === 'Senior');
    ok(lang + ' reports: filtered summary re-translated', /Filtered|مُصفّى/.test(await ev("document.getElementById('rp-filtered').textContent")));
    // mobile layout
    await setW(390, 900); await nav(REP, lang); await waitFor("document.querySelectorAll('#rp-grid tbody tr').length>0");
    ok(lang + ' reports(390px): no horizontal page scroll', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1"), await ev("document.documentElement.scrollWidth + '/' + window.innerWidth"));
    await shot('reports-' + lang + '-390');
    await setW(1100, 900);

    // ---------- login ----------
    await send('Fetch.disable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*sw.js*' }] });
    await nav(LOGIN, lang); await sleep(1500);
    ok(lang + ' login: strings', (await ev("document.querySelector('#lg-go').textContent + '|' + document.querySelector('#lg-forgot').textContent")) === (lang === 'ar' ? 'تسجيل الدخول|نسيت كلمة المرور؟' : 'Sign in|Forgot password?'));
    ok(lang + ' login: toggle at the right edge of the card', await ev("(function(){var t=document.querySelector('.hub-lang').getBoundingClientRect(), c=document.querySelector('.lg-card').getBoundingClientRect(); return t.right>=c.right-2})()"));
    await PAR.grab('login', lang, ['.lg-card', '.lg-lang', '.lg-logo', 'h1', '.lg-sub', '#lg-form', '#lg-email', '#lg-go', '.lg-foot']);
    await ev("document.getElementById('lg-email').value='x@y.invalid';document.getElementById('lg-pass').value='bad-pass-123';document.getElementById('lg-form').requestSubmit();true");
    await waitFor("document.getElementById('lg-msg').textContent.length>0 && !/Signing|جارٍ/.test(document.getElementById('lg-msg').textContent)", 20000);
    const lm = await ev("document.getElementById('lg-msg').textContent");
    ok(lang + ' login: error message localized', lang === 'ar' ? /[\u0621-\u064A]/.test(lm) : /Incorrect|Too many|Could not/.test(lm), lm);
    await ev("document.querySelector('.hub-lang-btn[data-lang=\"" + (lang === 'ar' ? 'en' : 'ar') + "\"]').click(); true"); await sleep(300);
    const lm2 = await ev("document.getElementById('lg-msg').textContent");
    ok(lang + ' login: message re-translated on switch', lm2 !== lm, lm + ' -> ' + lm2);
    await shot('login-' + lang);
  }

  // assistant coach: subtitle + reports gating, in Arabic
  role = 'assistantCoach'; await setW(1100, 900);
  await nav(TAKE, 'ar'); await waitFor("document.querySelectorAll('#at-sess .at-chip').length>0");
  ok('assistant(ar) take: subtitle', (await ev("document.getElementById('hub-subtitle').textContent")) === 'فريق الإيبيه · عرض المدرب المساعد');
  ok('assistant(ar) take: the first two chips are the fixed "تدريب 1" / "تدريب 2" (plans are irrelevant)', eq(await ev("Array.from(document.querySelectorAll('#at-sess .at-sc')).slice(0,2).map(function(c){return c.textContent.replace(' ✓','')})"), ['تدريب 1', 'تدريب 2']));
  ok('assistant(ar) take: Reports tab hidden', await ev("document.getElementById('at-tab-reports').style.display==='none'"));
  await nav(REP, 'ar'); await sleep(1500);
  ok('assistant(ar) reports: notice shown in Arabic', (await ev("document.getElementById('rp-denied').style.display")) === 'block' && /للمدربين الرئيسيين/.test(await ev("document.getElementById('rp-denied').textContent")));
  await shot('reports-assistant-ar');

  PAR.compare({ login: ['.lg-card', '.lg-foot'] });   // the footer sentence wraps to 2 lines in EN, 1 in AR
  ws.close(); chrome.kill();
  for (const r of results) console.log(r.join('  '));
  const f = results.filter(r => r[0] === 'FAIL').length;
  const real = errors.filter(e => !/favicon|ERR_|firebase/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 4).join(' || ') : 'none'));
  console.log((results.length - f) + '/' + results.length + ' passed');
  process.exit(f ? 1 : 0);
})().catch(e => { console.error('visual crashed', e); process.exit(2); });
