/**
 * ADA Sports — migrate users/{uid}.programme 'C' and 'Academy' to 'Reserve'.
 *
 * The Team Saudi programmes are now SOTC and Reserve. Until this has run on a project, the hub READS a stored 'C' / 'Academy' as Reserve
 * (hubProgramme() in fencing-hub/assets/hub-constants.js); this script makes the stored value match.
 *
 * DRY-RUN BY DEFAULT. Writes nothing unless --apply AND --confirm-project=<same project id> are both given.
 *
 *   node scripts/migrate-programme-reserve.js --project=<projectId>
 *   node scripts/migrate-programme-reserve.js --project=<projectId> --apply --confirm-project=<projectId>
 *
 * --project is required (no default - never assume production or test). Requires GOOGLE_APPLICATION_CREDENTIALS for that same project.
 * Touches ONLY the `programme` field of users docs whose programme is 'C' or 'Academy' (update(), nothing else). Idempotent: a second run finds nothing.
 * After it has run on every project, tighten the Firestore rules programme list to ['SOTC', 'Reserve'] (firestore.rules, hubGroupOk(d, 'programme', ...)).
 */
const LEGACY = ['C', 'Academy'];

function parseArgs(argv) {
  const out = { project: null, apply: false, confirmProject: null };
  for (const a of argv) {
    if (a === '--apply') out.apply = true;
    else if (a.startsWith('--project=')) out.project = a.slice('--project='.length);
    else if (a.startsWith('--confirm-project=')) out.confirmProject = a.slice('--confirm-project='.length);
  }
  return out;
}
function checkApplyAllowed(args, projectId) {
  if (!args.apply) return { ok: false, reason: 'dry-run' };
  if (!args.confirmProject) return { ok: false, reason: '--apply requires --confirm-project=' + projectId };
  if (args.confirmProject !== projectId) return { ok: false, reason: '--confirm-project does not match --project' };
  return { ok: true };
}
async function findLegacy(db) {
  const snap = await db.collection('users').where('programme', 'in', LEGACY).get();
  return snap.docs.filter((d) => LEGACY.indexOf(d.data().programme) > -1);
}
async function run(db, args, log) {
  log = log || console.log;
  log('Project: ' + args.project);
  log('Mode:    ' + (args.apply ? 'APPLY requested' : 'DRY-RUN (no writes)'));
  const found = await findLegacy(db);
  const by = { C: 0, Academy: 0 };
  found.forEach((d) => { const x = d.data(); by[x.programme]++; log('  ' + d.id + '  ' + (x.name || '') + '  ' + x.programme + ' -> Reserve'); });
  const gate = checkApplyAllowed(args, args.project);
  let updated = 0;
  if (gate.ok) { for (const d of found) { await d.ref.update({ programme: 'Reserve' }); updated++; } }
  else if (args.apply) log('NOT applying: ' + gate.reason);
  log('Summary: ' + found.length + ' user(s) with a legacy programme (C ' + by.C + ', Academy ' + by.Academy + '); ' + updated + ' updated. Nothing else was touched.');
  return { found: found.length, updated, by, gate };
}
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.project) { console.error('Refusing to run: --project=<projectId> is required.'); process.exit(1); }
  if (args.apply) { const g = checkApplyAllowed(args, args.project); if (!g.ok) { console.error('Refusing to run: ' + g.reason); process.exit(1); } }
  const { initializeApp, applicationDefault } = require('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore');
  initializeApp({ credential: applicationDefault(), projectId: args.project });
  await run(getFirestore(), args);
}
module.exports = { parseArgs, checkApplyAllowed, findLegacy, run };
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
