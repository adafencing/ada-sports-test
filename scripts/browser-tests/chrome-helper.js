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

module.exports = { root, profileDir, downloadDir, listDownloads, setupDownloads, removeRoot };
