#!/usr/bin/env node
/**
 * ADA Sports test runner (Node built-ins only). Test tooling: it never edits the app and never talks to Firebase (the rules suites use the LOCAL emulator).
 *
 *   node scripts/run-tests.js --fast <area> [<area> ...]   while building: only the unit + browser (+ rules, for the "rules" area) suites of those areas
 *   node scripts/run-tests.js --full                        before pushing: everything, then a summary table and the total time
 *   node scripts/run-tests.js --list                        areas and what each one runs
 *
 * Areas: attendance, periodization, performance, profiles, ada, hub-home, rules (+ scripts: the backfill / sync script tests).
 *
 * Flags:  --workers N          parallel browser suites (default 3; each gets its own Chrome, its own debugging port and profile; 1 = serial)
 *         --rules-separate     one emulator start PER rules suite, one after the other (the old `npm run test:rules*` way; default: ONE emulator, suites in parallel)
 *         --no-solo-rerun      by default a browser suite that FAILED while others ran in parallel is re-run once ALONE (several Chromes + the emulator load the machine and some
 *                              suites use fixed sleeps); if it then passes it is counted as passed but listed as "flaky under load" in the summary - never silently
 *         --stagger S         seconds between the first browser suites' starts (default 8)
 *         --overlap-rules     start the browser suites while the emulator is still running (1 worker until it ends): ~1 min faster, but load-flaky (see the comment in main())
 *         --retries N          re-runs of a suite whose failure coincided with a static-server restart (default 2)
 *         --hub-port N / --app-port N   preferred ports of the two static servers (default 5500 / 5600; when busy a free port is used - nothing on those ports is ever stopped)
 *         --chaos-kill-server S   TESTING AID: kill the hub static server S seconds into the run, to exercise the watchdog / retry path
 *         --keep-logs          keep scripts/browser-tests/output/run-logs/ (always written; this only stops the "failed suites only" printing)
 *
 * What it does:
 *   - starts its own static servers: the repo root (cleanUrls) for the hub and apps/attendance/dist for the standalone app, both through scripts/test-server.js,
 *     and WATCHES them (exit event + a /__health poll). If one dies it is restarted; any suite that failed while that happened is re-run alone (max --retries times),
 *     and the summary says so.
 *   - browser suites get HUB_BASE / APP_BASE / CDP_PORT in their environment (the suites read them; their old hard-coded values are the defaults).
 *   - the rules suites run against ONE firestore emulator (they use different project ids, so their data never mixes), in parallel.
 * Exit code: 0 when everything passed, 1 otherwise.
 */
'use strict';
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), net = require('net');
const SCRIPTS = __dirname, ROOT = path.resolve(SCRIPTS, '..'), BT = path.join(SCRIPTS, 'browser-tests');
const LOGS = path.join(BT, 'output', 'run-logs');
const FIREBASE_BIN = path.join(SCRIPTS, 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js');
const NODE = process.execPath;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now();
const fmt = (ms) => (ms < 60000 ? (ms / 1000).toFixed(1) + 's' : Math.floor(ms / 60000) + 'm' + String(Math.round((ms % 60000) / 1000)).padStart(2, '0') + 's');

/* ───────────────────────── the suites ───────────────────────── */
const UNIT = ['test-adjustments', 'test-athlete-profile', 'test-backfill-lesson-log', 'test-backfill-org-doc', 'test-hub-attendance', 'test-migrate-programme-reserve', 'test-fencing-weekplan', 'test-hub-comments', 'test-individual-plans', 'test-mesocycle',
  'test-perf-metrics', 'test-periodization', 'test-plan-copy', 'test-planned-sessions', 'test-mobile-plan-parity', 'test-mobile-effective-week', 'test-sync-athlete-plans', 'test-weekly-rows'];   // each runs both time zones itself where it matters
const CHECKS = ['test-auth-gate', 'test-service-workers', 'test-teamsaudi'];    // plain node tests, in --full always; in --fast through the areas below
const BROWSER = ['adjustments', 'athlete-mode', 'weekly-report-chips', 'athlete-profiles', 'coach-mobile', 'attendance', 'attendance-lessons', 'attendance-programme', 'attendance-type', 'fencing-ada', 'fencing-athlete', 'home', 'hub-hpd', 'hub-signout', 'performance', 'plan-copy', 'copy-week', 'periodization-calendar',
  'periodization-individual', 'periodization-mesocycle', 'periodization-plans', 'periodization-print', 'periodization-season', 'periodization-season-edit', 'periodization-template-pick',
  'periodization-weeks', 'signup-links', 'teamsaudi'];
const RULES = [{ id: 'test-rules', project: 'demo-ada-rules' }, { id: 'test-rules-performance', project: 'demo-ada-rules-perf' }, { id: 'test-rules-lessonlog', project: 'demo-ada-rules-ll' }, { id: 'test-rules-adjustments', project: 'demo-ada-rules-aa' }, { id: 'test-rules-name', project: 'demo-ada-rules-name' }];
const AREAS = {
  attendance:   { unit: ['test-planned-sessions', 'test-mobile-plan-parity', 'test-mobile-effective-week', 'test-hub-attendance', 'test-service-workers'], browser: ['attendance', 'attendance-lessons', 'attendance-programme', 'attendance-type'], needsApp: true },
  periodization: { unit: ['test-periodization', 'test-plan-copy', 'test-mesocycle', 'test-weekly-rows', 'test-individual-plans', 'test-planned-sessions', 'test-adjustments'],
    browser: ['plan-copy', 'copy-week', 'periodization-calendar', 'periodization-individual', 'periodization-mesocycle', 'periodization-plans', 'periodization-print', 'periodization-season', 'periodization-season-edit', 'periodization-template-pick', 'periodization-weeks', 'adjustments'] },
  performance:  { unit: ['test-perf-metrics'], browser: ['performance'] },
  profiles:     { unit: ['test-athlete-profile', 'test-sync-athlete-plans'], browser: ['athlete-profiles'] },
  ada:          { unit: ['test-fencing-weekplan', 'test-auth-gate', 'test-mobile-effective-week', 'test-invite-code', 'test-teamsaudi'], browser: ['fencing-ada', 'fencing-athlete', 'athlete-mode', 'weekly-report-chips', 'coach-mobile', 'plan-copy', 'copy-week', 'signup-links', 'teamsaudi'] },
  'hub-home':   { unit: ['test-hub-comments'], browser: ['home', 'hub-hpd', 'hub-signout'] },
  rules:        { unit: [], browser: [], rules: true },
  scripts:      { unit: ['test-backfill-lesson-log', 'test-backfill-org-doc', 'test-migrate-programme-reserve', 'test-sync-athlete-plans'], browser: [] },
};

/* ───────────────────────── args ───────────────────────── */
const argv = process.argv.slice(2);
const VALUE_FLAGS = ['stagger', 'workers', 'retries', 'hub-port', 'app-port', 'chaos-kill-server', 'rules-child'];
const positional = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--') && VALUE_FLAGS.indexOf(argv[i - 1].slice(2)) > -1));
const flag = (n) => argv.indexOf('--' + n) > -1;
const val = (n, d) => { const i = argv.indexOf('--' + n); return i > -1 && argv[i + 1] !== undefined ? argv[i + 1] : d; };
const opt = {
  workers: Math.max(1, parseInt(val('workers', '3'), 10) || 3), retries: Math.max(0, parseInt(val('retries', '2'), 10)), rulesSeparate: flag('rules-separate'),
  hubPort: parseInt(val('hub-port', '5500'), 10), appPort: parseInt(val('app-port', '5600'), 10), stagger: parseFloat(val('stagger', '8')), chaos: parseFloat(val('chaos-kill-server', '0')) || 0,
};

/* ───────────────────────── small helpers ───────────────────────── */
function isFree(port) { return new Promise((res) => { const s = net.createServer(); s.once('error', () => res(false)); s.once('listening', () => s.close(() => res(true))); s.listen(port); }); }
async function freePort(preferred) { if (preferred && await isFree(preferred)) return preferred; return new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); }); }
function ping(port) { return new Promise((res) => { const r = http.get({ host: '127.0.0.1', port, path: '/__health', timeout: 1500 }, (x) => { x.resume(); res(x.statusCode === 200); }); r.on('error', () => res(false)); r.on('timeout', () => { r.destroy(); res(false); }); }); }
function killTree(child) { if (!child || child.exitCode !== null || !child.pid) return; try { if (process.platform === 'win32') cp.spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); else child.kill('SIGKILL'); } catch (e) { /* gone */ } }
const live = new Set();   // every child we started: killed on exit
function run(cmd, args, o) {   // -> Promise<{code, out, ms}>   (never rejects)
  o = o || {};
  return new Promise((resolve) => {
    const t0 = now(); let out = '';
    const c = cp.spawn(cmd, args, { cwd: o.cwd || ROOT, env: Object.assign({}, process.env, o.env || {}), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    live.add(c);
    c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
    let timer = o.timeoutMs ? setTimeout(() => { out += '\n[run-tests] TIMEOUT after ' + fmt(o.timeoutMs) + ' - killed\n'; killTree(c); }, o.timeoutMs) : null;
    c.on('error', (e) => { out += '\n[run-tests] spawn error: ' + e.message; });
    c.on('close', (code) => { live.delete(c); if (timer) clearTimeout(timer); resolve({ code: code === null ? 1 : code, out, ms: now() - t0 }); });
  });
}
process.on('exit', () => { live.forEach(killTree); });
process.on('SIGINT', () => { live.forEach(killTree); cleanTmp(); process.exit(130); });

/* ───────────────────────── a watched static server ───────────────────────── */
class WatchedServer {
  constructor(name, root, preferredPort, config) { this.name = name; this.root = root; this.preferred = preferredPort; this.config = config; this.port = null; this.child = null; this.gen = 0; this.restarts = []; this.up = false; this.stopping = false; this.misses = 0; }
  async start() { this.port = await freePort(this.preferred); await this.spawnChild(); this.watch(); return this; }
  async spawnChild() {
    const args = [path.join(SCRIPTS, 'test-server.js'), '--root', this.root, '--port', String(this.port)]; if (this.config) args.push('--config', this.config);
    this.up = false; this.child = cp.spawn(NODE, args, { stdio: 'ignore', windowsHide: true }); live.add(this.child); this.gen++;
    const mine = this.child;
    mine.on('exit', () => { live.delete(mine); if (!this.stopping && this.child === mine) this.onDeath('process exited'); });
    for (let i = 0; i < 60; i++) { if (await ping(this.port)) { this.up = true; this.misses = 0; return; } await sleep(100); }
    throw new Error(this.name + ' server did not come up on :' + this.port);
  }
  onDeath(why) {
    if (this.stopping || this.restarting) return;
    this.restarting = true; this.up = false; this.restarts.push({ at: now(), why });
    console.log('  [watchdog] ' + this.name + ' static server (:' + this.port + ') died (' + why + ') - restarting');
    killTree(this.child);
    this.spawnChild().then(() => { this.restarting = false; console.log('  [watchdog] ' + this.name + ' server back up (restart #' + this.restarts.length + ')'); })
      .catch((e) => { this.restarting = false; console.log('  [watchdog] restart failed: ' + e.message); setTimeout(() => this.onDeath('restart failed'), 500); });
  }
  watch() { this.timer = setInterval(async () => { if (this.stopping || this.restarting || !this.up) return; if (await ping(this.port)) this.misses = 0; else if (++this.misses >= 2) this.onDeath('health check failed'); }, 1000); this.timer.unref(); }
  async ready() { for (let i = 0; i < 200 && !this.up; i++) await sleep(100); return this.up; }
  stop() { this.stopping = true; clearInterval(this.timer); killTree(this.child); }
  base() { return 'http://localhost:' + this.port; }
}

/* ───────────────────────── results ───────────────────────── */
const results = [];   // {id, kind, ok, ms, detail, attempts, note}
function counts(out) {   // best-effort "N passed" figures from a suite's own output
  const text = out.replace(/\x1b\[[0-9;]*m/g, '');
  let m = text.match(/(\d+)\/(\d+) passed/g); if (m) { const l = m[m.length - 1].match(/(\d+)\/(\d+)/); return l[2] + ' checks'; }
  let p = 0, f = 0, any = false; const re = /(\d+) passed, (\d+) failed/g; let x;
  while ((x = re.exec(text))) { p += +x[1]; f += +x[2]; any = true; }
  if (any) return p + ' passed' + (f ? ', ' + f + ' failed' : '');
  m = text.match(/(\d+) passed/g); if (m) return m[m.length - 1];
  return '';
}
function logFile(id, text) { try { fs.mkdirSync(LOGS, { recursive: true }); fs.writeFileSync(path.join(LOGS, id.replace(/[^\w.-]/g, '_') + '.log'), text); } catch (e) { /* logging is best effort */ } }
function failTail(out) { const lines = out.replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((l) => /FAIL|Error|crashed|not ok|✗|mismatch/i.test(l)); return (lines.length ? lines : out.trim().split('\n').slice(-12)).slice(0, 14).map((l) => '      ' + l.slice(0, 260)).join('\n'); }
function record(r) {
  results.push(r);
  console.log((r.ok ? '  PASS ' : '  FAIL ') + r.id.padEnd(34) + fmt(r.ms).padStart(8) + '  ' + (r.detail || '') + (r.attempts > 1 ? '  [re-run ' + (r.attempts - 1) + 'x after a server restart]' : '') + (r.note ? '  ' + r.note : ''));
  if (!r.ok && r.out) console.log(failTail(r.out));
}

/* one suite, with the "server died underneath it" retry */
async function runSuite(id, kind, cmd, args, o, servers) {
  const t0 = now(); let attempts = 0, last;
  for (;;) {
    attempts++;
    for (const s of servers || []) if (!(await s.ready())) break;
    const gens = (servers || []).map((s) => s.gen);
    last = await run(cmd, args, o);
    const restarted = (servers || []).some((s, i) => s.gen !== gens[i] || !s.up);
    if (last.code === 0 || !restarted || attempts > opt.retries) break;
    console.log('  [retry] ' + id + ' failed while a static server restarted - re-running it alone (' + attempts + '/' + opt.retries + ')');
  }
  logFile(id, last.out);
  const ok = last.code === 0, restartedAtEnd = (servers || []).some((s) => s.restarts.length) && attempts > 1;
  record({ id, kind, ok, ms: now() - t0, detail: counts(last.out), attempts, out: ok ? '' : last.out, note: !ok && attempts > opt.retries ? '(gave up after ' + opt.retries + ' re-runs)' : '' });
  void restartedAtEnd;
}

/* a pool: tasks are () => Promise, run with at most n at a time */
/* n may be a number or a function (re-read before each task start: lets the pool shrink while the emulator is running) */
async function pool(tasks, n) {
  let i = 0, active = 0; const limit = () => (typeof n === 'function' ? n() : n);
  await new Promise((resolve) => {
    const pump = () => { while (i < tasks.length && active < limit()) { const t = tasks[i++]; active++; t().then(() => { active--; pump(); }, () => { active--; pump(); }); } if (i >= tasks.length && active === 0) resolve(); };
    pump(); const tick = setInterval(() => { if (i >= tasks.length && active === 0) { clearInterval(tick); resolve(); } else pump(); }, 500); tick.unref();
  });
}

/* ───────────────────────── rules: ONE emulator ───────────────────────── */
function emulatorCmd(project, port, inner) {
  const cfg = path.join(os.tmpdir(), 'ada-rules-emulator-' + process.pid + '-' + port + '.json');
  fs.writeFileSync(cfg, JSON.stringify({ emulators: { firestore: { host: '127.0.0.1', port }, ui: { enabled: false }, singleProjectMode: false } }));
  return { cfg, args: [FIREBASE_BIN, 'emulators:exec', '--only', 'firestore', '--project', project, '--config', cfg, inner] };
}
async function runRules(suites) {
  if (!suites.length) return;
  if (opt.rulesSeparate) {   // the old way: an emulator start per suite, one after the other
    for (const s of suites) {
      const port = await freePort(8085), e = emulatorCmd(s.project, port, 'node "' + path.join(SCRIPTS, s.id + '.js') + '"');
      const t0 = now(), r = await run(NODE, e.args, { cwd: os.tmpdir(), timeoutMs: 600000 }); logFile(s.id, r.out); try { fs.unlinkSync(e.cfg); } catch (x) { /* ok */ }
      record({ id: s.id + ' (own emulator)', kind: 'rules', ok: r.code === 0, ms: now() - t0, detail: rulesCount(r.out), out: r.code === 0 ? '' : r.out, attempts: 1 });
    }
    return;
  }
  const port = await freePort(8085), resFile = path.join(os.tmpdir(), 'ada-rules-result-' + process.pid + '.json');
  const e = emulatorCmd('demo-ada-rules', port, 'node "' + __filename + '" --rules-child ' + suites.map((s) => s.id).join(','));
  const t0 = now(); console.log('  [rules] starting ONE firestore emulator on :' + port + ' for ' + suites.length + ' suites');
  const r = await run(NODE, e.args, { cwd: os.tmpdir(), timeoutMs: 900000, env: { RULES_RESULT: resFile } });
  try { fs.unlinkSync(e.cfg); } catch (x) { /* ok */ }
  let child = null; try { child = JSON.parse(fs.readFileSync(resFile, 'utf8')); fs.unlinkSync(resFile); } catch (x) { /* the emulator never ran the child */ }
  logFile('rules-emulator', r.out);
  if (!child) { suites.forEach((s) => record({ id: s.id, kind: 'rules', ok: false, ms: now() - t0, detail: 'emulator did not run the suite', out: r.out, attempts: 1 })); return; }
  suites.forEach((s) => { const c = child[s.id] || { code: 1, ms: 0, out: 'no result' }; logFile(s.id, c.out); record({ id: s.id, kind: 'rules', ok: c.code === 0, ms: c.ms, detail: rulesCount(c.out), out: c.code === 0 ? '' : c.out, attempts: 1, note: '(emulator start ' + fmt(Math.max(0, now() - t0 - Math.max.apply(null, suites.map((x) => (child[x.id] || { ms: 0 }).ms)))) + ')' }); });
}
function rulesCount(out) { const t = out.replace(/\x1b\[[0-9;]*m/g, ''); const m = t.match(/(\d+) passed, (\d+) failed/g); return m ? m[m.length - 1] : ''; }
async function rulesChild(ids) {   // runs INSIDE `firebase emulators:exec`: FIRESTORE_EMULATOR_HOST is set; the suites use different project ids and run in parallel
  const out = {};
  await Promise.all(ids.split(',').map(async (id) => { const r = await run(NODE, [path.join(SCRIPTS, id + '.js')], { cwd: SCRIPTS, timeoutMs: 600000 }); out[id] = { code: r.code, ms: r.ms, out: r.out }; }));
  fs.writeFileSync(process.env.RULES_RESULT, JSON.stringify(out));
}

/* ───────────────────────── main ───────────────────────── */
function listAreas() {
  console.log('Areas (--fast <area> [<area>...]):');
  Object.keys(AREAS).forEach((a) => { const x = AREAS[a]; console.log('  ' + a.padEnd(14) + 'unit: ' + (x.unit.join(', ') || '-') + '\n' + ' '.repeat(16) + 'browser: ' + (x.browser.join(', ') || '-') + (x.rules ? '\n' + ' '.repeat(16) + 'rules: ' + RULES.map((r) => r.id).join(', ') + ' (one emulator)' : '') + (x.needsApp ? '\n' + ' '.repeat(16) + '(builds + serves the standalone app on its own port)' : '')); });
  console.log('--full: ' + UNIT.length + ' unit + ' + CHECKS.length + ' node checks (auth gate, service workers) + check-i18n + stamp-assets --check + attendance build + ' + BROWSER.length + ' browser + ' + RULES.length + ' rules suites.');
}

var TEST_TMP = null;
function cleanTmp() { if (TEST_TMP) { require('./browser-tests/chrome-helper').removeRoot(TEST_TMP); TEST_TMP = null; } }
async function main() {
  if (flag('rules-child')) { await rulesChild(val('rules-child', '')); return 0; }
  if (flag('list') || argv.length === 0) { listAreas(); return argv.length === 0 ? 1 : 0; }
  const full = flag('full'), fast = flag('fast');
  if (full === fast) { console.error('Use exactly one of --fast <area>... or --full  (--list shows the areas).'); return 1; }
  // one per-run temp root for every Chrome profile and every downloaded file of every browser suite (browser-tests/chrome-helper.js
  // reads it from ADA_TEST_TMP); removed when the run ends, so nothing lands in the user's profile or Downloads folder
  TEST_TMP = require('fs').mkdtempSync(path.join(require('os').tmpdir(), 'ada-run-')); process.env.ADA_TEST_TMP = TEST_TMP;
  let unit = [], checks = [], browser = [], rules = [], needsApp = false, extra = [];
  if (full) {
    unit = UNIT.slice(); checks = CHECKS.slice(); browser = BROWSER.slice(); rules = RULES.slice(); needsApp = true;
    extra = [{ id: 'check-i18n', cmd: NODE, args: [path.join(SCRIPTS, 'check-i18n.js')] }, { id: 'stamp-assets --check', cmd: NODE, args: [path.join(SCRIPTS, 'stamp-assets.js'), '--check'] }];
  } else {
    const areas = positional;
    const bad = areas.filter((a) => !AREAS[a]); if (bad.length) { console.error('Unknown area: ' + bad.join(', ') + '. --list shows them.'); return 1; }
    if (!areas.length) { console.error('--fast needs at least one area. --list shows them.'); return 1; }
    const seen = (arr) => { const o = []; arr.forEach((x) => { if (o.indexOf(x) < 0) o.push(x); }); return o; };
    const u = seen([].concat.apply([], areas.map((a) => AREAS[a].unit)));
    unit = u.filter((x) => UNIT.indexOf(x) > -1); checks = u.filter((x) => CHECKS.indexOf(x) > -1);
    browser = seen([].concat.apply([], areas.map((a) => AREAS[a].browser)));
    if (areas.some((a) => AREAS[a].rules)) rules = RULES.slice();
    needsApp = areas.some((a) => AREAS[a].needsApp);
  }
  const T0 = now();
  console.log('run-tests ' + (full ? '--full' : '--fast ' + positional.join(' ')) + '   browser workers: ' + opt.workers + (opt.rulesSeparate ? '   rules: one emulator per suite' : '   rules: ONE emulator'));
  const servers = [];
  let hub = null, app = null;
  if (browser.length) { hub = await new WatchedServer('hub', ROOT, opt.hubPort, null).start(); servers.push(hub); console.log('  hub static server  ' + hub.base() + (hub.port !== opt.hubPort ? '   (:' + opt.hubPort + ' is busy - not touched)' : '')); }
  // attendance build (the standalone app's dist/) before its server and the suites that use it
  if (full || needsApp) {
    const t0 = now(), r = await run(NODE, [path.join(ROOT, 'apps', 'attendance', 'build.js')], { timeoutMs: 120000 }); logFile('attendance-build', r.out);
    record({ id: 'attendance build', kind: 'build', ok: r.code === 0, ms: now() - t0, detail: '', out: r.code === 0 ? '' : r.out, attempts: 1 });
    if (r.code === 0 && browser.indexOf('attendance-lessons') > -1) { app = await new WatchedServer('app', path.join(ROOT, 'apps', 'attendance', 'dist'), opt.appPort, path.join(ROOT, 'apps', 'attendance', 'serve.local.json')).start(); servers.push(app); console.log('  app static server  ' + app.base() + (app.port !== opt.appPort ? '   (:' + opt.appPort + ' is busy - not touched)' : '')); }
  }
  if (opt.chaos && hub) setTimeout(() => { console.log('  [chaos] killing the hub static server now'); killTree(hub.child); }, opt.chaos * 1000);

  // lane 1: the rules emulator, in the background from the start (it is mostly waiting on Java)
  let rulesActive = rules.length > 0; const rulesP = runRules(rules).then(() => { rulesActive = false; });
  // while the emulator (Java) runs only ONE browser suite at a time: with three Chromes next to it some suites (fixed sleeps) fail on load alone
  // lane 2: unit / node checks (cheap, parallel), then the browser suites on the worker pool
  const unitTasks = unit.map((id) => () => runSuite(id, 'unit', NODE, [path.join(SCRIPTS, id + '.js')], { cwd: ROOT, timeoutMs: 300000 }, []))
    .concat(checks.map((id) => () => runSuite(id, 'unit', NODE, [path.join(SCRIPTS, id + '.js')], { cwd: ROOT, timeoutMs: 300000 }, [])))
    .concat(extra.map((x) => () => runSuite(x.id, 'check', x.cmd, x.args, { cwd: ROOT, timeoutMs: 300000 }, [])));
  await pool(unitTasks, Math.min(4, Math.max(2, os.cpus().length - 1)));
  let slot = 0; const firstWaveDone = {};
  const free = []; for (let i = 0; i < opt.workers; i++) free.push(9700 + i * 10);
  const browserTasks = browser.map((id) => async () => {
    const cdp = free.shift();   // a debugging port per worker slot: the suites' own hard-coded ports collide (two use 9461, two 9463)
    try {
      // the first wave starts staggered: three cold Chrome starts at the same instant made the fixed-sleep suites miss their first page-ready window
      const wave = (cdp - 9700) / 10; if (!firstWaveDone[cdp]) { firstWaveDone[cdp] = true; if (wave > 0) await sleep(wave * opt.stagger * 1000); }
      const env = { CDP_PORT: String(cdp), HUB_BASE: hub.base() }; if (app) env.APP_BASE = app.base();
      await runSuite(id, 'browser', NODE, [path.join(BT, id + '.js')], { cwd: ROOT, env, timeoutMs: 420000 }, [hub].concat(id === 'attendance-lessons' && app ? [app] : []));
    } finally { free.push(cdp); }
  });
  void slot;
  // default: the browser phase starts when the emulator is done. Measured: with the emulator (Java) running next to even ONE Chrome, fixed-sleep suites
  // (adjustments, athlete-profiles ...) failed on load in 4 of 4 full runs; with no emulator running 34 browser/unit suites passed 0-failures at 3 workers.
  if (!flag('overlap-rules')) await rulesP;
  await pool(browserTasks, () => (rulesActive ? 1 : opt.workers));
  await rulesP;
  if (opt.workers > 1 && !flag('no-solo-rerun')) {   // load flakes: a failure that does not reproduce when the suite runs alone
    for (const bad of results.filter((r) => r.kind === 'browser' && !r.ok)) {
      console.log('  [solo] re-running ' + bad.id + ' alone (it failed with ' + opt.workers + ' browser workers)');
      results.splice(results.indexOf(bad), 1);
      const before = results.length;
      await runSuite(bad.id, 'browser', NODE, [path.join(BT, bad.id + '.js')], { cwd: ROOT, env: { CDP_PORT: '9690', HUB_BASE: hub.base(), APP_BASE: app ? app.base() : '' }, timeoutMs: 420000 }, [hub].concat(bad.id === 'attendance-lessons' && app ? [app] : []));
      const r2 = results[before];
      if (r2.ok) { r2.flaky = true; r2.firstFail = bad.out; r2.note = 'FLAKY under parallel load (failed in parallel, passed alone)'; }
      else { r2.note = '(failed alone too: a real failure)'; }
    }
  }
  servers.forEach((s) => s.stop());

  // summary
  const total = now() - T0, failed = results.filter((r) => !r.ok);
  console.log('\n' + '='.repeat(86) + '\nSUMMARY  ' + (full ? '--full' : '--fast') + '\n' + '='.repeat(86));
  console.log('suite'.padEnd(38) + 'kind'.padEnd(9) + 'result'.padEnd(8) + 'time'.padStart(8) + '   detail');
  results.slice().sort((a, b) => (a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind.localeCompare(b.kind))).forEach((r) => console.log(r.id.padEnd(38) + r.kind.padEnd(9) + (r.ok ? 'PASS' : 'FAIL').padEnd(8) + fmt(r.ms).padStart(8) + '   ' + (r.detail || '') + (r.attempts > 1 ? '  [re-run after server restart]' : '') + (r.flaky ? '  [FLAKY under load]' : '')));
  const flaky = results.filter((r) => r.flaky);
  if (flaky.length) console.log('\nWARNING - flaky under parallel load (failed with ' + opt.workers + ' workers, passed alone): ' + flaky.map((r) => r.id).join(', ') + '\n  first-failure output:\n' + flaky.map((r) => '  ' + r.id + ':\n' + failTail(r.firstFail || '')).join('\n'));
  servers.forEach((s) => { if (s.restarts.length) console.log('\nNOTE: the ' + s.name + ' static server died ' + s.restarts.length + 'x during the run (' + s.restarts.map((x) => x.why).join('; ') + ') and was restarted; suites that failed meanwhile were re-run alone.'); });
  console.log('\n' + results.length + ' suites, ' + (results.length - failed.length) + ' passed, ' + failed.length + ' failed.   TOTAL TIME ' + fmt(total) + '   (sum of suite times ' + fmt(results.reduce((a, r) => a + r.ms, 0)) + ')');
  if (failed.length) console.log('FAILED: ' + failed.map((r) => r.id).join(', ') + '\nFull logs: ' + LOGS);
  return failed.length ? 1 : 0;
}
main().then((c) => { cleanTmp(); process.exitCode = c; setTimeout(() => process.exit(c), 200); }).catch((e) => { console.error('run-tests crashed:', e); live.forEach(killTree); cleanTmp(); process.exit(2); });
