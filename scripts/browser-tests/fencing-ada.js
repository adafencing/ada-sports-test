// Real Chrome (CDP): fencing ADA coach pages (desktop + mobile) — the "← Fencing Hub" button and the A/B/C competition priority.
// Stubbed gate + fake Firestore that records writes. Run with the repo served on :5500 (cleanUrls for /fencing/** and /fencing-hub/**).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9448; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 220))); };

function buildFixture() {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14);
  var dow = t0.getDay(); var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - dow);   // the SUNDAY on or before (fencing weeks start on Sunday)
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  var phases = []; for (var i = 0; i < 52; i++) phases.push(i < 20 ? 'prep' : 'comp');
  return { name: 'Senior Plan', isDefault: true, team: 'Senior', startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: {},
    competitions: [
      { id: 'c1', title: 'Alpha Open', location: 'Doha', startDate: wk(3, 1), endDate: wk(3, 2), importance: 5, priority: 'A', target: 'Top 8' },
      { id: 'c2', title: 'Beta Cup', location: 'Riyadh', startDate: wk(6, 1), endDate: wk(6, 2), importance: 3, priority: 'B' },
      { id: 'c3', title: 'Gamma ADA-made', location: 'Dammam', startDate: wk(9, 1), endDate: wk(9, 2), importance: 5, mystery: 'keep' },
      { id: 'c4', title: 'Delta unrated', location: 'Jeddah', startDate: wk(12, 1), endDate: wk(12, 2) },
      { id: 'c5', title: 'Epsilon legacy 2', location: 'Abha', startDate: wk(15, 1), endDate: wk(15, 2), importance: 2 }],
    camps: [], updatedAt: '2026-01-01T00:00:00.000Z' };
}
// A week saved by the hub Weekly plan editor (week 2 = the current week of this fixture): built with the REAL functions of the page
// (recommendedWeek + addSession + updateSession + finalizePlan), so what ADA reads below is exactly what the hub would write.
const vm = require('vm');
function hubWrittenWeek() {
  const read = p => fs.readFileSync(path.resolve(__dirname, '..', '..', p), 'utf8');
  const html = read('fencing-hub/periodization/weeks/index.html');
  const js = html.match(/<script>([\s\S]*?)<\/script>/g).map(x => x.replace(/<\/?script>/g, '')).filter(x => x.indexOf('WEEKLY PLAN EDITOR') > -1)[0];
  const ctx = vm.createContext({ Number, Math, Date, String, Array, Object, JSON, RegExp, parseInt, Promise });
  vm.runInContext(read('fencing-hub/assets/hub-planned.js') + ';this.HubPlanned = HubPlanned;', ctx);
  vm.runInContext(js.slice(js.indexOf('var NUM_WEEKS'), js.indexOf('/* ───────── state')), ctx);
  let plan = ctx.recommendedWeek(buildFixture(), 2);
  plan = ctx.addSession(plan, 'Fri', { id: 'hubf', type: 'technical', label: 'PM Bouting', duration: 45, rpe: 6, recommended: false, note: 'from the hub' });
  plan = ctx.updateSession(plan, 'Sun', 0, { duration: 55 });
  // Saturday's recommended Recovery has no AM/PM: edited in the hub modal and saved, it is written as "AM Recovery" (the board shows it in AM)
  const sat = ctx.realSessions(plan.Sat)[0];
  plan = ctx.updateSession(plan, 'Sat', 0, { label: ctx.joinSlot(ctx.boardSlot(sat), ctx.splitSlot(sat.label).text), duration: 40 });
  plan = ctx.finalizePlan(plan);
  return { doc: { weekIdx: 2, plan: plan, updatedAt: '2026-05-01T08:00:00.000Z', updatedBy: 'u1' }, load: ctx.planStats(plan).load };
}
const HUB_WEEK = hubWrittenWeek();
const isoPlus = (iso, n) => { const p = iso.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2] + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const FAKE_GATE = (role) => `
(function () {
  var buildFixture = ${buildFixture.toString()};
  window.__tpls = { T1: buildFixture() }; window.__writes = []; var MICRO = { week_2: ${JSON.stringify(HUB_WEEK.doc)} }; window.__micro = MICRO;
  function snapOf(docs) { return { docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }; }
  function dsnap(p, data) { return { id: p.split('/').pop(), exists: !!data, data: function () { return JSON.parse(JSON.stringify(data)); } }; }
  function tplId(p) { var m = /^seasonTemplates\\/o1\\/templates\\/([^/]+)$/.exec(p); return m ? m[1] : null; }
  function mkref(p) { return { path: p, collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { var mm = /\\/microcycles\\/(week_\\d+)$/.exec(p); if (mm) return Promise.resolve(dsnap(p, MICRO[mm[1]] || null)); var id = tplId(p); if (id) return Promise.resolve(dsnap(p, window.__tpls[id] || null));
      if (p === 'users/u1') return Promise.resolve(dsnap(p, { name: 'Coach', role: '${role}', orgId: 'o1' })); return Promise.resolve(dsnap(p, null)); },
    set: function (d, o) { var mm = /\\/microcycles\\/(week_\\d+)$/.exec(p); if (mm) { MICRO[mm[1]] = (o && o.merge) ? Object.assign({}, MICRO[mm[1]] || {}, JSON.parse(JSON.stringify(d))) : JSON.parse(JSON.stringify(d)); } window.__writes.push({ op: 'set', path: p, merge: !!(o && o.merge), data: JSON.parse(JSON.stringify(d)) }); return Promise.resolve(); },
    update: function (d) { window.__writes.push({ op: 'update', path: p, data: JSON.parse(JSON.stringify(d)) }); return Promise.resolve(); } }; }
  function mkcol(p) { var q = { path: p, doc: function (id) { return mkref(p + '/' + id); },
    get: function () { if (p === 'seasonTemplates/o1/templates') return Promise.resolve(snapOf(Object.keys(window.__tpls).map(function (id) { return dsnap(p + '/' + id, window.__tpls[id]); }))); if (p === 'seasonTemplates/o1/templates/T1/microcycles') return Promise.resolve(snapOf(Object.keys(MICRO).map(function (k) { return dsnap(p + '/' + k, MICRO[k]); }))); return Promise.resolve(snapOf([])); } };
    ['where', 'orderBy', 'limit'].forEach(function (m) { q[m] = function () { return q; }; }); return q; }
  window.db = { collection: function (c) { return mkcol(c); }, runTransaction: function (fn) { var tx = { get: function (r) { return r.get(); }, set: function (r, d, o) { r.set(d, o); } }; return Promise.resolve(fn(tx)); }, batch: function () { return { set: function () {}, update: function () {}, delete: function () {}, commit: function () { return Promise.resolve(); } }; } };
  window.ADA_USER = { uid: 'u1', role: '${role}', orgId: 'o1', name: 'Coach', email: 'c@x', discipline: 'fencing', assignedAthletes: null };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpf-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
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
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 20000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(200); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const open = async (url, ready) => { await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(250); await ev("localStorage.clear(); true"); await send('Page.navigate', { url: BASE + url }); await sleep(600); const r = await waitFor(ready, 30000); await sleep(400); return r; };
  const A = 'rgb(194, 65, 12)', B = 'rgb(32, 79, 53)', C = 'rgb(107, 122, 114)', W = 'rgb(255, 255, 255)';
  const FIX = buildFixture();

  // "Generate New Code" (assistant invite code) asks first when there is a code to replace: Cancel does nothing, OK calls generateAssistantInviteCode ONCE with {regenerate:true}
  const genConfirmTests = async (label) => {
    const MSG = 'Generate a new assistant code? The current code will stop working for new sign-ups.';
    await ev("window.__calls=[];window.__conf=[];window.__ans=false;firebase.app=function(){return{functions:function(r){return{httpsCallable:function(n){return function(d){window.__calls.push([r,n,d]);return Promise.resolve({data:{code:'NEWC0D'}})}}}}}};window.confirm=function(m){window.__conf.push(m);return window.__ans};window.ADA_USER.assistantInviteCode='XYZ789';true");
    await ev("document.querySelector('[onclick=\"generateAssistantCode(true)\"]').click(); true"); await sleep(250);
    ok(label + ': Generate New Code asks \"' + MSG + '\" first; Cancel -> the callable is NOT called and the code is unchanged', (await ev('JSON.stringify(window.__conf)')) === JSON.stringify([MSG]) && (await ev('window.__calls.length')) === 0 && (await ev("window.ADA_USER.assistantInviteCode")) === 'XYZ789');
    await ev("window.__ans=true; document.querySelector('[onclick=\"generateAssistantCode(true)\"]').click(); true"); await sleep(300);
    ok(label + ': OK -> generateAssistantInviteCode (asia-southeast1) is called ONCE with {regenerate:true}, the new code is shown and stored', (await ev('JSON.stringify(window.__calls)')) === '[["asia-southeast1","generateAssistantInviteCode",{"regenerate":true}]]' && (await ev("window.ADA_USER.assistantInviteCode")) === 'NEWC0D' && (await ev("document.getElementById('set-assistant-invite-code').textContent")) === 'NEWC0D' && (await ev('window.__conf.length')) === 2);
    await ev("window.ADA_USER.assistantInviteCode=null; window.__ans=false; generateAssistantCode(true); true"); await sleep(250);
    ok(label + ': a FIRST code (nothing to replace) is generated without a question', (await ev('window.__conf.length')) === 2 && (await ev('window.__calls.length')) === 2);
  };
  for (const r of ['coach', 'assistantCoach']) {
    role = r;
    // ================= DESKTOP =================
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    ok('desktop (' + r + ') loaded', await open('/fencing/coach-desktop.html', "typeof competitions !== 'undefined' && competitions.length===5 && document.querySelectorAll('.s-imp-cell').length>0"));
    if (r === 'coach') await genConfirmTests('desktop');
    ok('desktop (' + r + '): "← Fencing Hub" button links to /fencing-hub/, >= 44px, visible in the top bar', await ev("(function(){var a=document.querySelector('.topbar a.hub-back');if(!a)return false;var r=a.getBoundingClientRect();return a.getAttribute('href')==='/fencing-hub/' && /Fencing Hub/.test(a.textContent) && a.textContent.indexOf('\\u2190')===0 && r.height>=44 && r.width>0 && getComputedStyle(a).display!=='none'})()"));
    // ---- Sunday weeks (fencing): the week starts on the Sunday on/before the season start; Fri + Sat are the weekend ----
    ok('desktop (' + r + '): season week 0 starts on the Sunday on/before the start date; week 3 = Sunday + 21 days',
      await ev("(function(){var s=getWeekStartDate(0),t=getWeekStartDate(3);return s.getDay()===0&&toISO(s)==='" + FIX.startDate + "'&&t.getDay()===0&&daysBetweenLocalDates(s,t)===21})()"));
    ok('desktop (' + r + '): a Sunday-only competition lands in the week that STARTS that Sunday; the Saturday before is in the previous week; Sun..Sat = one week',
      await ev("(function(){var w=getWeekStartDate(3),s=toISO(w),before=toISO(new Date(w.getFullYear(),w.getMonth(),w.getDate()-1)),sat=toISO(new Date(w.getFullYear(),w.getMonth(),w.getDate()+6));return JSON.stringify(getWeeksForDateRange(s,s))==='[3]'&&JSON.stringify(getWeeksForDateRange(before,before))==='[2]'&&JSON.stringify(getWeeksForDateRange(s,sat))==='[3]'})()"));
    await ev("navigateToMicro(8); true");
    ok('desktop (' + r + '): weekly view shows Sun, Mon, Tue, Wed, Thu, Fri, Sat; Fri + Sat are shaded as the weekend (only those two)',
      await waitFor("document.querySelectorAll('#mc-week-grid .mc-day-col').length===7", 8000) && (await ev("Array.from(document.querySelectorAll('#mc-week-grid .mc-day-col')).map(function(c){return c.querySelector('.mc-day-header span').textContent.trim()+(c.classList.contains('mc-wkend')?'*':'')}).join()")) === 'Sun,Mon,Tue,Wed,Thu,Fri*,Sat*');
    ok('desktop (' + r + '): the weekly view dates run Sunday -> Saturday (first date is the week start, 7 consecutive days)',
      await ev("(function(){var h=Array.from(document.querySelectorAll('#mc-week-grid .mc-day-header span:last-child')).map(function(s){return s.textContent.trim()});return h.length===7&&h[0]===getWeekDateLabel(8)})()"));
    ok('desktop (' + r + '): generateRecommendedPlan(3) = prep pattern + the Mon-Tue "Alpha Open (A)" overrides (Sun Activation, Wed Recovery); week 0 is the plain prep pattern; saved docs untouched',
      await ev("(function(){var p=generateRecommendedPlan(3),q=generateRecommendedPlan(0);return p.Sun.length===1&&p.Sun[0].label==='Activation'&&p.Mon[0].type==='competition'&&p.Mon[0].label==='Alpha Open (A)'&&p.Tue[0].label==='Alpha Open (A)'&&p.Wed[0].type==='recovery'&&p.Thu.length===2&&p.Fri[0].type==='rest'&&q.Sun.length===2&&q.Sun[0].label==='AM Speed'&&q.Mon.length===2&&typeof PHASE_WEEKLY_TEMPLATES==='undefined'})()"));
    await ev("navigateToMicro(2); true");
    ok('desktop (' + r + '): a week saved by the hub is what ADA\'s Weekly plan holds: Sunday 55 min, Friday = the hub\'s "PM Bouting" (extra field kept), Saturday recovery, same planned load',
      await waitFor("document.querySelectorAll('#mc-week-grid .mc-day-col').length===7", 8000) && await ev("(function(){var p=getMicroPlan(2);var tl=0;DAYS.forEach(function(d){(p[d]||[]).forEach(function(s){tl+=(s.duration||0)*(s.rpe||0)})});return p.Sun[0].duration===55&&p.Fri.length===1&&p.Fri[0].label==='PM Bouting'&&p.Fri[0].note==='from the hub'&&p.Fri[0].recommended===false&&p.Sat[0].type==='recovery'&&p.Sat[0].label==='AM Recovery'&&p.Sat[0].duration===40&&tl===" + HUB_WEEK.load + "&&Object.keys(p).length===7})()"));
    ok('desktop (' + r + '): the hub-saved session is drawn in ADA\'s week grid (Friday column)', await ev("document.getElementById('mc-week-grid').innerText.indexOf('PM Bouting')>-1 && document.getElementById('mc-week-grid').innerText.indexOf('AM Recovery')>-1"));
    ok('desktop (' + r + '): the saved week is used as it is (no recommended plan generated over it)', await ev("microPlans[2]===getMicroPlan(2) && getMicroPlan(2).Sun[0].duration===55"));

    // ---- write guard: ADA opened week 2 earlier; the hub saves it; ADA's autosave must not overwrite the hub edit ----
    const wk2 = "window.__micro.week_2", bannerOn = "getComputedStyle(document.getElementById('micro-conflict-banner')).display!=='none'";
    const microWrites = () => ev("window.__writes.filter(function(w){return /\\/microcycles\\/week_/.test(w.path)}).length");
    const hubSaves = () => ev("(function(){var d=window.__micro.week_2;d.plan.Sun[0].duration=99;d.updatedAt='2026-06-01T09:00:00.000Z';return true})()");
    const mc0 = await microWrites();
    await ev("microPlans[2].Sun[0].duration=60; autoSaveMicro(2); true");
    await ev("microPlans[2].Sun[0].duration=65; autoSaveMicro(2); microPlans[2].Sun[0].duration=70; autoSaveMicro(2); true");
    ok('desktop (' + r + '): normal repeated ADA autosaves (3 back-to-back) never conflict: all written, last value stored, no banner, stamp follows the write',
      await waitFor(wk2 + ".plan.Sun[0].duration===70", 5000) && (await microWrites()) - mc0 === 3 && (await ev("microConflict===false && !(" + bannerOn + ") && microStamps[2]===" + wk2 + ".updatedAt")) === true);
    await hubSaves();
    const mc1 = await microWrites();
    await ev("microPlans[2].Sun[0].duration=80; autoSaveMicro(2); true");
    ok('desktop (' + r + '): hub saved the week after ADA opened it -> ADA autosave shows "This week was changed elsewhere. Reload to see the latest version." + Reload; the hub edit is intact; nothing written',
      await waitFor("microConflict===true", 5000) && (await ev(bannerOn)) === true);
    ok('desktop (' + r + '): conflict banner text + Reload button, hub edit intact (duration 99, hub updatedAt), no write happened',
      (await ev("document.getElementById('micro-conflict-msg').textContent")) === 'This week was changed elsewhere. Reload to see the latest version.' && (await ev("document.querySelector('#micro-conflict-banner button').textContent")) === 'Reload'
      && (await ev(wk2 + ".plan.Sun[0].duration")) === 99 && (await ev(wk2 + ".updatedAt")) === '2026-06-01T09:00:00.000Z' && (await microWrites()) === mc1);
    await ev("microPlans[2].Sun[0].duration=81; autoSaveMicro(2); autoSaveMicro(3); true"); await sleep(500);
    ok('desktop (' + r + '): autosave is paused after the conflict (no further writes for week 2 or any other week, no loop)', (await microWrites()) === mc1 && (await ev(wk2 + ".plan.Sun[0].duration")) === 99);
    await ev("document.querySelector('#micro-conflict-banner button').click(); true");
    ok('desktop (' + r + '): Reload -> ADA shows the hub version (99), the banner is gone, autosave resumes', await waitFor("microConflict===false && microPlans[2].Sun[0].duration===99", 5000) && (await ev(bannerOn)) === false);
    await ev("microPlans[2].Sun[0].duration=41; autoSaveMicro(2); true");
    ok('desktop (' + r + '): after Reload ADA can edit and save again (stored 41, new updatedAt, still no conflict)',
      await waitFor(wk2 + ".plan.Sun[0].duration===41", 5000) && (await ev(wk2 + ".updatedAt")) !== '2026-06-01T09:00:00.000Z' && (await ev("microConflict===false && !(" + bannerOn + ")")) === true);
    await ev("switchModule('season', document.getElementById('nav-season')); true");
    if (r === 'coach') {
      const cells = await ev("JSON.stringify(Array.from(document.querySelectorAll('.s-imp-cell')).map(function(c){var s=getComputedStyle(c);return [c.textContent,s.backgroundColor,s.color]}))").then(JSON.parse);
      ok('desktop season grid: priority row shows letters A, B, A (derived from importance 5), C (derived: missing), B (derived from importance 2)', cells.map(x => x[0]).join('') === 'ABACB', cells.map(x => x[0]).join(''));
      ok('desktop badge colours: A #C2410C, B #204F35, C #6B7A72, white text', cells.every(x => x[2] === W) && cells[0][1] === A && cells[1][1] === B && cells[3][1] === C, JSON.stringify(cells));
      ok('desktop: no importance numbers 1-5 in the season grid priority row', cells.every(x => /^[ABC]$/.test(x[0])));
      await ev("toggleCompAddForm(); true");
      const form = await ev("document.getElementById('comp-add-form').innerText");
      ok('desktop add form: required priority A/B/C pills + legend; no Importance field', (await ev("document.querySelectorAll('#comp-imp-pills-add .comp-imp-pill').length")) === 3 && /Priority \*/.test(form) && /A – primary performance target · B – preparation \/ assessment · C – development exposure/.test(form) && !/importance/i.test(form) && (await ev("!document.getElementById('comp-importance')")), form.replace(/\s+/g, ' '));
      const list = await ev("document.getElementById('comp-list').innerText");
      ok('desktop competitions list: letter badges, no importance names (Friendly/Preparatory/…)', !/Friendly|Preparatory|Qualification|National Championship|Major International|IMPORTANCE/i.test(list.replace(/\(from importance[^)]*\)/g, '')) && (await ev("Array.from(document.querySelectorAll('#comp-list .comp-imp-badge')).map(function(b){return b.textContent}).join('')")) === 'ABACB', (function(){var list2=list.replace(/(from importance[^)]*)/g,''); var i=list2.search(/Friendly|Preparatory|Qualification|National Championship|Major International|IMPORTANCE/i);return i<0?'none':list2.slice(Math.max(0,i-30),i+40)})() + ' | ' + list.replace(/\s+/g, ' ').slice(0, 100));
      ok('desktop list badges use the A/B/C colours with white text', await ev("(function(){var b=document.querySelectorAll('#comp-list .comp-imp-badge');var s=function(i){var c=getComputedStyle(b[i]);return c.backgroundColor+'|'+c.color};return s(0)==='" + A + "|" + W + "' && s(1)==='" + B + "|" + W + "' && s(3)==='" + C + "|" + W + "'})()"));
      // add flow
      await ev("window.__alerts=[]; window.alert=function(m){window.__alerts.push(m)}; document.getElementById('comp-title').value='Zeta New'; document.getElementById('comp-start').value='" + FIX.competitions[0].startDate + "'; document.getElementById('comp-end').value=''; addCompetition(); true");
      ok('desktop add: no priority -> alert "Please choose a priority (A, B or C)." and nothing added', (await ev('window.__alerts.join()')) === 'Please choose a priority (A, B or C).' && (await ev('competitions.length')) === 5);
      await ev("document.querySelectorAll('#comp-imp-pills-add .comp-imp-pill')[1].click(); true");
      ok('desktop add: choosing B highlights it', (await ev("document.getElementById('comp-priority').value")) === 'B' && (await ev("document.querySelectorAll('#comp-imp-pills-add .comp-imp-pill.on').length")) === 1);
      await ev("addCompetition(); true");
      const added = await ev("JSON.stringify(competitions[competitions.length-1])").then(JSON.parse);
      ok('desktop add: new competition stored with priority B AND importance 3 (A5 / B3 / C1)', competitions_ok(added, 'B', 3) && added.title === 'Zeta New', JSON.stringify(added));
      ok('desktop add: the form resets the priority', (await ev("document.getElementById('comp-priority').value")) === '');
      for (const [p, n] of [['A', 5], ['C', 1]]) {
        await ev("document.getElementById('comp-title').value='T" + p + "'; document.getElementById('comp-start').value='" + FIX.competitions[0].startDate + "'; selectCompPrio('" + p + "'); addCompetition(); true");
        const x = await ev("JSON.stringify(competitions[competitions.length-1])").then(JSON.parse);
        ok('desktop add: priority ' + p + ' -> importance ' + n, competitions_ok(x, p, n), JSON.stringify(x));
      }
      // edit an ADA-created competition: nothing is written until a priority is picked
      const w0 = await ev('window.__writes.length');
      const c3before = await ev("JSON.stringify(competitions.find(function(c){return c.id==='c3'}))").then(JSON.parse);
      ok('desktop: an ADA-created competition (no priority) is NOT modified by merely showing it', !('priority' in c3before) && c3before.importance === 5 && c3before.mystery === 'keep');
      await ev("editCompPrio('c3','C'); true");
      const c3 = await ev("JSON.stringify(competitions.find(function(c){return c.id==='c3'}))").then(JSON.parse);
      ok('desktop: picking C on it sets priority C and importance 1; every other field kept', c3.priority === 'C' && c3.importance === 1 && c3.mystery === 'keep' && c3.title === 'Gamma ADA-made' && c3.location === 'Dammam' && c3.startDate === c3before.startDate);
      await waitFor('window.__writes.some(function(w){return w.data && w.data.competitions && w.data.competitions.some(function(c){return c.id==="c3" && c.priority==="C"})})', 6000);
      const lastW = await ev("JSON.stringify(window.__writes.filter(function(w){return w.data && w.data.competitions}).pop())").then(JSON.parse);
      const savedC3 = lastW.data.competitions.filter(c => c.id === 'c3')[0], savedC1 = lastW.data.competitions.filter(c => c.id === 'c1')[0], savedC4 = lastW.data.competitions.filter(c => c.id === 'c4')[0];
      ok('desktop save (ADA autosave) writes priority + importance for the edited one; untouched ADA-created ones keep no priority', savedC3.priority === 'C' && savedC3.importance === 1 && savedC1.priority === 'A' && savedC1.importance === 5 && !('priority' in savedC4) && !('importance' in savedC4));
      ok('desktop: the edited competition now shows C in the season grid and the list', /C/.test(await ev("Array.from(document.querySelectorAll('.s-imp-cell')).map(function(c){return c.textContent}).join('')")) && (await ev("Array.from(document.querySelectorAll('#comp-list .comp-imp-badge')).map(function(b){return b.textContent}).join('')")).indexOf('C') > -1);
      { const src = fs.readFileSync(path.resolve(__dirname, '..', '..', 'fencing', 'coach-desktop.html'), 'utf8'); ok('desktop: recommended-plan / A-event logic still reads the importance numbers (unchanged lines)', /sorted\.filter\(c => c\.importance >= 4\)/.test(src) && /sorted\.filter\(c => c\.importance >= 3\)/.test(src)); }
      ok('desktop: COMPETITION_IMPORTANCE (shared mapping) is unchanged: 5 entries with the original labels', (await ev("Object.keys(COMPETITION_IMPORTANCE).length")) === 5 && (await ev("COMPETITION_IMPORTANCE[5].label")) === 'Major International' && (await ev("COMPETITION_IMPORTANCE[5].color")) === '#FF6F61');
      ok('desktop: the page shows no "Importance" word in the visible season/competition UI', !/importance/i.test(await ev("document.getElementById('mod-season').innerText")));
    }
    // ================= MOBILE =================
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: true });
    ok('mobile (' + r + ') loaded', await open('/fencing/coach-mobile.html', "typeof competitions !== 'undefined' && competitions.length===5"));
    await sleep(800);
    if (r === 'coach') await genConfirmTests('mobile');
    ok('mobile (' + r + '): "← Fencing Hub" button links to /fencing-hub/, >= 44px, in the top bar', await ev("(function(){var a=document.querySelector('#layer-app .topbar a.hub-back');if(!a)return false;var r=a.getBoundingClientRect();return a.getAttribute('href')==='/fencing-hub/' && /Fencing Hub/.test(a.textContent) && a.textContent.indexOf('\\u2190')===0 && r.height>=44 && r.width>=44 && r.right<=window.innerWidth})()"));
    ok('mobile (' + r + '): the top bar still fits the screen (no horizontal page scroll)', await ev('document.documentElement.scrollWidth <= window.innerWidth + 1'));
    ok('mobile (' + r + '): weekly strip shows Sun..Sat; Fri + Sat are shaded as the weekend (only those two); the first day is a Sunday',
      (await ev("renderNedeljni(); Array.from(document.querySelectorAll('#week-strip .day-cell')).map(function(c){return c.querySelector('.dc-dow').textContent.trim()+(c.classList.contains('wkend')?'*':'')}).join()")) === 'Sun,Mon,Tue,Wed,Thu,Fri*,Sat*'
      && await ev("(function(){var d=getWeekDates(0);return d.length===7&&parseLocalDate(d[0]).getDay()===0&&parseLocalDate(d[6]).getDay()===6})()"));
    ok('mobile (' + r + '): the hub-saved week becomes ADA mobile sessions: Friday "PM Bouting" (technical, 45 min, RPE 6, note kept), Sunday 55 min, Saturday "AM Recovery" (the hub wrote a no-slot session as AM)',
      await ev("(function(){var fri=sessions['" + isoPlus(buildFixture().startDate, 19) + "'],sun=sessions['" + isoPlus(buildFixture().startDate, 14) + "'];return !!fri&&fri.length===1&&fri[0].name==='PM Bouting'&&fri[0].type==='technical'&&fri[0].dur===45&&fri[0].rpe===6&&fri[0].note==='from the hub'&&fri[0].dayKey==='Fri'&&fri[0].weekIdx===2&&!!sun&&sun[0].dur===55&&!!sessions['" + isoPlus(buildFixture().startDate, 20) + "']&&sessions['" + isoPlus(buildFixture().startDate, 20) + "'][0].name==='AM Recovery'&&sessions['" + isoPlus(buildFixture().startDate, 20) + "'][0].type==='recovery'&&sessions['" + isoPlus(buildFixture().startDate, 20) + "'][0].dur===40&&sessions['" + isoPlus(buildFixture().startDate, 20) + "'][0].dayKey==='Sat'})()"));
    { // ---- ADA mobile: per-type defaults (same values as desktop's sessionTypes), only for a NEW session
      const start = buildFixture().startDate, newIso = isoPlus(start, 22), friIso = isoPlus(start, 19);
      const st = () => ev("(function(){return [document.getElementById('sess-type-select').value,document.getElementById('dur-slider').value,document.getElementById('rpe-slider').value,document.getElementById('dur-val').textContent,document.getElementById('tl-display').textContent].join('|')})()");
      const pick = t => ev("(function(){var s=document.getElementById('sess-type-select');if(Array.prototype.some.call(s.options,function(o){return o.value==='" + t + "'}))s.value='" + t + "';onSessTypeChangeMob('" + t + "');return true})()");
      await ev("openSessEditor(null, '" + newIso + "'); true");
      ok('mobile (' + r + '): a NEW session starts as technical 75 min / RPE 6 (load 450), like desktop', (await st()) === 'technical|75|6|75|450' && (await ev('isNewSess')) === true);
      await pick('tactical');
      ok('mobile (' + r + '): new session, picking Tactical fills its defaults 60 min / RPE 7 (load 420)', (await st()) === 'tactical|60|7|60|420');
      const seen = {}; for (const t of ['strength', 'conditioning', 'match', 'competition', 'recovery', 'technical']) { await pick(t); seen[t] = (await st()).split('|').slice(1).join('|'); }
      ok('mobile (' + r + '): new session defaults per type = desktop: strength 60/8, conditioning 45/6, sparring 90/8, competition 120/10, recovery 40/2, technical 75/6',
        JSON.stringify(seen) === JSON.stringify({ strength: '60|8|60|480', conditioning: '45|6|45|270', match: '90|8|90|720', competition: '120|10|120|1200', recovery: '40|2|40|80', technical: '75|6|75|450' }), JSON.stringify(seen));
      await pick('tactical'); await ev("setMobRpe(9); adjMobDur(5); true");
      await pick('rest');
      ok('mobile (' + r + '): Rest Day (the function; the list has no Rest option) still zeroes duration + RPE', (await st()).split('|').slice(1).join('|') === '0|0|0|0', await st());
      await pick('strength');
      ok('mobile (' + r + '): ...and leaving Rest Day on a new session gives the new type\'s defaults (strength 60 / 8)', (await st()) === 'strength|60|8|60|480');
      await ev("closeOverlay('sess-overlay'); true");
      await ev("openSessEditor('" + friIso + "', '" + friIso + "'); true");
      ok('mobile (' + r + '): the hub-saved Friday session opens as an EXISTING session (technical, 45 min, RPE 6)', (await st()) === 'technical|45|6|45|270' && (await ev('isNewSess')) === false);
      await pick('tactical');
      ok('mobile (' + r + '): existing session, changing the type does NOT reset duration or RPE (still 45 / 6)', (await st()) === 'tactical|45|6|45|270');
      await pick('rest'); await pick('strength');
      ok('mobile (' + r + '): existing session, Rest Day and back restores its own values (45 / 6), not the type defaults', (await st()) === 'strength|45|6|45|270');
      await ev("closeOverlay('sess-overlay'); true");
    }
    ok('mobile (' + r + '): a Sunday competition lands in the week that starts that Sunday; the session dayKey of a Sunday is "Sun", of a Saturday "Sat"',
      await ev("(function(){var a=getSeasonWeekAnchor(),w=new Date(a.getFullYear(),a.getMonth(),a.getDate()+21),s=toISO(w),b=toISO(new Date(w.getFullYear(),w.getMonth(),w.getDate()-1));return JSON.stringify(getWeeksForDateRange(s,s))==='[3]'&&JSON.stringify(getWeeksForDateRange(b,b))==='[2]'&&dayKeyOf(w)==='Sun'&&dayKeyOf(new Date(w.getFullYear(),w.getMonth(),w.getDate()+6))==='Sat'&&getWeekIdxForDate(s)===3})()"));

    // ---- write guard (mobile): same story through saveSessionToFirestore ----
    { const sunISO = isoPlus(buildFixture().startDate, 14), wk2 = "window.__micro.week_2", bannerOn = "getComputedStyle(document.getElementById('micro-conflict-banner')).display!=='none'";
      const microWrites = () => ev("window.__writes.filter(function(w){return /\\/microcycles\\/week_/.test(w.path)}).length");
      const sv = (name, dur) => "saveSessionToFirestore('" + sunISO + "',{type:'technical',name:'" + name + "',dur:" + dur + ",rpe:5,note:'',exercises:[],weekIdx:2,dayKey:'Sun'},false);";
      const m0 = await microWrites();
      await ev(sv('M1', 61) + sv('M2', 62) + sv('M3', 63) + " true");
      ok('mobile (' + r + '): normal repeated ADA saves (3 back-to-back) never conflict: all written, last value stored, no banner', await waitFor(wk2 + ".plan.Sun[0].duration===63", 5000) && (await microWrites()) - m0 === 3 && (await ev("microConflict===false && !(" + bannerOn + ")")) === true);
      await ev("(function(){var d=window.__micro.week_2;d.plan.Sun[0].duration=99;d.updatedAt='2026-06-01T09:00:00.000Z';return true})()");
      const m1 = await microWrites();
      await ev(sv('M4', 70) + " true");
      ok('mobile (' + r + '): hub saved the week after mobile opened it -> save refused, banner "This week was changed elsewhere. Reload to see the latest version." + Reload, hub edit intact, nothing written',
        await waitFor("microConflict===true", 5000) && (await ev(bannerOn)) === true && (await ev("document.querySelector('#micro-conflict-banner span').textContent")) === 'This week was changed elsewhere. Reload to see the latest version.'
        && (await ev("document.querySelector('#micro-conflict-banner button').textContent")) === 'Reload' && (await ev(wk2 + ".plan.Sun[0].duration")) === 99 && (await microWrites()) === m1);
      await ev(sv('M5', 71) + " true"); await sleep(500);
      ok('mobile (' + r + '): saves are paused after the conflict (nothing written, no loop)', (await microWrites()) === m1 && (await ev(wk2 + ".plan.Sun[0].duration")) === 99);
      await ev("document.querySelector('#micro-conflict-banner button').click(); true");
      ok('mobile (' + r + '): Reload -> the hub version (99) is shown, banner gone', await waitFor("microConflict===false && sessions['" + sunISO + "'] && sessions['" + sunISO + "'][0].dur===99", 6000) && (await ev(bannerOn)) === false);
      await ev(sv('M6', 41) + " true");
      ok('mobile (' + r + '): after Reload mobile can save again (stored 41, no conflict)', await waitFor(wk2 + ".plan.Sun[0].duration===41", 5000) && (await ev("microConflict===false && !(" + bannerOn + ")")) === true);
    }
    if (r === 'coach') {
      await ev("renderCompetitionsList(); true");
      const mlist = await ev("document.getElementById('comp-list').innerText");
      ok('mobile list: letter badges A,B,A,C,B (derived where needed); no importance names', (await ev("Array.from(document.querySelectorAll('#comp-list > div > div:first-child > span')).map(function(s){return s.textContent}).filter(function(t){return /^[ABC]$/.test(t)}).join('')")) === 'ABACB' && !/Friendly|Preparatory|Qualification|National Championship|Major International|IMPORTANCE/i.test(mlist.replace(/\(from importance[^)]*\)/g, '')), mlist.replace(/\s+/g, ' ').slice(0, 140));
      ok('mobile add form: required priority pills A/B/C + legend; no Importance', (await ev("document.querySelectorAll('#comp-imp-pills-add span').length")) === 3 && /A – primary performance target · B – preparation \/ assessment · C – development exposure/.test(await ev("document.getElementById('comp-add-form').textContent")) && !/importance/i.test(await ev("document.getElementById('comp-add-form').innerText")));
      await ev("window.__alerts=[]; window.alert=function(m){window.__alerts.push(m)}; document.getElementById('comp-title').value='Mob New'; document.getElementById('comp-start').value='" + FIX.competitions[0].startDate + "'; addCompetition(); true");
      ok('mobile add: no priority -> alert, nothing added', (await ev('window.__alerts.join()')) === 'Please choose a priority (A, B or C).' && (await ev('competitions.length')) === 5);
      await ev("selectCompPrioMob('A'); addCompetition(); true");
      const mn = await ev("JSON.stringify(competitions[competitions.length-1])").then(JSON.parse);
      ok('mobile add: priority A -> importance 5 stored', competitions_ok(mn, 'A', 5) && mn.title === 'Mob New', JSON.stringify(mn));
      await ev("editCompPrioMob('c4','B'); true");
      const m4 = await ev("JSON.stringify(competitions.find(function(c){return c.id==='c4'}))").then(JSON.parse);
      ok('mobile edit: B on an ADA-created competition -> priority B + importance 3, other fields kept', m4.priority === 'B' && m4.importance === 3 && m4.title === 'Delta unrated' && m4.location === 'Jeddah');
      ok('mobile: COMPETITION_IMPORTANCE unchanged', (await ev("Object.keys(COMPETITION_IMPORTANCE).length")) === 5 && (await ev("COMPETITION_IMPORTANCE[3].label")) === 'Qualification');
      await waitFor('window.__writes.some(function(w){return w.data && w.data.competitions && w.data.competitions.some(function(c){return c.id==="c4" && c.priority==="B"})})', 6000);
      const mw = await ev("JSON.stringify(window.__writes.filter(function(w){return w.data && w.data.competitions}).pop())").then(JSON.parse);
      ok('mobile save writes the priority and the mapped importance (and keeps unknown fields)', mw && mw.data.competitions.some(c => c.id === 'c4' && c.priority === 'B' && c.importance === 3) && mw.data.competitions.some(c => c.id === 'c3' && c.mystery === 'keep' && !('priority' in c)));
    }
  }
  function competitions_ok(c, p, imp) { return c && c.priority === p && c.importance === imp && typeof c.importance === 'number'; }
  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon|firebase|serviceWorker|Failed to fetch/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
