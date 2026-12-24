#!/usr/bin/env node
/**
 * Cache-busting for the shared hub assets (Node built-ins only).
 *
 *   node scripts/stamp-assets.js           recompute the hashes and rewrite every ?v= reference
 *   node scripts/stamp-assets.js --check   change nothing; exit 1 if any reference is missing or stale
 *
 * Shared files:  fencing-hub/assets/hub-i18n.js, hub-constants.js, hub-planned.js, hub.css
 * <ver> = first 8 hex chars of the SHA-256 of the file's content (line endings normalised to LF, so the value is the
 * same on Windows and on Netlify). References are rewritten in quoted URLs only:
 *   "/fencing-hub/assets/hub.css"  ->  "/fencing-hub/assets/hub.css?v=1a2b3c4d"
 * in every HTML page under fencing-hub/, apps/attendance/login.html, and the PRECACHE lists of the root sw.js and
 * apps/attendance/sw.js (so the service workers precache and serve exactly the URLs the pages request; a changed
 * asset also changes the sw.js file, which makes browsers install the new worker).
 * Running it twice with no changes changes nothing. After changing hub-i18n.js, hub-constants.js or hub.css, run it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const ASSETS = ['hub-i18n.js', 'hub-constants.js', 'hub-planned.js', 'hub-attendance.js', 'hub-comments.js', 'hub-perf.js', 'hub.css'];

function hashOf(name) {
  const text = fs.readFileSync(path.join(ROOT, 'fencing-hub', 'assets', name), 'utf8').replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 8);
}
function walk(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
}
function targets() {
  const list = walk(path.join(ROOT, 'fencing-hub')).filter(f => f.endsWith('.html'));
  ['apps/attendance/login.html', 'fencing/athlete.html', 'fencing/coach-mobile.html', 'sw.js', 'apps/attendance/sw.js'].forEach(f => list.push(path.join(ROOT, f)));
  return list;
}

function stamp(opts) {
  const check = !!(opts && opts.check);
  const hashes = {}; ASSETS.forEach(a => { hashes[a] = hashOf(a); });
  const re = /(["'])(\/fencing-hub\/assets\/)(hub-i18n\.js|hub-constants\.js|hub-planned\.js|hub-attendance\.js|hub-comments\.js|hub-perf\.js|hub\.css)(\?v=[^"'&#]*)?(?=\1)/g;   // keep in step with ASSETS
  const changed = [];
  let refs = 0;
  targets().forEach(f => {
    const before = fs.readFileSync(f, 'utf8');
    const after = before.replace(re, (m, q, dir, name) => { refs++; return q + dir + name + '?v=' + hashes[name]; });
    if (after !== before) { changed.push(path.relative(ROOT, f).split(path.sep).join('/')); if (!check) fs.writeFileSync(f, after); }
  });
  return { hashes: hashes, changed: changed, refs: refs };
}

module.exports = { stamp: stamp, hashOf: hashOf };

if (require.main === module) {
  const check = process.argv.indexOf('--check') > -1;
  const r = stamp({ check: check });
  Object.keys(r.hashes).forEach(a => console.log(a + '  ?v=' + r.hashes[a]));
  console.log(r.refs + ' references checked');
  if (check) {
    if (r.changed.length) { console.log('STALE (run node scripts/stamp-assets.js):\n  ' + r.changed.join('\n  ')); process.exit(1); }
    console.log('all references up to date');
  } else {
    console.log(r.changed.length ? 'updated ' + r.changed.length + ' file(s):\n  ' + r.changed.join('\n  ') : 'nothing to change');
  }
}
