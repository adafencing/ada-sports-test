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

// ---- SE = round(min(1, winRate * workload) * 100); workload = 4/7 f(bouts/T.bouts) + 3/7 f(touches/T.touches); f(r) = 0.6 + 0.6 clamp01(r)
const T = { bouts: 10, touches: 40 };
const six = wl(6, 4); six[0].actions = acts(F(30, 20), Z, Z, Z);                       // 20 touches
eq('SE: 6 wins of 10, touches 20/40: 0.6 * (4/7*1.2 + 3/7*0.9) = 0.6429 -> 64', P.se(six, T), 64);
const full = wl(10, 0); full[0].actions = acts(F(120, 100), Z, Z, Z);                  // 100 touches, ratio 2.5 -> clamped
eq('SE clamp: all won, workload 1.2 -> min(1, 1.2) = 100', P.se(full, T), 100);
const one = wl(1, 0);
eq('SE: 1 win, 0 touches, target 100/100: 4/7*0.606 + 3/7*0.6 = 0.6034 -> 60 (the floor 0.6 is kept)', P.se(one, { bouts: 100, touches: 100 }), 60);
const over = wl(300, 0); over[0].actions = acts(F(900, 900), Z, Z, Z);
eq('SE: workload past the target stops at factor 1.2', P.se(over, { bouts: 150, touches: 800 }), P.se(wl(150, 0).map((b, i) => i === 0 ? bout({ actions: acts(F(900, 900), Z, Z, Z) }) : b), { bouts: 150, touches: 800 }));
eq('SE: no bouts = null', P.se([], T), null);
eq('SE: missing / zero target = null', [P.se(six, null), P.se(six, { bouts: 0, touches: 40 }), P.se(six, { bouts: 10 })], [null, null, null]);
eq('SE: all lost = 0', P.se(wl(0, 5), T), 0);
eq('workload factor: 0 -> 0.6, half -> 0.9, full / over -> 1.2, target 0 -> 0.6', [P.workloadFactor(0, 10), P.workloadFactor(5, 10), P.workloadFactor(10, 10), P.workloadFactor(99, 10), P.workloadFactor(5, 0)].map(x => Math.round(x * 1000) / 1000), [0.6, 0.9, 1.2, 1.2, 0.6]);
eq('HUB_PERF_TARGETS has a bouts + touches target for every team', ['Senior', 'U20', 'U17', 'U14'].map(t => TARGETS[t] && TARGETS[t].bouts > 0 && TARGETS[t].touches > 0), [true, true, true, true]);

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
const s = P.summary(six.concat([bout({ verified: false })]), T);
eq('summary: 11 bouts (7 W, 4 L), 1 unverified, touches 20', [s.bouts, s.w, s.l, s.unverified, s.touches], [11, 7, 4, 1, 20]);
eq('summary of nothing: nulls, not zeros', (x => [x.bouts, x.winRate, x.ces, x.se, x.tse, x.touches])(P.summary([], T)), [0, null, null, null, null, 0]);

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

console.log('\ntest-perf-metrics (' + process.env.PERF_EXPECT_TZ + '): ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
