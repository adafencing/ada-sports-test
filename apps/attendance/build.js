#!/usr/bin/env node
/**
 * Build the standalone Team Saudi Attendance site into apps/attendance/dist/.
 * Node built-ins only — no npm install. Run from anywhere:  node apps/attendance/build.js
 *
 * Before copying it runs scripts/stamp-assets.js (refreshes the ?v=<hash> cache-busting query on hub.css, hub-constants.js, hub-planned.js,
 * hub-i18n.js in the pages and service workers).
 *
 * Nothing is duplicated in git: the attendance pages, hub.css, hub-constants.js, auth-gate.js,
 * pwa-register.js and the logo are copied from the rest of this repo at build time, at the SAME
 * paths, so the pages work unchanged. The only edits are applied to the COPIES in dist/:
 *   - window.ADA_APP_HOME is injected right before the auth-gate tag (enables the standalone hook)
 *   - with ADA_FIREBASE=production the config <script> is pointed at the production config
 *   - the "← Home" link and the breadcrumb are removed from the two pages (standalone has no hub to go back to)
 *   - the install-banner name in the pwa-register.js copy says "Team Saudi Attendance" instead of "ADA Sports"; hub pages' /teamsaudi/ manifest + apple-touch links point back to the app's own /site.webmanifest and icon
 * The source pages in fencing-hub/ are never modified.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const APP = __dirname;
const ROOT = path.resolve(APP, '..', '..');
const DIST = path.join(APP, 'dist');

const FIREBASE = (process.env.ADA_FIREBASE || 'test').trim();
if (FIREBASE !== 'test' && FIREBASE !== 'production') {
  throw new Error('ADA_FIREBASE must be "test" or "production" (got "' + FIREBASE + '")');
}
const CONFIG_FILE = FIREBASE === 'production' ? 'firebase-config.js' : 'firebase-config.test.js';
const TEST_CONFIG_TAG = '<script src="/assets/firebase-config.test.js"></script>';
const GATE_TAG = '<script src="/assets/auth-gate.js"></script>';
const APP_HOME = '/fencing-hub/attendance/';
const INJECT = '<script>window.ADA_APP_HOME=' + JSON.stringify(APP_HOME) + ';</script>\n';

function must(p) {
  if (!fs.existsSync(p)) throw new Error('build: missing source file ' + path.relative(ROOT, p));
  return p;
}
function copyFile(srcAbs, destRel) {
  const dest = path.join(DIST, destRel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(must(srcAbs), dest);
}
function copyDir(srcAbs, destRel) {
  must(srcAbs);
  fs.cpSync(srcAbs, path.join(DIST, destRel), { recursive: true });
}
function once(text, needle, what) {
  const n = text.split(needle).length - 1;
  if (n !== 1) throw new Error('build: expected exactly one ' + what + ' but found ' + n);
}
/**
 * Standalone only: remove the "← Home" link and the "Attendance" breadcrumb from a COPIED page.
 * The breadcrumb is one <nav class="at-crumb|rp-crumb">…</nav> block. Fails the build if there is not
 * exactly one such block, or if it no longer contains the Home link and the "Attendance" label.
 */
function stripBreadcrumb(destRel) {
  const p = path.join(DIST, destRel);
  const t = fs.readFileSync(p, 'utf8');
  const re = /[ \t]*<nav class="(?:at|rp)-crumb"[^>]*>[\s\S]*?<\/nav>\r?\n?/g;
  const found = t.match(re) || [];
  if (found.length !== 1) throw new Error('build: expected exactly one breadcrumb <nav> in ' + destRel + ' but found ' + found.length);
  if (found[0].indexOf('<a href="/fencing-hub/">') < 0) throw new Error('build: breadcrumb in ' + destRel + ' no longer has the Home link');
  if (found[0].indexOf('data-i18n="att.title"') < 0) throw new Error('build: breadcrumb in ' + destRel + ' no longer has the "Attendance" label');
  fs.writeFileSync(p, t.replace(re, ''));
}

/** Edits an HTML COPY in dist/ (never the source). */
function patchHtml(destRel, opts) {
  const p = path.join(DIST, destRel);
  let t = fs.readFileSync(p, 'utf8');
  once(t, TEST_CONFIG_TAG, 'firebase-config.test.js tag in ' + destRel);
  if (CONFIG_FILE !== 'firebase-config.test.js') t = t.replace(TEST_CONFIG_TAG, '<script src="/assets/' + CONFIG_FILE + '"></script>');
  if (opts.injectHome) {
    once(t, GATE_TAG, 'auth-gate tag in ' + destRel);
    t = t.replace(GATE_TAG, INJECT + GATE_TAG);
  }
  // the fencing/hub pages now link the Team Saudi (fencing) home-screen manifest; this app ships its own site.webmanifest and icons at the root
  t = t.split('/teamsaudi/manifest.webmanifest').join('/site.webmanifest').split('/teamsaudi/apple-touch-icon.png').join('/apple-touch-icon.png');
  fs.writeFileSync(p, t);
}

/* ───────── build ───────── */
// cache-busting: refresh the ?v=<hash> on the shared hub assets in the SOURCE pages and both sw.js files before copying
{
  const r = require(path.join(ROOT, 'scripts', 'stamp-assets.js')).stamp();
  if (r.changed.length) console.log('stamp-assets: updated ' + r.changed.join(', '));
}
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

// pages (same paths as in the hub)
copyDir(path.join(ROOT, 'fencing-hub', 'attendance'), path.join('fencing-hub', 'attendance'));
copyFile(path.join(ROOT, 'fencing-hub', 'assets', 'hub.css'), 'fencing-hub/assets/hub.css');
copyFile(path.join(ROOT, 'fencing-hub', 'assets', 'hub-constants.js'), 'fencing-hub/assets/hub-constants.js');
copyFile(path.join(ROOT, 'fencing-hub', 'assets', 'hub-planned.js'), 'fencing-hub/assets/hub-planned.js');
copyFile(path.join(ROOT, 'fencing-hub', 'assets', 'hub-attendance.js'), 'fencing-hub/assets/hub-attendance.js');
copyFile(path.join(ROOT, 'fencing-hub', 'assets', 'hub-i18n.js'), 'fencing-hub/assets/hub-i18n.js');

// shared assets
copyFile(path.join(ROOT, 'assets', 'auth-gate.js'), 'assets/auth-gate.js');
copyFile(path.join(ROOT, 'assets', 'pwa-register.js'), 'assets/pwa-register.js');
copyFile(path.join(ROOT, 'assets', 'team-saudi-logo.png'), 'assets/team-saudi-logo.png');
copyFile(path.join(ROOT, 'assets', CONFIG_FILE), 'assets/' + CONFIG_FILE);

// app files + Team Saudi icons (icons sit at the paths pwa-register.js / the pages already expect)
for (const f of ['login.html', 'site.webmanifest', 'sw.js']) copyFile(path.join(APP, f), f);
for (const f of fs.readdirSync(must(path.join(APP, 'icons')))) copyFile(path.join(APP, 'icons', f), f);
fs.writeFileSync(path.join(DIST, 'robots.txt'), 'User-agent: *\nDisallow: /\n');

// edits to the copies only
// pwa-register.js is shared; its install banner says "Install ADA Sports". Rebrand the COPY.
{
  const p = path.join(DIST, 'assets', 'pwa-register.js');
  let t = fs.readFileSync(p, 'utf8');
  // (the banner name is the ADA default of brand(); this app's pages link /site.webmanifest, so the default is what shows)
  once(t, "name: 'ADA Sports'", 'install-banner name in pwa-register.js');
  fs.writeFileSync(p, t.replace("name: 'ADA Sports'", "name: 'Team Saudi Attendance'"));
}
patchHtml('fencing-hub/attendance/index.html', { injectHome: true });
patchHtml('fencing-hub/attendance/reports/index.html', { injectHome: true });
stripBreadcrumb('fencing-hub/attendance/index.html');
stripBreadcrumb('fencing-hub/attendance/reports/index.html');
patchHtml('login.html', { injectHome: false });                // login.html sets ADA_APP_HOME itself

/* ───────── integrity check: every local reference in dist/ HTML must resolve ───────── */
const REDIRECTED = { '/': true, '/fencing-hub/': true };       // handled by netlify.toml redirects
function walk(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
}
const problems = [];
for (const f of walk(DIST).filter(x => x.endsWith('.html'))) {
  const html = fs.readFileSync(f, 'utf8');
  const re = /(?:src|href)\s*=\s*"(\/[^"#?]*)/g;
  let m;
  while ((m = re.exec(html))) {
    const ref = m[1];
    if (ref.indexOf('//') === 0 || REDIRECTED[ref]) continue;
    const target = path.join(DIST, ref.endsWith('/') ? ref + 'index.html' : ref);
    if (!fs.existsSync(target)) problems.push(path.relative(DIST, f) + ' -> ' + ref);
  }
}
if (problems.length) throw new Error('build: unresolved references:\n  ' + problems.join('\n  '));

console.log('built dist/ (' + walk(DIST).length + ' files) | firebase config: ' + CONFIG_FILE + ' (' + FIREBASE + ')');
