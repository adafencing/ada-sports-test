// Real Chrome (CDP): the Team Saudi sign-in (/teamsaudi/) and create-account (/teamsaudi/signup.html) pages, EN + AR. Firebase is STUBBED (users doc, sign-in, create-account, the two
// lookup callables, password reset; every call is recorded) and navigations to the app pages are intercepted and recorded (Document requests outside /teamsaudi/ get an empty page),
// so "lands on the right app" is the URL the page asked for. Run with the repo served on :5500 (see home.js header for the serve config).
const { spawn } = require('child_process');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9473; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 260))); };

const FIREBASE_STUB = `(function(){
  var arr = []; try { arr = JSON.parse(localStorage.getItem('stub.calls') || '[]'); } catch (e) {}
  arr.push = function (x) { Array.prototype.push.call(arr, x); try { localStorage.setItem('stub.calls', JSON.stringify(arr)); } catch (e) {} return arr.length; };   // survives the navigation to the app page
  window.__calls = arr;
  var me = null; try { me = JSON.parse(localStorage.getItem('stub.user')); } catch (e) {}          // a live session: {role, discipline}
  var made = null; try { made = JSON.parse(localStorage.getItem('stub.signin')); } catch (e) {}    // the users doc a sign-in finds
  var fns = { lookupCoachByInviteCode: function (d) { return d.code === 'ABCD2345' ? { found: true, uid: 'c8', orgId: 'o8', name: 'Eight Coach', discipline: 'fencing' } : d.code === 'SQ123456' ? { found: true, uid: 'c1', orgId: 'o1', name: 'Sam Coach', discipline: 'squash' } : { found: false }; },
    lookupAssistantCoachByInviteCode: function (d) { return d.code === 'AST45678' ? { found: true, uid: 'c2', orgId: 'o2', name: 'Fay Coach', discipline: 'fencing' } : { found: false }; },
    checkInviteCodesAvailable: function () { return { taken: [] }; } };
  var app = { functions: function () { return { httpsCallable: function (n) { return function (d) { window.__calls.push([n, d]); return Promise.resolve({ data: fns[n] ? fns[n](d) : {} }); }; } }; } };
  var user = function (uid) { return { uid: uid, email: 'x@y.z', delete: function () { window.__calls.push(['rollback']); return Promise.resolve(); } }; };
  var auth = { currentUser: null,
    onAuthStateChanged: function (cb) { setTimeout(function () { cb(me ? user('u1') : null); }, 0); return function () {}; },
    signInWithEmailAndPassword: function (e, p) { window.__calls.push(['signIn', e]); return Promise.resolve({ user: user('u1') }); },
    createUserWithEmailAndPassword: function (e, p) { window.__calls.push(['create', e]); return Promise.resolve({ user: user('u9') }); },
    sendPasswordResetEmail: function (e, o) { window.__calls.push(['reset', e, o || null]); return window.__resetFail && o ? Promise.reject({ code: 'auth/unauthorized-continue-uri' }) : Promise.resolve(); },
    signOut: function () { return Promise.resolve(); } };
  var doc = function (col, id) { return { get: function () { var d = me || made; return Promise.resolve({ exists: !!d && col === 'users', data: function () { return d; } }); },
    set: function (d) { window.__calls.push(['set', col, id, d]); return Promise.resolve(); }, update: function (d) { window.__calls.push(['update', col, id, d]); return Promise.resolve(); } }; };
  var fs = function () { return { enablePersistence: function () { return Promise.resolve(); }, collection: function (c) { return { doc: function (i) { return doc(c, i); } }; } }; };
  fs.FieldValue = { serverTimestamp: function () { return 'TS'; }, arrayUnion: function (x) { return ['union', x]; } };
  window.firebase = { initializeApp: function () {}, app: function () { return app; }, auth: function () { return auth; }, firestore: fs, apps: [] };
})();`;

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdts-'), '--window-size=390,900', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {}; const errors = []; const navs = [];
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data);
    if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
    if (m.method === 'Fetch.requestPaused') { const u = m.params.request.url, p = u.replace(/^https?:\/\/[^/]+/, '');
      if (/gstatic\.com\/firebasejs\//.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(/firebase-app-compat/.test(u) ? FIREBASE_STUB : '/* stub */').toString('base64') });
      else if (/pwa-register|\/sw\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 404, body: '' });
      else if (m.params.resourceType === 'Document' && !/^\/(teamsaudi\/|__blank)/.test(p)) { navs.push(p); send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html' }], body: Buffer.from('<!doctype html><title>app</title>app').toString('base64') }); }
      else send('Fetch.continueRequest', { requestId: m.params.requestId }); }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval error'); return r.result.result.value; };
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 8000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(120); } return false; };
  await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*gstatic.com/firebasejs*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }, { urlPattern: '*', resourceType: 'Document' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: true });
  const reset = async (o) => { o = o || {}; await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(300);
    await ev("localStorage.clear(); " + (o.lang ? "localStorage.setItem('hub.lang','" + o.lang + "');" : '') + (o.user ? "localStorage.setItem('stub.user'," + JSON.stringify(JSON.stringify(o.user)) + ");" : '') + (o.signin ? "localStorage.setItem('stub.signin'," + JSON.stringify(JSON.stringify(o.signin)) + ");" : '') + " true"); navs.length = 0; };
  const open = async (path) => { await send('Page.navigate', { url: BASE + path }); await sleep(400); await waitFor("typeof togglePw === 'function' && typeof window.tsT === 'function' && (!!document.getElementById('error-box') || !!document.getElementById('form-error'))", 20000); await sleep(500); };
  const txt = s => ev("(function(){var e=document.querySelector(" + JSON.stringify(s) + ");return e?e.textContent.trim():null})()");
  const vis = s => ev("(function(){var e=document.querySelector(" + JSON.stringify(s) + ");return !!e&&e.offsetParent!==null&&getComputedStyle(e).display!=='none'})()");
  const calls = async () => JSON.parse(await ev("localStorage.getItem('stub.calls')||'[]'"));
  const fill = (id, v) => ev("(function(){var i=document.getElementById(" + JSON.stringify(id) + ");i.value=" + JSON.stringify(v) + ";i.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
  const click = s => ev("document.querySelector(" + JSON.stringify(s) + ").click(); true");

  // ---------- sign-in page, EN ----------
  await reset(); await open('/teamsaudi/');
  ok('sign in (EN): Team Saudi logo only - one image, no heading / title text, logo is /assets/team-saudi-logo.png', (await ev("document.querySelectorAll('img').length")) === 1 && (await ev("document.querySelector('img').getAttribute('src')")) === '/assets/team-saudi-logo.png' && (await ev("document.querySelectorAll('h1,h2,h3,.card-title').length")) === 0);
  ok('sign in (EN): Email, Password, Sign in, Forgot password?, New here? Create account, Powered by ADA Sports', (await txt('label[for=l-email]')) === 'Email' && (await txt('label[for=l-pass]')) === 'Password' && (await txt('#login-btn')) === 'Sign in' && (await txt('.ts-link[onclick]')) === 'Forgot password?' && (await txt('.ts-sub')) === 'New here? Create account' && (await txt('.ts-foot')) === 'Powered by ADA Sports', await txt('.ts-sub'));
  ok('sign in (EN): dark green page, mint button', (await ev("getComputedStyle(document.body).backgroundColor")) === 'rgb(32, 79, 53)' && (await ev("getComputedStyle(document.getElementById('login-btn')).backgroundColor")) === 'rgb(103, 194, 154)');
  ok('sign in (EN): "Create account" goes to /teamsaudi/signup.html, EN | عربي switch present, EN selected, page stays left-to-right', (await ev("document.getElementById('create-link').getAttribute('href')")) === '/teamsaudi/signup.html' && (await ev("[].map.call(document.querySelectorAll('.ts-lang button'),function(b){return b.textContent+(b.classList.contains('on')?'*':'')}).join('|')")) === 'EN*|عربي' && (await ev("getComputedStyle(document.documentElement).direction")) === 'ltr', await ev("[].map.call(document.querySelectorAll('.ts-lang button'),function(b){return b.textContent+(b.classList.contains('on')?'*':'')}).join('|')+' '+getComputedStyle(document.documentElement).direction+' '+document.getElementById('create-link').getAttribute('href')"));
  ok('manifest + icons are the Team Saudi ones', (await ev("document.querySelector('link[rel=manifest]').getAttribute('href')")) === '/teamsaudi/manifest.webmanifest' && (await ev("document.querySelector('link[rel=apple-touch-icon]').getAttribute('href')")) === '/teamsaudi/apple-touch-icon.png');
  ok('sign in (EN) at 390px: nothing wider than the screen (no sideways scroll)', (await ev('document.documentElement.scrollWidth')) <= 390, await ev('document.documentElement.scrollWidth'));
  // ---------- sign-in, AR ----------
  await click('.ts-lang button[data-lang=ar]'); await sleep(200);
  ok('sign in (AR): wording switched, still left-to-right, language stored as the hub\'s hub.lang', (await txt('#login-btn')) === 'تسجيل الدخول' && (await txt('label[for=l-email]')) === 'البريد الإلكتروني' && (await txt('.ts-link[onclick]')) === 'هل نسيت كلمة المرور؟' && (await txt('.ts-foot')) === 'بدعم من ADA Sports' && (await ev("getComputedStyle(document.documentElement).direction")) === 'ltr' && (await ev("localStorage.getItem('hub.lang')")) === 'ar', await txt('.ts-sub'));
  await click('#login-btn'); await sleep(200);
  ok('sign in (AR): the empty-form error is in Arabic', /بريدك/.test(await txt('#error-box')), await txt('#error-box'));
  await click('.ts-lang button[data-lang=en]');

  // ---------- sign in: each role lands on the right app ----------
  const ROLES = [['coach', 'fencing', '/fencing-hub/'], ['hpd', 'fencing', '/fencing-hub/'], ['assistantCoach', 'fencing', '/fencing/coach-mobile.html'], ['athlete', 'fencing', '/fencing/athlete.html']];
  const signIn = async () => { await fill('l-email', 'x@y.z'); await fill('l-pass', 'secret1'); await click('#login-btn'); await sleep(1300); };
  for (const [role, disc, dest] of ROLES) {
    await reset({ signin: { role, discipline: disc, email: 'x@y.z' } }); await open('/teamsaudi/'); await signIn();
    ok('sign in as ' + role + ' -> ' + dest, (await calls()).some(x => x[0] === 'signIn') && navs[navs.length - 1] === dest, JSON.stringify(navs));
  }
  await reset({ signin: { role: 'coach', discipline: 'fencing' } }); await open('/teamsaudi/?next=' + encodeURIComponent('/fencing-hub/attendance/?date=2026-11-03')); await signIn();
  ok('?next= (a path this role may open) is honoured after sign-in', navs[navs.length - 1] === '/fencing-hub/attendance/?date=2026-11-03', JSON.stringify(navs));
  for (const bad of ['//evil.example/fencing-hub/', 'https://evil.example/fencing-hub/', '/handball/coach-desktop.html']) {
    await reset({ signin: { role: 'coach', discipline: 'fencing' } }); await open('/teamsaudi/?next=' + encodeURIComponent(bad)); await signIn();
    ok('unsafe ?next=' + bad + ' is ignored: the role\'s own app opens', navs[navs.length - 1] === '/fencing-hub/', JSON.stringify(navs));
  }
  await reset({ user: { role: 'assistantCoach', discipline: 'fencing' } }); await open('/teamsaudi/'); await sleep(1500);
  ok('already signed in (home-screen app opens /teamsaudi/): forwarded straight to the role\'s app (assistant -> coach mobile)', navs[navs.length - 1] === '/fencing/coach-mobile.html', JSON.stringify(navs));
  // password reset
  await reset(); await open('/teamsaudi/'); await fill('l-email', 'x@y.z'); await click('.ts-link[onclick]'); await sleep(300);
  let c = await calls(); const rs = c.filter(x => x[0] === 'reset');
  ok('Forgot password?: reset mail asked with the Team Saudi sign-in page as continue URL, success message shown', rs.length === 1 && rs[0][2] && rs[0][2].url === BASE + '/teamsaudi/' && /reset link sent/i.test(await txt('#error-box')), JSON.stringify(rs));
  await ev("window.__resetFail = true; true"); await click('.ts-link[onclick]'); await sleep(300); c = await calls();
  ok('Forgot password? with a continue URL the project refuses (domain not authorised yet): sent again without it', c.filter(x => x[0] === 'reset').length === 3 && c.filter(x => x[0] === 'reset')[2][2] === null, JSON.stringify(c.filter(x => x[0] === 'reset').map(x => x[2])));

  // ---------- create account ----------
  await reset(); await open('/teamsaudi/signup.html');
  ok('create account (EN): back "‹ Sign in", small logo, "Create account", role picker Athlete | Assistant coach (Athlete selected), Powered by ADA Sports', (await txt('.ts-back')) === '‹ Sign in' && (await ev("document.querySelector('.ts-back').getAttribute('href')")) === '/teamsaudi/' && (await txt('h1.ts-title')) === 'Create account' && (await ev("[].map.call(document.querySelectorAll('.role-btn'),function(b){return b.textContent+(b.classList.contains('active')?'*':'')}).join('|')")) === 'Athlete*|Assistant coach' && (await txt('.ts-foot')) === 'Powered by ADA Sports');
  ok('create account (EN): Name, Email, Password, Repeat password, optional coach code (athlete); no sport picker, no coach role', (await vis('#f-name')) && (await vis('#f-email')) && (await vis('#f-password')) && (await vis('#f-password2')) && (await vis('#code-field')) && !(await vis('#assistant-code-field')) && !(await vis('#sport-select')) && !(await ev("!!document.getElementById('tab-coach')")));
  ok('create account (EN) at 390px: nothing wider than the screen', (await ev('document.documentElement.scrollWidth')) <= 390, await ev('document.documentElement.scrollWidth'));
  await click('.ts-lang button[data-lang=ar]'); await sleep(200);
  ok('create account (AR): wording in Arabic, left-to-right', (await txt('.ts-back')) === '‹ تسجيل الدخول' && (await txt('h1.ts-title')) === 'إنشاء حساب' && (await txt('#tab-assistant')) === 'مدرب مساعد' && (await txt('#submit-btn')) === 'إنشاء حساب' && (await ev("getComputedStyle(document.documentElement).direction")) === 'ltr', await txt('#submit-btn'));
  await click('.ts-lang button[data-lang=en]');
  // invite links
  await reset(); await open('/teamsaudi/signup.html?role=athlete&code=ABCD2345'); await sleep(900);
  let st = JSON.parse(await ev("JSON.stringify({ath:document.getElementById('f-code').value,s:document.getElementById('code-status').textContent,tab:document.querySelector('.role-btn.active').id,calls:window.__calls.map(function(x){return x[0]+':'+x[1].code})})"));
  ok('?role=athlete&code=ABCD2345: athlete tab, code prefilled, checked, coach name shown', st.tab === 'tab-athlete' && st.ath === 'ABCD2345' && /Linked to coach: Eight Coach/.test(st.s) && st.calls.join() === 'lookupCoachByInviteCode:ABCD2345', JSON.stringify(st));
  await click('.ts-lang button[data-lang=ar]'); await sleep(1000);
  ok('language switch re-checks the code: status now in Arabic', /تم الربط بالمدرب: Eight Coach/.test(await txt('#code-status')), await txt('#code-status'));
  await reset(); await open('/teamsaudi/signup.html?role=assistant&code=AST45678'); await sleep(900);
  st = JSON.parse(await ev("JSON.stringify({ast:document.getElementById('f-assistant-code').value,s:document.getElementById('assistant-code-status').textContent,tab:document.querySelector('.role-btn.active').id,field:getComputedStyle(document.getElementById('assistant-code-field')).display})"));
  ok('?role=assistant&code=AST45678: assistant tab, code prefilled, checked, head coach name shown', st.tab === 'tab-assistant' && st.ast === 'AST45678' && st.field === 'block' && /Linked to coach: Fay Coach/.test(st.s), JSON.stringify(st));
  await reset(); await open('/teamsaudi/signup.html?role=athlete&code=SQ123456'); await sleep(900);
  ok('a code from a coach of ANOTHER sport is refused on this site', /another sport/.test(await txt('#code-status')) && !/Linked/.test(await txt('#code-status')), await txt('#code-status'));
  // account creation
  const submit = async (name) => { await fill('f-name', name); await fill('f-email', 'n@y.z'); await fill('f-password', 'secret1'); await fill('f-password2', 'secret1'); await click('#submit-btn'); await sleep(2600); };
  await reset(); await open('/teamsaudi/signup.html?role=athlete&code=ABCD2345'); await sleep(900); await submit('Ann Athlete'); c = await calls();
  let set = c.find(x => x[0] === 'set');
  ok('athlete + code: users/u9 written as athlete / fencing / org + coach of the code, coach roster updated, lands on the athlete app', set && set[1] === 'users' && set[2] === 'u9' && set[3].role === 'athlete' && set[3].discipline === 'fencing' && set[3].orgId === 'o8' && set[3].coachId === 'c8' && c.some(x => x[0] === 'update' && x[2] === 'c8') && navs[navs.length - 1] === '/fencing/athlete.html', JSON.stringify(set) + ' ' + JSON.stringify(navs));
  await reset(); await open('/teamsaudi/signup.html?role=assistant&code=AST45678'); await sleep(900); await submit('Al Assistant'); c = await calls(); set = c.find(x => x[0] === 'set');
  ok('assistant + code: users/u9 written as assistantCoach / fencing under the head coach, lands on coach mobile', set && set[3].role === 'assistantCoach' && set[3].discipline === 'fencing' && set[3].orgId === 'o2' && set[3].coachId === 'c2' && navs[navs.length - 1] === '/fencing/coach-mobile.html', JSON.stringify(set) + ' ' + JSON.stringify(navs));
  await reset(); await open('/teamsaudi/signup.html'); await submit('Solo Athlete'); c = await calls(); set = c.find(x => x[0] === 'set');
  ok('athlete without a code (optional): created as fencing athlete in their own org, no coach, lands on the athlete app', set && set[3].role === 'athlete' && set[3].discipline === 'fencing' && set[3].orgId === 'u9' && set[3].coachId === null && navs[navs.length - 1] === '/fencing/athlete.html', JSON.stringify(set));
  await reset(); await open('/teamsaudi/signup.html?role=assistant'); await fill('f-name', 'A'); await fill('f-email', 'n@y.z'); await fill('f-password', 'secret1'); await fill('f-password2', 'secret1'); await click('#submit-btn'); await sleep(400);
  ok('assistant without a code: refused ("enter your assistant invite code"), nothing created', /assistant invite code/i.test(await txt('#form-error')) && !(await calls()).some(x => x[0] === 'create'), await txt('#form-error'));
  await reset(); await open('/teamsaudi/signup.html'); await fill('f-name', 'A'); await fill('f-email', 'n@y.z'); await fill('f-password', 'secret1'); await fill('f-password2', 'different'); await click('#submit-btn'); await sleep(300);
  ok('mismatching passwords: message shown, nothing created', (await vis('#pw-match-error')) && !(await calls()).some(x => x[0] === 'create'));

  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the pages', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
