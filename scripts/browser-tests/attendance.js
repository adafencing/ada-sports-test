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
    ['a1','Khalid Al-Harbi','Senior','Dammam','SOTC'], ['a2','Omar Al-Qahtani','Senior','Riyadh','C'], ['a3','فهد العتيبي','U20','Dammam','SOTC'],
    ['a4','Yousef Al-Dosari','U17','Riyadh','Academy'], ['a5','Sultan Al-Otaibi','U17','Dammam','Academy'], ['a6','Nasser Al-Shehri','U14','Dammam','Academy'],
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
    // ---------- take attendance ----------
    await nav(TAKE, lang);
    ok(lang + ' take: ready + sessions', await waitFor("document.querySelectorAll('#at-list .at-item').length>0"));
    ok(lang + ' take: <html> lang set, dir stays ltr', await ev("document.documentElement.lang==='" + lang + "' && document.documentElement.dir==='ltr'"));
    const chips = await ev("Array.from(document.querySelectorAll('#at-cats .at-chip')).map(b=>b.textContent).join(',')");
    ok(lang + ' take: chips', chips === (lang === 'ar' ? 'الكل,Senior,U20,U17,U14' : 'All,Senior,U20,U17,U14'), chips);
    ok(lang + ' take: subtitle', (await ev("document.getElementById('hub-subtitle').textContent")) === (lang === 'ar' ? 'فريق الإيبيه · عرض المدرب الرئيسي' : 'Epee Team · Head Coach view'));
    const dl = await ev("document.getElementById('at-datelabel').textContent");
    ok(lang + ' take: date label (Western digits)', lang === 'ar' ? /[\u0621-\u064A]/.test(dl) && !/[\u0660-\u0669]/.test(dl) && /\d{4}/.test(dl) : /[A-Za-z]/.test(dl) && /\d{4}/.test(dl), dl);
    ok(lang + ' take: body font', lang === 'ar' ? /IBM Plex Sans Arabic/.test(await ev("getComputedStyle(document.body).fontFamily")) : true);
    // open first session, check athlete rows + mark buttons
    await ev("document.querySelector('#at-list .at-item').click(); true");
    ok(lang + ' take: athletes listed', await waitFor("document.querySelectorAll('#at-ath .at-ath').length>0"));
    const btnText = await ev("Array.from(document.querySelector('#at-ath .at-sts').children).map(b=>b.textContent).join(',')");
    ok(lang + ' take: mark button labels', btnText === (lang === 'ar' ? 'حاضر,متأخر,بعذر,مصاب,غائب' : 'P,L,E,I,A'), btnText);
    const sizes = await ev("Array.from(document.querySelectorAll('#at-ath .at-st')).every(function(b){var r=b.getBoundingClientRect();return r.height>=44&&r.width>=44})");
    ok(lang + ' take: mark buttons >= 44px', sizes);
    ok(lang + ' take: lang toggle >= 44px', await ev("Array.from(document.querySelectorAll('.hub-lang-btn')).every(function(b){var r=b.getBoundingClientRect();return r.height>=44&&r.width>=44})"));
    // header order is identical in both languages: logo at the left end, language toggle at the right end
    const pos = await ev("(function(){var t=document.querySelector('.hub-lang').getBoundingClientRect(), l=document.querySelector('.hub-logo').getBoundingClientRect(); return [t.left<l.left, t.right>l.right]})()");
    ok(lang + ' take: toggle at the right edge, logo at the left (same as EN)', pos[1] === true && pos[0] === false, JSON.stringify(pos));
    // arrows are never mirrored
    const flip = await ev("getComputedStyle(document.querySelector('#at-prev .hub-arrow')).transform");
    ok(lang + ' take: day arrow not mirrored', flip === 'none' || /matrix\(1,/.test(flip), flip);
    await PAR.grab('take', lang, ['.hub-header', '.hub-subnav', '#at-cats', '#at-list', '#at-ath', '#at-ath .at-ath']);
    if (lang === 'en') await PAR.subnavAt(send, 'take attendance page sub-nav');
    await shot('take-' + lang);

    // switch language WITHOUT reload and WITHOUT losing unsaved marks
    await ev("window.__marker = 42; document.querySelector('#at-ath .at-st').click(); true");   // mark first athlete 'P'
    const before = await ev("JSON.stringify(Object.keys(cur.marks).length) + ':' + cur.dirty");
    await ev("document.querySelector('.hub-lang-btn[data-lang=\"" + (lang === 'ar' ? 'en' : 'ar') + "\"]').click(); true"); await sleep(400);
    ok(lang + ' take: switch keeps page (no reload)', (await ev('window.__marker')) === 42);
    ok(lang + ' take: switch keeps unsaved marks', (await ev("JSON.stringify(Object.keys(cur.marks).length) + ':' + cur.dirty")) === before, before);
    const other = lang === 'ar' ? 'en' : 'ar';
    ok(lang + ' take: switch re-rendered to ' + other, (await ev("document.documentElement.lang")) === other && (await ev("document.querySelector('#at-ath .at-st').textContent")) === (other === 'ar' ? 'حاضر' : 'P'));
    ok(lang + ' take: every button state matches the stored marks after switch', await ev("listedAthletes().every(function(a,i){var row=document.querySelectorAll('#at-ath .at-ath')[i];var m=cur.marks[a.id];return Array.from(row.querySelectorAll('.at-st')).every(function(b,j){return (b.getAttribute('aria-pressed')==='true')===(!!m&&m.s===CODES[j])})})"));
    ok(lang + ' take: stored code stays P', await ev("Object.values(cur.marks).every(function(m){return 'PLEIA'.indexOf(m.s)>-1 && m.s.length===1})"));

    // ---------- reports ----------
    await nav(REP, lang);
    ok(lang + ' reports: data rendered', await waitFor("document.querySelectorAll('#rp-grid tbody tr').length>0"));
    ok(lang + ' reports: dir stays ltr', await ev("document.documentElement.dir==='ltr'"));
    const sel = await ev("Array.from(document.querySelectorAll('#rp-sel-period option,#rp-sel-loc option,#rp-sel-prog option,#rp-sel-sess option')).map(o=>o.textContent).join('|')");
    ok(lang + ' reports: dropdown labels', lang === 'ar' ? sel === 'آخر 30 يومًا|هذا الأسبوع|هذا الشهر|مخصصة|الكل|الدمام|الرياض|الكل|SOTC|لاعب فئة C|الأكاديمية|الكل|المبارزة|القوة والتكييف' : /Last 30 days\|This week/.test(sel), sel);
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
    await nav(TAKE, lang); await waitFor("document.querySelectorAll('#at-list .at-item').length>0"); await ev("document.querySelector('#at-list .at-item').click(); true"); await waitFor("document.querySelectorAll('#at-ath .at-ath').length>0");
    ok(lang + ' take(390px): no horizontal page scroll', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1"), await ev("document.documentElement.scrollWidth + '/' + window.innerWidth"));
    await shot('take-' + lang + '-390');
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

  // ---------- sessions come from the Weekly plan ----------
  // Expected slots are written by hand from ADA's 5+1 rhythm (prep): Sun AM Speed / PM Technical, Mon AM Strength / PM Technical, Tue Technical,
  // Wed AM Conditioning / PM Technical, Thu AM Strength / PM Tactical, Fri rest, Sat Recovery. Competition (Senior) on SUN+23: Tue Activation, Wed Competition, Thu Recovery.
  role = 'coach';
  const TXT = {
    en: { am: 'AM', pm: 'PM', fen: 'Fencing', sc: 'S&C', comp: 'Competition', rec: 'Recovery', none: 'No session planned', hint: 'Use "+ New session" to take attendance anyway.', notIn: 'Not in current plan', notTaken: 'Not taken yet' },
    ar: { am: 'صباحًا', pm: 'مساءً', fen: 'المبارزة', sc: 'القوة والتكييف', comp: 'منافسة', rec: 'استشفاء', none: 'لا توجد حصة مخطط لها', hint: 'استخدم «+ حصة جديدة» لأخذ الحضور على أي حال.', notIn: 'ليست في الخطة الحالية', notTaken: 'لم يُؤخذ بعد' }
  };
  const titles = () => ev("Array.from(document.querySelectorAll('#at-list .at-item .at-item-t')).map(function(x){return x.textContent})");
  const settled = "!!document.querySelector('#at-list .at-item, #at-list .at-hint, #at-list .at-note')";
  const goDate = async (n) => { const d = await ev('__dd(' + n + ')'); await ev("setDate('" + d + "'); true"); await sleep(150); await waitFor("curDate==='" + d + "' && " + settled); return d; };
  const goCat = async (c) => { await ev("setCat('" + c + "'); true"); await sleep(100); };
  for (const lang of ['en', 'ar']) {
    const X = TXT[lang], dot = ' · ';
    await setW(1100, 900); await nav(TAKE, lang);
    await waitFor("document.querySelectorAll('#at-list .at-item').length>0");
    await goCat('Senior');
    // a plain prep week
    await goDate(7);   // Sunday, week 3
    ok(lang + ' plan: Sunday = AM Fencing, PM Fencing', eq(await titles(), [X.am + dot + X.fen, X.pm + dot + X.fen]), JSON.stringify(await titles()));
    await goDate(9);   // Tuesday
    ok(lang + ' plan: Tuesday = one session, no AM/PM', eq(await titles(), [X.fen]), JSON.stringify(await titles()));
    await goDate(13);  // Saturday
    ok(lang + ' plan: Saturday = Recovery', eq(await titles(), [X.rec]), JSON.stringify(await titles()));
    { const bd = await ev("Array.from(document.querySelectorAll('#at-list .at-item')).map(function(b){return Array.from(b.querySelectorAll('.at-badge')).map(function(x){return x.textContent}).join('+')})");
      ok(lang + ' plan: an OLD record saved as {date}_day_sc matches the Saturday session (day_* is an alias of am_*): ONE item, shown as taken, NOT flagged "Not in current plan", no duplicate row', bd.length === 1 && bd[0].indexOf(X.notIn) < 0 && bd[0] !== X.notTaken && /2/.test(bd[0]), JSON.stringify(bd)); }
    await ev("document.querySelectorAll('#at-list .at-item')[0].click(); true");
    ok(lang + ' plan: opening it shows the OLD record (id date_day_sc, its marks) as the planned am_sc slot, so a save updates that record instead of creating a second one', await waitFor("cur && cur.item.planned && cur.item.planned.key==='am_sc' && cur.item.recordId===curDate+'_day_sc' && !cur.isNew && cur.marks.a1 && cur.marks.a1.s==='P' && cur.marks.a2.s==='L'"));
    await goDate(19);  // Friday of week 4: rest, no records
    ok(lang + ' plan: rest day shows "No session planned" + the ad-hoc hint', (await ev("document.querySelector('#at-list .at-empty').textContent")) === X.none && (await ev("document.querySelector('#at-list .at-hint').textContent")) === X.hint, await ev("document.getElementById('at-list').textContent"));
    ok(lang + ' plan: rest day keeps the "+ New session" button, no error banner', (await ev("document.getElementById('at-extra').disabled===false && document.getElementById('hub-error').style.display==='none'")) === true);
    // ad-hoc session on a rest day still works
    await ev("document.getElementById('at-extra').click(); true"); await sleep(200);
    ok(lang + ' plan: ad-hoc session on a rest day opens the editor', await ev("!!document.querySelector('#at-right input[type=text]') && cur.isNew && /_x_/.test(cur.item.recordId)"));
    // a saved planned record + a record that is not in the plan
    await goDate(8);   // Monday
    ok(lang + ' plan: Monday lists the 2 planned slots first, then the old record', eq(await titles(), [X.am + dot + X.sc, X.pm + dot + X.fen, 'Old plan slot']), JSON.stringify(await titles()));
    const badges = await ev("Array.from(document.querySelectorAll('#at-list .at-item')).map(function(b){return Array.from(b.querySelectorAll('.at-badge')).map(function(x){return x.textContent}).join('+')})");
    ok(lang + ' plan: planned+saved shows taken, planned+unsaved "Not taken yet", old record "Not in current plan"', badges.length === 3 && /1/.test(badges[0]) && badges[0].indexOf(X.notIn) < 0 && badges[1] === X.notTaken && badges[2].indexOf(X.notIn) > -1, JSON.stringify(badges));
    await ev("document.querySelectorAll('#at-list .at-item')[2].click(); true");
    ok(lang + ' plan: an unplanned saved record still opens with its marks', await waitFor("cur && cur.item.recordId.indexOf('_pm_tactical_old')>-1 && cur.marks.a2 && cur.marks.a2.s==='L'"));
    ok(lang + ' plan: a record with a planned key opens as that slot (record id = date_key)', await (async () => { await ev("document.querySelectorAll('#at-list .at-item')[0].click(); true"); return waitFor("cur && cur.item.recordId===curDate+'_am_sc' && cur.marks.a1 && cur.item.planned.key==='am_sc'"); })());
    // Friday with an ad-hoc record: the note + the flagged record
    await goDate(12);
    ok(lang + ' plan: rest day with a saved ad-hoc record: note + "Not in current plan"', (await ev("document.querySelector('#at-list .at-note').textContent")) === X.none && (await ev("document.querySelector('#at-list .at-item .at-badge:last-child').textContent")) === X.notIn);
    // competition week (Senior): Tue Activation, Wed Competition, Thu Recovery
    await goDate(22); const t22 = await titles();
    await goDate(23); const t23 = await titles();
    await goDate(24); const t24 = await titles();
    ok(lang + ' plan: day before the competition = one activation session', eq(t22, [X.fen]), JSON.stringify(t22));
    ok(lang + ' plan: competition day = Competition', eq(t23, [X.comp]), JSON.stringify(t23));
    ok(lang + ' plan: day after = Recovery', eq(t24, [X.rec]), JSON.stringify(t24));
    const sub = await ev("document.querySelector('#at-list .at-item .at-item-s').textContent");
    ok(lang + ' plan: the plan label is shown under the name', sub === 'Recovery', sub);
    // outside the season, team with no template
    await goDate(-40);
    ok(lang + ' plan: date outside the season = "No session planned" + ad-hoc', (await ev("document.querySelector('#at-list .at-empty').textContent")) === X.none && (await ev("document.querySelectorAll('#at-list .at-item').length")) === 0);
    await goCat('U14'); await goDate(8);
    ok(lang + ' plan: a team with no template = "No session planned", no error', (await ev("document.querySelector('#at-list .at-empty').textContent")) === X.none && (await ev("document.getElementById('hub-error').style.display")) === 'none');
    // a template without a team is never used (General): U17 has none either
    await goCat('U17'); ok(lang + ' plan: U17 (only a team-less template exists) = none', (await ev("document.querySelector('#at-list .at-empty') && document.querySelector('#at-list .at-empty').textContent")) === X.none);
    // U20: the saved microcycle (Monday = one Tactical) wins over the pattern
    await goCat('U20'); await goDate(8);
    ok(lang + ' plan: U20 Monday follows the SAVED microcycle (one session)', eq(await titles(), [X.fen]), JSON.stringify(await titles()));
    await goDate(11);
    ok(lang + ' plan: U20 Thursday saved = Gym (S&C)', eq(await titles(), [X.sc]), JSON.stringify(await titles()));
    await goDate(7);
    ok(lang + ' plan: U20 Sunday saved as rest = none', (await ev("document.querySelector('#at-list .at-empty').textContent")) === X.none);
    // All: grouped by slot with the teams as tags
    await goCat('All'); await goDate(8);
    const allT = await titles();
    ok(lang + ' plan: All, Monday = AM S&C (Senior), Fencing (U20 saved), PM Fencing (Senior), then the old record', eq(allT, [X.am + dot + X.sc, X.fen, X.pm + dot + X.fen, 'Old plan slot']), JSON.stringify(allT));
    const tags = await ev("Array.from(document.querySelectorAll('#at-list .at-item')).slice(0,3).map(function(b){return Array.from(b.querySelectorAll('.at-tag')).map(function(t){return t.textContent}).join(',')})");
    ok(lang + ' plan: All shows the team(s) of each slot as tags', eq(tags, ['Senior', 'U20', 'Senior']), JSON.stringify(tags));
    await ev("document.querySelectorAll('#at-list .at-item')[1].click(); true");
    await waitFor("cur && cur.item.planned && cur.item.planned.key==='am_fencing'");
    ok(lang + ' plan: All, a U20-only slot lists only U20 athletes', (await ev("Array.from(document.querySelectorAll('#at-ath .at-ath-n')).map(function(n){return n.firstChild.textContent}).join('|')")) === 'فهد العتيبي');
    // saving a planned session: record id date_key, type from the plan, the plan's team in teams[]
    await goCat('Senior'); await goDate(9);
    await ev("window.confirm=function(){return true}; document.querySelectorAll('#at-list .at-item')[0].click(); true");
    await waitFor("cur && cur.item.planned");
    ok(lang + ' plan: opening a planned slot pre-fills title + type from the plan', (await ev("cur.title + '|' + cur.type + '|' + cur.isNew")) === 'Technical|fencing|true');
    await ev("document.querySelector('#at-ath .at-st').click(); document.getElementById('at-save').click(); true");
    await waitFor("window.__sets.length>0");
    const sv = await ev("JSON.stringify(window.__sets[window.__sets.length-1])");
    const s = JSON.parse(sv), d9 = await ev('__dd(9)');
    ok(lang + ' plan: saved under attendance/{org}/records/{date}_{key}', s.id === d9 + '_am_fencing', s.id);
    ok(lang + ' plan: saved data: type fencing, teams [Senior], title, takenBy, merge', s.data.type === 'fencing' && eq(s.data.teams, ['Senior']) && s.data.title === 'Technical' && s.data.takenBy === 'u1' && s.data.date === d9 && s.opts && s.opts.merge === true, sv.slice(0, 200));
    // the plan is read once per template + week while the page stays open
    await goDate(7); await goDate(8); await goDate(9); await goDate(10);
    const rd = await ev("JSON.stringify(window.__reads)");
    const R = JSON.parse(rd);
    ok(lang + ' plan: every template + week is read once (templates once, week_3 once per template)', R.tpl === 1 && R.micro['T1/week_3'] === 1 && R.micro['T2/week_3'] === 1, rd);
    // language switch re-renders the slot names without reloading
    await goCat('Senior'); await goDate(8);
    const other = lang === 'ar' ? 'en' : 'ar';
    await ev("document.querySelector('.hub-lang-btn[data-lang=\"" + other + "\"]').click(); true"); await sleep(300);
    ok(lang + ' plan: language switch re-translates the slots', eq(await titles(), [TXT[other].am + dot + TXT[other].sc, TXT[other].pm + dot + TXT[other].fen, 'Old plan slot']), JSON.stringify(await titles()));
    await ev("document.querySelector('.hub-lang-btn[data-lang=\"" + lang + "\"]').click(); true"); await sleep(300);
    ok(lang + ' plan: dir stays ltr', await ev("document.documentElement.dir==='ltr'"));
    // permission denied on the plan (an account that cannot read it): no error, "No session planned", records and ad-hoc still work
    await ev("window.__denyPlan = true; HubPlanned.clearCache(); true");
    await goDate(10);
    ok(lang + ' plan: plan not readable = "No session planned", no error banner', (await ev("document.querySelector('#at-list .at-empty').textContent")) === X.none && (await ev("document.getElementById('hub-error').style.display")) === 'none');
    await goDate(8);
    ok(lang + ' plan: plan not readable: saved records are still listed (and not flagged)', eq(await titles(), ['AM Strength', 'Old plan slot']) && (await ev("document.querySelectorAll('#at-list .at-item .at-badge').length")) === 2);
    await ev("window.__denyPlan = false; HubPlanned.clearCache(); true");
    // 390px
    await setW(390, 900); await goDate(8); await goCat('Senior'); await goDate(8);
    ok(lang + ' plan(390px): no horizontal page scroll', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1"), await ev("document.documentElement.scrollWidth + '/' + window.innerWidth"));
    await shot('plan-' + lang + '-390');
    await setW(1100, 900); await shot('plan-' + lang);
  }
  // deep link from the Weekly plan: ?date=&team=&slot= opens that day, category and planned session
  {
    const now = new Date(), sun = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay()), pd = n => { const d = new Date(sun.getFullYear(), sun.getMonth(), sun.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    await setW(1100, 900); await nav(TAKE + '?date=' + pd(8) + '&team=Senior&slot=am_sc', 'en');
    ok('deep link: ?date=&team=&slot= opens that date, that category and that planned session (record id date_slot)', await waitFor("curDate==='" + pd(8) + "' && cat==='Senior' && cur && cur.item.recordId==='" + pd(8) + "_am_sc' && cur.item.planned && cur.item.planned.key==='am_sc'"));
    ok('deep link: the date field, the category chip and the selected card agree', (await ev("document.getElementById('at-date').value")) === pd(8) && (await ev("document.querySelector('#at-cats .at-chip.on').textContent")) === 'Senior' && (await ev("document.querySelector('#at-list .at-item.on .at-item-t').textContent")) === 'AM · S&C');
    await nav(TAKE + '?date=' + pd(9) + '&team=Senior&slot=am_fencing', 'en');
    await nav(TAKE + '?date=' + pd(13) + '&team=Senior&slot=am_sc', 'en');
    ok('deep link slot=am_sc on a day whose record was saved as day_sc: opens that OLD record (not a new one)', await waitFor("cur && cur.item.recordId==='" + pd(13) + "_day_sc' && !cur.isNew && cur.marks.a1 && cur.marks.a1.s==='P'"));
    await nav(TAKE + '?date=' + pd(9) + '&team=Senior&slot=am_fencing', 'en');
    ok('deep link to a planned session that has no record yet: opens it as a new, pre-filled session', await waitFor("cur && cur.item.recordId==='" + pd(9) + "_am_fencing' && cur.isNew && cur.title==='Technical'"));
    await nav(TAKE + '?date=' + pd(9) + '&team=Senior&slot=am_sc', 'en'); await sleep(900);
    ok('deep link to a slot that is not in the plan: the day opens, nothing is selected, no error', (await ev("curDate")) === pd(9) && (await ev("cur===null")) && (await ev("document.getElementById('hub-error').style.display")) === 'none');
    await nav(TAKE + '?date=2026-13-45&team=Nope&slot=%3Cx%3E', 'en'); await sleep(900);
    ok('deep link with bad values is ignored: today, the remembered category, nothing selected', (await ev("curDate")) === await ev("toISO(new Date())") && (await ev("cat")) === 'All' && (await ev("cur===null")));
  }
  // an assistant coach sees the same planned sessions
  role = 'assistantCoach'; await setW(1100, 900); await nav(TAKE, 'en'); await waitFor("document.querySelectorAll('#at-list .at-item').length>0");
  await goCat('Senior'); await goDate(8);
  ok('assistant plan: same planned sessions as the head coach', eq(await titles(), ['AM · S&C', 'PM · Fencing', 'Old plan slot']), JSON.stringify(await titles()));

  // assistant coach: subtitle + reports gating, in Arabic
  role = 'assistantCoach'; await setW(1100, 900);
  await nav(TAKE, 'ar'); await waitFor("document.querySelectorAll('#at-list .at-item').length>0");
  ok('assistant(ar) take: subtitle', (await ev("document.getElementById('hub-subtitle').textContent")) === 'فريق الإيبيه · عرض المدرب المساعد');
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
