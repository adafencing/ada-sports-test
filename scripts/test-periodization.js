#!/usr/bin/env node
/**
 * Scripted tests for the Fencing Hub season timeline (fencing-hub/periodization/season/index.html). Node built-ins only.
 *
 *   node scripts/test-periodization.js
 *
 * Runs the REAL pure functions extracted from the page (not a reimplementation), once under TZ=UTC and once under
 * TZ=Europe/Budapest (a DST zone), and checks them against independent references:
 *   - mesocycle derivation (runs of 1..52 weeks; 2, 5, 9 and 25 spelled out), codes and numbering
 *   - week <-> date mapping (every day of three season shapes, +-14 days), week starts are Mondays, DST-safe
 *   - weeksForRange vs ADA's own overlap rule (getWeeksForDateRange in fencing/coach-desktop.html)
 *   - mesoMatches (valid / gap / overlap / wrong phase / out of range / season reset)
 *   - planned load = sum(duration x rpe) over Mon..Sun, rest and missing fields count as 0
 * Further sections (the updatedAt conflict check, per-save field isolation) are added with the editing code.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const cp = require('child_process');

if (!process.env.PER_TZ_CHILD) {
  let failed = 0;
  for (const tz of ['UTC', 'Europe/Budapest']) {
    const r = cp.spawnSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { PER_TZ_CHILD: '1', TZ: tz }), stdio: 'inherit' });
    if (r.status !== 0) failed++;
  }
  process.exit(failed ? 1 : 0);
}

const html = fs.readFileSync(path.resolve(__dirname, '..', 'fencing-hub/periodization/season/index.html'), 'utf8');
const js = html.match(/<script>([\s\S]*?)<\/script>/g).map(x => x.replace(/<\/?script>/g, '')).filter(x => x.indexOf('SEASON TIMELINE') > -1)[0];
const a = js.indexOf('var NUM_WEEKS');
const b = js.indexOf('/* ───────── state');
if (a < 0 || b < 0) throw new Error('could not find the pure-logic section in the page');
const ctx = vm.createContext({ Number, Math, Date, String, Array, Object, parseInt });
vm.runInContext(js.slice(a, b), ctx);
const F = ctx;

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log('FAIL  ' + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail))); } };
const tz = process.env.TZ;

/* ───────── mesocycle derivation ───────── */
function phasesWith(runs) {                       // runs: [[phase, length], ...] from week 0, rest 'none'
  const p = []; runs.forEach(r => { for (let i = 0; i < r[1]; i++) p.push(r[0]); });
  while (p.length < 52) p.push('none');
  return p;
}
const sizes = bl => bl.map(x => x.endWeek - x.startWeek + 1);
const one = (n) => F.deriveMesocycles(phasesWith([['prep', n]]));
check('run of 2 -> one block of 2', JSON.stringify(sizes(one(2))) === '[2]', sizes(one(2)));
check('run of 5 -> one block of 5', JSON.stringify(sizes(one(5))) === '[5]', sizes(one(5)));
check('run of 6 -> one block of 6', JSON.stringify(sizes(one(6))) === '[6]');
check('run of 9 -> two blocks 5+4', JSON.stringify(sizes(one(9))) === '[5,4]', sizes(one(9)));
check('run of 25 -> five blocks of 5', JSON.stringify(sizes(one(25))) === '[5,5,5,5,5]', sizes(one(25)));
check('run of 9: codes GP-1, GP-2 and contiguous weeks', JSON.stringify(one(9).map(x => [x.code, x.startWeek, x.endWeek])) === '[["GP-1",0,4],["GP-2",5,8]]', one(9));
check('run of 25: weeks 0..24 covered exactly once, in order', (() => { const bl = one(25); let w = 0; return bl.every(x => x.startWeek === w && (w = x.endWeek + 1)) && w === 25; })());
for (let n = 1; n <= 52; n++) {
  const bl = one(n), sz = sizes(bl), sum = sz.reduce((x, y) => x + y, 0);
  const okSizes = n <= 6 ? (sz.length === 1 && sz[0] === n) : sz.every(x => x >= 3 && x <= 6) && Math.max.apply(null, sz) - Math.min.apply(null, sz) <= 1;
  if (sum !== n || !okSizes) check('every run length 1..52 (n=' + n + ')', false, sz);
}
check('every run length 1..52 yields blocks that sum to the run, 3..6 weeks each (1..6 stay whole)', true);
const full = F.deriveMesocycles(phasesWith([['off', 3], ['prep', 8], ['phys', 5], ['precomp', 3], ['comp', 4], ['trans', 2]]));
check('codes: OFF, GP-1/2, SP-1, PC-1, C-1, T-1', JSON.stringify(full.map(x => x.code)) === '["OFF","GP-1","GP-2","SP-1","PC-1","C-1","T-1"]', full.map(x => x.code));
const split = F.deriveMesocycles(phasesWith([['comp', 3], ['none', 2], ['comp', 3]]));
check('same phase after a gap keeps counting: C-1, C-2 (none weeks get no block)', JSON.stringify(split.map(x => [x.code, x.startWeek, x.endWeek])) === '[["C-1",0,2],["C-2",5,7]]', split);
const offs = F.deriveMesocycles(phasesWith([['off', 2], ['prep', 2], ['off', 2]]));
check('two off runs -> OFF-1, OFF-2', JSON.stringify(offs.filter(x => x.phase === 'off').map(x => x.code)) === '["OFF-1","OFF-2"]');
check('all-none season -> no blocks', F.deriveMesocycles(phasesWith([])).length === 0);
check('derived blocks always match their own phases', [[['prep', 9], ['comp', 25]], [['off', 52]], [['trans', 1], ['phys', 7], ['none', 3], ['prep', 6]]].every(r => { const p = phasesWith(r); return F.mesoMatches(F.deriveMesocycles(p), p); }));

/* ───────── mesoMatches ───────── */
const P = phasesWith([['prep', 6], ['comp', 4]]);
const good = [{ phase: 'prep', startWeek: 0, endWeek: 5 }, { phase: 'comp', startWeek: 6, endWeek: 9 }];
check('mesoMatches: valid', F.mesoMatches(good, P) === true);
check('mesoMatches: split blocks still valid', F.mesoMatches([{ phase: 'prep', startWeek: 0, endWeek: 2 }, { phase: 'prep', startWeek: 3, endWeek: 5 }, good[1]], P) === true);
check('mesoMatches: gap inside a phase run -> false', F.mesoMatches([{ phase: 'prep', startWeek: 0, endWeek: 2 }, { phase: 'prep', startWeek: 4, endWeek: 5 }, good[1]], P) === false);
check('mesoMatches: overlap -> false', F.mesoMatches([{ phase: 'prep', startWeek: 0, endWeek: 3 }, { phase: 'prep', startWeek: 3, endWeek: 5 }, good[1]], P) === false);
check('mesoMatches: block over the wrong phase -> false', F.mesoMatches([{ phase: 'prep', startWeek: 0, endWeek: 6 }, { phase: 'comp', startWeek: 7, endWeek: 9 }], P) === false);
check('mesoMatches: uncovered phased week -> false', F.mesoMatches([good[0]], P) === false);
check('mesoMatches: out of range / bad numbers -> false', [{ phase: 'prep', startWeek: -1, endWeek: 5 }, { phase: 'prep', startWeek: 0, endWeek: 52 }, { phase: 'prep', startWeek: 3, endWeek: 2 }, { phase: 'prep', startWeek: 0.5, endWeek: 5 }].every(bad => F.mesoMatches([bad, good[1]], P) === false));
check('mesoMatches: after a season reset (phases all none) saved blocks no longer match', F.mesoMatches(good, phasesWith([])) === false);
check('mesoMatches: not an array -> false', F.mesoMatches(null, P) === false && F.mesoMatches({}, P) === false);

/* ───────── week <-> date mapping, against an independent UTC-day reference ───────── */
const SEASONS = ['2026-03-02', '2026-03-04', '2026-10-05', '2026-03-08', '2026-01-01'];   // Mon, Wed, Mon, Sun, Thu
const isoOf = u => new Date(u).toISOString().slice(0, 10);
let n = 0, bad = 0;
SEASONS.forEach(start => {
  const [y, m, d] = start.split('-').map(Number);
  const dowUTC = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const monUTC = Date.UTC(y, m - 1, d - ((dowUTC + 6) % 7));
  // week starts are Mondays and = Monday anchor + 7w calendar days
  for (let w = 0; w < 52; w++) {
    const ws = F.weekStartDate(start, w), we = F.weekEndDate(start, w);
    const exp = isoOf(monUTC + w * 7 * 86400000);
    n++; if (F.toISO(ws) !== exp || ws.getDay() !== 1 || F.toISO(we) !== isoOf(monUTC + (w * 7 + 6) * 86400000) || we.getDay() !== 0) { bad++; if (bad < 4) console.log('  week start mismatch', start, w, F.toISO(ws), exp); }
  }
  // date -> week index, unclamped, for every day of the season +- 14
  for (let k = -14 * 1; k < 52 * 7 + 14; k++) {
    const iso = isoOf(monUTC + k * 86400000);
    const exp = Math.floor(k / 7);
    n++; if (F.weekIndexForDate(start, iso) !== exp) { bad++; if (bad < 4) console.log('  index mismatch', start, iso, F.weekIndexForDate(start, iso), exp); }
    const cw = F.currentWeek(start, iso);
    n++; if (cw !== (exp >= 0 && exp < 52 ? exp : null)) { bad++; if (bad < 4) console.log('  currentWeek mismatch', start, iso, cw); }
  }
});
check('week starts are Mondays and date->week matches the reference (' + SEASONS.length + ' seasons, ' + n + ' checks, TZ=' + tz + ')', bad === 0, bad);

/* ───────── weeksForRange vs ADA's overlap rule (getWeeksForDateRange) ───────── */
function adaWeeks(start, from, to) {            // verbatim shape of fencing/coach-desktop.html getWeeksForDateRange
  const anchor = F.seasonAnchor(start), sd = F.parseISO(from), ed = F.parseISO(to), out = [];
  for (let w = 0; w < 52; w++) {
    const wStart = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + w * 7);
    const wEnd = new Date(wStart); wEnd.setDate(wEnd.getDate() + 6);
    if (wEnd >= sd && wStart <= ed) out.push(w);
  }
  return out;
}
let rn = 0, rbad = 0;
SEASONS.slice(0, 3).forEach(start => {
  const [y, m, d] = start.split('-').map(Number);
  const base = Date.UTC(y, m - 1, d);
  for (let off = -20; off < 52 * 7 + 20; off += 3) for (const len of [0, 1, 2, 6, 7, 8, 15, 400]) {
    const from = isoOf(base + off * 86400000), to = isoOf(base + (off + len) * 86400000);
    rn++;
    if (JSON.stringify(F.weeksForRange(start, from, to)) !== JSON.stringify(adaWeeks(start, from, to))) { rbad++; if (rbad < 4) console.log('  range mismatch', start, from, to, F.weeksForRange(start, from, to), adaWeeks(start, from, to)); }
  }
});
check('weeksForRange equals ADA getWeeksForDateRange (' + rn + ' ranges incl. Sun/Mon edges and out-of-season)', rbad === 0, rbad);
check('a Sunday-only competition lands in that week; Monday-only in the next', JSON.stringify(F.weeksForRange('2026-03-02', '2026-03-08', '2026-03-08')) === '[0]' && JSON.stringify(F.weeksForRange('2026-03-02', '2026-03-09', '2026-03-09')) === '[1]');
check('a range wholly outside the season has no weeks', F.weeksForRange('2026-03-02', '2025-01-01', '2025-01-10').length === 0 && F.weeksForRange('2026-03-02', '2028-01-01', '2028-01-10').length === 0);

/* ───────── phases normalisation + planned load ───────── */
const mapPh = F.normalizePhases({ 0: 'prep', 1: 'comp', 5: 'bogus' });
check('normalizePhases: index map -> 52-array, unknown -> none', mapPh.length === 52 && mapPh[0] === 'prep' && mapPh[1] === 'comp' && mapPh[5] === 'none' && mapPh[51] === 'none');
check('normalizePhases: null -> 52 x none', F.normalizePhases(null).every(x => x === 'none') && F.normalizePhases(null).length === 52);
const plan = { Mon: [{ duration: 60, rpe: 5 }, { duration: 30, rpe: 4 }], Tue: [{ id: 'rest', type: 'rest', duration: 0, rpe: 0 }], Wed: [{ duration: 45 }], Thu: [{ rpe: 7 }], Sat: [{ duration: 90, rpe: 8 }], Funday: [{ duration: 999, rpe: 9 }] };
check('plannedLoad = sum(duration x rpe) over Mon..Sun; rest/missing = 0; other keys ignored', F.plannedLoad(plan) === 60 * 5 + 30 * 4 + 90 * 8, F.plannedLoad(plan));
check('plannedLoad of nothing is 0', F.plannedLoad(null) === 0 && F.plannedLoad({}) === 0);

console.log('test-periodization [' + tz + ']: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
