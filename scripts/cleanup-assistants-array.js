/**
 * ADA Sports — One-off cleanup: remove the unused `assistants` array from
 * head-coach users/{uid} docs.
 *
 * Background: users/{headCoachUid}.assistants was never populated by any code
 * and nothing reads it (Settings > Linked Assistants queries users by orgId +
 * role live). Any values still present in a project are stale.
 *
 * DRY-RUN BY DEFAULT. Writes nothing unless --apply AND
 * --confirm-project=<same project id> are both given.
 *
 *   node scripts/cleanup-assistants-array.js --project=<projectId>
 *   node scripts/cleanup-assistants-array.js --project=<projectId> --apply --confirm-project=<projectId>
 *
 * --project is required (no default — never assume production or test).
 * Requires GOOGLE_APPLICATION_CREDENTIALS pointing at a service account key
 * for that same project.
 *
 * Only ever does FieldValue.delete() on the `assistants` field of users docs
 * with role == 'coach'. It never deletes a users doc or an Auth account.
 */

const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

function parseArgs(argv) {
  const out = { project: null, apply: false, confirmProject: null };
  for (const a of argv) {
    if (a === '--apply') out.apply = true;
    else if (a.startsWith('--project=')) out.project = a.slice('--project='.length);
    else if (a.startsWith('--confirm-project=')) out.confirmProject = a.slice('--confirm-project='.length);
  }
  return out;
}

// Pure selection logic. `db` is a Firestore-like object (real or fake).
// Returns one entry per head-coach doc that has an `assistants` field.
async function findCoachesWithAssistants(db) {
  const coachSnap = await db.collection('users').where('role', '==', 'coach').get();
  const results = [];
  for (const doc of coachSnap.docs) {
    const d = doc.data();
    if (!Object.prototype.hasOwnProperty.call(d, 'assistants')) continue;
    const listed = Array.isArray(d.assistants) ? d.assistants : [];
    const entries = [];
    for (const uid of listed) {
      const snap = await db.collection('users').doc(String(uid)).get();
      let status;
      if (!snap.exists) {
        status = 'MISSING (no users doc)';
      } else {
        const u = snap.data();
        if (u.role === 'assistantCoach' && u.coachId === doc.id) status = 'VALID (assistantCoach linked to this coach)';
        else if (u.role === 'assistantCoach') status = 'OTHER-COACH (assistantCoach with a different coachId)';
        else status = 'NOT-ASSISTANT (role=' + u.role + ')';
      }
      entries.push({ uid, status });
    }
    results.push({ coachUid: doc.id, ref: doc.ref, raw: d.assistants, entries });
  }
  return results;
}

// Returns { ok, reason }. Pure — no I/O.
function checkApplyAllowed(args, projectId) {
  if (!args.apply) return { ok: false, reason: 'dry-run' };
  if (!args.confirmProject) return { ok: false, reason: '--apply requires --confirm-project=' + projectId };
  if (args.confirmProject !== projectId) return { ok: false, reason: '--confirm-project does not match --project' };
  return { ok: true };
}

async function run(db, args, log) {
  log = log || console.log;
  const projectId = args.project;
  log('Project: ' + projectId);
  log('Mode:    ' + (args.apply ? 'APPLY requested' : 'DRY-RUN (no writes)'));

  const found = await findCoachesWithAssistants(db);
  for (const c of found) {
    log('\nCoach ' + c.coachUid + ' — assistants field: ' + JSON.stringify(c.raw));
    if (!c.entries.length) log('  (empty or non-array)');
    for (const e of c.entries) log('  ' + e.uid + '  ' + e.status);
  }

  const gate = checkApplyAllowed(args, projectId);
  let deleted = 0;
  if (gate.ok) {
    for (const c of found) {
      await c.ref.update({ assistants: FieldValue.delete() });
      deleted++;
    }
  } else if (args.apply) {
    log('\nNOT applying: ' + gate.reason);
  }

  log('\nSummary: ' + found.length + ' head-coach doc(s) with an `assistants` field; ' +
      deleted + ' field(s) deleted. No users docs or Auth accounts were touched.');
  return { found: found.length, deleted, gate };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.project) {
    console.error('Refusing to run: --project=<projectId> is required.');
    process.exit(1);
  }
  if (args.apply) {
    const gate = checkApplyAllowed(args, args.project);
    if (!gate.ok) {
      console.error('Refusing to run: ' + gate.reason);
      process.exit(1);
    }
  }
  initializeApp({ credential: applicationDefault(), projectId: args.project });
  const db = getFirestore();
  await run(db, args);
}

module.exports = { parseArgs, findCoachesWithAssistants, checkApplyAllowed, run };

if (require.main === module) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
