// Real Chrome (CDP): Home (fencing-hub/index.html) in EN and AR. Gate stubbed via Fetch interception.
// Run with the repo served on :5500 (npx serve . -l 5500 -c <config with cleanUrls ["/fencing-hub/**"]>); add "/fencing-hub" and "/fencing-hub/" to that list so serve returns Home instead of a directory listing.
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const H = require('./chrome-helper'); const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = +process.env.CDP_PORT || 9446; const BASE = process.env.HUB_BASE || 'http://localhost:5500';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (n, c, x) => { results.push(c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (x === undefined ? '' : '  ' + String(x).slice(0, 170))); };
const GATE = role => `(function(){ window.ADA_USER = { uid:'u1', role:'${role}', orgId:'o1', name:'Marko Head', email:'marko@example.com' };
  setTimeout(function(){ window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER })); }, 60); })();`;

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT, '--user-data-dir=' + H.profileDir('cdph-'), '--window-size=1100,1000', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 160; i++) { try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (t.some(x => x.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {}; let role = 'coach'; const errors = [];
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data);
    if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
    if (m.method === 'Fetch.requestPaused') { const u = m.params.request.url;
      if (/auth-gate\.js/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(GATE(role)).toString('base64') });
      else if (/\/sw\.js|pwa-register/.test(u)) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 404, body: '' });
      else send('Fetch.continueRequest', { requestId: m.params.requestId }); }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval error'); return r.result.result.value; };
  const settle = H.makeSettle(ev);   // waits for "nothing pending" (timers, fetches, DOM mutations) instead of a fixed sleep
  const waitFor = async (e, ms) => { const tt = Date.now(); while (Date.now() - tt < (ms || 15000)) { try { if (await ev(e)) return true; } catch (x) {} await sleep(200); } return false; };
  await send('Page.enable'); await H.setupDownloads(send); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*auth-gate.js*' }, { urlPattern: '*sw.js*' }, { urlPattern: '*pwa-register*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{delete Navigator.prototype.serviceWorker}catch(e){}" });
  const PAR = require('./parity')(ev, ok);
  const open = async lang => { await send('Page.navigate', { url: BASE + '/__blank' }); await settle(150);
    await ev("localStorage.setItem('hub.lang','" + lang + "'); true"); await send('Page.navigate', { url: BASE + '/fencing-hub/' }); await settle(250);
    await waitFor("document.getElementById('hub-user').style.visibility==='visible'"); };
  const txt = s => ev("Array.from(document.querySelectorAll('" + s + "')).map(function(e){return e.textContent}).join('|')");
  const E = {
    en: { title: 'Team Saudi Fencing', sec: 'Modules|Training apps', cards: 'Athlete Profiles|Periodization|Fencing Performance Analysis|Attendance|Physiotherapy|Strength & Conditioning|Fencing Pool|DE Brackets|Team Relay',
          tags: 'Open|Open|Open|Open|Coming soon|Coming soon', sub: 'Epee Team · Head Coach view', doc: 'Team Saudi Fencing – Epee Team' },
    ar: { title: 'فريق السعودية للمبارزة', sec: 'الوحدات|تطبيقات التدريب', cards: 'ملفات اللاعبين|التخطيط الدوري|تحليل أداء المبارزة|الحضور|العلاج الطبيعي|القوة والتكييف|Fencing Pool|DE Brackets|Team Relay',
          tags: 'فتح|فتح|فتح|فتح|قريبًا|قريبًا', sub: 'فريق الإيبيه · عرض المدرب الرئيسي', doc: 'فريق السعودية للمبارزة – فريق الإيبيه' } };
  for (const lang of ['en', 'ar']) {
    await open(lang); const x = E[lang];
    ok(lang + ' home: <html> lang set, dir stays ltr', await ev("document.documentElement.lang==='" + lang + "' && document.documentElement.dir==='ltr'"));
    ok(lang + ' home: title, tab title, subtitle by role', (await txt('.hub-title')) === x.title && (await ev('document.title')) === x.doc && (await txt('#hub-subtitle')) === x.sub, await txt('#hub-subtitle'));
    ok(lang + ' home: section headings', (await txt('.hub-section-title')) === x.sec, await txt('.hub-section-title'));
    ok(lang + ' home: card titles', (await txt('.hub-card-title')) === x.cards, await txt('.hub-card-title'));
    ok(lang + ' home: module tags (Open / Coming soon)', (await txt('#hub-modules .hub-card-tag')) === x.tags, await txt('.hub-card-tag'));
    ok(lang + ' home: no Competition Apps section, no placeholder cards (only the 2 modules without a page say Coming soon)', await ev("!document.getElementById('hub-comp-apps') && document.querySelectorAll('.hub-section').length===2 && document.querySelectorAll('.hub-card.soon, .hub-card-tag.soon').length===2 && document.querySelectorAll('#hub-training-apps .hub-card-tag.soon').length===0"));
    ok(lang + ' home: every card has a description, none left English in AR', lang === 'en' ? true : !/[A-Za-z]{4}/.test(await txt('.hub-card-desc')), await txt('.hub-card-desc'));
    ok(lang + ' home: toggle present, >= 44px, at the right edge of the bar, preceded by the profile button (name + chevron; the separate Sign out button is gone)', await ev("(function(){var b=Array.from(document.querySelectorAll('.hub-lang-btn')), h=document.querySelector('.hub-header-inner').getBoundingClientRect(), t=document.querySelector('.hub-lang').getBoundingClientRect(), pb=document.getElementById('hub-user-btn'), pr=pb?pb.getBoundingClientRect():null; return b.length===2 && !!pb && !document.getElementById('hub-signout') && pr.right<=t.left+1 && t.right>=h.right-24 && pr.height>=44 && getComputedStyle(document.getElementById('hub-user-name')).display!=='none' && !!pb.querySelector('.hub-user-chev svg') && b.every(function(e){var r=e.getBoundingClientRect();return r.height>=44&&r.width>=44})})()"));
    await ev("document.getElementById('hub-user-btn').click(); true"); await settle(150);
    ok(lang + ' home: the profile menu opens with name, email, role, language, Open ADA Sports (same link as the Home button), Change password, Sign out', await ev("(function(){var m=document.getElementById('hub-user-menu');var a=document.getElementById('hub-menu-ada');return !m.hidden&&m.querySelector('.hub-menu-name').textContent==='" + 'Marko Head' + "'&&!!m.querySelector('.hub-menu-email')&&!!m.querySelector('.hub-menu-role')&&m.querySelectorAll('.hub-menu-lang-btn').length===2&&!!a&&a.getAttribute('href')===document.getElementById('hub-ada-btn').getAttribute('href')&&!!document.getElementById('hub-menu-pw')&&!!document.getElementById('hub-menu-signout')})()"), await txt('#hub-user-menu'));
    await ev("document.getElementById('hub-user-btn').click(); true");
    ok(lang + ' home: Arabic font only in AR', lang === 'ar' ? /IBM Plex Sans Arabic/.test(await ev('getComputedStyle(document.body).fontFamily')) : !/IBM Plex/.test(await ev('getComputedStyle(document.querySelector(".hub-title")).fontFamily')));
    await PAR.grab('home', lang, ['.hub-header', '.hub-header-inner', '.hub-lang', '.hub-main', '.hub-section', '#hub-modules', '#hub-modules .hub-card', '.hub-icon-tile']);
    // switch without reload
    await ev("window.__m = 5; document.querySelector('.hub-lang-btn[data-lang=\"" + (lang === 'ar' ? 'en' : 'ar') + "\"]').click(); true"); await settle(150);
    const o = E[lang === 'ar' ? 'en' : 'ar'];
    ok(lang + ' home: switch re-translates cards, headings, subtitle, tab title without reload', (await ev('window.__m')) === 5 && (await txt('.hub-card-title')) === o.cards && (await txt('.hub-section-title')) === o.sec && (await txt('#hub-subtitle')) === o.sub && (await ev('document.title')) === o.doc);
  }
  role = 'assistantCoach'; await open('ar');
  ok('assistant (ar): subtitle by role', (await txt('#hub-subtitle')) === 'فريق الإيبيه · عرض المدرب المساعد', await txt('#hub-subtitle'));
  await open('en');
  ok('assistant (en): subtitle by role', (await txt('#hub-subtitle')) === 'Epee Team · Assistant Coach view');
  role = 'coach'; await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: true });
  await open('ar'); ok('390px (ar): no horizontal page scroll', await ev('document.documentElement.scrollWidth <= window.innerWidth + 1'));
  ok('390px (ar): the profile button is the avatar only (name and chevron hidden), >= 44px, with an Arabic aria-label; the menu opens inside the screen with Arabic items', await (async () => { const o = await ev("(function(){var b=document.getElementById('hub-user-btn'),r=b.getBoundingClientRect();return getComputedStyle(document.getElementById('hub-user-name')).display==='none'&&r.width>=43.5&&r.height>=43.5&&b.getAttribute('aria-label')==='قائمة الحساب: Marko Head'})()"); await ev("document.getElementById('hub-user-btn').click(); true"); await settle(150); const m = await ev("(function(){var m=document.getElementById('hub-user-menu'),r=m.getBoundingClientRect();return !m.hidden&&r.left>=0&&r.right<=document.documentElement.clientWidth&&document.getElementById('hub-menu-pw').textContent.trim()==='تغيير كلمة المرور'&&document.getElementById('hub-menu-signout').textContent.trim()==='تسجيل الخروج'&&document.getElementById('hub-menu-ada').textContent.trim()==='فتح ADA Sports'&&m.querySelector('.hub-menu-role').textContent==='المدرب الرئيسي'})()"); await ev("document.getElementById('hub-user-btn').click(); true"); return o && m; })());
  ok('390px (ar): the module cards are stacked in the new order (Performance Analysis third, Strength & Conditioning last), top to bottom', await ev("(function(){var c=Array.from(document.querySelectorAll('#hub-modules .hub-card'));var t=c.map(function(a){return a.getBoundingClientRect().top});return c.length===6&&t.every(function(v,i){return i===0||v>t[i-1]})&&c[2].getAttribute('href')==='/fencing-hub/performance/'&&c[5].getAttribute('aria-disabled')==='true'&&c[5].querySelector('.hub-card-title').textContent==='القوة والتكييف'})()"));
  // cards link/disabled state unchanged by language
  await send('Emulation.clearDeviceMetricsOverride'); await open('ar');
  ok('card links unchanged in AR (ready cards link, others disabled)', (await ev("Array.from(document.querySelectorAll('#hub-modules .hub-card')).map(function(a){return a.getAttribute('aria-disabled')==='true'?'x':a.getAttribute('href')}).join()")) === '/fencing-hub/athlete-profiles/,/fencing-hub/periodization/,/fencing-hub/performance/,/fencing-hub/attendance/,x,x');
  // ---- "Open ADA Sports": head coach + assistant only; desktop page on desktop, mobile page on phones (width <= 768, ADA's own device check)
  const setW = w => send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 600 });
  const adaVisible = () => ev("(function(){var h=document.getElementById('hub-ada'),b=document.getElementById('hub-ada-btn');var r=b.getBoundingClientRect();return !h.hidden&&h.offsetParent!==null&&r.width>0&&r.height>=44})()");
  const adaHref = () => ev("document.getElementById('hub-ada-btn').getAttribute('href')");
  const adaClick = () => ev("(function(){window.__nav=null;var b=document.getElementById('hub-ada-btn');b.addEventListener('click',function(e){window.__nav=b.getAttribute('href');e.preventDefault()},{once:true});b.click();return window.__nav})()");
  const DESK = '/fencing/coach-desktop.html', MOB = '/fencing/coach-mobile.html';
  for (const r of ['coach', 'assistantCoach']) {
    role = r;
    await setW(1400); await open('en');
    ok('ada button (' + r + '): visible, labelled "Open ADA Sports", above the modules', await adaVisible() && (await txt('#hub-ada-btn')) === 'Open ADA Sports' && await ev("document.getElementById('hub-ada').getBoundingClientRect().bottom<=document.querySelector('.hub-section').getBoundingClientRect().top+1"));
    ok('ada button (' + r + ', 1400px): opens the DESKTOP coach app', (await adaHref()) === DESK && (await adaClick()) === DESK, await adaHref());
    await setW(390); await settle(150);
    ok('ada button (' + r + ', 390px): the same button now opens the MOBILE coach app (resize, no reload), still >= 44px high', await adaVisible() && (await adaHref()) === MOB && (await adaClick()) === MOB, await adaHref());
    await setW(768); await settle(150); const h768 = await adaHref();
    await setW(769); await settle(150); const h769 = await adaHref();
    ok('ada button (' + r + '): 768px = mobile, 769px = desktop (the check ADA uses: width <= 768)', h768 === MOB && h769 === DESK, h768 + ' ' + h769);
    ok('ada button (' + r + ', 390px): no horizontal page scroll', await (async () => { await setW(390); await settle(150); return ev('document.documentElement.scrollWidth <= window.innerWidth + 1'); })());
    await open('ar');
    ok('ada button (' + r + ', ar): Arabic label, same place (ltr page), same device rule', (await txt('#hub-ada-btn')) === 'فتح ADA Sports' && await adaVisible() && (await adaHref()) === MOB);
    await setW(1400); await settle(150);
    ok('ada button (' + r + ', ar, 1400px): desktop page', (await adaHref()) === DESK);
  }
  role = 'hpd'; await setW(1400); await open('en');
  ok('ada button (hpd): hidden - not in the layout, no link anyone can tab to', !(await adaVisible()) && (await ev("document.getElementById('hub-ada').hidden===true&&getComputedStyle(document.getElementById('hub-ada')).display==='none'")));
  await setW(390); await open('en');
  ok('ada button (hpd, 390px): still hidden', !(await adaVisible()));
  // ---- Training apps: 3 live external apps, visible to coach / assistant / HPD, new-tab links
  const APPS = [['Fencing Pool', 'https://fencingpool.netlify.app/'], ['DE Brackets', 'https://debrackets.netlify.app/'], ['Team Relay', 'https://fencing-team-sheet.netlify.app/']];
  const TD = { en: ['Training apps', 'Run a digital pool: bouts, scores and rankings.|Direct elimination tableau from pool rankings.|Team match sheet and relay scoring.', 'Open'],
               ar: ['تطبيقات التدريب', 'أدِر مجموعة رقمية: النزالات والنتائج والترتيب.|جدول الإقصاء المباشر من ترتيب المجموعات.|ورقة مباراة الفريق وتسجيل نقاط التتابع.', 'فتح'] };
  const cardsInfo = async () => JSON.parse(await ev(`JSON.stringify(Array.from(document.querySelectorAll('#hub-training-apps a.hub-card')).map(function(a){var r=a.getBoundingClientRect();return {t:a.querySelector('.hub-card-title').textContent,href:a.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel'),tag:a.querySelector('.hub-card-tag').textContent,ext:!!a.querySelector('.hub-ext-mark'),icon:!!a.querySelector('.hub-icon-tile svg'),vis:r.width>0&&r.height>=44,top:Math.round(r.top),tab:a.tabIndex>=0}}))`));
  const secInfo = async () => JSON.parse(await ev(`(function(){var s=document.getElementById('hub-training-section'),m=document.getElementById('hub-modules').closest('section'),h=s.querySelector('h2');return JSON.stringify({vis:s.offsetParent!==null,h:h.textContent,below:s.getBoundingClientRect().top>=m.getBoundingClientRect().bottom-1,n:s.querySelectorAll('a.hub-card').length,emoji:/[\\u{1F300}-\\u{1FAFF}\\u2600-\\u27BF]/u.test(s.textContent)})})()`));
  for (const r of ['coach', 'assistantCoach', 'hpd']) for (const lang of ['en', 'ar']) {
    role = r; await setW(1400); await open(lang); const c = await cardsInfo(), si = await secInfo(), d = TD[lang];
    ok('training apps (' + r + ', ' + lang + '): section visible below Modules, titled, 3 cards, no emoji', si.vis && si.below && si.h === d[0] && si.n === 3 && !si.emoji, JSON.stringify(si));
    ok('training apps (' + r + ', ' + lang + '): English names, href, target=_blank, rel=noopener noreferrer, icon + external mark, tag ' + d[2], c.length === 3 && c.every((x, i) => x.t === APPS[i][0] && x.href === APPS[i][1] && x.target === '_blank' && x.rel === 'noopener noreferrer' && x.ext && x.icon && x.vis && x.tab && x.tag === d[2]), JSON.stringify(c.map(x => x.href)));
    ok('training apps (' + r + ', ' + lang + '): descriptions', (await txt('#hub-training-apps .hub-card-desc')) === d[1], await txt('#hub-training-apps .hub-card-desc'));
    ok('training apps (' + r + ', ' + lang + ', 1400px): 3 cards in one row', new Set(c.map(x => x.top)).size === 1);
  }
  role = 'coach'; await setW(390); await open('ar'); { const c = await cardsInfo();
    ok('training apps (390px, ar): one card per row, no horizontal scroll', new Set(c.map(x => x.top)).size === 3 && await ev('document.documentElement.scrollWidth <= window.innerWidth + 1'), JSON.stringify(c.map(x => x.top))); }
  await setW(700); await settle(150); ok('training apps (700px): one per row', new Set((await cardsInfo()).map(x => x.top)).size === 3);
  await setW(701); await settle(150); ok('training apps (701px): three per row', new Set((await cardsInfo()).map(x => x.top)).size === 1);
  await setW(1400); await open('en');
  ok('training apps: whole card is one focusable link', await ev("(function(){var a=document.querySelector('#hub-training-apps a.hub-card');a.focus();return document.activeElement===a&&a.tagName==='A'&&!!a.href})()"));
  role = 'coach'; await send('Emulation.clearDeviceMetricsOverride');
  // card text wraps by language, so card/grid heights are only compared for left/width
  PAR.compare({ home: ['.hub-main', '.hub-section', '#hub-modules', '#hub-modules .hub-card'] });
  ws.close(); chrome.kill();
  const real = errors.filter(e => e && !/ERR_|favicon/i.test(e));
  console.log('\nscript errors: ' + (real.length ? real.slice(0, 3).join(' || ') : 'none'));
  const f = results.filter(x => !x).length; console.log((results.length - f) + '/' + results.length + ' passed'); process.exit(f ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
