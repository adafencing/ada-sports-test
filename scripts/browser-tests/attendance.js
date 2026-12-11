// Real Chrome (CDP) visual + behaviour test of EN/AR on the three pages. The auth gate and Firestore are stubbed
// (Fetch interception replaces /assets/auth-gate.js); everything else is the real page code, CSS and fonts.
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const OUT = require('os').tmpdir();
let PAR;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9444; const BASE = 'http://localhost:5500';
const results = []; const ok = (n, c, x) => { results.push([c ? 'PASS' : 'FAIL', n, x === undefined ? '' : String(x)]); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 140))); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
  function docs(filter) { return Object.keys(RECS).filter(function (id) { return filter(RECS[id]); }).map(function (id) { return { id: id, data: function () { return RECS[id]; } }; }); }
  function query(f) { var q = { w: function (field, op, v) { var p = f; return query(function (r) { return p(r) && (op === '==' ? r[field] === v : op === '>=' ? r[field] >= v : r[field] <= v); }); } };
    return { where: function (a, b, c) { return q.w(a, b, c); }, orderBy: function () { return this; }, get: function () { return Promise.resolve({ docs: docs(f) }); } }; }
  window.db = { collection: function (name) {
    if (name === 'users') return { doc: function () { return { get: function () { return Promise.resolve({ exists: true, data: function () { return { assignedAthletes: null }; } }); } }; },
      where: function () { return { where: function () { return { get: function () { return Promise.resolve({ docs: ATH.map(function (a) { return { id: a[0], data: function () { return { name: a[1], team: a[2], location: a[3], programme: a[4], role: 'athlete', orgId: 'o1' }; } }; }) }); } }; } }; } };
    return { doc: function () { return { collection: function () { var base = query(function () { return true; }); base.doc = function (id) { return { set: function () { return Promise.resolve(); } }; }; return base; } }; } };
  } };
  window.ADA_USER = { uid: 'u1', role: '${role}', orgId: 'o1', name: '${role === 'coach' ? 'Marko Head' : 'Assistant One'}' };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdpv-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--window-size=1100,1000', 'about:blank'], { stdio: 'ignore' });
  let targets; for (let i = 0; i < 40; i++) { try { targets = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (targets.some(t => t.type === 'page')) break; } catch (e) {} await sleep(250); }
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
  await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const nav = async (url, lang) => {
    await send('Page.navigate', { url: 'about:blank' }); await sleep(200);
    await send('Page.navigate', { url: BASE + '/favicon.ico' }); await sleep(300);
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
