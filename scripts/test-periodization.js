#!/usr/bin/env node
/**
 * Scripted tests for the Fencing Hub season timeline (fencing-hub/periodization/season/index.html). Node built-ins only.
 *
 *   node scripts/test-periodization.js
 *
 * Runs the REAL pure functions extracted from the page (not a reimplementation), once under TZ=UTC and once under
 * TZ=Europe/Budapest (a DST zone), and checks them against independent references:
 *   - mesocycle derivation (runs of 1..52 weeks; 2, 5, 9 and 25 spelled out), codes and numbering
 *   - week <-> date mapping (every day of three season shapes, +-14 days), week starts are Sundays (fencing WEEK_START = 0), DST-safe
 *   - weeksForRange vs ADA's own overlap rule (getWeeksForDateRange in fencing/coach-desktop.html)
 *   - mesoMatches (valid / gap / overlap / wrong phase / out of range / season reset)
 *   - planned load = sum(duration x rpe) over Sun..Sat, rest and missing fields count as 0
 * Editing: the updatedAt conflict check, each save writing only its own field (+updatedAt/updatedBy, never weekEvents),
 *   split/merge validity (incl. 400 random operations), the SOTC camp warning, validation and phase painting.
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
// Season shapes: Mon, Wed, Mon, Sun, Thu starts, plus the DST days themselves (Europe/Budapest: spring forward Sun 2026-03-29,
// fall back Sun 2026-10-25) - a Sunday start ON a change day, a Wednesday start the week of one, and seasons that cross both.
const SEASONS = ['2026-03-02', '2026-03-04', '2026-10-05', '2026-03-08', '2026-01-01', '2026-03-29', '2026-10-25', '2026-03-25', '2026-10-21', '2026-12-30'];
const isoOf = u => new Date(u).toISOString().slice(0, 10);
let n = 0, bad = 0;
SEASONS.forEach(start => {
  const [y, m, d] = start.split('-').map(Number);
  const dowUTC = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const sunUTC = Date.UTC(y, m - 1, d - dowUTC);                 // the Sunday on or before the start
  // week starts are Sundays (getDay 0), end on Saturdays (6), and = Sunday anchor + 7w calendar days
  for (let w = 0; w < 52; w++) {
    const ws = F.weekStartDate(start, w), we = F.weekEndDate(start, w);
    const exp = isoOf(sunUTC + w * 7 * 86400000);
    n++; if (F.toISO(ws) !== exp || ws.getDay() !== 0 || F.toISO(we) !== isoOf(sunUTC + (w * 7 + 6) * 86400000) || we.getDay() !== 6) { bad++; if (bad < 4) console.log('  week start mismatch', start, w, F.toISO(ws), exp); }
  }
  // date -> week index, unclamped, for every day of the season +- 14
  for (let k = -14 * 1; k < 52 * 7 + 14; k++) {
    const iso = isoOf(sunUTC + k * 86400000);
    const exp = Math.floor(k / 7);
    n++; if (F.weekIndexForDate(start, iso) !== exp) { bad++; if (bad < 4) console.log('  index mismatch', start, iso, F.weekIndexForDate(start, iso), exp); }
    const cw = F.currentWeek(start, iso);
    n++; if (cw !== (exp >= 0 && exp < 52 ? exp : null)) { bad++; if (bad < 4) console.log('  currentWeek mismatch', start, iso, cw); }
  }
});
check('week starts are Sundays (Sun-Sat) and date->week matches the reference (' + SEASONS.length + ' seasons, ' + n + ' checks, TZ=' + tz + ')', bad === 0, bad);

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
// 2026-03-01 is a Sunday: the week that starts that Sunday is week 0 (Sun 03-01 .. Sat 03-07); a Saturday-only competition
// is still in it, a Sunday-only competition lands in the NEXT week (the one that starts that Sunday).
check('a Sunday-only competition lands in the week that starts that Sunday; Saturday-only in the week before', JSON.stringify(F.weeksForRange('2026-03-01', '2026-03-08', '2026-03-08')) === '[1]' && JSON.stringify(F.weeksForRange('2026-03-01', '2026-03-07', '2026-03-07')) === '[0]' && JSON.stringify(F.weeksForRange('2026-03-01', '2026-03-01', '2026-03-01')) === '[0]');
check('a Wednesday season start (2026-03-04) has week 0 = Sun 2026-03-01 .. Sat 2026-03-07', F.toISO(F.weekStartDate('2026-03-04', 0)) === '2026-03-01' && F.toISO(F.weekEndDate('2026-03-04', 0)) === '2026-03-07');
check('a Sunday-and-Monday competition spans two weeks (Sat..Sun -> weeks 0 and 1)', JSON.stringify(F.weeksForRange('2026-03-01', '2026-03-07', '2026-03-08')) === '[0,1]');
check('a range wholly outside the season has no weeks', F.weeksForRange('2026-03-02', '2025-01-01', '2025-01-10').length === 0 && F.weeksForRange('2026-03-02', '2028-01-01', '2028-01-10').length === 0);

/* ───────── phases normalisation + planned load ───────── */
const mapPh = F.normalizePhases({ 0: 'prep', 1: 'comp', 5: 'bogus' });
check('normalizePhases: index map -> 52-array, unknown -> none', mapPh.length === 52 && mapPh[0] === 'prep' && mapPh[1] === 'comp' && mapPh[5] === 'none' && mapPh[51] === 'none');
check('normalizePhases: null -> 52 x none', F.normalizePhases(null).every(x => x === 'none') && F.normalizePhases(null).length === 52);
const plan = { Mon: [{ duration: 60, rpe: 5 }, { duration: 30, rpe: 4 }], Tue: [{ id: 'rest', type: 'rest', duration: 0, rpe: 0 }], Wed: [{ duration: 45 }], Thu: [{ rpe: 7 }], Sat: [{ duration: 90, rpe: 8 }], Funday: [{ duration: 999, rpe: 9 }] };
check('plannedLoad = sum(duration x rpe) over Sun..Sat; rest/missing = 0; other keys ignored', F.plannedLoad(plan) === 60 * 5 + 30 * 4 + 90 * 8, F.plannedLoad(plan));
check('plannedLoad of nothing is 0', F.plannedLoad(null) === 0 && F.plannedLoad({}) === 0);

/* ───────── ADA fencing pages vs the hub: the REAL functions from coach-desktop.html / coach-mobile.html ───────── */
function grabFn(src, name) {                       // source of `function name(...) { ... }` by brace matching
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('function not found: ' + name);
  let j = src.indexOf('{', i), depth = 0;
  for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}' && --depth === 0) break; }
  return src.slice(i, j + 1);
}
function grabLine(src, re) { const m = src.match(re); if (!m) throw new Error('line not found: ' + re); return m[0]; }
const readFencing = f => fs.readFileSync(path.resolve(__dirname, '..', 'fencing', f), 'utf8');
function adaContext(code) {                        // a sandbox whose `new Date()` follows ctx.__now
  const c = { Number, Math, String, Array, Object, parseInt, __now: 0 };
  c.Date = class extends Date { constructor(...a) { if (a.length === 0) super(c.__now); else super(...a); } static now() { return c.__now; } };
  vm.createContext(c); vm.runInContext(code, c); return c;
}
const deskSrc = readFencing('coach-desktop.html'), mobSrc = readFencing('coach-mobile.html');
const desk = adaContext(['function pad(n) { return String(n).padStart(2, "0"); } var NUM_WEEKS = 52; var CURRENT_WEEK = 0; var seasonStartDate = null;', grabLine(deskSrc, /const WEEK_START = 0;/), 'var _seasonWeekAnchor = null;',
  ['toISO', 'parseLocalDate', 'daysBetweenLocalDates', 'getSeasonWeekAnchor', 'getWeekStartDate', 'getWeeksForDateRange', 'computeCurrentWeek'].map(f => grabFn(deskSrc, f)).join('\n')].join('\n'));
const mob = adaContext(['function pad(n) { return String(n).padStart(2, "0"); } var NUM_WEEKS = 52; var SEASON_CURRENT_WEEK = 0; var seasonStartDate = null; var coach = {}; var weekOffset = 0;', grabLine(mobSrc, /const WEEK_START = 0;/), grabLine(mobSrc, /const WEEK_DAY_KEYS = [^\n]*/), 'var _seasonWeekAnchor = null;',
  ['p2', 'toISO', 'parseLocalDate', 'weekAnchorOf', 'dayKeyOf', 'daysBetweenLocalDates', 'getWeekIdxForDate', 'getSeasonWeekAnchor', 'computeCurrentSeasonWeek', 'getWeeksForDateRange', 'getAllWeeks', 'getWeekDates'].map(f => grabFn(mobSrc, f)).join('\n')].join('\n'));
let an = 0, abad = 0;
const abadReport = (what, a, b) => { abad++; if (abad < 6) console.log('  ADA mismatch', what, JSON.stringify(a), JSON.stringify(b)); };
SEASONS.forEach(start => {
  const [y, m, d] = start.split('-').map(Number);
  const base = Date.UTC(y, m - 1, d);
  desk.seasonStartDate = new Date(y, m - 1, d); desk._seasonWeekAnchor = null;
  mob.seasonStartDate = new Date(y, m - 1, d); mob._seasonWeekAnchor = null; mob.coach = { seasonStart: start };
  const weeks = mob.getAllWeeks();
  for (let w = 0; w < 52; w++) {
    const hs = F.toISO(F.weekStartDate(start, w)), he = F.toISO(F.weekEndDate(start, w));
    an++; if (desk.toISO(desk.getWeekStartDate(w)) !== hs) abadReport('desktop week start', start + ' w' + w, hs);
    an++; if (weeks[w].ws !== hs || weeks[w].we !== he) abadReport('mobile getAllWeeks', start + ' w' + w, [weeks[w].ws, hs]);
  }
  for (let off = -20; off < 52 * 7 + 20; off += 3) for (const len of [0, 1, 2, 6, 7, 8, 15]) {   // competition / camp ranges, incl. Sun and Sat edges
    const from = isoOf(base + off * 86400000), to = isoOf(base + (off + len) * 86400000), hub = JSON.stringify(F.weeksForRange(start, from, to));
    an++; if (JSON.stringify(desk.getWeeksForDateRange(from, to)) !== hub) abadReport('desktop weeks for range', [start, from, to], hub);
    an++; if (JSON.stringify(mob.getWeeksForDateRange(from, to)) !== hub) abadReport('mobile weeks for range', [start, from, to], hub);
  }
  for (let k = -14; k < 52 * 7 + 14; k++) {                    // every day: date -> week index, "current week", at three times of day
    const iso = isoOf(base + k * 86400000), idx = F.weekIndexForDate(start, iso), clamp = Math.max(0, Math.min(51, idx));
    an++; if (mob.getWeekIdxForDate(iso) !== Math.max(0, idx)) abadReport('mobile getWeekIdxForDate', [start, iso], idx);
    const [yy, mm, dd] = iso.split('-').map(Number);
    for (const [hh, mi] of [[0, 30], [12, 0], [23, 55]]) {
      desk.__now = mob.__now = new Date(yy, mm - 1, dd, hh, mi).getTime();
      desk.computeCurrentWeek(); mob.computeCurrentSeasonWeek();
      an += 2; if (desk.CURRENT_WEEK !== clamp) abadReport('desktop computeCurrentWeek ' + hh + ':' + mi, [start, iso, desk.CURRENT_WEEK], clamp);
      if (mob.SEASON_CURRENT_WEEK !== clamp) abadReport('mobile computeCurrentSeasonWeek ' + hh + ':' + mi, [start, iso, mob.SEASON_CURRENT_WEEK], clamp);
    }
    if (k % 5 === 0) {                                          // the 7-day weekly view: Sun..Sat of the current week
      mob.weekOffset = 0; const wd = mob.getWeekDates(0), wIdx = Math.max(0, idx), startD = F.toISO(F.weekStartDate(start, wIdx));
      an++; if (wd.length !== 7 || wd[0] !== startD || new Date(wd[0] + 'T12:00:00').getDay() !== 0 || new Date(wd[6] + 'T12:00:00').getDay() !== 6) abadReport('mobile getWeekDates(0)', [start, iso, wd], startD);
    }
  }
});
check('ADA desktop + mobile week functions equal the hub Season page (week starts, ranges, current week at 00:30/12:00/23:55, getWeekDates Sun..Sat) - ' + an + ' checks, TZ=' + tz, abad === 0, abad);
check('mobile dayKeyOf maps getDay() to the stored plan keys Sun..Sat; weekAnchorOf is the Sunday on or before',
  [0, 1, 2, 3, 4, 5, 6].every(k => mob.dayKeyOf(new Date(2026, 2, 1 + k)) === ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][k]) && mob.toISO(mob.weekAnchorOf(new Date(2026, 2, 7))) === '2026-03-01' && mob.toISO(mob.weekAnchorOf(new Date(2026, 2, 8))) === '2026-03-08');

/* athlete.html (buildWeekDatesOffset / weekDayIdx) and the Attendance Reports "This week" range (periodRange('week')) */
const athSrc = readFencing('athlete.html');
const ath = adaContext(['var _seasonWeekAnchor = null; var _seasonBaseWeekIdx = 0;', grabLine(athSrc, /const WEEK_START=0;/), grabLine(athSrc, /function weekAnchorOf\(d\)\{[^\n]*\}/), grabLine(athSrc, /function weekDayIdx\(d\)\{[^\n]*\}/),
  grabLine(athSrc, /function p2\(n\)\{[^\n]*\}/), grabLine(athSrc, /function toISO\(d\)\{[^\n]*\}/), grabFn(athSrc, 'buildWeekDatesOffset')].join('\n'));
const repSrc = fs.readFileSync(path.resolve(__dirname, '..', 'fencing-hub/attendance/reports/index.html'), 'utf8');
const rep = adaContext(['function pad(n) { return String(n).padStart(2, "0"); }', grabLine(repSrc, /function toISO\(d\) \{[^\n]*\}/), grabFn(repSrc, 'periodRange')].join('\n'));
let tn = 0, tbad = 0;
SEASONS.forEach(start => {
  const [y, m, d] = start.split('-').map(Number);
  const anchor = new Date(y, m - 1, d); anchor.setDate(anchor.getDate() - anchor.getDay());
  ath._seasonWeekAnchor = anchor;
  for (let k = -3; k < 52; k++) {                                // week k of the season, Sun..Sat, via the athlete page's own function
    ath._seasonBaseWeekIdx = 0; const dates = ath.buildWeekDatesOffset(k);
    const wi = Math.max(0, k), exp = F.toISO(F.weekStartDate(start, wi));
    tn++; if (dates.length !== 7 || F.toISO(dates[0]) !== exp || dates[0].getDay() !== 0 || dates[6].getDay() !== 6 || F.toISO(dates[6]) !== F.toISO(F.weekEndDate(start, wi))) { tbad++; if (tbad < 4) console.log('  athlete week mismatch', start, k, dates.map(F.toISO)); }
  }
});
for (let k = 0; k < 800; k++) {                                  // every day over ~2 years, at 00:30 and 23:55: weekday index and the Reports "This week"
  const day = new Date(2026, 0, 1 + k);
  for (const [hh, mi] of [[0, 30], [23, 55]]) {
    ath.__now = rep.__now = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hh, mi).getTime();
    const r = rep.periodRange('week'), first = F.parseISO(r[0]), last = F.parseISO(r[1]), today = F.toISO(day);
    tn += 2;
    if (first.getDay() !== 0 || last.getDay() !== 6 || F.daysBetween(first, last) !== 6 || !(r[0] <= today && today <= r[1])) { tbad++; if (tbad < 4) console.log('  reports week mismatch', today, r); }
    if (ath.weekDayIdx(new Date(ath.__now)) !== day.getDay()) { tbad++; if (tbad < 4) console.log('  athlete weekDayIdx mismatch', today); }
  }
}
/* athlete seasonMaxOffsetFor / addDaysLocal: whole weeks from today's local midnight to the season end, DST-safe, at three times of day */
const ath2 = adaContext([grabLine(athSrc, /function p2\(n\)\{[^\n]*\}/), grabFn(athSrc, 'daysBetweenLocalDates'), grabLine(athSrc, /function seasonMaxOffsetFor\(end,todayMidnight\)\{[^\n]*\}/), grabLine(athSrc, /function addDaysLocal\(d,n\)\{[^\n]*\}/)].join('\n'));
let mn2 = 0, mbad = 0;
SEASONS.forEach(start => {
  const [y, m, d] = start.split('-').map(Number);
  const end = new Date(y, m - 1, d + 52 * 7);                    // season end = start + 52 weeks (local midnight)
  for (let k = -10; k < 52 * 7 + 20; k++) {
    const day = new Date(y, m - 1, d + k), midnight = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    const ref = Math.floor((Date.UTC(y, m - 1, d + 52 * 7) - Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())) / 86400000 / 7) + 1;   // independent UTC-day reference
    mn2++; if (ath2.seasonMaxOffsetFor(end, midnight) !== ref) { mbad++; if (mbad < 4) console.log('  seasonMaxOffset mismatch', start, k, ath2.seasonMaxOffsetFor(end, midnight), ref); }
    const plus = ath2.addDaysLocal(midnight, 120), exp = new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate() + 120)).toISOString().slice(0, 10);
    mn2++; if (plus.getFullYear() + '-' + String(plus.getMonth() + 1).padStart(2, '0') + '-' + String(plus.getDate()).padStart(2, '0') !== exp) { mbad++; if (mbad < 4) console.log('  addDaysLocal mismatch', start, k); }
  }
});
check('athlete seasonMaxOffset / default checkins end are DST-safe (' + mn2 + ' checks across DST seasons, TZ=' + tz + ')', mbad === 0, mbad);
check('athlete page (Sun..Sat dates, weekday index) and Reports "This week" (Sun..Sat containing today) - ' + tn + ' checks, TZ=' + tz, tbad === 0, tbad);

/* ───────── editing: conflict check, per-save field isolation, split/merge validity, camp warning ───────── */
const snapOf = (data) => ({ exists: data !== null, data: () => data });
check('isStale: same updatedAt -> not stale', F.isStale('2026-01-01T00:00:00.000Z', snapOf({ updatedAt: '2026-01-01T00:00:00.000Z' })) === false);
check('isStale: updatedAt moved -> stale', F.isStale('2026-01-01T00:00:00.000Z', snapOf({ updatedAt: '2026-01-02T00:00:00.000Z' })) === true);
check('isStale: doc deleted -> stale', F.isStale('2026-01-01T00:00:00.000Z', snapOf(null)) === true);
check('isStale: neither side has updatedAt -> not stale', F.isStale(null, snapOf({})) === false && F.isStale(undefined, snapOf({ name: 'x' })) === false);
check('isStale: loaded without updatedAt but ADA has since stamped one -> stale', F.isStale(null, snapOf({ updatedAt: '2026-01-02T00:00:00.000Z' })) === true);
check('isStale: loaded with updatedAt but the doc has none now -> stale', F.isStale('2026-01-01T00:00:00.000Z', snapOf({})) === true);

function fakeStore(initial) {
  const st = { doc: JSON.parse(JSON.stringify(initial)), calls: [], failUpdate: false, exists: true, concurrent: null, committing: false };
  const ref = {
    get: async () => { st.calls.push(['get']); return { exists: st.exists, data: () => JSON.parse(JSON.stringify(st.doc)) }; },
    update: async (u) => { if (!st.committing) throw new Error('direct update() outside a transaction'); st.calls.push(['update', JSON.parse(JSON.stringify(u))]); if (st.failUpdate) throw new Error('boom'); Object.assign(st.doc, JSON.parse(JSON.stringify(u))); },
    set: async () => { st.calls.push(['set']); }
  };
  /* a transaction like Firestore's: reads inside the callback, writes are staged and applied at commit; a throw aborts (nothing written);
     st.concurrent = an updatedAt another writer sets after the first attempt's reads -> the callback is re-run, as Firestore does */
  ctx.window = { db: { runTransaction: async (fn) => {
    for (let attempt = 0; attempt < 5; attempt++) {
      st.calls.push(['tx']); const staged = [];
      await fn({ get: (r) => r.get(), update: (r, u) => { staged.push([r, u]); } });
      if (st.concurrent && attempt === 0) { st.doc.updatedAt = st.concurrent; st.concurrent = null; st.calls.push(['retry']); continue; }
      st.committing = true; try { for (const [r, u] of staged) await r.update(u); } finally { st.committing = false; }
      return;
    }
  } } };
  ctx.tplCol = () => ({ doc: (id) => { st.calls.push(['doc', id]); return ref; } });
  return st;
}
const T0 = '2026-01-01T00:00:00.000Z';
const baseDoc = { name: 'Senior Plan', team: 'Senior', isDefault: false, startDate: '2026-03-02', endDate: '2027-03-01', weekPhases: phasesWith([['prep', 5]]), weekEvents: { 3: { type: 'competition', competitionId: 'c1' } },
  competitions: [{ id: 'c1', title: 'Open', startDate: '2026-04-01', endDate: '2026-04-02', importance: 3, mystery: 'keep' }], camps: [], mesocycles: [], updatedAt: T0, updatedBy: 'ada-user', createdAt: '2025-12-01T00:00:00.000Z' };
const isoRe = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const FIELD_VALUES = {
  weekPhases: phasesWith([['comp', 7]]),
  competitions: [{ id: 'c1', title: 'Open 2', startDate: '2026-04-01', endDate: '2026-04-02', importance: 4, priority: 'A', mystery: 'keep' }],
  camps: [{ id: 'k1', title: 'Camp', startDate: '2026-05-04', endDate: '2026-05-08', type: 'national' }],
  mesocycles: F.mesosFromSuggestion(phasesWith([['prep', 5]]))
};
(async () => {
  for (const field of ['weekPhases', 'competitions', 'camps', 'mesocycles']) {
    const st = fakeStore(baseDoc); ctx.model = { tpl: { id: 'T1' }, loadedUpdatedAt: T0 }; ctx.user = { uid: 'coach-1' };
    const r = await F.saveField(field, FIELD_VALUES[field]);
    const ups = st.calls.filter(c => c[0] === 'update');
    check('save ' + field + ': ok, exactly one update() and no set()', r.ok === true && ups.length === 1 && !st.calls.some(c => c[0] === 'set'), st.calls.map(c => c[0]));
    check('save ' + field + ': one transaction: re-read the doc inside it, then update (doc,tx,get,update)', st.calls.map(c => c[0]).join() === 'doc,tx,get,update', st.calls.map(c => c[0]));
    const keys = Object.keys(ups[0][1]).sort().join();
    check('save ' + field + ': update() keys are exactly [' + field + ', updatedAt, updatedBy]', keys === [field, 'updatedAt', 'updatedBy'].sort().join(), keys);
    check('save ' + field + ': updatedAt is an ISO string, updatedBy is the uid', isoRe.test(ups[0][1].updatedAt) && ups[0][1].updatedBy === 'coach-1' && ups[0][1].updatedAt !== T0);
    const others = Object.keys(baseDoc).filter(k => k !== field && k !== 'updatedAt' && k !== 'updatedBy');
    check('save ' + field + ': every other field of the document is untouched (weekEvents included)', others.every(k => JSON.stringify(st.doc[k]) === JSON.stringify(baseDoc[k])));
    check('save ' + field + ': model remembers the new updatedAt', ctx.model.loadedUpdatedAt === ups[0][1].updatedAt);
  }
  { const st = fakeStore(baseDoc); ctx.model = { tpl: { id: 'T1' }, loadedUpdatedAt: T0 }; ctx.user = { uid: 'u' };
    st.doc.updatedAt = '2026-02-02T00:00:00.000Z';             // ADA saved after this page loaded
    const r = await F.saveField('camps', FIELD_VALUES.camps);
    check('conflict: updatedAt moved -> not saved, reason "conflict", no update() at all', r.ok === false && r.reason === 'conflict' && !st.calls.some(c => c[0] === 'update'), r);
    check('conflict: the model keeps its old updatedAt (so a retry also conflicts)', ctx.model.loadedUpdatedAt === T0); }
  { const st = fakeStore(baseDoc); ctx.model = { tpl: { id: 'T1' }, loadedUpdatedAt: T0 }; ctx.user = { uid: 'u' };
    st.concurrent = '2026-03-03T00:00:00.000Z';               // ADA saves between this page's read and the commit -> the transaction re-runs and sees it
    const r = await F.saveField('camps', FIELD_VALUES.camps);
    check('conflict detected INSIDE the transaction (a concurrent save during it): aborted, reason "conflict", nothing written, model unchanged', r.ok === false && r.reason === 'conflict' && !st.calls.some(c => c[0] === 'update') && st.calls.filter(c => c[0] === 'tx').length === 2 && ctx.model.loadedUpdatedAt === T0, st.calls.map(c => c[0])); }
  { const st = fakeStore(baseDoc); ctx.model = { tpl: { id: 'T1' }, loadedUpdatedAt: T0 }; ctx.user = { uid: 'u' };
    st.exists = false; const r = await F.saveField('camps', []);
    check('missing doc -> not saved, reason "missing"', r.ok === false && r.reason === 'missing' && !st.calls.some(c => c[0] === 'update')); }
  { const st = fakeStore(baseDoc); ctx.model = { tpl: { id: 'T1' }, loadedUpdatedAt: T0 }; ctx.user = { uid: 'u' };
    const r = await F.saveField('weekEvents', { 3: null });
    check('weekEvents (and any field outside the four) is refused before touching Firestore', r.ok === false && r.reason === 'field' && st.calls.length === 0);
    const r2 = await F.saveField('isDefault', true); check('isDefault refused too', r2.reason === 'field' && st.calls.length === 0); }
  { const st = fakeStore(baseDoc); ctx.model = { tpl: { id: 'T1' }, loadedUpdatedAt: T0 }; ctx.user = { uid: 'u' };
    st.failUpdate = true; const r = await F.saveField('camps', []);
    check('a failing update() -> reason "error", model updatedAt unchanged', r.ok === false && r.reason === 'error' && ctx.model.loadedUpdatedAt === T0); }
  { const st = fakeStore(baseDoc); ctx.model = { tpl: { id: 'T1' }, loadedUpdatedAt: T0 }; ctx.user = { uid: 'u' };
    const r1 = await F.saveField('camps', FIELD_VALUES.camps);
    const r2 = await F.saveField('competitions', FIELD_VALUES.competitions);
    check('two saves in a row from one page both succeed (updatedAt chained)', r1.ok && r2.ok);
    st.doc.updatedAt = '2030-01-01T00:00:00.000Z';
    const r3 = await F.saveField('camps', []);
    check('a change by someone else between two saves is caught', r3.ok === false && r3.reason === 'conflict'); }
  { const u = F.buildUpdate('competitions', [{ id: 'a', result: undefined, title: 'x' }], 'u', T0);
    check('buildUpdate drops undefined values (Firestore rejects them)', !('result' in u.competitions[0]) && u.competitions[0].title === 'x'); }

  /* split / merge validity */
  const PH = phasesWith([['off', 2], ['prep', 9], ['phys', 5], ['comp', 4]]);
  const base = F.mesosFromSuggestion(PH);
  check('mesosFromSuggestion: {id, code, phase, startWeek, endWeek, objective, notes}, unique ids, matches the phases', base.every(b => ['id', 'code', 'phase', 'startWeek', 'endWeek', 'objective', 'notes'].every(k => k in b)) && new Set(base.map(b => b.id)).size === base.length && F.mesoMatches(base, PH));
  const prep = base.filter(b => b.phase === 'prep');
  let sp = F.splitMeso(base, prep[0].id, prep[0].startWeek + 2);
  check('split: ok, still valid (no overlap, no gap, same phase), one more block', sp.ok && sp.blocks.length === base.length + 1 && F.mesoMatches(sp.blocks, PH), sp);
  check('split: codes renumbered in week order (GP-1, GP-2, GP-3)', JSON.stringify(sp.blocks.filter(b => b.phase === 'prep').map(b => b.code)) === '["GP-1","GP-2","GP-3"]');
  const bad = (blocks, id, at) => F.splitMeso(blocks, id, at).ok === false;
  check('split refused: at the first week of the block', bad(base, prep[0].id, prep[0].startWeek));
  check('split refused: before the block / after its end / non-integer / unknown id', bad(base, prep[0].id, prep[0].startWeek - 1) && bad(base, prep[0].id, prep[0].endWeek + 1) && bad(base, prep[0].id, 3.5) && bad(base, 'nope', 5));
  check('split allowed at the last week (second block of one week)', F.splitMeso(base, prep[0].id, prep[0].endWeek).ok === true);
  check('split: a 1-week block cannot be split', (() => { const one = F.mesosFromSuggestion(phasesWith([['prep', 1]])); return bad(one, one[0].id, 0) && bad(one, one[0].id, 1); })());
  const gp = sp.blocks.filter(b => b.phase === 'prep');
  let mg = F.mergeMesos(sp.blocks, gp[0].id, gp[1].id);
  check('merge: neighbours of the same phase -> valid again, one block less', mg.ok && mg.blocks.length === base.length && F.mesoMatches(mg.blocks, PH));
  check('merge: objective and notes of both are kept (joined)', (() => { const a = sp.blocks.map(b => b.id === gp[0].id ? Object.assign({}, b, { objective: 'A', notes: 'n1' }) : b.id === gp[1].id ? Object.assign({}, b, { objective: 'B', notes: 'n2' }) : b); const m = F.mergeMesos(a, gp[0].id, gp[1].id); const b0 = m.blocks.filter(b => b.id === gp[0].id)[0]; return b0.objective === 'A / B' && b0.notes === 'n1 / n2'; })());
  check('merge refused: not adjacent (gp-1 + gp-3)', F.mergeMesos(sp.blocks, gp[0].id, gp[2].id).ok === false);
  check('merge refused: different phases (last prep + first phys)', F.mergeMesos(base, prep[prep.length - 1].id, base.filter(b => b.phase === 'phys')[0].id).ok === false);
  check('merge refused: wrong order (B before A) and unknown ids', F.mergeMesos(sp.blocks, gp[1].id, gp[0].id).ok === false && F.mergeMesos(sp.blocks, 'x', gp[0].id).ok === false);
  check('nextMergeable finds the following same-phase block only', F.nextMergeable(sp.blocks, gp[0]).id === gp[1].id && F.nextMergeable(base, prep[prep.length - 1]) === null);
  { let seed = 2463534242; const rnd = n => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed % n; };
    let cur = base, okAll = true, ops = 0;
    for (let i = 0; i < 400 && okAll; i++) {
      if (rnd(2)) { const b = cur[rnd(cur.length)]; const r = F.splitMeso(cur, b.id, b.startWeek + 1 + rnd(Math.max(1, b.endWeek - b.startWeek + 1))); if (r.ok) { cur = r.blocks; ops++; } }
      else { const b = cur[rnd(cur.length)]; const n = F.nextMergeable(cur, b); if (n) { const r = F.mergeMesos(cur, b.id, n.id); if (r.ok) { cur = r.blocks; ops++; } } }
      okAll = F.mesoMatches(cur, PH);
    }
    check('random splits/merges (' + ops + ' applied) always keep the blocks valid: inside 0..51, no overlap, no gap, phase-correct', okAll && ops > 100); }
  check('mesoMatches rejects a gap inside a phase run and an overlap (what split/merge must never produce)', !F.mesoMatches(base.filter((b, i) => i !== 1), PH) && !F.mesoMatches(base.map((b, i) => i === 1 ? Object.assign({}, b, { startWeek: b.startWeek - 1 }) : b), PH));

  /* camp warning */
  const camp = (s, e) => ({ startDate: s, endDate: e });
  check('campDays is inclusive (1 day, 7 days, 8 days)', F.campDays(camp('2026-05-04', '2026-05-04')) === 1 && F.campDays(camp('2026-05-04', '2026-05-10')) === 7 && F.campDays(camp('2026-05-04', '2026-05-11')) === 8);
  check('campDays across a DST change in this zone stays exact', F.campDays(camp('2026-03-25', '2026-04-01')) === 8 && F.campDays(camp('2026-10-20', '2026-10-27')) === 8);
  check('camp warning: no camps / 3 short camps -> no warning', !F.campLimitExceeded([]) && !F.campLimitExceeded([camp('2026-05-04', '2026-05-10'), camp('2026-06-01', '2026-06-03'), camp('2026-07-06', '2026-07-06')]));
  check('camp warning: exactly 3 camps of exactly 7 days -> still no warning', !F.campLimitExceeded([camp('2026-05-04', '2026-05-10'), camp('2026-06-01', '2026-06-07'), camp('2026-07-06', '2026-07-12')]));
  check('camp warning: 4 camps -> warning', F.campLimitExceeded([1, 2, 3, 4].map(i => camp('2026-0' + (i + 3) + '-01', '2026-0' + (i + 3) + '-02'))) === true);
  check('camp warning: one camp of 8 days -> warning', F.campLimitExceeded([camp('2026-05-04', '2026-05-11')]) === true);
  check('camp warning: missing end date counts as 1 day; broken dates count as 0', !F.campLimitExceeded([{ startDate: '2026-05-04' }, { startDate: 'bad', endDate: 'x' }]));
  check('camp with a type: validateCamp requires national/international only for new camps', F.validateCamp({ title: 't', startDate: '2026-05-04', endDate: '2026-05-05', type: '' }, true).join() === 'type' && F.validateCamp({ title: 't', startDate: '2026-05-04', endDate: '2026-05-05', type: 'national' }, true).length === 0 && F.validateCamp({ title: 't', startDate: '2026-05-04', endDate: '2026-05-05' }, false).length === 0);
  check('validateCamp: title, dates, end before start', F.validateCamp({ title: ' ', startDate: '', endDate: '' }, false).join() === 'title,start,end' && F.validateCamp({ title: 'x', startDate: '2026-05-05', endDate: '2026-05-04' }, false).join() === 'endBefore');
  check('validateCompetition: title, start, end before start; end optional; priority A/B/C required', F.validateCompetition({ title: '', startDate: '', priority: 'A' }).join() === 'title,start' && F.validateCompetition({ title: 'x', startDate: '2026-05-05', endDate: '2026-05-01', priority: 'B' }).join() === 'endBefore' && F.validateCompetition({ title: 'x', startDate: '2026-05-05', priority: 'C' }).length === 0 && F.validateCompetition({ title: 'x', startDate: '2026-02-31', priority: 'A' }).join() === 'start');
  check('validateCompetition: a missing / empty / invalid priority is refused (the form has no importance field any more)', ['', undefined, null, 'D', 'a', 3].every(p => F.validateCompetition({ title: 'x', startDate: '2026-05-05', priority: p }).join() === 'prio'));
  /* priority A/B/C replaces importance 1-5 in the hub; importance stays in the document for ADA */
  check('save mapping: A -> importance 5, B -> 3, C -> 1', F.IMPORTANCE_FOR.A === 5 && F.IMPORTANCE_FOR.B === 3 && F.IMPORTANCE_FOR.C === 1 && Object.keys(F.IMPORTANCE_FOR).sort().join() === 'A,B,C');
  check('derivePriority: importance 5,4 -> A; 3,2 -> B; 1 -> C', [5, 4].every(n => F.derivePriority(n) === 'A') && [3, 2].every(n => F.derivePriority(n) === 'B') && F.derivePriority(1) === 'C');
  check('derivePriority: numeric strings work; missing / null / empty / junk / 0 -> C', F.derivePriority('5') === 'A' && F.derivePriority('2') === 'B' && [undefined, null, '', 'x', 0, NaN].every(v => F.derivePriority(v) === 'C'));
  check('effPrio: a stored priority wins over importance and is not "derived"', JSON.stringify(F.effPrio({ priority: 'C', importance: 5 })) === '{"p":"C","derived":false}' && JSON.stringify(F.effPrio({ priority: 'A' })) === '{"p":"A","derived":false}');
  check('effPrio: ADA-created (no priority) is derived from importance and flagged derived', JSON.stringify(F.effPrio({ importance: 4 })) === '{"p":"A","derived":true}' && JSON.stringify(F.effPrio({ importance: 2 })) === '{"p":"B","derived":true}' && JSON.stringify(F.effPrio({})) === '{"p":"C","derived":true}' && JSON.stringify(F.effPrio({ priority: '', importance: 1 })) === '{"p":"C","derived":true}');
  check('effPrio never mutates the competition (derived priority is not written until saved in the hub)', (() => { const c = { id: 'x', importance: 5 }; F.effPrio(c); return JSON.stringify(c) === '{"id":"x","importance":5}'; })());
  check('every competition derives to exactly one of A/B/C for importance 1..5 and missing (counts add up)', [1, 2, 3, 4, 5, undefined].every(n => ['A', 'B', 'C'].indexOf(F.effPrio({ importance: n }).p) > -1));

  /* phase painting */
  const p0 = phasesWith([['prep', 10]]);
  const p1 = F.paintRange(p0, 3, 6, 'comp');
  check('paintRange paints weeks 3..6 only, returns a copy', p1.slice(3, 7).every(x => x === 'comp') && p1[2] === 'prep' && p1[7] === 'prep' && p0[3] === 'prep');
  check('paintRange: reversed drag, clamping to 0..51, unknown phase ignored', JSON.stringify(F.paintRange(p0, 6, 3, 'comp')) === JSON.stringify(p1) && F.paintRange(p0, -5, 2, 'off').slice(0, 3).every(x => x === 'off') && F.paintRange(p0, 50, 99, 'trans').slice(50).every(x => x === 'trans') && F.paintRange(p0, 0, 51, 'bogus').every((x, i) => x === p0[i]) && F.paintRange(p0, 0, 51, 'none').every(x => x === 'none'));
  check('saveField weekPhases value is always 52 entries of known phases', F.paintRange(p0, 0, 51, 'phys').length === 52);
  const nr = F.renumberMesos([{ id: 'b', phase: 'comp', startWeek: 9, endWeek: 10 }, { id: 'a', phase: 'off', startWeek: 0, endWeek: 1 }, { id: 'c', phase: 'off', startWeek: 3, endWeek: 4 }, { id: 'd', phase: 'comp', startWeek: 20, endWeek: 21 }]);
  check('renumberMesos: week order, OFF-1/OFF-2 when two off blocks, C-1/C-2', nr.map(b => b.code).join() === 'OFF-1,OFF-2,C-1,C-2');
  console.log('test-periodization [' + tz + ']: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
