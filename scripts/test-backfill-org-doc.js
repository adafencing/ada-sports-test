#!/usr/bin/env node
/* Test for scripts/backfill-org-doc.js with a fake Admin SDK (no network): dry-run writes nothing, the apply gate, new docs carry exactly the function's fields with the REAL athlete count,
   the hand-made doc is completed without touching athleteLimit, a count mismatch is only reported (unless --fix-count), assistants get nothing, the counter follows, and a second run is a no-op. */
'use strict';
const B = require('./backfill-org-doc');
let pass = 0, fail = 0;
const eq = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) pass++; else { fail++; console.log('FAIL  ' + name + '\n   got  ' + g + '\n   want ' + w); } };
const clone = (v) => JSON.parse(JSON.stringify(v));
function fakeDb(initial) {
  const docs = clone(initial); const writes = [];
  const snapOf = (p) => ({ id: p.split('/').pop(), exists: !!docs[p], data: () => clone(docs[p]) });
  const col = (name) => ({ doc: (id) => ({ path: name + '/' + id, get: async () => snapOf(name + '/' + id) }),
    where: (f, op, v) => ({ get: async () => ({ docs: Object.keys(docs).filter((k) => k.indexOf(name + '/') === 0 && k.split('/').length === 2 && docs[k][f] === v).sort().map(snapOf) }) }) });
  return { docs, writes, collection: col, batch: () => { const ops = [];
    return { set: (r, d, o) => ops.push(['set', r.path, d, o]), update: (r, d) => ops.push(['update', r.path, d]),
      commit: async () => { ops.forEach((o) => { writes.push(o[0] + ' ' + o[1]); if (o[0] === 'set') docs[o[1]] = (o[3] && o[3].merge) ? Object.assign({}, docs[o[1]] || {}, clone(o[2])) : clone(o[2]); else docs[o[1]] = Object.assign({}, docs[o[1]], clone(o[2])); }); } }; } };
}
const T = (ms) => ({ seconds: ms / 1000 });
const SEED = () => ({
  'users/c1': { role: 'coach', orgId: 'c1', createdAt: T(1000) },     // hand-made org below
  'users/c2': { role: 'coach', orgId: 'c2', createdAt: T(2000) },     // no org doc
  'users/c3': { role: 'coach', orgId: 'c3', createdAt: T(3000) },     // complete org, wrong count
  'users/as1': { role: 'assistantCoach', orgId: 'c1', coachId: 'c1' },
  'users/a1': { role: 'athlete', orgId: 'c1' }, 'users/a2': { role: 'athlete', orgId: 'c1' }, 'users/a3': { role: 'athlete', orgId: 'c2' }, 'users/a4': { role: 'athlete', orgId: 'a4' },
  'orgs/c1': { tier: 'founder', athleteLimit: 50, athleteCount: 0 },    // the hand-made one
  'orgs/c3': { tier: 'free', earlyAdopter: false, athleteLimit: 5, coachLimit: 1, athleteCount: 9, signupOrder: 7, createdAt: T(3000) }
});
const A = (o) => Object.assign({ project: 'p', apply: false, fixCount: false, confirmProject: null }, o || {});
const quiet = () => {}; const ts = () => 'TS';
(async () => {
  eq('parseArgs', B.parseArgs(['--project=p', '--apply', '--fix-count', '--confirm-project=p']), { project: 'p', apply: true, fixCount: true, confirmProject: 'p' });
  eq('gate', [B.checkApplyAllowed(A(), 'p').ok, B.checkApplyAllowed(A({ apply: true }), 'p').ok, B.checkApplyAllowed(A({ apply: true, confirmProject: 'q' }), 'p').ok, B.checkApplyAllowed(A({ apply: true, confirmProject: 'p' }), 'p').ok], [false, false, false, true]);
  let db = fakeDb(SEED()); let r = await B.run(db, A(), quiet, ts);
  eq('dry-run: nothing written, 1 create + 1 complete + 2 mismatches planned', [db.writes.length, r.plan.actions.map((a) => a.kind + ':' + a.orgId), r.plan.reports.length], [0, ['complete:c1', 'create:c2'], 2]);
  db = fakeDb(SEED()); r = await B.run(db, A({ apply: true }), quiet, ts);
  eq('--apply without --confirm-project: nothing written', [db.writes.length, r.gate.ok], [0, false]);
  db = fakeDb(SEED()); r = await B.run(db, A({ apply: true, confirmProject: 'x' }), quiet, ts);
  eq('--confirm-project mismatch: nothing written', db.writes.length, 0);
  db = fakeDb(SEED()); r = await B.run(db, A({ apply: true, confirmProject: 'p' }), quiet, ts);
  eq('new org (c2) = exactly the function\'s fields, real athleteCount 1, signupOrder after the stored 7 (8 for c1 first, then 9 for c2? no: c1 is oldest -> 8, c2 -> 9)',
    db.docs['orgs/c2'], { tier: 'founder', earlyAdopter: true, athleteLimit: 20, coachLimit: 1, athleteCount: 1, signupOrder: 9, createdAt: { seconds: 2 } });
  eq('hand-made org (c1) completed: athleteLimit 50 and tier kept, athleteCount 0 NOT changed (reported), missing fields added from the coach\'s data', db.docs['orgs/c1'],
    { tier: 'founder', athleteLimit: 50, athleteCount: 0, earlyAdopter: true, coachLimit: 1, signupOrder: 8, createdAt: { seconds: 1 } });
  eq('complete org (c3) untouched, even with a wrong count (9 vs 0), without --fix-count', db.docs['orgs/c3'], SEED()['orgs/c3']);
  eq('the mismatches are reported: c1 stored 0 vs real 2, c3 stored 9 vs real 0', r.plan.reports.map((x) => [x.orgId, x.stored, x.real]), [['c1', 0, 2], ['c3', 9, 0]]);
  eq('no org doc for the assistant or the self-org athlete; only the two coach orgs + c3', Object.keys(db.docs).filter((k) => k.indexOf('orgs/') === 0).sort(), ['orgs/c1', 'orgs/c2', 'orgs/c3']);
  eq('the signup counter follows (meta/counters = 9) and no user doc was written', [db.docs['meta/counters'], db.writes.filter((w) => /users/.test(w)).length], [{ coachSignupCount: 9 }, 0]);
  const before = JSON.stringify(db.docs); db.writes.length = 0; r = await B.run(db, A({ apply: true, confirmProject: 'p' }), quiet, ts);
  eq('second run: idempotent (no writes, same documents; the mismatches are still only reported)', [db.writes.length, JSON.stringify(db.docs) === before, r.plan.reports.length], [0, true, 2]);
  db = fakeDb(SEED()); await B.run(db, A({ apply: true, confirmProject: 'p', fixCount: true }), quiet, ts);
  eq('--fix-count: the stored counts become the real ones (c1 -> 2, c3 -> 0); athleteLimit still untouched (50 / 5)', [db.docs['orgs/c1'].athleteCount, db.docs['orgs/c3'].athleteCount, db.docs['orgs/c1'].athleteLimit, db.docs['orgs/c3'].athleteLimit], [2, 0, 50, 5]);
  // founder cut-off: the 51st coach is 'free'
  const many = {}; for (let i = 1; i <= 52; i++) many['users/k' + String(i).padStart(2, '0')] = { role: 'coach', orgId: 'k' + String(i).padStart(2, '0'), createdAt: T(i * 1000) };
  db = fakeDb(many); await B.run(db, A({ apply: true, confirmProject: 'p' }), quiet, ts);
  eq('52 new coaches: the first 50 founder (limit 20), the rest free (limit 5), earlyAdopter follows, counter 52', [db.docs['orgs/k50'].tier, db.docs['orgs/k50'].athleteLimit, db.docs['orgs/k51'].tier, db.docs['orgs/k51'].athleteLimit, db.docs['orgs/k51'].earlyAdopter, db.docs['meta/counters'].coachSignupCount, db.docs['orgs/k52'].signupOrder], ['founder', 20, 'free', 5, false, 52, 52]);
  // a coach without createdAt gets the server timestamp; an existing counter continues
  db = fakeDb({ 'users/z1': { role: 'coach', orgId: 'z1' }, 'meta/counters': { coachSignupCount: 60 } }); await B.run(db, A({ apply: true, confirmProject: 'p' }), quiet, ts);
  eq('counter 60: a new coach is free (signupOrder 61), createdAt = server timestamp when the coach has none', [db.docs['orgs/z1'].tier, db.docs['orgs/z1'].signupOrder, db.docs['orgs/z1'].createdAt, db.docs['meta/counters'].coachSignupCount], ['free', 61, 'TS', 61]);
  console.log('test-backfill-org-doc: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
