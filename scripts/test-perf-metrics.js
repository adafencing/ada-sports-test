#!/usr/bin/env node
/**
 * Unit test for fencing-hub/assets/hub-perf.js (Node built-ins only). Hand-worked examples for every formula, the zero-attempt and clamping edges,
 * seasonKey (incl. a season spanning both DST changes) and bout validation.
 *
 *   node scripts/test-perf-metrics.js        runs itself twice: TZ=UTC and TZ=Europe/Budapest (the only zones that can be executed in this sandbox)
 *   node scripts/test-perf-metrics.js --here runs once in the current zone
 */
'use strict';
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const { spawnSync } = require('child_process');

if (process.argv.indexOf('--here') < 0) {
  let bad = 0;
  ['UTC', 'Europe/Budapest'].forEach(tz => {
    console.log('\n=== TZ=' + tz + ' ===');
    const r = spawnSync(process.execPath, [__filename, '--here'], { env: Object.assign({}, process.env, { TZ: tz, PERF_EXPECT_TZ: tz }), stdio: 'inherit' });
    if (r.status !== 0) bad++;
  });
  process.exit(bad ? 1 : 0);
}

const ROOT = path.resolve(__dirname, '..');
const ctx = vm.createContext({ console });
['hub-constants.js', 'hub-perf.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, 'fencing-hub', 'assets', f), 'utf8'), ctx, { filename: f }));
const P = vm.runInContext('HubPerf', ctx), TARGETS = vm.runInContext('HUB_PERF_TARGETS', ctx);

let pass = 0, fail = 0;
function eq(name, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; } else { fail++; console.log('FAIL  ' + name + '\n        got  ' + g + '\n        want ' + w); }
}
const F = (a, p) => ({ att: a, pts: p });
const acts = (at, pa, co, se) => ({ attack: at, parry: pa, counter: co, second: se });
const Z = F(0, 0);
function bout(o) {
  return Object.assign({ athleteUid: 'a1', date: '2026-10-01', seasonKey: '2026-27', kind: 'training', opponent: 'X', result: 'W', scoreFor: 5, scoreAgainst: 3, actions: acts(Z, Z, Z, Z), notes: '', verified: true }, o);
}

// ---- time zone really in effect (the date tests are meaningless otherwise)
const off = new Date(2026, 0, 15).getTimezoneOffset(), offJul = new Date(2026, 6, 15).getTimezoneOffset();
eq('TZ ' + process.env.PERF_EXPECT_TZ + ' is in effect', process.env.PERF_EXPECT_TZ === 'UTC' ? [off, offJul] : [off, offJul], process.env.PERF_EXPECT_TZ === 'UTC' ? [0, 0] : [-60, -120]);

// ---- CES = round(clamp01(points / attempts) * 100)
eq('CES 10 pts / 20 att = 50', P.ces({ attack: F(10, 6), parry: F(5, 2), counter: F(4, 2), second: F(1, 0) }), 50);
eq('CES: 57 / 200 = 28.5 rounds half UP to 29', P.ces({ attack: F(200, 57), parry: Z, counter: Z, second: Z }), 29);
eq('CES: zero attempts = null (no data), not 0', P.ces(acts(Z, Z, Z, Z)), null);
eq('CES: attempts but no points = 0', P.ces({ attack: F(5, 0), parry: Z, counter: Z, second: Z }), 0);
eq('CES clamp: points 6 > attempts 4 -> 100 (never above)', P.ces({ attack: F(4, 6), parry: Z, counter: Z, second: Z }), 100);
eq('per-bout CES is clamped too (the old app stored 150)', P.boutCes(bout({ actions: acts(F(4, 6), Z, Z, Z) })), 100);
eq('per-bout CES 3/4 = 75', P.boutCes(bout({ actions: acts(F(2, 2), F(2, 1), Z, Z) })), 75);

// ---- win rate and record
const wl = (w, l) => Array.from({ length: w }, () => bout({ result: 'W' })).concat(Array.from({ length: l }, () => bout({ result: 'L', scoreFor: 3, scoreAgainst: 5 })));
eq('record 3-4', P.record(wl(3, 4)), { w: 3, l: 4 });
eq('win rate 3 of 7 = 42.857 -> 43', P.winRate(wl(3, 4)), 43);
eq('win rate 1 of 8 = 12.5 -> 13 (half up)', P.winRate(wl(1, 7)), 13);
eq('win rate 0 bouts = null', P.winRate([]), null);
eq('win rate all lost = 0', P.winRate(wl(0, 3)), 0);
eq('win rate all won = 100', P.winRate(wl(4, 0)), 100);

// ---- touches
eq('touches = all points', P.touches([bout({ actions: acts(F(5, 3), F(2, 1), Z, F(1, 1)) }), bout({ actions: acts(Z, Z, F(4, 2), Z) })]), 7);
eq('touches of nothing = 0', P.touches([]), 0);

// ---- SE(D) = round(min(1, winRate * workload) * 100), rolling 365 days D-364..D; workload = 0.4 f(bouts) + 0.3 f(lessons) + 0.3 f(touches); f(x) = 0.6 + 0.6 clamp01(x / target)
const T = { bouts: 10, lessons: 4, touches: 40 };
const D0 = '2026-12-18';                                                                   // a fixed 'today' for every window test
const inD = (o) => bout(Object.assign({ date: '2026-12-01' }, o));                         // a bout inside the window ending D0
const wlD = (w, l) => wl(w, l).map(b => Object.assign(b, { date: '2026-12-01' }));
const lesD = (n) => Array.from({ length: n }, () => '2026-12-02');
// the worked example of the old app: 40 bouts, 300 touches, 12 lessons, targets 150 / 30 / 800
// f(bouts) = 0.6 + 0.6 * 40/150 = 0.76; f(lessons) = 0.6 + 0.6 * 12/30 = 0.84; f(touches) = 0.6 + 0.6 * 300/800 = 0.825; workload = 0.304 + 0.252 + 0.2475 = 0.8035
const TG = { bouts: 150, lessons: 30, touches: 800 };
function example(wins) { const b = wlD(wins, 40 - wins); b[0].actions = acts(F(400, 300), Z, Z, Z); return b; }
eq('worked example: win rate 50% -> 0.5 * 0.8035 = 0.40175 -> 40', P.se(example(20), lesD(12), TG, D0), 40);
eq('worked example: win rate 60% -> 0.4821 -> 48', P.se(example(24), lesD(12), TG, D0), 48);
eq('worked example: win rate 75% -> 0.602625 -> 60', P.se(example(30), lesD(12), TG, D0), 60);
eq('seFrom (counts only) gives the same: 20 of 40, 12 lessons, 300 touches', P.seFrom(20, 40, 12, 300, TG), 40);
eq('worked example: the window counts are 40 bouts, 12 lessons, 300 touches, win 50%', (r => [r.bouts, r.lessons, r.touches, r.winRate, r.se])(P.rolling(example(20), lesD(12), TG, D0)), [40, 12, 300, 50, 40]);
const six = wlD(6, 4); six[0].actions = acts(F(30, 20), Z, Z, Z);                           // 20 touches
eq('SE: 6 wins of 10, 2 lessons, touches 20/40 (target 10/4/40): 0.6 * (0.4*1.2 + 0.3*0.9 + 0.3*0.9) = 0.6 * 1.02 = 0.612 -> 61', P.se(six, lesD(2), T, D0), 61);
const full = wlD(10, 0); full[0].actions = acts(F(120, 100), Z, Z, Z);                      // 100 touches, ratio 2.5 -> clamped
eq('SE clamp: all won, workload 1.2 -> min(1, 1.2) = 100', P.se(full, lesD(9), T, D0), 100);
eq('SE: 1 win, no lessons, 0 touches, target 100/100/100: 0.4*0.606 + 0.3*0.6 + 0.3*0.6 = 0.6024 -> 60 (the 0.6 floor is kept)', P.se(wlD(1, 0), [], { bouts: 100, lessons: 100, touches: 100 }, D0), 60);
const over = wlD(300, 0); over[0].actions = acts(F(900, 900), Z, Z, Z);
eq('SE: workload past every target stops at factor 1.2', P.se(over, lesD(99), { bouts: 150, lessons: 30, touches: 800 }, D0), 100);
eq('SE: no bouts = null (even with lessons)', [P.se([], lesD(5), T, D0), P.se([inD({ date: '2020-01-01' })], lesD(5), T, D0)], [null, null]);
eq('SE: missing / zero / incomplete target = null', [P.se(six, [], null, D0), P.se(six, [], { bouts: 0, lessons: 4, touches: 40 }, D0), P.se(six, [], { bouts: 10, touches: 40 }, D0), P.se(six, [], { bouts: 10, lessons: 4 }, D0)], [null, null, null, null]);
eq('SE: all lost = 0', P.se(wlD(0, 5), lesD(1), T, D0), 0);
eq('workload factor: 0 -> 0.6, half -> 0.9, full / over -> 1.2, target 0 -> 0.6', [P.workloadFactor(0, 10), P.workloadFactor(5, 10), P.workloadFactor(10, 10), P.workloadFactor(99, 10), P.workloadFactor(5, 0)].map(x => Math.round(x * 1000) / 1000), [0.6, 0.9, 1.2, 1.2, 0.6]);
eq('HUB_PERF_TARGETS: 150 / 30 / 800 for every team', ['Senior', 'U20', 'U17', 'U14'].map(t => TARGETS[t]), [0, 1, 2, 3].map(() => ({ bouts: 150, lessons: 30, touches: 800 })));
eq('win rate for SE is NOT rounded first: 7 of 12 = 0.58333 (not 0.58)', P.seFrom(7, 12, 4, 40, { bouts: 12, lessons: 4, touches: 40 }), 70);   // 0.58333 * 1.2 = 0.7

// ---- the window: 365 days D-364 .. D, both ends in
eq('window from D 2026-12-18 = 2025-12-19 (364 days back)', P.windowFrom('2026-12-18'), '2025-12-19');
eq('window edges: D-364 in, D-365 out, D in, D+1 out', ['2025-12-19', '2025-12-18', '2026-12-18', '2026-12-19'].map(d => P.inWindow(d, D0)), [true, false, true, false]);
eq('window edges on bouts: only the bout dated D-364 counts (the one dated D-365 does not)', P.rolling([inD({ date: '2025-12-19' }), inD({ date: '2025-12-18', result: 'L', scoreFor: 1, scoreAgainst: 5 })], [], TG, D0).bouts, 1);
eq('window edges on lessons: D-364 counts, D-365 does not', P.lessonCount(['2025-12-19', '2025-12-18', '2026-12-18', '2026-12-19', 'bad'], D0), 2);
// leap year: window ending 2028-03-01 (2028 is a leap year, Feb 29 exists): 365 days back = 2027-03-03 .. 2028-03-01
eq('leap year: D = 2028-03-01 -> from 2027-03-03 (Feb 29 2028 is inside)', [P.windowFrom('2028-03-01'), P.inWindow('2027-03-03', '2028-03-01'), P.inWindow('2027-03-02', '2028-03-01'), P.inWindow('2028-02-29', '2028-03-01')], ['2027-03-03', true, false, true]);
eq('leap year: D = 2028-12-31 -> from 2028-01-02 (366-day year, so Jan 1 is out)', [P.windowFrom('2028-12-31'), P.inWindow('2028-01-01', '2028-12-31'), P.inWindow('2028-01-02', '2028-12-31')], ['2028-01-02', false, true]);
eq('window across both DST changes: D = 2026-11-01 -> 2025-11-02, exactly 364 calendar days', [P.windowFrom('2026-11-01'), Math.round((Date.UTC(2026, 10, 1) - Date.UTC(2025, 10, 2)) / 86400000)], ['2025-11-02', 364]);
eq('window crosses a DST change (D = 2026-03-30, Budapest spring-forward on 29 Mar): from 2025-03-31', P.windowFrom('2026-03-30'), '2025-03-31');
eq('default D is today (local): a bout dated today is in the window', P.rolling([bout({ date: P.toISO(new Date()) })], [], TG).bouts, 1);

// ---- win rates next to SE: all bouts, and competition only
const mix = [inD({ result: 'W' }), inD({ result: 'W' }), inD({ result: 'L', scoreFor: 1, scoreAgainst: 5 }), inD({ kind: 'competition', result: 'W' }), inD({ kind: 'competition', result: 'L', scoreFor: 1, scoreAgainst: 5 }), inD({ kind: 'competition', result: 'L', scoreFor: 1, scoreAgainst: 5 })];
eq('win rate all bouts 3 of 6 = 50, competition 1 of 3 = 33', (r => [r.bouts, r.winRate, r.compBouts, r.compWinRate])(P.rolling(mix, [], TG, D0)), [6, 50, 3, 33]);
eq('competition win rate with no competition bout = null (not 0)', P.rolling([inD()], [], TG, D0).compWinRate, null);

// ---- lessons: a list of dates, one per ticked record (a record counts once; attendance rules are tested in the browser suite)
eq('lessons: three ticked records = 3, whatever the athlete did in them', P.lessonCount(['2026-12-01', '2026-12-01', '2026-12-05'], D0), 3);
eq('lessons: none = 0, undefined = 0', [P.lessonCount([], D0), P.lessonCount(undefined, D0)], [0, 0]);

// ---- SE trend: the rolling value at each Saturday of the season
const sats = P.seasonSaturdays('2026-09-02');            // start Wed 2026-09-02 -> anchor Sun 2026-08-30 -> first Saturday 2026-09-05
eq('season Saturdays: 52, first 2026-09-05, last 2027-08-28, all Saturdays (getDay 6) in both zones', [sats.length, sats[0], sats[51], sats.every(d => P.parseISO(d).getDay() === 6)], [52, '2026-09-05', '2027-08-28', true]);
const tb = [inD({ date: '2026-09-10', result: 'W' }), inD({ date: '2026-10-10', result: 'L', scoreFor: 1, scoreAgainst: 5 })];
const trd = P.seTrend(tb, [], { bouts: 2, lessons: 1, touches: 1 }, sats, '2026-10-17');
eq('SE trend: no point before the first bout (2026-09-05, 09-12 .. ), none after today; Saturday 2026-09-12 = 1 win of 1: 1 * (0.4*0.9 + 0.3*0.6 + 0.3*0.6) = 0.72 -> 72', trd[0], { date: '2026-09-12', se: 72 });
eq('SE trend: last point is the Saturday on or before today (2026-10-17), after the loss: 1 of 2 -> 0.5 * (0.4*1.2 + 0.3*0.6 + 0.3*0.6) = 0.42 -> 42', trd[trd.length - 1], { date: '2026-10-17', se: 42 });
eq('SE trend: the Saturday 2026-10-10 itself includes the bout of that day (a Saturday is the last day of its window)', trd.filter(p => p.date === '2026-10-10')[0].se, 42);
eq('SE trend: a date after today is never returned', trd.every(p => p.date <= '2026-10-17'), true);

// ---- TSE: mean of the clamped efficiency of early / mid / late over competition bouts
const seg = (e, m, l) => ({ early: acts(e, Z, Z, Z), mid: acts(m, Z, Z, Z), late: acts(l, Z, Z, Z) });
const c1 = bout({ kind: 'competition', segments: seg(F(10, 6), F(10, 2), F(10, 10)) }), c2 = bout({ kind: 'competition', segments: seg(F(10, 4), F(10, 2), F(10, 6)) });
eq('TSE: early 10/20, mid 4/20, late 16/20 -> mean(0.5, 0.2, 0.8) = 50', P.tse([c1, c2]), 50);
eq('TSE: a segment with no attempts is skipped: mean(0.5, 0.2) = 35', P.tse([bout({ kind: 'competition', segments: seg(F(10, 5), F(10, 2), Z) })]), 35);
eq('TSE: points > attempts in a segment clamps that segment to 1: mean(1, 0.5, 0.5) = 67', P.tse([bout({ kind: 'competition', segments: seg(F(10, 15), F(10, 5), F(10, 5)) })]), 67);
eq('TSE: training bouts are ignored', P.tse([bout({ kind: 'training', segments: seg(F(10, 10), F(10, 10), F(10, 10)) })]), null);
eq('TSE: competition bouts without segments / no attempts = null', [P.tse([bout({ kind: 'competition' })]), P.tse([]), P.tse([bout({ kind: 'competition', segments: seg(Z, Z, Z) })])], [null, null, null]);

// ---- action points share
eq('share: points 10 / 5 / 5 / 0 -> 50 / 25 / 25 / 0', P.actionShare({ attack: F(20, 10), parry: F(9, 5), counter: F(9, 5), second: F(3, 0) }), { attack: 50, parry: 25, counter: 25, second: 0 });
eq('share: thirds round to 33 each (they need not add to 100)', P.actionShare({ attack: F(1, 1), parry: F(1, 1), counter: F(1, 1), second: Z }), { attack: 33, parry: 33, counter: 33, second: 0 });
eq('share: no points at all = null for every family', P.actionShare({ attack: F(5, 0), parry: Z, counter: Z, second: Z }), { attack: null, parry: null, counter: null, second: null });

// ---- priority results, trend, summary
eq('by priority: competition bouts only, A 1-1, B 0-1, C untouched, training ignored, no priority ignored', P.byPriority([
  bout({ kind: 'competition', priority: 'A', result: 'W' }), bout({ kind: 'competition', priority: 'A', result: 'L', scoreFor: 1, scoreAgainst: 5 }), bout({ kind: 'competition', priority: 'B', result: 'L', scoreFor: 1, scoreAgainst: 5 }),
  bout({ kind: 'training', priority: 'A' }), bout({ kind: 'competition', priority: null })]), { A: { w: 1, l: 1 }, B: { w: 0, l: 1 }, C: { w: 0, l: 0 } });
eq('trend: sorted by date, bouts without attempts left out', P.trend([bout({ id: 'b', date: '2026-10-05', actions: acts(F(4, 2), Z, Z, Z) }), bout({ id: 'a', date: '2026-10-01', actions: acts(F(2, 2), Z, Z, Z) }), bout({ id: 'z', date: '2026-10-03' })]),
  [{ date: '2026-10-01', id: 'a', ces: 100 }, { date: '2026-10-05', id: 'b', ces: 50 }]);
const s = P.summary(six.concat([bout({ verified: false })]));
eq('summary: 11 bouts (7 W, 4 L), 1 unverified, touches 20', [s.bouts, s.w, s.l, s.unverified, s.touches], [11, 7, 4, 1, 20]);
eq('summary of nothing: nulls, not zeros', (x => [x.bouts, x.winRate, x.ces, x.tse, x.touches, x.se])(P.summary([])), [0, null, null, null, 0, undefined]);

// ---- seasonKey (52 weeks from the Sunday on or before the template start; key from the start year)
eq('seasonKeyFor 2026-09-01 / 2026-03-04 / 2099-01-01', [P.seasonKeyFor('2026-09-01'), P.seasonKeyFor('2026-03-04'), P.seasonKeyFor('2099-01-01'), P.seasonKeyFor('nope')], ['2026-27', '2026-27', '2099-00', null]);
eq('seasonKey: start Wed 2026-09-02 (anchor Sun 2026-08-30): Aug 29 outside, Aug 30 in, 2027-08-28 in, 2027-08-29 outside',
  ['2026-08-29', '2026-08-30', '2026-09-02', '2027-08-28', '2027-08-29'].map(d => P.seasonKey(d, '2026-09-02')), [null, '2026-27', '2026-27', '2026-27', null]);
eq('seasonKey: a season that spans both DST changes (start Sun 2026-03-01): first / last day in, the days around out',
  ['2026-02-28', '2026-03-01', '2026-03-29', '2026-10-25', '2027-02-27', '2027-02-28'].map(d => P.seasonKey(d, '2026-03-01')), [null, '2026-27', '2026-27', '2026-27', '2026-27', null]);
eq('seasonKey: several template starts, the matching one is used; the later start wins an overlap',
  [P.seasonKey('2026-10-10', ['2025-09-01', '2026-09-01']), P.seasonKey('2026-06-01', ['2025-09-01', '2026-09-01']), P.seasonKey('2026-08-31', ['2025-09-01', '2026-09-01']), P.seasonKey('2030-01-01', ['2025-09-01'])], ['2026-27', '2025-26', '2026-27', null]);
eq('seasonKey: bad date or no start = null', [P.seasonKey('2026-02-30', '2026-09-01'), P.seasonKey('2026-10-01', null), P.seasonKey('2026-10-01', [])], [null, null, null]);
eq('isSeasonKey', ['2026-27', '2099-00', '2026-28', '26-27', 7].map(P.isSeasonKey), [true, true, false, false, false]);

// ---- bout validation
const ok0 = bout({ actions: acts(F(4, 2), F(2, 1), Z, Z) });
eq('a valid training bout has no errors', P.validateBout(ok0, { today: '2026-12-16' }), []);
const v = (patch, o) => P.validateBout(bout(Object.assign({ actions: acts(F(4, 2), Z, Z, Z) }, patch)), o || { today: '2026-12-16' });
eq('date: not a date / 30 Feb / in the future', [v({ date: 'x' }), v({ date: '2026-02-30' }), v({ date: '2027-01-01' })], [['date'], ['date'], ['dateFuture']]);
eq('season key missing / malformed', [v({ seasonKey: null }), v({ seasonKey: '2026-28' })], [['season'], ['season']]);
eq('kind', v({ kind: 'friendly' }), ['kind']);
eq('competitionId only on a competition bout', [v({ competitionId: 'c1' }), v({ kind: 'competition', competitionId: 'c1', priority: 'A', segments: seg(Z, Z, Z), actions: acts(Z, Z, Z, Z) })], [['competitionOnly'], []]);
eq('priority must be A / B / C or null', [v({ priority: 'D' }), v({ priority: null }), v({ kind: 'competition', priority: 'B', segments: seg(Z, Z, Z), actions: acts(Z, Z, Z, Z) })], [['priority'], [], []]);
eq('opponent <= 80 chars (80 ok, 81 not), a string', [v({ opponent: 'x'.repeat(80) }), v({ opponent: 'x'.repeat(81) }), v({ opponent: 5 })], [[], ['opponent'], ['opponent']]);
eq('result W / L only', [v({ result: 'D' }), v({ result: null })], [['result'], ['result']]);
eq('scores 0..45 whole numbers', [v({ scoreFor: 45, scoreAgainst: 44 }), v({ scoreFor: 46 }), v({ scoreAgainst: -1 }), v({ scoreFor: 2.5, scoreAgainst: 1 })], [[], ['scoreFor'], ['scoreAgainst'], ['scoreFor']]);
eq('result must agree with the score (a tie is allowed)', [v({ result: 'W', scoreFor: 3, scoreAgainst: 5 }), v({ result: 'L', scoreFor: 5, scoreAgainst: 3 }), v({ result: 'W', scoreFor: 5, scoreAgainst: 5 }), v({ result: 'L', scoreFor: 5, scoreAgainst: 5 })], [['scoreResult'], ['scoreResult'], [], []]);
eq('notes <= 500', [v({ notes: 'n'.repeat(500) }), v({ notes: 'n'.repeat(501) })], [[], ['notes']]);
eq('points can never exceed attempts (any family)', [v({ actions: acts(F(2, 3), Z, Z, Z) }), v({ actions: acts(Z, Z, Z, F(0, 1)) })], [['pointsOverAttempts'], ['pointsOverAttempts']]);
eq('counts are whole numbers 0..200', [v({ actions: acts(F(201, 0), Z, Z, Z) }), v({ actions: acts(F(2, -1), Z, Z, Z) }), v({ actions: acts(F(1.5, 1), Z, Z, Z) }), v({ actions: { attack: F(1, 1) } })], [['actions'], ['actions'], ['actions'], ['actions']]);
const segs = seg(F(3, 2), F(2, 1), F(1, 0));
eq('competition: totals must equal the sum of the three segments', [
  v({ kind: 'competition', segments: segs, actions: P.actionsFromSegments(segs) }), v({ kind: 'competition', segments: segs, actions: acts(F(6, 3), Z, Z, Z) }), v({ kind: 'competition', segments: segs, actions: acts(F(7, 3), Z, Z, Z) })], [[], [], ['segmentsSum']]);
eq('competition: segments are required', v({ kind: 'competition', actions: acts(F(4, 2), Z, Z, Z) }), ['segments']);
eq('competition: points over attempts inside a segment is caught', v({ kind: 'competition', segments: seg(F(1, 2), Z, Z), actions: P.actionsFromSegments(seg(F(1, 2), Z, Z)) }), ['pointsOverAttempts']);
eq('training bout must not carry segments', v({ segments: segs, actions: P.actionsFromSegments(segs) }), ['segmentsOnly']);
eq('actionsFromSegments sums the three segments', P.actionsFromSegments(segs), acts(F(6, 3), Z, Z, Z));
eq('prioLetter: explicit, else importance 5-4 A / 3-2 B / else C', [P.prioLetter({ priority: 'B', importance: 5 }), P.prioLetter({ importance: 5 }), P.prioLetter({ importance: '3' }), P.prioLetter({ importance: 1 }), P.prioLetter({})], ['B', 'A', 'B', 'C', 'C']);

/* radar + time-segment helpers */
eq('familyEfficiency: points / attempts per family, whole percent, clamped; a family with no attempts is null (not 0)', P.familyEfficiency([bout({ actions: acts(F(10, 5), F(8, 8), Z, F(4, 1)) })]), { attack: 50, parry: 100, counter: null, second: 25 });
eq('familyEfficiency: no bouts -> every family null', P.familyEfficiency([]), { attack: null, parry: null, counter: null, second: null });
const cb = (e, m, l) => bout({ kind: 'competition', segments: seg(e, m, l), actions: P.actionsFromSegments(seg(e, m, l)) });
const ss = P.segmentSeries([cb(F(10, 8), F(10, 5), F(10, 4)), cb(F(10, 6), F(10, 5), F(10, 4)), cb(F(10, 7), F(10, 5), F(10, 3)), bout({ kind: 'training', segments: null })]);
eq('segmentSeries: competition bouts with segments only; early 21/30 = 70, mid 15/30 = 50, late 11/30 = 37', [ss.n, ss.early, ss.mid, ss.late], [3, 70, 50, 37]);
eq('lateDrop: late 37 vs early 70 (-47%) over 3 competition bouts -> 47', P.lateDrop(ss), 47);
eq('lateDrop: fewer than 3 bouts -> null', P.lateDrop(P.segmentSeries([cb(F(10, 8), F(10, 5), F(10, 1)), cb(F(10, 8), F(10, 5), F(10, 1))])), null);
eq('lateDrop: a drop under 20% (early 70, late 60) -> null; exactly 20% (50 -> 40) counts', [P.lateDrop({ n: 5, early: 70, mid: 65, late: 60 }), P.lateDrop({ n: 5, early: 50, mid: 45, late: 40 }), P.lateDrop({ n: 5, early: 50, mid: 45, late: 60 }), P.lateDrop({ n: 5, early: null, mid: 1, late: 1 })], [null, 20, null, null]);
eq('segmentSeries: no competition bouts -> n 0 and null segments', P.segmentSeries([bout({ kind: 'training' })]), { n: 0, early: null, mid: null, late: null });
// ---- competition stage: Pool | DE
const pool = (o) => bout(Object.assign({ kind: 'competition', stage: 'pool', actions: acts(F(10, 4), F(5, 2), Z, Z) }, o));
const vp = (b) => P.validateBout(b, { today: '2026-12-16' });
eq('stage: a pool competition bout WITHOUT segments is valid', vp(pool()), []);
eq('stage: a pool bout WITH segments is refused (segmentsOnly)', vp(pool({ segments: segs })), ['segmentsOnly']);
eq('stage: a DE bout needs its segments (and the stored totals are their sum)', [vp(bout({ kind: 'competition', stage: 'de', actions: P.actionsFromSegments(segs), segments: segs })), vp(bout({ kind: 'competition', stage: 'de', actions: acts(F(4, 2), Z, Z, Z) }))], [[], ['segments']]);
eq('stage: a competition bout WITHOUT stage is DE: segments required, valid with them', [vp(bout({ kind: 'competition', actions: acts(F(4, 2), Z, Z, Z) })), vp(bout({ kind: 'competition', actions: P.actionsFromSegments(segs), segments: segs }))], [['segments'], []]);
eq('stage: a training bout with a stage is refused; an unknown stage is refused', [vp(bout({ stage: 'pool' })), vp(bout({ stage: 'de' })), vp(pool({ stage: 'semi' }))], [['stage'], ['stage'], ['stage', 'segments']]);
// training bout format ('to5' | 'de15'): separate from stage, changes no metric
eq('format: to5 / de15 are valid on a training bout; a missing one is valid (older bouts)', [vp(bout({ format: 'to5' })), vp(bout({ format: 'de15', scoreFor: 15, scoreAgainst: 9 })), vp(bout({}))], [[], [], []]);
eq('format: an unknown value, or a format on a competition bout, is refused', [vp(bout({ format: 'de16' })), vp(pool({ format: 'to5' })), vp(bout({ kind: 'competition', stage: 'de', actions: P.actionsFromSegments(segs), segments: segs, format: 'de15' }))], [['format'], ['format'], ['format']]);
eq('boutFormat: the saved value first', [P.boutFormat({ kind: 'training', format: 'de15', scoreFor: 3, scoreAgainst: 2 }), P.boutFormat({ kind: 'training', format: 'to5', scoreFor: 15, scoreAgainst: 2 })], ['de15', 'to5']);
eq('boutFormat: no saved value -> DE 15 when either score is above 5, else 5 touches (5 itself is 5 touches)', [P.boutFormat({ kind: 'training', scoreFor: 6, scoreAgainst: 0 }), P.boutFormat({ kind: 'training', scoreFor: 2, scoreAgainst: 9 }), P.boutFormat({ kind: 'training', scoreFor: 5, scoreAgainst: 4 }), P.boutFormat({ kind: 'training', scoreFor: 0, scoreAgainst: 0 })], ['de15', 'de15', 'to5', 'to5']);
eq('boutFormat: a competition bout has none; no bout = the default 5 touches; a garbage saved value falls back to the scores', [P.boutFormat({ kind: 'competition', scoreFor: 15, scoreAgainst: 2 }), P.boutFormat(null), P.boutFormat({ kind: 'training', format: 'x', scoreFor: 15, scoreAgainst: 1 })], [null, 'to5', 'de15']);
eq('format changes NO metric: the same bouts with / without a format give the same summary, CES and TSE', JSON.stringify(P.summary([bout({ format: 'de15', scoreFor: 15, scoreAgainst: 9 }), bout({ format: 'to5' })])), JSON.stringify(P.summary([bout({ scoreFor: 15, scoreAgainst: 9 }), bout({})])));
eq('stage: pool points over attempts is caught like any bout', vp(pool({ actions: acts(F(1, 2), Z, Z, Z) })), ['pointsOverAttempts']);
// Pool bouts (no segments) count in totals, CES and win rate, but never in the segment analysis
const mixB = [pool({ result: 'W' }), cb(F(10, 8), F(10, 5), F(10, 4)), cb(F(10, 6), F(10, 5), F(10, 4)), cb(F(10, 7), F(10, 5), F(10, 3))];
eq('segmentSeries / lateDrop / TSE ignore the Pool bout (n 3, same numbers as without it)', [P.segmentSeries(mixB), P.lateDrop(P.segmentSeries(mixB)), P.tse(mixB)], [P.segmentSeries(mixB.slice(1)), P.lateDrop(P.segmentSeries(mixB.slice(1))), P.tse(mixB.slice(1))]);
eq('the Pool bout is in the totals, CES and win rate: CES of pool alone 6/15 = 40; win rate counts it', [P.ces(P.sumFamilies([pool()])), P.winRate([pool({ result: 'W' }), pool({ result: 'L', scoreFor: 1, scoreAgainst: 5 })]), P.sumFamilies(mixB).attack.att], [40, 50, 100]);

console.log('\ntest-perf-metrics (' + process.env.PERF_EXPECT_TZ + '): ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
