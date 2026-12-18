#!/usr/bin/env node
/**
 * Test for scripts/backfill-lesson-log.js (fake Firestore, no network): dry-run writes nothing, --apply needs --confirm-project, the entries it creates are exactly the
 * ticked P / L lessons, a second run is a no-op (idempotent), orphans are only deleted with --prune, and the lesson COUNT used by SE is the same whether it is taken from the attendance
 * records or from the mirror it rebuilt.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const B = require('./backfill-lesson-log');
const ctx = vm.createContext({ console });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'fencing-hub', 'assets', 'hub-perf.js'), 'utf8'), ctx);
const P = vm.runInContext('HubPerf', ctx);

let pass = 0, fail = 0;
function eq(name, got, want) { const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) pass++; else { fail++; console.log('FAIL  ' + name + '\n   got  ' + g + '\n   want ' + w); } }

function fakeDb(initial) {
  const docs = Object.assign({}, initial); const writes = [];
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const snapOf = (p) => ({ id: p.split('/').pop(), ref: { path: p }, data: () => clone(docs[p]) });
  const children = (prefix) => Object.keys(docs).filter((k) => k.indexOf(prefix + '/') === 0 && k.slice(prefix.length + 1).indexOf('/') < 0).sort().map(snapOf);
  const col = (p) => ({ doc: (id) => doc(p + '/' + id), get: async () => ({ docs: children(p) }) });
  const doc = (p) => ({ path: p, collection: (c) => col(p + '/' + c), get: async () => ({ exists: !!docs[p], data: () => clone(docs[p]) }) });
  return {
    docs, writes,
    collection: (c) => col(c),
    collectionGroup: (name) => ({ get: async () => ({ docs: Object.keys(docs).filter((k) => { const s = k.split('/'); return s.length % 2 === 0 && s[s.length - 2] === name; }).sort().map(snapOf) }) }),
    batch: () => { const ops = []; return { set: (ref, d) => ops.push(['set', ref.path, d]), delete: (ref) => ops.push(['del', ref.path]),
      commit: async () => { ops.forEach((o) => { if (o[0] === 'set') { docs[o[1]] = clone(o[2]); writes.push('set ' + o[1]); } else { delete docs[o[1]]; writes.push('del ' + o[1]); } }); } }; }
  };
}
const rec = (date, marks, lessons, o) => Object.assign({ orgId: 'o1', date, type: 'fencing', marks, takenBy: 'u1', updatedBy: 'u1' }, lessons ? { lessons } : {}, o || {});
const mk = (s) => ({ s, note: '' });
const SEED = () => ({
  'attendance/o1/records/2026-12-01_am_fencing': rec('2026-12-01', { a1: mk('P'), a2: mk('P') }, { a1: true }),
  'attendance/o1/records/2026-12-02_am_fencing': rec('2026-12-02', { a1: mk('L'), a2: mk('P') }, { a1: true, a2: true }),
  'attendance/o1/records/2026-12-03_am_fencing': rec('2026-12-03', { a1: mk('A'), a2: mk('P') }, { a1: true }),          // absent: stale tick, not mirrored
  'attendance/o1/records/2026-12-04_am_fencing': rec('2026-12-04', { a1: mk('P') }, { a1: false }),                      // false
  'attendance/o1/records/2026-12-05_am_fencing': rec('2026-12-05', { a1: mk('P') }),                                       // no lessons
  'attendance/o1/records/2025-12-16_am_fencing': rec('2025-12-16', { a1: mk('P') }, { a1: true }),                        // outside the 365-day window of 2026-12-16
  'attendance/o1/records/2026-12-06_x_old': { orgId: 'o1', date: '2026-12-06', marks: { a2: mk('P') }, lessons: { a2: true }, takenBy: 'u9' },   // no updatedBy: falls back to takenBy
  'attendance/o2/records/2026-12-01_am_fencing': rec('2026-12-01', { b1: mk('P') }, { b1: true }, { orgId: 'o2' })
});
const A = (extra) => Object.assign({ project: 'p', org: null, apply: false, prune: false, confirmProject: null }, extra || {});
const quiet = () => {}; const ts = () => 'TS';

(async () => {
  eq('parseArgs', B.parseArgs(['--project=p', '--org=o1', '--apply', '--prune', '--confirm-project=p']), { project: 'p', org: 'o1', apply: true, prune: true, confirmProject: 'p' });
  eq('gate: dry-run / no confirm / wrong confirm / ok', [B.checkApplyAllowed(A(), 'p').ok, B.checkApplyAllowed(A({ apply: true }), 'p').ok, B.checkApplyAllowed(A({ apply: true, confirmProject: 'q' }), 'p').ok, B.checkApplyAllowed(A({ apply: true, confirmProject: 'p' }), 'p').ok], [false, false, false, true]);

  // pure derivation
  const recs = Object.keys(SEED()).filter((k) => k.indexOf('attendance/o1/') === 0).map((k) => ({ id: k.split('/').pop(), data: SEED()[k] }));
  eq('entriesFromRecords: only ticked P / L (a1 x2 + a2 x2 in the window, the 2025 one, the takenBy fallback), never absent / false / no-lessons',
    Object.keys(B.entriesFromRecords(recs)).sort(), ['2025-12-16_am_fencing_a1', '2026-12-01_am_fencing_a1', '2026-12-02_am_fencing_a1', '2026-12-02_am_fencing_a2', '2026-12-06_x_old_a2']);
  eq('entry shape and the enteredBy fallbacks', [B.entriesFromRecords(recs)['2026-12-02_am_fencing_a2'], B.entriesFromRecords(recs)['2026-12-06_x_old_a2'].enteredBy], [{ athleteUid: 'a2', date: '2026-12-02', recordId: '2026-12-02_am_fencing', enteredBy: 'u1' }, 'u9']);

  // dry run: nothing written
  let db = fakeDb(SEED()); let r = await B.run(db, A({ project: 'p' }), quiet, ts);
  eq('dry-run: no write at all, 6 entries reported as missing (5 for o1 + 1 for o2)', [db.writes.length, r.total.expected, r.total.created], [0, 6, 0]);
  // --apply without confirm: nothing written
  db = fakeDb(SEED()); r = await B.run(db, A({ apply: true }), quiet, ts);
  eq('--apply without --confirm-project: nothing written', [db.writes.length, r.gate.ok], [0, false]);
  // apply
  db = fakeDb(SEED()); r = await B.run(db, A({ apply: true, confirmProject: 'p' }), quiet, ts);
  const entries = Object.keys(db.docs).filter((k) => k.indexOf('lessonLog/') === 0).sort();
  eq('apply: creates exactly the 6 entries at lessonLog/{org}/entries/{recordId}_{uid}', entries, ['lessonLog/o1/entries/2025-12-16_am_fencing_a1', 'lessonLog/o1/entries/2026-12-01_am_fencing_a1', 'lessonLog/o1/entries/2026-12-02_am_fencing_a1', 'lessonLog/o1/entries/2026-12-02_am_fencing_a2', 'lessonLog/o1/entries/2026-12-06_x_old_a2', 'lessonLog/o2/entries/2026-12-01_am_fencing_b1']);
  eq('apply: an entry carries athleteUid, date, recordId, enteredBy, createdAt (and nothing else)', db.docs['lessonLog/o1/entries/2026-12-02_am_fencing_a2'], { athleteUid: 'a2', date: '2026-12-02', recordId: '2026-12-02_am_fencing', enteredBy: 'u1', createdAt: 'TS' });
  eq('apply: attendance records untouched', db.writes.filter((w) => /attendance/.test(w)).length, 0);
  // idempotent
  const before = JSON.stringify(db.docs); db.writes.length = 0; r = await B.run(db, A({ apply: true, confirmProject: 'p' }), quiet, ts);
  eq('second apply: idempotent - no writes, same documents', [db.writes.length, JSON.stringify(db.docs) === before, r.total.created, r.total.present], [0, true, 0, 6]);
  // --org limits
  db = fakeDb(SEED()); r = await B.run(db, A({ org: 'o2', apply: true, confirmProject: 'p' }), quiet, ts);
  eq('--org=o2: only that org is rebuilt', Object.keys(db.docs).filter((k) => k.indexOf('lessonLog/') === 0), ['lessonLog/o2/entries/2026-12-01_am_fencing_b1']);
  // orphans + prune; an existing entry is never rewritten
  db = fakeDb(Object.assign(SEED(), { 'lessonLog/o1/entries/2026-12-03_am_fencing_a1': { athleteUid: 'a1', date: '2026-12-03', recordId: '2026-12-03_am_fencing', enteredBy: 'u1', createdAt: 'OLD' },
    'lessonLog/o1/entries/2026-12-01_am_fencing_a1': { athleteUid: 'a1', date: '2026-12-01', recordId: '2026-12-01_am_fencing', enteredBy: 'someone', createdAt: 'OLD' } }));
  r = await B.run(db, A({ apply: true, confirmProject: 'p' }), quiet, ts);
  eq('orphan (the absent athlete\'s tick) is kept without --prune; the existing good entry keeps its createdAt "OLD"', [!!db.docs['lessonLog/o1/entries/2026-12-03_am_fencing_a1'], db.docs['lessonLog/o1/entries/2026-12-01_am_fencing_a1'].createdAt, db.docs['lessonLog/o1/entries/2026-12-01_am_fencing_a1'].enteredBy, r.total.orphans], [true, 'OLD', 'someone', 1]);
  r = await B.run(db, A({ apply: true, confirmProject: 'p', prune: true }), quiet, ts);
  eq('--prune --apply deletes the orphan only', [!!db.docs['lessonLog/o1/entries/2026-12-03_am_fencing_a1'], Object.keys(db.docs).filter((k) => k.indexOf('lessonLog/o1/') === 0).length, r.total.pruned], [false, 5, 1]);
  db = fakeDb(Object.assign(SEED(), { 'lessonLog/o1/entries/2026-12-03_am_fencing_a1': { athleteUid: 'a1', date: '2026-12-03', recordId: 'x', enteredBy: 'u', createdAt: 'OLD' } }));
  db.writes.length = 0; await B.run(db, A({ prune: true }), quiet, ts);
  eq('--prune without --apply is still a dry run', db.writes.length, 0);
  // more than one batch page
  const big = {}; for (let i = 0; i < 905; i++) big['attendance/o1/records/2026-01-01_x_' + i] = rec('2026-01-01', { a1: mk('P') }, { a1: true });
  db = fakeDb(big); r = await B.run(db, A({ apply: true, confirmProject: 'p' }), quiet, ts);
  eq('905 entries: all created across batches of 400', [r.total.created, Object.keys(db.docs).filter((k) => k.indexOf('lessonLog/') === 0).length], [905, 905]);

  // SE parity: the lesson COUNT from the attendance records (the earlier source) = the count from the rebuilt mirror, for the window ending 2026-12-16 and for each Saturday
  db = fakeDb(SEED()); await B.run(db, A({ org: 'o1', apply: true, confirmProject: 'p' }), quiet, ts);
  const fromAtt = {}, fromLog = {};
  Object.keys(SEED()).filter((k) => k.indexOf('attendance/o1/') === 0).forEach((k) => { const d = SEED()[k]; Object.keys(d.lessons || {}).forEach((u) => { const m = d.marks[u]; if (d.lessons[u] === true && m && (m.s === 'P' || m.s === 'L')) (fromAtt[u] = fromAtt[u] || []).push(d.date); }); });
  Object.keys(db.docs).filter((k) => k.indexOf('lessonLog/o1/') === 0).forEach((k) => { const e = db.docs[k]; (fromLog[e.athleteUid] = fromLog[e.athleteUid] || []).push(e.date); });
  const days = ['2026-12-16', '2026-12-12', '2026-12-05', '2026-12-01', '2026-11-30', '2025-12-17', '2025-12-16', '2025-12-15'];
  eq('lesson count identical for a1 and a2 at every checked date (window edges incl.)', days.map((D) => [P.lessonCount(fromLog.a1, D), P.lessonCount(fromLog.a2, D)]), days.map((D) => [P.lessonCount(fromAtt.a1, D), P.lessonCount(fromAtt.a2, D)]));
  const tg = { bouts: 150, lessons: 30, touches: 800 }, bs = [{ date: '2026-12-01', result: 'W', kind: 'training', actions: { attack: { att: 10, pts: 6 }, parry: { att: 0, pts: 0 }, counter: { att: 0, pts: 0 }, second: { att: 0, pts: 0 } } }, { date: '2026-12-03', result: 'L', kind: 'competition', actions: { attack: { att: 4, pts: 2 }, parry: { att: 0, pts: 0 }, counter: { att: 0, pts: 0 }, second: { att: 0, pts: 0 } } }];
  eq('SE is unchanged: same value from the attendance-based and the mirror-based lessons', P.se(bs, fromLog.a1, tg, '2026-12-16'), P.se(bs, fromAtt.a1, tg, '2026-12-16'));
  eq('...and that value really depends on lessons (0 lessons gives a lower SE)', P.se(bs, [], tg, '2026-12-16') < P.se(bs, fromLog.a1, tg, '2026-12-16'), true);

  console.log('test-backfill-lesson-log: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
