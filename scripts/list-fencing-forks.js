/**
 * ADA Sports — list the FENCING athletes that still have a forked season (athleteSeasonOverrides/{athleteUid}). READ-ONLY: it never writes or deletes anything.
 *
 * Why: the fencing app and the Hub no longer use forks (fencing has "team plan + individual plan" only). The fork docs are not read by fencing any more, and nothing
 * deletes them. This lists them so the head coach can decide what to do with each one. Other sports keep their forks and are not listed.
 *
 *   node scripts/list-fencing-forks.js --project=<projectId>
 *
 * --project is required (no default - never assume production or test). Requires GOOGLE_APPLICATION_CREDENTIALS for that same project.
 * Output: one line per fork (athlete, org, forkedFromTemplateId, forkedAt, how many microcycles) and the total.
 */
'use strict';

function parseArgs(argv) { const o = { project: null }; for (const a of argv) if (a.startsWith('--project=')) o.project = a.slice('--project='.length); return o; }

/* Pure step: overrides [{id, data}], users {uid: data} -> [{uid, name, orgId, ...}] for athletes whose discipline is fencing. */
function pickFencing(overrides, users) {
  return overrides.map((o) => ({ o, u: users[o.id] || null })).filter((x) => x.u && x.u.discipline === 'fencing')
    .map((x) => ({ uid: x.o.id, name: x.u.name || '', orgId: x.u.orgId || '', forkedFromTemplateId: x.o.data.forkedFromTemplateId || '', forkedAt: x.o.data.forkedAt || '' }))
    .sort((a, b) => (a.orgId + a.name).localeCompare(b.orgId + b.name));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.project) { console.error('Refusing to run: --project=<projectId> is required.'); process.exit(1); }
  const { initializeApp, applicationDefault } = require('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore');
  initializeApp({ credential: applicationDefault(), projectId: args.project });
  const db = getFirestore();
  console.log('Project: ' + args.project + '  (read-only)');
  const snap = await db.collection('athleteSeasonOverrides').get();
  const overrides = snap.docs.map((d) => ({ id: d.id, data: d.data() || {}, ref: d.ref }));
  const users = {};
  for (const o of overrides) { const u = await db.collection('users').doc(o.id).get(); if (u.exists) users[o.id] = u.data(); }
  const rows = pickFencing(overrides, users);
  for (const r of rows) {
    const ref = overrides.filter((o) => o.id === r.uid)[0].ref;
    const mc = await ref.collection('microcycles').get();
    console.log(r.orgId + '  ' + r.uid + '  ' + (r.name || '(no name)') + '  from template ' + (r.forkedFromTemplateId || '?') + '  forked ' + String(r.forkedAt && r.forkedAt.toDate ? r.forkedAt.toDate().toISOString() : r.forkedAt || '?') + '  microcycles: ' + mc.size);
  }
  console.log('athleteSeasonOverrides docs: ' + overrides.length + ' | fencing forks: ' + rows.length + ' | other sports (ignored): ' + (overrides.length - rows.length));
}
module.exports = { pickFencing, parseArgs };
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
