#!/usr/bin/env node
/* Test for scripts/migrate-programme-reserve.js (fake Admin SDK, no network): dry-run writes nothing, --apply needs --confirm-project (same id), only 'C' / 'Academy' change, a second run is a no-op. */
'use strict';
const M = require('./migrate-programme-reserve');
let pass = 0, fail = 0;
function check(n, ok, extra) { if (ok) pass++; else { fail++; console.log('FAIL  ' + n + (extra ? '\n   ' + JSON.stringify(extra) : '')); } }
function fakeDb(users) {
  const docs = JSON.parse(JSON.stringify(users)), writes = [];
  const ref = (id) => ({ update: async (p) => { writes.push(id); Object.assign(docs[id], p); } });
  return { docs, writes, collection: () => ({ where: (f, op, vals) => ({ get: async () => ({ docs: Object.keys(docs).filter((id) => vals.indexOf(docs[id][f]) > -1).map((id) => ({ id, ref: ref(id), data: () => JSON.parse(JSON.stringify(docs[id])) })) }) }) }) };
}
const SEED = { a: { name: 'A', programme: 'C' }, b: { name: 'B', programme: 'Academy' }, c: { name: 'C', programme: 'SOTC' }, d: { name: 'D', programme: 'Reserve' }, e: { name: 'E' } };
const quiet = () => {};
(async () => {
  check('parseArgs', JSON.stringify(M.parseArgs(['--project=p', '--apply', '--confirm-project=p'])) === JSON.stringify({ project: 'p', apply: true, confirmProject: 'p' }));
  let db = fakeDb(SEED), r = await M.run(db, { project: 'p', apply: false }, quiet);
  check('dry-run finds 2 and writes nothing', r.found === 2 && r.updated === 0 && db.writes.length === 0, r);
  db = fakeDb(SEED); r = await M.run(db, { project: 'p', apply: true }, quiet);
  check('--apply without --confirm-project writes nothing', r.updated === 0 && db.writes.length === 0 && !r.gate.ok);
  db = fakeDb(SEED); r = await M.run(db, { project: 'p', apply: true, confirmProject: 'q' }, quiet);
  check('--confirm-project of another id writes nothing', r.updated === 0 && db.writes.length === 0);
  db = fakeDb(SEED); r = await M.run(db, { project: 'p', apply: true, confirmProject: 'p' }, quiet);
  check('apply: C and Academy become Reserve, the rest untouched', r.updated === 2 && db.docs.a.programme === 'Reserve' && db.docs.b.programme === 'Reserve' && db.docs.c.programme === 'SOTC' && db.docs.d.programme === 'Reserve' && db.docs.e.programme === undefined && db.docs.a.name === 'A', db.docs);
  const w = db.writes.length; r = await M.run(db, { project: 'p', apply: true, confirmProject: 'p' }, quiet);
  check('idempotent: a second run finds nothing and writes nothing', r.found === 0 && r.updated === 0 && db.writes.length === w);
  console.log('migrate-programme-reserve: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
