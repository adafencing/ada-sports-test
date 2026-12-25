// Real Chrome (CDP) test of fencing-hub/periodization/ with a stubbed gate + fake Firestore that RECORDS writes.
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const OUT = require('os').tmpdir(); let PAR; const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9666; const BASE = process.env.HUB_BASE || 'http://localhost:5500'; const URL_ = BASE + '/fencing-hub/periodization/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 170))); };

let indivFail = false;   // the athleteAdjustments listing fails (rules / network): assigning a plan must be refused
const FAKE_GATE = (role) => `
(function () {
  var T = [
    { id: 'T1', name: 'Senior Plan', isDefault: false, team: 'Senior' },
    { id: 'T2', name: 'U20 Plan', isDefault: false, team: 'U20' },
    { id: 'T3', name: 'General', isDefault: true },
    { id: 'T4', name: 'Old', isDefault: false }
  ];
  var A = [
    ['s1','Sam Follows','Senior','T1'], ['s2','Dan Default','Senior',null], ['s3','Max Different','Senior','T2'], ['s4','Mia Missing','Senior','GONE'],
    ['s5','Fay Other','Senior','T3'], ['s6','Sue Same','Senior','T1'], ['u1','Uri Twenty','U20','T2'], ['u2','Ula Seventeen','U17',null], ['n1','Nora Nocat',null,null]
  ];
  window.__forkReads = 0;
  window.__writes = [];
  function ref(p) { return { path: p, collection: function (c) { return mkcol(p + '/' + c); }, get: function () {
      if (/^athleteSeasonOverrides/.test(p)) window.__forkReads++;   // the page must never read forks (fencing has none)
      return Promise.resolve({ exists: true, data: function () { return { assignedAthletes: null }; } }); } }; }
  var INDIV = ['s3', 'u1'];   // athletes with an individual plan (athleteAdjustments doc): Max Different (U20 Plan) and Uri Twenty (U20 Plan)
  function mkcol(p) { if (p === 'athleteAdjustments/o1/athletes') return { get: function () { return ${indivFail} ? Promise.reject(new Error('denied')) : Promise.resolve({ docs: INDIV.map(function (id) { return { id: id, data: function () { return { athleteUid: id }; } }; }) }); } };
    return { doc: function (id) { return ref(p + '/' + id); },
    where: function () { return { where: function () { return { get: function () { return Promise.resolve({ docs: A.map(function (a) { return { id: a[0], data: function () { return { name: a[1], team: a[2], templateId: a[3], role: 'athlete', orgId: 'o1' }; } }; }) }); } }; } }; },
    get: function () { return Promise.resolve({ docs: T.map(function (t) { return { id: t.id, data: function () { return { name: t.name, isDefault: !!t.isDefault, team: t.team }; } }; }) }); } }; }
  window.db = { collection: function (c) { return mkcol(c); },
    batch: function () { var ops = []; return { update: function (r, d) { ops.push({ path: r.path, data: d }); }, commit: function () { window.__writes.push(ops); return Promise.resolve(); } }; } };
  window.ADA_USER = { uid: 'u1', role: '${role}', orgId: 'o1', name: '${role === 'coach' ? 'Marko Head' : 'Assistant One'}' };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpp-'), '--window-size=1200,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {}; let role = 'coach'; const errors = [];
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data);
    if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
    if (m.method === 'Fetch.requestPaused') { const u = m.params.request.url;
      if (/auth-gate\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(FAKE_GATE(role)).toString('base64') });
      else send('Fetch.continueRequest', { requestId: m.params.requestId }); }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval error'); return r.result.result.value; };
  const settle = H.makeSettle(ev);   // waits for "nothing pending" (timers, fetches, DOM mutations) instead of a fixed sleep
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(200); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const shot = async n => { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.result.data, 'base64')); };
  const load = async (lang) => {
    await send('Page.navigate', { url: BASE + '/__blank' }); await settle(150);
    await ev("localStorage.setItem('hub.lang','" + lang + "'); true");
    await send('Page.navigate', { url: URL_ }); await settle(250);
    await waitFor("document.querySelectorAll('.pl-card').length===4");
    await ev("window.__confirms=[]; window.__ans=true; window.confirm=function(m){window.__confirms.push(m);return window.__ans}; true");
  };
  const card = (cat) => "Array.from(document.querySelectorAll('.pl-card')).filter(function(c){return c.querySelector('h2').textContent==='" + cat + "'})[0]";
  const stat = (cat) => ev("JSON.stringify(Array.from(" + card(cat) + ".querySelectorAll('.pl-ath')).map(function(r){var s=r.querySelector('.pl-st');return [r.querySelector('.pl-ath-n').textContent, s.className.replace('pl-st ',''), s.textContent]}))").then(JSON.parse);

  PAR = require('./parity')(ev, ok);
  await load('en');
  ok('title + heading', (await ev('document.title')) === 'Category plans – Team Saudi Fencing' && /Category plans/.test(await ev("document.querySelector('.hub-title').textContent")));
  ok('note + refresh note + ADA link', /Weekly plans are edited in ADA Sports/.test(await ev("document.querySelector('.pl-top').textContent")) && /refresh/.test(await ev("document.querySelector('.pl-top').textContent")) && (await ev("document.querySelector('.pl-top a').getAttribute('href')")) === '/fencing/coach-desktop.html');
  ok('cards for Senior, U20, U17, U14', (await ev("Array.from(document.querySelectorAll('.pl-card h2')).map(function(h){return h.textContent}).join()")) === 'Senior,U20,U17,U14');
  ok('Senior current plan shown', /Senior Plan/.test(await ev(card('Senior') + ".querySelector('.pl-cur').textContent")));
  const sen = await stat('Senior'); const by = n => sen.filter(r => r[0] === n)[0];
  ok('status: follows (green)', by('Sam Follows')[1] === 'green' && by('Sam Follows')[2] === 'Follows Senior Plan', by('Sam Follows'));
  ok('status: no templateId -> Follows default (orange)', by('Dan Default')[1] === 'orange' && by('Dan Default')[2] === 'Follows default (General)', by('Dan Default'));
  ok('status: different plan (orange)', by('Max Different')[1] === 'orange' && by('Max Different')[2] === 'Different plan: U20 Plan', by('Max Different'));
  ok('status: missing plan (red)', by('Mia Missing')[1] === 'red' && by('Mia Missing')[2] === 'Missing plan', by('Mia Missing'));
  ok('status: another plan (orange), no fork status any more', by('Fay Other')[1] === 'orange' && by('Fay Other')[2] === 'Different plan: General', by('Fay Other'));
  ok('status: following (green)', by('Sue Same')[1] === 'green' && by('Sue Same')[2] === 'Follows Senior Plan', by('Sue Same'));
  ok('the page never reads athleteSeasonOverrides', (await ev('window.__forkReads')) === 0);
  ok('U17 (no plan): athlete w/o templateId shows default (orange)', (await stat('U17'))[0][2] === 'Follows default (General)');
  ok('U14: empty state', /No athletes in this category/.test(await ev(card('U14') + ".textContent")));
  ok('no-category athletes counted with link', /1 athlete has no category/.test(await ev("document.getElementById('pl-foot').textContent")) && (await ev("document.querySelector('#pl-foot a').getAttribute('href')")) === '/fencing-hub/athlete-profiles/groups/');
  ok('head coach: select + buttons present, view-only note hidden', (await ev("document.querySelectorAll('.pl-card select').length")) === 4 && (await ev("document.getElementById('pl-viewonly').style.display")) === 'none');
  ok('buttons >= 44px', await ev("Array.from(document.querySelectorAll('.pl-btn, .pl-in')).every(function(b){var r=b.getBoundingClientRect();return r.height>=44})"));
  await shot('per-en');

  // ---- Apply (Senior): targets = s2, s3, s4, s5 (not s1 / s6 already following)
  await ev("Array.from(" + card('Senior') + ".querySelectorAll('button')).filter(function(b){return b.textContent==='Apply plan to athletes'})[0].click(); true");
  await waitFor("window.__writes.length===1");
  ok('apply: confirm text with count', (await ev('window.__confirms[0]')) === 'Apply "Senior Plan" to 4 athletes in Senior?\n\nThese athletes have an individual plan. It is kept, but it was made on the old plan:\nMax Different (U20 Plan \u2192 Senior Plan)', await ev('window.__confirms[0]'));
  const w1 = await ev('JSON.stringify(window.__writes[0])').then(JSON.parse);
  ok('apply: one batch, users/{id} update, templateId ONLY', w1.length === 4 && w1.every(o => /^users\/(s2|s3|s4|s5)$/.test(o.path) && Object.keys(o.data).join() === 'templateId' && o.data.templateId === 'T1'), JSON.stringify(w1));
  ok('apply: forks / unchecked / already-following NOT written', !w1.some(o => /s1|s6/.test(o.path)));
  const sen2 = await stat('Senior');
  ok('apply: statuses re-render to green for written athletes', ['Dan Default', 'Max Different', 'Mia Missing', 'Fay Other'].every(n => sen2.filter(r => r[0] === n)[0][1] === 'green'));
  ok('apply: result message, no skipped-forks line', /Applied to 4 athletes\./.test(await ev(card('Senior') + ".textContent")) && !/Skipped/.test(await ev(card('Senior') + ".textContent")));
  ok('apply: button disabled when nothing left to apply', await ev("Array.from(" + card('Senior') + ".querySelectorAll('button')).filter(function(b){return b.textContent==='Apply plan to athletes'})[0].disabled"));

  // ---- cancel does not write
  await ev("window.__ans=false; true");
  const nW = await ev('window.__writes.length');
  await ev("var s=" + card('U20') + ".querySelector('select'); s.value='T4'; s.dispatchEvent(new Event('change')); Array.from(" + card('U20') + ".querySelectorAll('button')).filter(function(b){return b.textContent==='Save plan'})[0].click(); true");
  await settle(150);
  ok('assign: cancelled confirm -> no write', (await ev('window.__writes.length')) === nW);
  ok('assign: unsaved pick survives a re-render', (await ev("window.__ans=true; render(); " + card('U20') + ".querySelector('select').value")) === 'T4');

  // ---- Assign Old (T4, no team) to U20: sets team on T4, removes team from T2 (one plan per category)
  await ev("var s=" + card('U20') + ".querySelector('select'); s.value='T4'; s.dispatchEvent(new Event('change')); Array.from(" + card('U20') + ".querySelectorAll('button')).filter(function(b){return b.textContent==='Save plan'})[0].click(); true");
  await waitFor('window.__writes.length===' + (nW + 2));
  const w2 = await ev('JSON.stringify(window.__writes[' + nW + '].map(function(o){return {path:o.path,keys:Object.keys(o.data),del:!!(o.data.team&&o.data.team.isEqual&&o.data.team.isEqual(firebase.firestore.FieldValue.delete()))}}))').then(JSON.parse);
  ok('assign: confirm text = the existing question + how many athletes change plan + the individual-plan athletes listed', (await ev('window.__confirms[window.__confirms.length-1]')) === 'Set "Old" as the U20 plan?\n\n1 athlete will change plan.\n\nThese athletes have an individual plan. It is kept, but it was made on the old plan:\nUri Twenty (U20 Plan \u2192 Old)', await ev('window.__confirms[window.__confirms.length-1]'));
  ok('assign: update() with team ONLY on chosen + team removed from the previous plan', w2.length === 2 && w2.every(o => o.keys.join() === 'team') && w2.some(o => o.path.endsWith('/T4') && !o.del) && w2.some(o => o.path.endsWith('/T2') && o.del), JSON.stringify(w2));
  const wU = await ev('JSON.stringify(window.__writes[' + (nW + 1) + '].map(function(o){return {path:o.path,keys:Object.keys(o.data),tid:o.data.templateId}}))').then(JSON.parse);
  ok('assign: the category\'s athletes are attached in the SAME action (no separate Apply): ONE users batch, templateId ONLY, Uri Twenty (U20) -> T4; nobody of another category is written', wU.length === 1 && wU[0].path === 'users/u1' && wU[0].keys.join() === 'templateId' && wU[0].tid === 'T4', JSON.stringify(wU));
  ok('assign: message says how many athletes were attached', /Plan saved for U20/.test(await ev(card('U20') + ".textContent")) && /Athletes attached: 1\./.test(await ev(card('U20') + ".textContent")));
  ok('assign: card shows the new plan + saved message', /Old/.test(await ev(card('U20') + ".querySelector('.pl-cur').textContent")) && /Plan saved for U20/.test(await ev(card('U20') + ".textContent")));

  // ---- moving a plan that belongs to another category warns
  await ev("window.__ans=false; window.__confirms=[]; var s=" + card('Senior') + ".querySelector('select'); s.value='T4'; s.dispatchEvent(new Event('change')); Array.from(" + card('Senior') + ".querySelectorAll('button')).filter(function(b){return b.textContent==='Save plan'})[0].click(); true");
  await waitFor('window.__confirms.length===1');
  ok('assign: moving a plan from another category warns', /"Old" is currently the U20 plan\. Assigning it to Senior removes it from U20\. Continue\?/.test(await ev('window.__confirms[0]')), await ev('window.__confirms[0]'));

  // ---- clear
  await ev("window.__ans=true; true");
  await ev("window.__confirms=[]; var s=" + card('U20') + ".querySelector('select'); " + "s.value='__none__'; s.dispatchEvent(new Event('change')); Array.from(" + card('U20') + ".querySelectorAll('button')).filter(function(b){return b.textContent==='Save plan'})[0].click(); true");
  await settle(150);
  ok('clear: confirm text says the athletes on it follow the default plan and lists the individual-plan athlete', /^Remove the U20 plan\? Athletes on it follow the default plan\.\n\n1 athlete will change plan\.\n\nThese athletes have an individual plan[^\n]*\nUri Twenty \(Old \u2192 General\)$/.test(await ev('window.__confirms[0]')), await ev('window.__confirms[0]'));
  const nCl = await ev('window.__writes.length');
  const wC = await ev('JSON.stringify(window.__writes[window.__writes.length-1].map(function(o){return {path:o.path,keys:Object.keys(o.data),del:!!(o.data.templateId&&o.data.templateId.isEqual&&o.data.templateId.isEqual(firebase.firestore.FieldValue.delete()))}}))').then(JSON.parse);
  ok('clear: the athletes attached to the removed plan get templateId DELETED (they follow the org default); nobody else', wC.length === 1 && wC[0].path === 'users/u1' && wC[0].keys.join() === 'templateId' && wC[0].del, JSON.stringify(wC));
  const w3 = await ev('JSON.stringify(window.__writes[window.__writes.length-2].map(function(o){return {path:o.path,keys:Object.keys(o.data),del:!!(o.data.team&&o.data.team.isEqual&&o.data.team.isEqual(firebase.firestore.FieldValue.delete()))}}))').then(JSON.parse);
  ok('clear: team deleted on the category plan only', w3.length === 1 && w3[0].path.endsWith('/T4') && w3[0].keys.join() === 'team' && w3[0].del, JSON.stringify(w3));
  ok('clear: card shows no plan', /No plan assigned/.test(await ev(card('U20') + ".querySelector('.pl-cur').textContent")));
  await PAR.subnavAt(send, 'category plans page sub-nav');

  // ---- assigning a plan to a category without individual-plan athletes: no individual list; Cancel on the individual confirm was tested above
  await ev("window.__confirms=[]; window.__ans=true; var s=" + card('U17') + ".querySelector('select'); s.value='T2'; s.dispatchEvent(new Event('change')); Array.from(" + card('U17') + ".querySelectorAll('button')).filter(function(b){return b.textContent==='Save plan'})[0].click(); true");
  await waitFor('window.__writes.length===' + (nCl + 2));
  const wU17 = await ev('JSON.stringify(window.__writes[window.__writes.length-1].map(function(o){return {path:o.path,tid:o.data.templateId}}))').then(JSON.parse);
  ok('assign U20 plan to U17: confirm has no individual-plan list; Ula Seventeen (u2) is attached (templateId T2)', (await ev('window.__confirms[0]')) === 'Set "U20 Plan" as the U17 plan?\n\n1 athlete will change plan.' && wU17.length === 1 && wU17[0].path === 'users/u2' && wU17[0].tid === 'T2', JSON.stringify(wU17) + await ev('window.__confirms[0]'));
  ok('the chips stay the mismatch indicator: Ula now shows green "Follows U20 Plan"', (await stat('U17'))[0][1] === 'green');

  // ---- Arabic (translated text only: same layout as English)
  await load('en');
  await PAR.grab('plans', 'en', ['.hub-header', '.hub-subnav', '#pl-grid', '.pl-card', '.pl-card .pl-ath']);
  await load('ar');
  await PAR.grab('plans', 'ar', ['.hub-header', '.hub-subnav', '#pl-grid', '.pl-card', '.pl-card .pl-ath']);
  ok('ar: dir stays ltr + Arabic heading', (await ev("document.documentElement.dir")) === 'ltr' && /خطط الفئات/.test(await ev("document.querySelector('.hub-title').textContent")));
  const sAr = await stat('Senior'); const byA = n => sAr.filter(r => r[0] === n)[0];
  ok('ar: statuses translated', byA('Sam Follows')[2] === 'يتبع Senior Plan' && byA('Mia Missing')[2] === 'الخطة مفقودة' && byA('Fay Other')[2].indexOf('General') > -1 && byA('Dan Default')[2] === 'يتبع الخطة الافتراضية (General)', JSON.stringify(sAr.map(r => r[2])));
  ok('ar: team names stay Latin', (await ev("Array.from(document.querySelectorAll('.pl-card h2')).map(function(h){return h.textContent}).join()")) === 'Senior,U20,U17,U14');
  await shot('per-ar');
  await ev("document.querySelector('.hub-lang-btn[data-lang=\"en\"]').click(); true"); await settle(150);
  ok('language switch re-renders without reload', /Follows/.test((await stat('Senior'))[0][2]));

  // ---- the individual-plan list cannot be loaded: assigning is refused (never guessed), nothing written
  indivFail = true; await load('en');
  await ev("var s=" + card('U14') + ".querySelector('select'); s.value='T1'; s.dispatchEvent(new Event('change')); Array.from(" + card('U14') + ".querySelectorAll('button')).filter(function(b){return b.textContent==='Save plan'})[0].click(); true");
  await settle(150);
  ok('individual plans not loadable: assign is refused with a message and nothing is written', (await ev('window.__writes.length')) === 0 && /individual plans could not be loaded/i.test(await ev(card('U14') + ".textContent")), await ev(card('U14') + ".textContent"));
  indivFail = false;

  // ---- assistant: view only
  role = 'assistantCoach'; await load('en');
  ok('assistant: no selects / apply / save buttons', (await ev("document.querySelectorAll('.pl-card select, .pl-card .pl-btn').length")) === 0, await ev("document.querySelectorAll('.pl-card select, .pl-card .pl-btn').length"));
  ok('assistant: view-only note shown + statuses visible', (await ev("document.getElementById('pl-viewonly').style.display")) === 'block' && (await stat('Senior')).length === 6);
  ok('assistant: subtitle', (await ev("document.getElementById('hub-subtitle').textContent")) === 'Epee Team · Assistant Coach view');
  await shot('per-assistant');
  // narrow screen
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: true });
  role = 'coach'; await load('ar');
  ok('390px: no horizontal page scroll', await ev('document.documentElement.scrollWidth <= window.innerWidth + 1'), await ev("document.documentElement.scrollWidth + '/' + window.innerWidth"));
  await shot('per-ar-390');

  PAR.compare({ plans: ['#pl-grid', '.pl-card'] });   // card height = how many lines the status texts wrap to
  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
