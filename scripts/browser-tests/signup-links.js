// Real Chrome (CDP): signup.html shared sign-up links (?role=athlete|assistant&code=XXXXXX, as copied from the hub's Invite codes panel): the matching flow opens and the
// code is prefilled (still editable, the normal lookup runs); a code with no valid role, a bad role, a bad code or no params change nothing. The other sports are unaffected: the sport
// list, the default Coach tab and the code-less behaviour are exactly as before. Firebase is STUBBED (the two lookup callables answer for ATH123 / AST456; every call is recorded).
// Run with the repo served on :5500 (see home.js header for the serve config).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9463; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 240))); };

const FIREBASE_STUB = `(function(){
  window.__calls = [];
  var fns = { lookupCoachByInviteCode: function (d) { return d.code === 'ABCD2345' ? { found: true, uid: 'c8', orgId: 'o8', name: 'Eight Coach', discipline: 'fencing' } : d.code === 'ATH123' ? { found: true, uid: 'c1', orgId: 'o1', name: 'Sam Coach', discipline: 'squash' } : { found: false }; },
    lookupAssistantCoachByInviteCode: function (d) { return d.code === 'AST456' ? { found: true, uid: 'c2', orgId: 'o2', name: 'Fay Coach', discipline: 'fencing' } : { found: false }; },
    checkInviteCodesAvailable: function () { return { available: [] }; } };
  var app = { functions: function (region) { return { httpsCallable: function (n) { return function (d) { window.__calls.push([n, d]); return Promise.resolve({ data: fns[n] ? fns[n](d) : {} }); }; } }; } };
  var auth = { currentUser: null, onAuthStateChanged: function (cb) { setTimeout(function () { cb(null); }, 0); return function () {}; } };
  var fs = function () { return { enablePersistence: function () { return Promise.resolve(); }, collection: function () { return { doc: function () { return { set: function () { return Promise.resolve(); } }; } }; } }; };
  fs.FieldValue = { serverTimestamp: function () { return {}; }, arrayUnion: function () { return {}; } };
  window.firebase = { initializeApp: function () {}, app: function () { return app; }, auth: function () { return auth; }, firestore: fs, apps: [] };
})();`;

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdps-'), '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {}; const errors = [];
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data);
    if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
    if (m.method === 'Fetch.requestPaused') { const u = m.params.request.url;
      if (/gstatic\.com\/firebasejs\//.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(/firebase-app-compat/.test(u) ? FIREBASE_STUB : '/* stub */').toString('base64') });
      else if (/pwa-register|\/sw\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 404, body: '' });
      else send('Fetch.continueRequest', { requestId: m.params.requestId }); }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval error'); return r.result.result.value; };
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 8000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(120); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*gstatic.com/firebasejs*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const open = async q => { await send('Page.navigate', { url: BASE + '/signup.html' + q }); await sleep(500); await waitFor("!!document.getElementById('f-code') && typeof window.__calls !== 'undefined'"); await sleep(900); };
  const STATE = "(function(){var d=function(i){return getComputedStyle(document.getElementById(i)).display};return JSON.stringify({tab:document.querySelector('.role-tab.active, .tab.active, [id^=tab-].active')&&document.querySelector('.role-tab.active, .tab.active, [id^=tab-].active').id,athField:d('code-field'),astField:d('assistant-code-field'),ath:document.getElementById('f-code').value,ast:document.getElementById('f-assistant-code').value,athSt:document.getElementById('code-status').textContent,astSt:document.getElementById('assistant-code-status').textContent,sport:document.getElementById('sport-select').value,sportDis:document.getElementById('sport-select').disabled,sports:Array.from(document.getElementById('sport-select').options).map(function(o){return o.value}).join(','),calls:window.__calls.map(function(c){return c[0]+':'+c[1].code})})})()";
  const st = async () => JSON.parse(await ev(STATE));
  const BASELINE = JSON.stringify({ tab: 'tab-coach', athField: 'none', astField: 'none', ath: '', ast: '', athSt: '', astSt: '', sport: '', sportDis: false });
  const base = s => JSON.stringify({ tab: s.tab, athField: s.athField, astField: s.astField, ath: s.ath, ast: s.ast, athSt: s.athSt, astSt: s.astSt, sport: s.sport, sportDis: s.sportDis });

  await open(''); const none = await st();
  ok('control: no params -> the Coach tab, no code field open, nothing prefilled, no lookup (the page as before)', base(none) === BASELINE && none.calls.length === 0, JSON.stringify(none));
  const SPORTS = none.sports;
  ok('the sport list is the five live sports as before (individual-general, fencing, squash, team-sport, handball) + table-tennis option untouched', /fencing/.test(SPORTS) && /squash/.test(SPORTS) && /handball/.test(SPORTS) && /team-sport/.test(SPORTS) && /individual-general/.test(SPORTS), SPORTS);

  await open('?role=athlete&code=ATH123'); let s = await st();
  ok('?role=athlete&code=ATH123: the Athlete flow opens (Athlete tab, the athlete code field visible, the assistant field hidden), the code is prefilled, the normal lookup ran once and linked the coach (sport inherited from the coach)', s.tab === 'tab-athlete' && s.athField !== 'none' && s.astField === 'none' && s.ath === 'ATH123' && s.ast === '' && JSON.stringify(s.calls) === '["lookupCoachByInviteCode:ATH123"]' && /Linked to coach: Sam Coach/.test(s.athSt) && s.sport === 'squash' && s.sportDis === true, JSON.stringify(s));
  await ev("(function(){var i=document.getElementById('f-code');i.value='ZZZ999';i.dispatchEvent(new Event('input',{bubbles:true}))})()"); await sleep(900); s = await st();
  ok('the prefilled athlete code is still editable: typing another code runs the lookup for it ("No coach found")', s.ath === 'ZZZ999' && s.calls.slice(-1)[0] === 'lookupCoachByInviteCode:ZZZ999' && /No coach found/.test(s.athSt), JSON.stringify(s));

  await open('?role=assistant&code=AST456'); s = await st();
  ok('?role=assistant&code=AST456: the assistant flow opens (no tab highlighted, as the existing ?role=assistant; assistant code field visible, athlete field hidden), prefilled, the assistant lookup ran once and linked the head coach (sport fencing)', s.tab === null && s.astField !== 'none' && s.athField === 'none' && s.ast === 'AST456' && s.ath === '' && JSON.stringify(s.calls) === '["lookupAssistantCoachByInviteCode:AST456"]' && /Linked to coach: Fay Coach/.test(s.astSt) && s.sport === 'fencing', JSON.stringify(s));
  await ev("(function(){var i=document.getElementById('f-assistant-code');i.value='nope11';i.dispatchEvent(new Event('input',{bubbles:true}))})()"); await sleep(900); s = await st();
  ok('the prefilled assistant code is still editable (upper-cased by the page, lookup re-runs)', s.ast === 'NOPE11' && s.calls.slice(-1)[0] === 'lookupAssistantCoachByInviteCode:NOPE11' && /No head coach found/.test(s.astSt));

  await open('?role=athlete&code=ath123'); s = await st();
  ok('a lower-case code is accepted and upper-cased (?role=athlete&code=ath123 -> ATH123)', s.ath === 'ATH123' && s.tab === 'tab-athlete');
  await open('?role=athlete'); s = await st();
  ok('?role=athlete alone: the Athlete flow opens with an empty code field and no lookup', s.tab === 'tab-athlete' && s.athField !== 'none' && s.ath === '' && s.calls.length === 0);
  await open('?role=assistant'); s = await st();
  ok('?role=assistant alone (the existing link): the assistant flow opens, no code, no lookup', s.astField !== 'none' && s.ast === '' && s.calls.length === 0);

  for (const q of ['?code=ATH123', '?role=coach&code=ATH123', '?role=admin&code=ATH123', '?role=superadmin', '?role=hpd&code=ATH123', '?code=', '?role=', '?foo=bar']) {
    await open(q); s = await st();
    ok(q + ' -> nothing changes (Coach tab, no field open, no code, no lookup)', base(s) === BASELINE && s.calls.length === 0, JSON.stringify(s));
  }
  for (const q of ['?role=athlete&code=ab', '?role=athlete&code=ABCDEFGHIJ', '?role=athlete&code=AB%20C12', '?role=athlete&code=%3Cscript%3E', '?role=assistant&code=1234567890', '?role=assistant&code=AB-CD1']) {
    await open(q); s = await st();
    ok(q + ' -> the flow opens but the invalid code is NOT prefilled and nothing is looked up', (s.tab === 'tab-athlete' || s.astField !== 'none') && s.ath === '' && s.ast === '' && s.calls.length === 0, JSON.stringify(s));
  }
  // ---- invite codes are 8 characters now; 6-character codes created before still work; spaces / dashes are dropped; wrong codes are rejected
  const typeCode = async (id, v) => { await ev("(function(){var i=document.getElementById('" + id + "');i.value=" + JSON.stringify(v) + ";i.dispatchEvent(new Event('input',{bubbles:true}))})()"); await sleep(900); return st(); };
  await open('?role=athlete'); s = await typeCode('f-code', 'ABCD2345');
  ok('sign-up, athlete: an 8-character code is accepted in full (no 6-character cut) and links the coach', s.ath === 'ABCD2345' && s.calls.slice(-1)[0] === 'lookupCoachByInviteCode:ABCD2345' && /Linked to coach: Eight Coach/.test(s.athSt), JSON.stringify(s));
  s = await typeCode('f-code', ' abcd-2345 ');
  ok('a pasted " abcd-2345 " is trimmed, upper-cased, the dash dropped -> ABCD2345 and linked', s.ath === 'ABCD2345' && /Linked to coach/.test(s.athSt), JSON.stringify(s));
  s = await typeCode('f-code', 'abcd 2345 99');
  ok('more than 8 characters are cut at 8 (ABCD2345)', s.ath === 'ABCD2345', JSON.stringify(s));
  s = await typeCode('f-code', 'ATH123');
  ok('a 6-character code created before the change still resolves (ATH123)', s.ath === 'ATH123' && /Linked to coach: Sam Coach/.test(s.athSt), JSON.stringify(s));
  s = await typeCode('f-code', 'ABCD2346');
  ok('a wrong 8-character code is rejected ("No coach found")', /No coach found/.test(s.athSt) && !/Linked/.test(s.athSt), JSON.stringify(s));
  await open('?role=assistant'); s = await typeCode('f-assistant-code', 'ast-456');
  ok('assistant sign-up: the code field takes the same normalised code ("ast-456" -> AST456) and links', s.ast === 'AST456' && /Linked to coach: Fay Coach/.test(s.astSt), JSON.stringify(s));
  s = await typeCode('f-assistant-code', 'AST45678');
  ok('assistant sign-up: an 8-character code is not cut to 6 (AST45678 reaches the lookup in full)', s.ast === 'AST45678' && s.calls.slice(-1)[0] === 'lookupAssistantCoachByInviteCode:AST45678', JSON.stringify(s));
  await open('?role=athlete&code=abcd-2345'); s = await st();
  ok('a shared link with an 8-character code (?code=abcd-2345) prefills ABCD2345 and links', s.ath === 'ABCD2345' && /Linked to coach/.test(s.athSt), JSON.stringify(s));
  ok('the generator makes 8-character codes from the unambiguous alphabet (ADA_INVITE.generate), and no code field keeps a 6-character maxlength', await ev("(function(){var c=ADA_INVITE.generate();return c.length===8&&/^[A-HJ-NP-Z2-9]{8}$/.test(c)&&ADA_INVITE.LENGTH===8&&!document.getElementById('f-code').getAttribute('maxlength')&&!document.getElementById('f-assistant-code').getAttribute('maxlength')})()"));
  // the form still works by hand after a link (switching tabs clears the lookup state like before)
  await open('?role=athlete&code=ATH123'); await ev("document.getElementById('tab-coach').click(); true"); await sleep(200); s = await st();
  ok('switching back to Coach after a shared link behaves as before (athlete field hidden, discipline selector unlocked)', s.tab === 'tab-coach' && s.athField === 'none' && s.sportDis === false && s.sport === '');

  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  ok('no script errors on the page', real.length === 0);
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
