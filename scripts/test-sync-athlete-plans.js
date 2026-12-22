#!/usr/bin/env node
/* Test for scripts/sync-athlete-plans.js with a fake Admin SDK (no network): dry-run writes nothing and prints the plan, the apply gate (--apply needs --confirm-project = --project), only users/{uid}.templateId
   is written, the expected plan is pickTemplate(team) (0 / 1 / several plans, default wins), a team without a plan DELETES templateId, athletes with NO team follow the org default (templateId deleted, same rule as clearing the team in Groups), athletes with an individual plan whose plan
   would change are LISTED and SKIPPED (no force), a second run is a no-op (idempotent). */
'use strict';
const S = require('./sync-athlete-plans');
let pass = 0, fail = 0;
const eq = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) pass++; else { fail++; console.log('FAIL  ' + name + '\n   got  ' + g + '\n   want ' + w); } };
const clone = (v) => JSON.parse(JSON.stringify(v));
const DEL = { __delete: true };
function fakeDb(initial) {
  const docs = clone(initial), writes = [];
  const snapOf = (p) => ({ id: p.split('/').pop(), exists: !!docs[p], data: () => clone(docs[p]) });
  const listUnder = (prefix, depth) => ({ get: async () => ({ docs: Object.keys(docs).filter((k) => k.indexOf(prefix) === 0 && k.split('/').length === depth).sort().map(snapOf) }) });
  const db = {
    docs, writes,
    collection: (name) => ({
      where: (f, op, v) => ({ get: async () => ({ docs: Object.keys(docs).filter((k) => k.indexOf(name + '/') === 0 && k.split('/').length === 2 && docs[k][f] === v).sort().map(snapOf) }) }),
      doc: (id) => ({ path: name + '/' + id, collection: (sub) => Object.assign(listUnder(name + '/' + id + '/' + sub + '/', 4), { path: name + '/' + id + '/' + sub }) }),
    }),
    batch: () => { const ops = []; return { update: (r, d) => ops.push([r.path, d]), commit: async () => ops.forEach(([p, d]) => { writes.push(p + ' ' + JSON.stringify(d)); Object.keys(d).forEach((k) => { if (d[k] === DEL) delete docs[p][k]; else docs[p][k] = d[k]; }); }) }; },
  };
  return db;
}
const SEED = () => ({
  // org o1: Senior has two plans (default wins), U20 one plan, U17 none; the general default is "G"
  'seasonTemplates/o1/templates/G': { name: 'General', isDefault: true },
  'seasonTemplates/o1/templates/S1': { name: 'Senior A', team: 'Senior' },
  'seasonTemplates/o1/templates/S2': { name: 'Senior B', team: 'Senior', isDefault: false },
  'seasonTemplates/o1/templates/U20': { name: 'U20 plan', team: 'U20' },
  'users/a1': { role: 'athlete', orgId: 'o1', name: 'Ali', team: 'Senior' },                         // no templateId  -> S1 (first by name)
  'users/a2': { role: 'athlete', orgId: 'o1', name: 'Bader', team: 'U20', templateId: 'S1' },         // other plan     -> U20
  'users/a3': { role: 'athlete', orgId: 'o1', name: 'Cesar', team: 'U20', templateId: 'U20' },       // already right
  'users/a4': { role: 'athlete', orgId: 'o1', name: 'Dina', team: 'U17', templateId: 'S1' },         // U17 has no plan -> templateId deleted
  'users/a5': { role: 'athlete', orgId: 'o1', name: 'Eman' },                                         // no team, no templateId: already the default
  'users/a9': { role: 'athlete', orgId: 'o1', name: 'Iris', templateId: 'S1' },                       // no team, a stale plan -> templateId deleted
  'users/a10': { role: 'athlete', orgId: 'o1', name: 'Jana', templateId: 'S1' },                      // no team, individual plan, S1 -> default G: SKIPPED
  'users/a6': { role: 'athlete', orgId: 'o1', name: 'Faisal', team: 'U20' },                          // individual plan, G -> U20: SKIPPED
  'users/a7': { role: 'athlete', orgId: 'o1', name: 'Gamal', team: 'Senior', templateId: 'GONE' },    // dangling -> default G; individual plan, G -> S1: SKIPPED
  'users/a8': { role: 'athlete', orgId: 'o1', name: 'Hind', team: 'Senior', templateId: 'S1' },       // individual plan but already right
  'users/c1': { role: 'coach', orgId: 'o1', name: 'Coach', team: 'U20' },                              // not an athlete
  'athleteAdjustments/o1/athletes/a6': { athleteUid: 'a6' }, 'athleteAdjustments/o1/athletes/a7': { athleteUid: 'a7' }, 'athleteAdjustments/o1/athletes/a8': { athleteUid: 'a8' }, 'athleteAdjustments/o1/athletes/a10': { athleteUid: 'a10' },
  // org o2: no plans at all
  'users/b1': { role: 'athlete', orgId: 'o2', name: 'Noor', team: 'U20' },
  'users/b2': { role: 'athlete', orgId: 'o2', name: 'Omar', team: 'U20', templateId: 'X' },           // stored id with no plan to follow -> deleted
});
const A = (o) => Object.assign({ project: 'p', apply: false, confirmProject: null }, o || {});
(async () => {
  eq('parseArgs', S.parseArgs(['--project=p', '--apply', '--confirm-project=p']), { project: 'p', apply: true, confirmProject: 'p' });
  eq('gate', [S.checkApplyAllowed(A(), 'p').ok, S.checkApplyAllowed(A({ apply: true }), 'p').ok, S.checkApplyAllowed(A({ apply: true, confirmProject: 'q' }), 'p').ok, S.checkApplyAllowed(A({ apply: true, confirmProject: 'p' }), 'p').ok], [false, false, false, true]);

  let db = fakeDb(SEED()), lines = []; let r = await S.run(db, A(), (l) => lines.push(l), () => DEL);
  eq('dry-run: nothing written', db.writes.length, 0);
  eq('dry-run plan: a1 -> S1 (first by name; the Senior plans have no default), a2 -> U20, a4 -> deleted (U17 has no plan), a9 (no team) -> deleted, b2 -> deleted; b1 already right (no templateId, no plan)', r.plan.writes.map((w) => w.name + ':' + (w.to === null ? 'DELETE' : w.to)), ['Ali:S1', 'Bader:U20', 'Dina:DELETE', 'Iris:DELETE', 'Omar:DELETE']);
  eq('skipped (individual plan, plan would change), listed with both plan names: Faisal General -> U20 plan, Gamal General -> Senior A, Jana (no team) Senior A -> General; Hind (already right) is not listed', r.plan.skipped.map((w) => w.name + ' ' + w.fromName + '>' + w.toName), ['Faisal General>U20 plan', 'Gamal General>Senior A', 'Jana Senior A>General']);
  eq('already right (4): Cesar, Eman (no team, no templateId), Hind, Noor', r.plan.ok, 4);
  eq('the output lists the writes and the SKIPPED athletes and ends with the summary', [lines.some((l) => /~ o1\s+Ali \[Senior\]/.test(l)), lines.some((l) => /~ o1\s+Iris \[no team\]\s+templateId S1 -> \(deleted: no team, follows the org default\)/.test(l)), lines.filter((l) => /SKIPPED/.test(l)).length, /Summary: 5 to write \(dry-run: nothing written\), 3 skipped \(individual plan\), 4 already right/.test(lines[lines.length - 1])], [true, true, 3, true]);

  db = fakeDb(SEED()); r = await S.run(db, A({ apply: true }), () => {}, () => DEL);
  eq('--apply without --confirm-project: nothing written', [db.writes.length, r.gate.ok], [0, false]);
  db = fakeDb(SEED()); r = await S.run(db, A({ apply: true, confirmProject: 'x' }), () => {}, () => DEL);
  eq('--confirm-project mismatch: nothing written', db.writes.length, 0);

  db = fakeDb(SEED()); r = await S.run(db, A({ apply: true, confirmProject: 'p' }), () => {}, () => DEL);
  eq('apply: exactly 5 updates, each only the templateId field of a users doc', db.writes.map((w) => w.split(' ')[0] + ' ' + w.slice(w.indexOf(' ') + 1)), ['users/a1 {"templateId":"S1"}', 'users/a2 {"templateId":"U20"}', 'users/a4 {"templateId":{"__delete":true}}', 'users/a9 {"templateId":{"__delete":true}}', 'users/b2 {"templateId":{"__delete":true}}']);
  eq('apply: the skipped and already-right athletes keep their docs exactly', [db.docs['users/a5'], db.docs['users/a6'], db.docs['users/a7'].templateId, db.docs['users/a8'].templateId, db.docs['users/a10'].templateId], [SEED()['users/a5'], SEED()['users/a6'], 'GONE', 'S1', 'S1']);
  eq('apply: the coach doc and every other collection are untouched', [db.docs['users/c1'], db.writes.every((w) => /^users\/[ab]\d+ /.test(w))], [SEED()['users/c1'], true]);
  const before = db.writes.length; lines = []; r = await S.run(db, A({ apply: true, confirmProject: 'p' }), (l) => lines.push(l), () => DEL);
  eq('second run (idempotent): nothing to write, the same 3 athletes stay skipped', [db.writes.length - before, r.plan.writes.length, r.plan.skipped.length], [0, 0, 3]);
  console.log((fail ? 'FAILED: ' : 'ok: ') + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH', e && e.stack || e); process.exit(1); });
