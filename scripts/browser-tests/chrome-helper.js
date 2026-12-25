'use strict';
/**
 * Shared Chrome plumbing for every browser suite (so no suite touches the real profile or the real Downloads folder):
 *   - profileDir(prefix)      a fresh temporary --user-data-dir
 *   - setupDownloads(send)    sends Browser.setDownloadBehavior: downloads are ALLOWED into a per-run temp folder (downloadDir) or DENIED
 *   - downloadDir             where a test that checks an export reads the file from (see listDownloads())
 * Everything lives under one per-run temp root: ADA_TEST_TMP when scripts/run-tests.js started us (it deletes it at the end),
 * otherwise a root of our own that is deleted when this process exits. Nothing is ever written outside os.tmpdir().
 */
const fs = require('fs'), os = require('os'), path = require('path');
const owned = !process.env.ADA_TEST_TMP;
const root = owned ? fs.mkdtempSync(path.join(os.tmpdir(), 'ada-test-')) : process.env.ADA_TEST_TMP;
fs.mkdirSync(root, { recursive: true });
let dl = null;

function profileDir(prefix) { return fs.mkdtempSync(path.join(root, prefix || 'cdp-')); }
function downloadDir() { if (!dl) dl = fs.mkdtempSync(path.join(root, 'downloads-')); return dl; }
function listDownloads() { return fs.existsSync(downloadDir()) ? fs.readdirSync(downloadDir()) : []; }
async function setupDownloads(send, behavior) {
  const params = behavior === 'deny' ? { behavior: 'deny' } : { behavior: 'allow', downloadPath: downloadDir() };
  let r = await send('Browser.setDownloadBehavior', params);
  if (r && r.error) r = await send('Page.setDownloadBehavior', params);       // older Chrome: page-level fallback
  return !(r && r.error);
}
/** remove a temp root (Chrome may still hold files for a moment on Windows: retry) */
function removeRoot(dir) { for (let i = 0; i < 5; i++) { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }); return true; } catch (e) {} } return false; }
if (owned) process.on('exit', () => removeRoot(root));

/**
 * makeSettle(ev) -> async settle(quietMs, maxMs): waits for the page to be idle instead of sleeping a fixed time.
 * Idle = no outstanding page timer shorter than 1 s (longer ones are UI auto-hide timers: waiting them out would lose the state under test) (debounces, toasts, deferred renders), no outstanding fetch/XHR,
 * and no DOM mutation for quietMs (default 150). The tracker is installed on first use per document (a navigation resets it, so it is re-installed on the next call).
 * It never lowers an assertion: it only replaces "wait N ms and hope" with "wait until nothing is pending".
 */
function makeSettle(ev) {
  const SRC = '(function(){var w=window;if(!w.__idle){var st=w.__idle={t:0,f:0,last:performance.now()};var T=w.setTimeout,C=w.clearTimeout,live={};'
    + 'w.setTimeout=function(fn,ms){var a=Array.prototype.slice.call(arguments,2),id,track=(+ms||0)<1000;if(!track)return T.apply(w,arguments);st.t++;id=T.call(w,function(){if(live[id]){delete live[id];st.t--;}'
    + 'try{typeof fn==="function"?fn.apply(w,a):(0,eval)(fn)}finally{st.last=performance.now()}},ms);live[id]=1;return id};'
    + 'w.clearTimeout=function(id){if(live[id]){delete live[id];st.t--}return C.call(w,id)};'
    + 'var F=w.fetch;if(F)w.fetch=function(){st.f++;var d=function(){st.f--;st.last=performance.now()};var p=F.apply(w,arguments);p.then(d,d);return p};'
    + 'new MutationObserver(function(){st.last=performance.now()}).observe(document,{subtree:true,childList:true,attributes:true,characterData:true})}return w.__idle})()';
  const peek = () => ev('new Promise(function(r){requestAnimationFrame(function(){requestAnimationFrame(function(){setTimeout(r,30)})})})').catch(function () {});
  const settle = async function settle(quietMs, maxMs) {
    const q = quietMs || 150, max = maxMs || 6000, t0 = Date.now();
    await ev(SRC);
    await peek();   // let the event that was just triggered (resize, click handler, input) actually start before looking for idleness
    for (;;) {
      let r; try { r = await ev('(function(){var s=' + SRC + ';return document.readyState==="complete"&&s.t<=0&&s.f<=0&&performance.now()-s.last>=' + q + '})()'); } catch (e) { r = false; }
      if (r || Date.now() - t0 > max) { if (process.env.SETTLE_DEBUG && !r) { let d; try { d = await ev('JSON.stringify(window.__idle)'); } catch (e) {} console.log('[settle] gave up after ' + (Date.now() - t0) + 'ms ' + d + ' ' + new Error().stack.split('\n')[2].trim().slice(-60)); } return !!r; }
      await new Promise(x => setTimeout(x, 40));
    }
  };
  settle.peek = peek;   // two frames only: for tests that look at a TRANSIENT state ("Copied", a disabled button while sending) that idleness would wait out
  return settle;
}
module.exports = { makeSettle, root, profileDir, downloadDir, listDownloads, setupDownloads, removeRoot };
