#!/usr/bin/env node
/**
 * Minimal static server for the browser tests (Node built-ins only), a stand-in for `npx serve` with the options the tests relied on:
 *   - cleanUrls (/x -> x.html, /dir/ and /dir -> dir/index.html), plus the "redirects" of an optional serve-style config file
 *   - GET /__health -> 200 "ok" (the runner's watchdog polls it)
 * GET /__blank -> a tiny HTML page (suites use it instead of /favicon.ico, which Chrome downloads). Never writes anything. Used by scripts/run-tests.js (it starts it, watches it and restarts it if it dies).
 *
 *   node scripts/test-server.js --root <dir> --port <n> [--config <serve.json>]
 */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), url = require('url');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const ROOT = path.resolve(arg('root', '.')), PORT = +arg('port', 5500), CONFIG = arg('config', null);
const cfg = CONFIG ? JSON.parse(fs.readFileSync(CONFIG, 'utf8')) : {};
const redirects = cfg.redirects || [];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.gif': 'image/gif', '.webp': 'image/webp', '.map': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.pdf': 'application/pdf', '.xml': 'application/xml' };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch (e) { return false; } };

http.createServer((req, res) => {
  const u = url.parse(req.url); let p;
  try { p = decodeURIComponent(u.pathname); } catch (e) { res.writeHead(400); return res.end('bad request'); }
  if (p === '/__health') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
  // a tiny same-origin HTML page the suites navigate to before they set localStorage (navigating to /favicon.ico made Chrome DOWNLOAD it instead of showing it)
  if (p === '/__blank') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end('<!doctype html><title>blank</title>blank'); }
  for (const r of redirects) if (r.source === p) { res.writeHead(r.type || 301, { location: r.destination }); return res.end(); }
  const base = path.join(ROOT, path.normalize(p));
  if (base.indexOf(ROOT) !== 0) { res.writeHead(403); return res.end('forbidden'); }
  let file = null;
  if (isFile(base)) file = base;
  else if (isDir(base) && isFile(path.join(base, 'index.html'))) file = path.join(base, 'index.html');
  else if (isFile(base + '.html')) file = base + '.html';
  if (!file) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log('test-server: ' + ROOT + ' on :' + PORT));
