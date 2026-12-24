// Real Chrome (CDP): Season page EDITING (phases, competitions, camps, mesocycles) with a stubbed gate and a fake Firestore
// that records every write. Run with the repo served on :5500 (see home.js header for the serve config).
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9447; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 220))); };

function buildFixture() {
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var now = new Date(); var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 70);
  var dow = t0.getDay(); var mon = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - dow);   // the SUNDAY on or before (fencing weeks start on Sunday)
  function wk(w, d) { return iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + (d || 0))); }
  var phases = []; function run(p, n) { for (var i = 0; i < n; i++) phases.push(p); }
  run('off', 2); run('prep', 8); run('phys', 5); run('precomp', 3); run('comp', 5); run('trans', 2); while (phases.length < 52) phases.push('none');
  return { startDate: wk(0), endDate: wk(52), weekPhases: phases, weekEvents: { 12: { type: 'competition', competitionId: 'c1' } }, name: 'Senior Plan', team: 'Senior', isDefault: false,
    updatedAt: '2026-01-01T00:00:00.000Z', updatedBy: 'ada-user',
    competitions: [
      { id: 'c1', title: 'Gulf Open', location: 'Doha', startDate: wk(12, 4), endDate: wk(12, 6), importance: 5, priority: 'A', target: 'Top 8', result: 'Top 4', notes: 'n', mystery: 'keep-me' },
      { id: 'c2', title: 'Riyadh Cup', location: 'Riyadh', startDate: wk(20, 2), endDate: wk(20, 3), importance: 3, target: 'Gold dream', result: 'Silver' },
      { id: 'c3', title: 'Legacy Meet', location: 'Dammam', startDate: wk(25, 1), endDate: wk(25, 1), importance: 5 }],
    camps: [{ id: 'k1', title: 'Camp One', location: 'A', startDate: wk(6, 0), endDate: wk(6, 4) }, { id: 'k2', title: 'Camp Two', location: 'B', startDate: wk(9, 1), endDate: wk(10, 3), type: 'international' }] };
}
const FAKE_GATE = (role) => `
(function () {
  var buildFixture = ${buildFixture.toString()};
  window.__tpls = { T1: buildFixture() };
  window.__writes = []; window.__reads = [];
  function snapOf(docs) { return { docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); } }; }
  function dsnap(p, data) { return { id: p.split('/').pop(), exists: !!data, data: function () { return JSON.parse(JSON.stringify(data)); } }; }
  function tplId(p) { var m = /^seasonTemplates\\/o1\\/templates\\/([^/]+)$/.exec(p); return m ? m[1] : null; }
  function mkref(p) { return { path: p, collection: function (c) { return mkcol(p + '/' + c); },
    get: function () { window.__reads.push(p); var id = tplId(p); if (id) return Promise.resolve(dsnap(p, window.__tpls[id] || null)); return Promise.resolve(dsnap(p, null)); },
    set: function (d) { window.__writes.push({ op: 'set', path: p, data: JSON.parse(JSON.stringify(d)) }); return Promise.resolve(); },
    update: function (d) { window.__writes.push({ op: 'update', path: p, data: JSON.parse(JSON.stringify(d)) }); var id = tplId(p);
      if (id && window.__failNext) { window.__failNext = false; return Promise.reject(new Error('network down')); }
      if (id) Object.keys(d).forEach(function (k) { window.__tpls[id][k] = JSON.parse(JSON.stringify(d[k])); }); return Promise.resolve(); } }; }
  function mkcol(p) { var q = { path: p, doc: function (id) { return mkref(p + '/' + id); },
    get: function () { if (p === 'seasonTemplates/o1/templates') return Promise.resolve(snapOf(Object.keys(window.__tpls).map(function (id) { return dsnap(p + '/' + id, window.__tpls[id]); })));
      return Promise.resolve(snapOf([])); } };
    ['where', 'orderBy', 'limit'].forEach(function (m) { q[m] = function () { return q; }; }); return q; }
  window.db = { runTransaction: function (fn) { window.__tx = (window.__tx || 0) + 1; var staged = []; return Promise.resolve(fn({ get: function (r) { return r.get(); }, update: function (r, d) { staged.push([r, d]); } })).then(function () { return staged.reduce(function (p, x) { return p.then(function () { return x[0].update(x[1]); }); }, Promise.resolve()); }); }, collection: function (c) { return mkcol(c); }, batch: function () { return { set: function () {}, update: function () {}, delete: function () {}, commit: function () { return Promise.resolve(); } }; } };
  window.ADA_USER = { uid: 'u1', role: '${role}', orgId: 'o1', name: 'Coach', email: 'c@x', discipline: 'fencing', assignedAthletes: null };
  setTimeout(function () { window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60);
})();`;

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdpe-'), '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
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
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(150); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*pwa-register*' }, { urlPattern: '*sw.js*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const PAR = require('./parity')(ev, ok);
  const SEASON = BASE + '/fencing-hub/periodization/season/';
  const open = async (lang) => {
    await send('Page.navigate', { url: BASE + '/__blank' }); await sleep(250);
    await ev("localStorage.setItem('hub.lang','" + (lang || 'en') + "'); localStorage.setItem('ts:periodization:seasonCategory','Senior'); true");
    await send('Page.navigate', { url: SEASON }); await sleep(500);
    await waitFor("document.querySelectorAll('.sx-wk').length===52");
    await ev("window.confirm=function(m){window.__confirms=(window.__confirms||[]);window.__confirms.push(m);return window.__ans!==false}; true");
  };
  const writes = () => ev('JSON.stringify(window.__writes)').then(JSON.parse);
  const nWrites = () => ev('window.__writes.length');
  const tpl = () => ev('JSON.stringify(window.__tpls.T1)').then(JSON.parse);
  const txt = s => ev("Array.from(document.querySelectorAll('" + s + "')).map(function(e){return e.textContent}).join('|')");
  const click = s => ev("document.querySelector('" + s + "').click(); true");
  const clickText = (s, text) => ev("Array.from(document.querySelectorAll('" + s + "')).filter(function(b){return b.textContent==='" + text.replace(/'/g, "\\'") + "'})[0].click(); true");
  const setVal = (s, v) => ev("(function(){var e=document.querySelector('" + s + "');e.value=" + JSON.stringify(v) + ";e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  const submit = () => ev("document.querySelector('.sx-dlg').requestSubmit(); true");
  const cancelDlg = () => click('.sx-dacts .sx-btn:not(.sx-primary)');
  const rowBtn = (table, rowText, which) => ev("Array.from(document.querySelectorAll('" + table + " tbody tr')).filter(function(r){return r.textContent.indexOf(" + JSON.stringify(rowText) + ")>-1})[0].querySelectorAll('.sx-actcell .sx-btn')[" + which + "].click(); true");
  const isoRe = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  const onlyField = (w, f) => w.op === 'update' && /^seasonTemplates\/o1\/templates\/T1$/.test(w.path) && Object.keys(w.data).sort().join() === [f, 'updatedAt', 'updatedBy'].sort().join() && isoRe.test(w.data.updatedAt) && w.data.updatedBy === 'u1';
  const centre = async sel => JSON.parse(await ev("(function(){var e=document.querySelector('" + sel + "');e.scrollIntoView({block:'center',inline:'center'});var r=e.getBoundingClientRect();return JSON.stringify([r.left+r.width/2,r.top+r.height/2])})()"));
  const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  const drag = async (a, b) => {
    const p = await centre('#sx-grid [data-pw="' + a + '"]'); await mouse('mouseMoved', p[0], p[1]); await mouse('mousePressed', p[0], p[1]);
    const q = await centre('#sx-grid [data-pw="' + b + '"]'); const steps = 6;
    for (let i = 1; i <= steps; i++) await mouse('mouseMoved', p[0] + (q[0] - p[0]) * i / steps, q[1]);
    await mouse('mouseReleased', q[0], q[1]); await sleep(100);
  };
  const FIXPH = buildFixture().weekPhases;
  const phaseLane = () => ev("Array.from(document.querySelectorAll('.sx-phase')).map(function(c){return c.querySelector('b').textContent+'@'+c.style.gridColumn}).join('|')");

  // ===================== assistant: view only =====================
  role = 'assistantCoach'; await open('en');
  ok('assistant: sees the timeline, tables and camps panel', (await ev("document.querySelectorAll('a.sx-wk').length")) === 52 && (await ev("document.querySelectorAll('#sx-comps tbody tr').length")) === 3 && (await ev("document.querySelectorAll('#sx-camps tbody tr').length")) === 2);
  ok('assistant: no edit controls anywhere (phases, add, edit, delete, save blocks, actions column, same-time note)', (await ev("document.querySelectorAll('#sx-edit-phases,#sx-add-comp,#sx-add-camp,#sx-save-suggested,.sx-actcell,.sx-danger').length")) === 0 && !/Don't edit the same season/.test(await ev('document.body.textContent')));
  ok('assistant: the priority legend and the SOTC camp warning are visible (read-only information)', /A – primary performance target/.test(await txt('#sx-legend')) && /SOTC limit: max 3 camps of 1 week\./.test(await txt('#sx-campwarn')), await txt('#sx-campwarn'));
  ok('assistant: nothing was written', (await nWrites()) === 0);

  // ===================== head coach =====================
  role = 'coach'; await open('en');
  ok('coach: Edit phases, Add competition, Add camp buttons + the ADA note', await ev("!!document.getElementById('sx-edit-phases') && !!document.getElementById('sx-add-comp') && !!document.getElementById('sx-add-camp')") && /Don't edit the same season in ADA and the hub at the same time\. ADA shows hub changes after a refresh\./.test(await txt('#sx-header')), await txt('#sx-header'));
  ok('coach: SOTC warning shown for the fixture (Camp Two is 9 days)', /SOTC limit: max 3 camps of 1 week\./.test(await txt('#sx-campwarn')));

  // ---------- phases ----------
  await click('#sx-edit-phases'); await waitFor("document.querySelectorAll('#sx-grid .sx-pw').length===52");
  ok('Edit phases: 52 paintable week cells, palette of 7 phases, Save/Cancel, hint', (await ev("document.querySelectorAll('.sx-pal').length")) === 7 && /Pick a phase, then click or drag/.test(await txt('.sx-hint')) && await ev("!!document.getElementById('sx-save-phases') && !!document.getElementById('sx-cancel-phases')"));
  await click('.sx-pal[data-phase="phys"]');
  await drag(20, 24);
  const ph1 = await ev('JSON.stringify(editPhases)').then(JSON.parse);
  ok('drag across weeks 21..25 paints them Specific Prep (zero-based 20..24) and nothing else', ph1.slice(20, 25).every(x => x === 'phys') && ph1[19] === 'comp' && ph1[25] === 'none' && ph1.filter((x, i) => x !== FIXPH[i]).length === 5, ph1.slice(17, 27).join());
  ok('"5 weeks changed" counter; changed cells are marked', /5 weeks changed/.test(await txt('#sx-changed')) && (await ev("document.querySelectorAll('.sx-pw.chg').length")) === 5);
  ok('a drag leaves no write behind', (await nWrites()) === 0);
  await click('.sx-pal[data-phase="prep"]');
  const p30 = await centre('#sx-grid [data-pw="30"]'); await mouse('mousePressed', p30[0], p30[1]); await mouse('mouseReleased', p30[0], p30[1]);
  ok('a single click paints one week (week 31 -> General Prep); 6 changed', (await ev('editPhases[30]')) === 'prep' && /6 weeks changed/.test(await txt('#sx-changed')));
  await click('.sx-pal[data-phase="off"]'); await drag(36, 33);
  ok('right-to-left drag paints the same span (weeks 33..36)', (await ev("editPhases.slice(33,37).join()")) === 'off,off,off,off' && (await ev('editPhases[32]')) === 'none');
  await click('#sx-cancel-phases'); await waitFor("document.querySelectorAll('#sx-grid .sx-pw').length===0");
  ok('Cancel: nothing written, phases back to the saved ones, edit mode closed', (await nWrites()) === 0 && (await ev('model.phases.join()')) === FIXPH.join() && await ev("!!document.getElementById('sx-edit-phases')"));
  await click('#sx-edit-phases'); await click('.sx-pal[data-phase="phys"]'); await drag(20, 24);
  await click('#sx-save-phases'); await waitFor('window.__writes.length===1');
  let w = await writes();
  ok('Save phases: exactly one write, update() with ONLY weekPhases + updatedAt + updatedBy', w.length === 1 && onlyField(w[0], 'weekPhases'), JSON.stringify(Object.keys((w[0] || {}).data || {})));
  ok('weekPhases written = 52 known phases with weeks 20..24 = phys', w[0].data.weekPhases.length === 52 && w[0].data.weekPhases.slice(20, 25).every(x => x === 'phys') && w[0].data.weekPhases.every(x => ['none', 'off', 'prep', 'phys', 'precomp', 'comp', 'trans'].indexOf(x) > -1));
  await waitFor("document.querySelectorAll('#sx-grid .sx-pw').length===0");
  ok('after saving: edit mode closed, "Saved." shown, the phase lane shows the new runs', /Saved\./.test(await txt('#sx-msg')) && /Competitive@20 \/ span 2\|Specific Prep@22 \/ span 5/.test(await phaseLane()), await phaseLane());
  let T = await tpl();
  ok('the stored document: updatedAt moved to a new ISO string, weekEvents untouched', isoRe.test(T.updatedAt) && T.updatedAt !== '2026-01-01T00:00:00.000Z' && JSON.stringify(T.weekEvents) === JSON.stringify(buildFixture().weekEvents) && T.competitions.length === 3);

  // ---------- conflict ----------
  await ev("window.__tpls.T1.updatedAt='2030-05-05T00:00:00.000Z'; true");     // "ADA saved in the meantime"
  const before = await nWrites();
  await click('#sx-add-camp'); await setVal('#sx-f-title', 'Blocked Camp'); await setVal('#sx-f-start', '2027-01-04'); await setVal('#sx-f-end', '2027-01-05'); await setVal('#sx-f-type', 'national');
  await submit(); await sleep(500);
  ok('conflict: nothing written when updatedAt changed since load', (await nWrites()) === before);
  ok('conflict: message "changed elsewhere … Reload" with a Reload button; dialog closed', /This season was changed elsewhere \(e\.g\. ADA\)\. Reload to see the latest\./.test(await txt('#sx-msg')) && await ev("Array.from(document.querySelectorAll('#sx-msg button')).some(function(b){return b.textContent==='Reload'})") && (await ev("document.querySelectorAll('.sx-dlg').length")) === 0, await txt('#sx-msg'));
  await ev("window.__tpls.T1.camps = window.__tpls.T1.camps.slice(0,1); true");   // what ADA changed
  await clickText('#sx-msg button', 'Reload'); await waitFor("document.getElementById('sx-msg').style.display==='none'");
  ok('Reload: message cleared and the latest data is shown (1 camp now)', (await ev("document.querySelectorAll('#sx-camps tbody tr').length")) === 1);
  await click('#sx-add-camp'); await setVal('#sx-f-title', 'Camp Alpha'); await setVal('#sx-f-start', '2027-01-04'); await setVal('#sx-f-end', '2027-01-05'); await setVal('#sx-f-type', 'national'); await submit();
  await waitFor('window.__writes.length===' + (before + 1));
  w = await writes();
  ok('after Reload a save works again (loaded updatedAt refreshed); only camps written', w.length === before + 1 && onlyField(w[w.length - 1], 'camps'));

  // ---------- camps ----------
  const lastCamps = w[w.length - 1].data.camps;
  ok('Add camp: written camps = existing 1 + new one with id, title, dates, type national (new field)', lastCamps.length === 2 && lastCamps[0].id === 'k1' && lastCamps[1].title === 'Camp Alpha' && lastCamps[1].type === 'national' && /^camp_/.test(lastCamps[1].id), JSON.stringify(lastCamps[1]));
  await click('#sx-add-camp'); await submit(); await sleep(200);
  ok('camp form validation: empty title/dates/type -> messages, dialog stays, no write', /Title is required\./.test(await txt('.sx-derr')) && /Choose national or international\./.test(await txt('.sx-derr')) && (await ev("document.querySelectorAll('.sx-dlg').length")) === 1);
  await setVal('#sx-f-title', 'Long Camp'); await setVal('#sx-f-start', '2027-02-01'); await setVal('#sx-f-end', '2027-02-09');
  ok('camp warning is shown LIVE in the form when a camp is longer than 7 days (non-blocking)', /SOTC limit: max 3 camps of 1 week\./.test(await txt('.sx-warnline')));
  await setVal('#sx-f-end', '2027-01-01'); await setVal('#sx-f-type', 'international'); await submit(); await sleep(200);
  ok('camp end before start -> validation message, no write', /End date cannot be before the start date\./.test(await txt('.sx-derr')) && (await nWrites()) === before + 1);
  await setVal('#sx-f-end', '2027-02-09'); const nLong = await nWrites();
  await submit(); await waitFor('window.__writes.length===' + (nLong + 1));
  ok('a 9-day camp IS saved (warning does not block); only the camps field written', onlyField((await writes()).pop(), 'camps') && (await ev('model.camps.length')) === 3);
  ok('camps panel warning still shown for the 9-day camp; the Days cell is flagged', /SOTC limit/.test(await txt('#sx-campwarn')) && (await ev("document.querySelectorAll('#sx-camps .sx-over').length")) === 1);
  await ev('window.__ans=true; true');
  await rowBtn('#sx-camps', 'Long Camp', 1); await waitFor('window.__writes.length===' + (nLong + 2));
  ok('Delete camp: confirm asked with the title; only camps written; warning disappears (2 short camps)', /Delete the camp "Long Camp"\?/.test(await ev('window.__confirms[window.__confirms.length-1]')) && onlyField((await writes()).pop(), 'camps') && (await ev("document.getElementById('sx-campwarn').style.display")) === 'none');
  for (const [i, d] of ['2027-03-01', '2027-04-05'].entries()) {
    await click('#sx-add-camp'); await setVal('#sx-f-title', 'Extra ' + i); await setVal('#sx-f-start', d); await setVal('#sx-f-end', d); await setVal('#sx-f-type', 'national');
    const nn = await nWrites(); await submit(); await waitFor('window.__writes.length===' + (nn + 1));
  }
  ok('a 4th camp -> warning shown (4 camps), still saved', (await ev('model.camps.length')) === 4 && /SOTC limit/.test(await txt('#sx-campwarn')));
  await rowBtn('#sx-camps', 'Extra 1', 0);
  ok('Edit camp: form pre-filled (title, type)', (await ev("document.getElementById('sx-f-title').value")) === 'Extra 1' && (await ev("document.getElementById('sx-f-type').value")) === 'national');
  const nCancel = await nWrites(); await cancelDlg();
  ok('Cancel in the dialog closes it without writing', (await ev("document.querySelectorAll('.sx-dlg').length")) === 0 && (await nWrites()) === nCancel);
  await rowBtn('#sx-camps', 'Camp One', 0);
  const nOld = await nWrites(); await setVal('#sx-f-loc', 'A2'); await submit(); await waitFor('window.__writes.length===' + (nOld + 1));
  const campsNow = (await writes()).pop().data.camps; const k1 = campsNow.filter(c => c.id === 'k1')[0];
  ok('editing a legacy camp without a type keeps it type-less (nothing fabricated); only that camp changes', k1.location === 'A2' && !('type' in k1) && campsNow.length === 4);

  // ---------- competitions ----------
  const nc0 = await nWrites();
  await click('#sx-add-comp'); await submit(); await sleep(200);
  ok('competition form validation: title + start date + priority required', /Title is required\./.test(await txt('.sx-derr')) && /Start date is required\./.test(await txt('.sx-derr')) && /Choose a priority/.test(await txt('.sx-derr')));
  ok('form: NO importance field; a required priority A/B/C with the legend; rank lists + Other', (await ev("document.querySelectorAll('#sx-f-imp').length")) === 0 && !/importance/i.test(await txt('.sx-dlg')) && (await ev("Array.from(document.querySelectorAll('#sx-f-prio option')).map(function(o){return o.value}).join()")) === ',A,B,C' && /A – primary performance target/.test(await txt('.sx-dlg .sx-legend')) && /B – preparation \/ assessment/.test(await txt('.sx-dlg .sx-legend')) && /C – development exposure/.test(await txt('.sx-dlg .sx-legend')) && (await ev("document.querySelectorAll('#sx-f-target option').length")) === 11 && /Other…/.test(await txt('#sx-f-target')));
  await setVal('#sx-f-title', 'No Prio'); await setVal('#sx-f-start', '2027-05-10'); await submit(); await sleep(200);
  ok('priority is required: saving without one shows "Choose a priority: A, B or C." and writes nothing', /Choose a priority: A, B or C\./.test(await txt('.sx-derr')) && (await nWrites()) === nc0);
  await setVal('#sx-f-title', 'New Cup'); await setVal('#sx-f-loc', 'Jeddah'); await setVal('#sx-f-start', '2027-05-10'); await setVal('#sx-f-end', '2027-05-12');
  await setVal('#sx-f-prio', 'B'); await setVal('#sx-f-target', 'Top 8'); await setVal('#sx-f-result', '__other');
  ok('choosing Other shows a free-text box', await ev("getComputedStyle(document.querySelector('#sx-f-result').parentNode.querySelector('input')).display!=='none'"));
  await setVal('#sx-f-result ~ input', 'Bronze medal'); await setVal('#sx-f-notes', 'bring blades');
  const nc = await nWrites(); await submit(); await waitFor('window.__writes.length===' + (nc + 1));
  w = await writes(); const wc = w[w.length - 1];
  const created = wc.data.competitions.filter(c => c.title === 'New Cup')[0];
  ok('Add competition: only competitions + updatedAt + updatedBy written', onlyField(wc, 'competitions'));
  ok('new competition: priority B AND importance 3 (mapped for ADA), target Top 8, result = the free text, notes, dates', created && created.priority === 'B' && created.importance === 3 && created.target === 'Top 8' && created.result === 'Bronze medal' && created.notes === 'bring blades' && created.location === 'Jeddah' && created.startDate === '2027-05-10' && created.endDate === '2027-05-12' && /^comp_/.test(created.id), JSON.stringify(created));
  const c1w = wc.data.competitions.filter(c => c.id === 'c1')[0];
  ok('the existing competitions are written back unchanged (unknown field "mystery" preserved)', wc.data.competitions.length === 4 && c1w.mystery === 'keep-me' && c1w.priority === 'A' && c1w.importance === 5 && c1w.result === 'Top 4');
  const c2w = wc.data.competitions.filter(c => c.id === 'c2')[0], c3w = wc.data.competitions.filter(c => c.id === 'c3')[0];
  ok('ADA-created competitions (no priority) are written back UNCHANGED: no priority is invented until a coach saves them', !('priority' in c2w) && c2w.importance === 3 && !('priority' in c3w) && c3w.importance === 5);
  ok('table shows the new row with its rank labels', /New Cup/.test(await txt('#sx-comps')) && /T8 – Top 8/.test(await txt('#sx-comps')));
  ok('table: ADA-created rows show the derived badge + "(from importance)" (Riyadh Cup 3 -> B, Legacy Meet 5 -> A); explicit rows do not', await ev("(function(){var r=function(t){return Array.from(document.querySelectorAll('#sx-comps tbody tr')).filter(function(x){return x.textContent.indexOf(t)>-1})[0]};var b=function(t){return r(t).querySelector('.sx-pri').textContent+(r(t).querySelector('.sx-fromimp')?'*':'')};return b('Riyadh Cup')==='B*' && b('Legacy Meet')==='A*' && b('Gulf Open')==='A' && b('New Cup')==='B'})()"));
  await rowBtn('#sx-comps', 'Gulf Open', 0);
  ok('Edit competition: pre-filled; Top 8 / Top 4 / A pre-selected', (await ev("document.getElementById('sx-f-title').value")) === 'Gulf Open' && (await ev("document.getElementById('sx-f-target').value")) === 'Top 8' && (await ev("document.getElementById('sx-f-result').value")) === 'Top 4' && (await ev("document.getElementById('sx-f-prio').value")) === 'A');
  await setVal('#sx-f-prio', 'C'); const ne = await nWrites(); await submit(); await waitFor('window.__writes.length===' + (ne + 1));
  const e1 = (await writes()).pop(); const c1e = e1.data.competitions.filter(c => c.id === 'c1')[0];
  ok('edit: priority C saved with importance 1 (ADA mapping); mystery kept; target/result untouched; only competitions written', onlyField(e1, 'competitions') && c1e.priority === 'C' && c1e.importance === 1 && c1e.mystery === 'keep-me' && c1e.target === 'Top 8' && c1e.result === 'Top 4' && c1e.notes === 'n');
  await rowBtn('#sx-comps', 'Riyadh Cup', 0);
  ok('editing an ADA-created competition opens with the DERIVED priority (importance 3 -> B) and the tag; nothing written yet', (await ev("document.getElementById('sx-f-prio').value")) === 'B' && /\(from importance\)/.test(await txt('.sx-dlg')) && (await nWrites()) === ne + 1);
  ok('legacy target/result values outside the list open as Other + their text (not lost)', (await ev("document.getElementById('sx-f-target').value")) === '__other' && (await ev("document.querySelector('#sx-f-target').parentNode.querySelector('input').value")) === 'Gold dream' && (await ev("document.querySelector('#sx-f-result').parentNode.querySelector('input').value")) === 'Silver');
  await submit(); await waitFor('window.__writes.length===' + (ne + 2));
  const c2s = (await writes()).pop().data.competitions.filter(c => c.id === 'c2')[0];
  ok('saving it in the hub now writes priority B and importance 3 (and keeps its legacy target/result text)', c2s.priority === 'B' && c2s.importance === 3 && c2s.target === 'Gold dream' && c2s.result === 'Silver');
  await rowBtn('#sx-comps', 'Legacy Meet', 0); await setVal('#sx-f-prio', 'C'); await submit(); await waitFor('window.__writes.length===' + (ne + 3));
  ok('priority C -> importance 1 on a competition that had importance 5', (await writes()).pop().data.competitions.filter(c => c.id === 'c3')[0].importance === 1);
  await ev('window.__ans=false; true');
  const nd = await nWrites();
  await rowBtn('#sx-comps', 'New Cup', 1); await sleep(300);
  ok('Delete competition: declined confirm -> nothing written', (await nWrites()) === nd && /Delete the competition "New Cup"\?/.test(await ev('window.__confirms[window.__confirms.length-1]')));
  await ev('window.__ans=true; true'); await rowBtn('#sx-comps', 'New Cup', 1); await waitFor('window.__writes.length===' + (nd + 1));
  const dw = (await writes()).pop();
  ok('Delete competition: only competitions written, New Cup gone, the others intact', onlyField(dw, 'competitions') && dw.data.competitions.length === 3 && !dw.data.competitions.some(c => c.title === 'New Cup'));

  // ---------- mesocycles ----------
  ok('suggested blocks are shown with a "Save suggested blocks" button (head coach only)', await ev("!!document.getElementById('sx-save-suggested')") && /Suggested — not saved/.test(await txt('.sx-lbl')));
  const nm = await nWrites(); await click('#sx-save-suggested'); await waitFor('window.__writes.length===' + (nm + 1));
  let mw = (await writes()).pop(); const blocks = mw.data.mesocycles;
  ok('Save suggested blocks: only mesocycles + updatedAt + updatedBy written', onlyField(mw, 'mesocycles'));
  ok('stored blocks have {id, code, phase, startWeek, endWeek, objective, notes}, unique ids, match the phases', blocks.length > 0 && blocks.every(b => ['id', 'code', 'phase', 'startWeek', 'endWeek', 'objective', 'notes'].every(k => k in b)) && new Set(blocks.map(b => b.id)).size === blocks.length && (await ev('mesoMatches(model.saved, model.phases)')), blocks.map(b => b.code + ':' + b.startWeek + '-' + b.endWeek).join());
  ok('lane now says "Saved blocks", every block row has actions', /Saved blocks/.test(await txt('.sx-lbl')) && (await ev("document.querySelectorAll('#sx-mesotable .sx-actcell').length")) === blocks.length);
  await ev("document.querySelector('#sx-mesotable tbody tr .sx-actcell .sx-btn').click(); true");
  await setVal('#sx-f-obj', 'Aerobic base'); await setVal('#sx-f-notes', 'two tests'); const no = await nWrites(); await submit(); await waitFor('window.__writes.length===' + (no + 1));
  mw = (await writes()).pop();
  ok('edit objective/notes: only mesocycles written; only that block changed (structure identical)', onlyField(mw, 'mesocycles') && mw.data.mesocycles[0].objective === 'Aerobic base' && mw.data.mesocycles[0].notes === 'two tests' && mw.data.mesocycles.slice(1).every((b, i) => b.objective === '' && b.id === blocks[i + 1].id) && mw.data.mesocycles.every((b, i) => b.startWeek === blocks[i].startWeek && b.endWeek === blocks[i].endWeek));
  ok('objective and notes shown in the table', /Aerobic base/.test(await txt('#sx-mesotable tbody tr:first-child')) && /two tests/.test(await txt('#sx-mesotable tbody tr:first-child')));
  const rowIdx = await ev("(function(){var cur=model.saved.slice().sort(function(a,b){return a.startWeek-b.startWeek});for(var i=0;i<cur.length;i++)if(cur[i].endWeek>cur[i].startWeek)return i;return -1})()");
  const nBefore = blocks.length;
  await ev("document.querySelectorAll('#sx-mesotable tbody tr')[" + rowIdx + "].querySelectorAll('.sx-actcell .sx-btn')[1].click(); true");
  const bFirst = await ev("(function(){var cur=model.saved.slice().sort(function(a,b){return a.startWeek-b.startWeek});return JSON.stringify(cur[" + rowIdx + "])})()").then(JSON.parse);
  await setVal('#sx-f-splitat', String(bFirst.startWeek + 1)); await submit(); await sleep(250);
  ok('split at the block\'s own first week refused with a message; no write', /Choose a week inside the block, after its first week\./.test(await txt('.sx-derr')) && (await nWrites()) === no + 1);
  await setVal('#sx-f-splitat', String(bFirst.startWeek + 2)); const ns = await nWrites(); await submit(); await waitFor('window.__writes.length===' + (ns + 1));
  mw = (await writes()).pop();
  ok('split: only mesocycles written; one more block; blocks stay valid (no overlap, no gap, same phase); codes renumbered', onlyField(mw, 'mesocycles') && mw.data.mesocycles.length === nBefore + 1 && (await ev('mesoMatches(model.saved, model.phases)')), mw.data.mesocycles.map(b => b.code).join());
  ok('split: the first half keeps the objective, the new half is blank', (() => { const sorted = mw.data.mesocycles.slice().sort((a, b) => a.startWeek - b.startWeek); return sorted[rowIdx].startWeek === bFirst.startWeek && sorted[rowIdx].endWeek === bFirst.startWeek && sorted[rowIdx + 1].startWeek === bFirst.startWeek + 1 && sorted[rowIdx + 1].objective === ''; })());
  const lastBtn = await ev("document.querySelectorAll('#sx-mesotable tbody tr')[" + rowIdx + "].querySelectorAll('.sx-actcell .sx-btn').length - 1");
  await ev("document.querySelectorAll('#sx-mesotable tbody tr')[" + rowIdx + "].querySelectorAll('.sx-actcell .sx-btn')[" + lastBtn + "].click(); true");
  await waitFor('window.__writes.length===' + (ns + 2)); mw = (await writes()).pop();
  ok('merge with next: only mesocycles written; back to the original count, still valid', onlyField(mw, 'mesocycles') && mw.data.mesocycles.length === nBefore && (await ev('mesoMatches(model.saved, model.phases)')));
  ok('the last block of the season has no "Merge with next"', await ev("(function(){var rows=document.querySelectorAll('#sx-mesotable tbody tr');return rows[rows.length-1].querySelectorAll('.sx-actcell .sx-btn').length<=2})()"));
  await click('#sx-edit-phases'); await click('.sx-pal[data-phase="trans"]'); await drag(26, 28); await click('#sx-save-phases'); await waitFor('window.__writes.length===' + (ns + 3));
  ok('phases changed after blocks were saved -> "Blocks don\'t match phases" badge, no Edit/Split/Merge on the blocks', /Blocks don't match phases/.test(await txt('.sx-lbl')) && (await ev("document.querySelectorAll('#sx-mesotable .sx-actcell').length")) === 0);
  await clickText('.sx-lbl button', 'Re-suggest'); await ev('window.__ans=false; true');
  const nr = await nWrites(); await click('#sx-save-suggested'); await sleep(300);
  ok('Save suggested over saved blocks asks first (objectives/notes would be lost); declined -> no write', /Replace the saved blocks/.test(await ev('window.__confirms[window.__confirms.length-1]')) && (await nWrites()) === nr);
  await ev('window.__ans=true; true'); await click('#sx-save-suggested'); await waitFor('window.__writes.length===' + (nr + 1));
  ok('confirmed -> blocks replaced, match the phases again, only mesocycles written', onlyField((await writes()).pop(), 'mesocycles') && (await ev('mesoMatches(model.saved, model.phases)')));
  await ev('window.__failNext=true; true'); const nf = await nWrites(); await click('#sx-add-comp'); await setVal('#sx-f-title', 'Will fail'); await setVal('#sx-f-start', '2027-06-01'); await setVal('#sx-f-prio', 'A');
  await submit(); await waitFor('window.__writes.length===' + (nf + 1)); await sleep(300);
  ok('a failed write shows "Could not save: …" (banner + dialog stays open), local data unchanged', /Could not save: network down/.test(await txt('#sx-msg')) && /Could not save: network down/.test(await txt('.sx-derr')) && !(await ev("model.compsRaw.some(function(c){return c.title==='Will fail'})")));
  await cancelDlg();

  // ---------- global guarantees over every write of the session ----------
  const all = await writes();
  const own = x => Object.keys(x.data).filter(k => k !== 'updatedAt' && k !== 'updatedBy');
  ok('EVERY write was a template update() of exactly one allowed field; never set(), never weekEvents', all.length > 15 && all.every(x => x.op === 'update' && /templates\/T1$/.test(x.path) && own(x).length === 1 && ['weekPhases', 'competitions', 'camps', 'mesocycles'].indexOf(own(x)[0]) > -1) && !JSON.stringify(all).includes('weekEvents'), all.length + ' writes');
  T = await tpl();
  ok('the stored weekEvents never changed', JSON.stringify(T.weekEvents) === JSON.stringify(buildFixture().weekEvents));

  // ===================== Arabic: words only, same layout =====================
  const editBoxes = ['.hub-header', '.hub-subnav', '#sx-tools', '.sx-scroll', '#sx-grid', '#sx-grid .sx-pw', '#sx-mesotable', '#sx-comps', '#sx-camps'];
  for (const lang of ['en', 'ar']) {
    await open(lang);
    ok(lang + ': dir stays ltr; edit buttons translated', await ev("document.documentElement.dir==='ltr'") && (await txt('#sx-edit-phases')) === (lang === 'ar' ? 'تعديل المراحل' : 'Edit phases') && (await txt('#sx-add-comp')) === (lang === 'ar' ? 'إضافة منافسة' : 'Add competition'));
    ok(lang + ': ADA note + SOTC warning translated', lang === 'ar' ? /لا تعدّل الموسم نفسه/.test(await txt('#sx-header')) && /حد SOTC/.test(await txt('#sx-campwarn')) : /Don't edit the same season/.test(await txt('#sx-header')) && /SOTC limit/.test(await txt('#sx-campwarn')));
    await click('#sx-edit-phases'); await waitFor("document.querySelectorAll('#sx-grid .sx-pw').length===52");
    ok(lang + ': palette in the language, 7 phases', (await ev("document.querySelectorAll('.sx-pal').length")) === 7 && (lang === 'ar' ? /الإعداد العام/.test(await txt('.sx-pals')) : /General Prep/.test(await txt('.sx-pals'))));
    await PAR.grab('season-edit', lang, editBoxes);
    await click('#sx-cancel-phases'); await click('#sx-add-comp');
    ok(lang + ': competition dialog fully translated (labels, importance names, rank labels, legend)', lang === 'ar' ? /العنوان/.test(await txt('.sx-dlg')) && /أفضل 8/.test(await txt('#sx-f-target')) && /الهدف الرئيسي للأداء/.test(await txt('.sx-dlg .sx-legend')) : /Title/.test(await txt('.sx-dlg')) && !/importance/i.test(await txt('.sx-dlg')));
    await PAR.grab('season-edit-dialog', lang, ['.sx-modal', '.sx-dlg', '.sx-dlg .sx-f', '.sx-dlg .sx-in', '.sx-dacts']);
    await cancelDlg();
    await ev("window.__tpls.T1.updatedAt='x'; true");
    await click('#sx-add-camp'); await setVal('#sx-f-title', 'x'); await setVal('#sx-f-start', '2027-01-04'); await setVal('#sx-f-end', '2027-01-05'); await setVal('#sx-f-type', 'national'); await submit(); await sleep(400);
    ok(lang + ': the conflict message is in the language', lang === 'ar' ? /تم تغيير هذا الموسم في مكان آخر/.test(await txt('#sx-msg')) : /changed elsewhere/.test(await txt('#sx-msg')));
  }
  role = 'assistantCoach'; await open('ar');
  ok('assistant (ar): still no edit controls', (await ev("document.querySelectorAll('#sx-edit-phases,#sx-add-comp,#sx-add-camp,.sx-actcell').length")) === 0);
  role = 'coach'; await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: true });
  await open('ar'); await click('#sx-add-comp');
  ok('390px: no horizontal page scroll with the dialog open; dialog fits the screen; inputs >= 44px', await ev("document.documentElement.scrollWidth <= window.innerWidth + 1 && document.querySelector('.sx-dlg').getBoundingClientRect().width <= window.innerWidth && Array.from(document.querySelectorAll('.sx-dlg .sx-in')).every(function(i){return i.getBoundingClientRect().height>=44 || i.offsetParent===null})"));
  await cancelDlg(); await click('#sx-edit-phases');
  ok('390px: phase cells are touch targets (>= 44px high) with touch-action:none', await ev("Array.from(document.querySelectorAll('.sx-pw')).every(function(c){return c.getBoundingClientRect().height>=44 && getComputedStyle(c).touchAction==='none'})"));
  await send('Emulation.clearDeviceMetricsOverride');

  PAR.compare({ 'season-edit': ['#sx-tools', '.sx-scroll', '#sx-grid', '#sx-grid .sx-pw', '#sx-mesotable', '#sx-comps', '#sx-camps'], 'season-edit-dialog': ['.sx-dlg', '.sx-dlg .sx-f', '.sx-dlg .sx-in', '.sx-dacts'] });
  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
