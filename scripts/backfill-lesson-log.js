/**
 * ADA Sports — Rebuild the lessonLog mirror from the attendance records' `lessons` maps.
 *
 * Background: the hub's Attendance screen saves a per-athlete "Lesson" tick as attendance/{orgId}/records/{recordId}.lessons = {uid: true} (the source of truth) and,
 * in the same batch, mirrors it to lessonLog/{orgId}/entries/{recordId}_{uid} = {athleteUid, date, recordId, enteredBy, createdAt}. Performance Analysis (SE) and the athlete app
 * read the mirror. Records ticked BEFORE the mirror existed have no entries: this script creates them.
 *
 * A tick counts only when the athlete's mark in that record is P or L (same rule as the hub). One entry per ticked record + athlete.
 *
 * DRY-RUN BY DEFAULT. Writes nothing unless --apply AND --confirm-project=<same project id> are both given.
 *
 *   node scripts/backfill-lesson-log.js --project=<projectId> [--org=<orgId>]
 *   node scripts/backfill-lesson-log.js --project=<projectId> [--org=<orgId>] --apply --confirm-project=<projectId> [--prune]
 *
 * --project is required (no default - never assume production or test). Requires GOOGLE_APPLICATION_CREDENTIALS for that same project.
 * Idempotent: it only CREATES entries that are missing; an existing entry is never rewritten. Entries with no matching tick (orphans) and entries whose
 * data differs from the record are only REPORTED, and orphans are deleted only with --prune (and --apply). It never touches attendance records.
 */
'use strict';

const PAGE = 400;   // writes per batch (Firestore limit is 500)

function parseArgs(argv) {
  const out = { project: null, org: null, apply: false, prune: false, confirmProject: null };
  for (const a of argv) {
    if (a === '--apply') out.apply = true;
    else if (a === '--prune') out.prune = true;
    else if (a.startsWith('--project=')) out.project = a.slice('--project='.length);
    else if (a.startsWith('--org=')) out.org = a.slice('--org='.length);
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
const isISO = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/* Pure: the entries one org's attendance records imply. records = [{id, data}]. Returns {entryId: {athleteUid, date, recordId, enteredBy}}. */
function entriesFromRecords(records) {
  const out = {};
  (records || []).forEach((r) => {
    const d = r.data || {};
    if (!d.lessons || !d.marks || !isISO(d.date)) return;
    Object.keys(d.lessons).forEach((uid) => {
      const m = d.marks[uid];
      if (d.lessons[uid] === true && m && (m.s === 'P' || m.s === 'L')) out[r.id + '_' + uid] = { athleteUid: uid, date: d.date, recordId: r.id, enteredBy: d.updatedBy || d.takenBy || 'backfill' };
    });
  });
  return out;
}

async function loadRecordsByOrg(db, org) {
  const byOrg = {};
  if (org) {
    const s = await db.collection('attendance').doc(org).collection('records').get();
    byOrg[org] = s.docs.map((d) => ({ id: d.id, data: d.data() }));
    return byOrg;
  }
  const s = await db.collectionGroup('records').get();
  s.docs.forEach((d) => {
    const p = d.ref.path.split('/');                       // attendance/{orgId}/records/{recordId}
    if (p.length !== 4 || p[0] !== 'attendance') return;
    (byOrg[p[1]] = byOrg[p[1]] || []).push({ id: d.id, data: d.data() });
  });
  return byOrg;
}

/* db: a Firestore-like object (admin SDK or a fake). ts: () => the createdAt value (admin: FieldValue.serverTimestamp()). */
async function run(db, args, log, ts) {
  log = log || console.log;
  const projectId = args.project;
  log('Project: ' + projectId);
  log('Mode:    ' + (args.apply ? 'APPLY requested' : 'DRY-RUN (no writes)') + (args.prune ? ' + prune' : ''));
  const gate = checkApplyAllowed(args, projectId);
  const byOrg = await loadRecordsByOrg(db, args.org);
  const total = { orgs: 0, expected: 0, created: 0, present: 0, mismatched: 0, orphans: 0, pruned: 0 };
  for (const org of Object.keys(byOrg).sort()) {
    total.orgs++;
    const want = entriesFromRecords(byOrg[org]);
    const have = {};
    (await db.collection('lessonLog').doc(org).collection('entries').get()).docs.forEach((d) => { have[d.id] = d.data(); });
    const missing = Object.keys(want).filter((id) => !have[id]);
    const present = Object.keys(want).filter((id) => have[id]);
    const mismatched = present.filter((id) => ['athleteUid', 'date', 'recordId'].some((k) => have[id][k] !== want[id][k]));
    const orphans = Object.keys(have).filter((id) => !want[id]);
    total.expected += Object.keys(want).length; total.present += present.length; total.mismatched += mismatched.length; total.orphans += orphans.length;
    log('\nOrg ' + org + ': ' + Object.keys(want).length + ' ticked lesson(s) in attendance; ' + present.length + ' already mirrored, ' + missing.length + ' to create, ' + orphans.length + ' orphan entr' + (orphans.length === 1 ? 'y' : 'ies') + ', ' + mismatched.length + ' with different data');
    missing.forEach((id) => log('  + create ' + id + '  (' + want[id].date + ')'));
    orphans.forEach((id) => log('  ? orphan ' + id + (args.prune ? '  (will be deleted)' : '  (kept: pass --prune to delete)')));
    mismatched.forEach((id) => log('  ! differs ' + id + '  (left as it is)'));
    if (gate.ok) {
      const ops = missing.map((id) => ['set', id]).concat(args.prune ? orphans.map((id) => ['del', id]) : []);
      for (let i = 0; i < ops.length; i += PAGE) {
        const b = db.batch();
        ops.slice(i, i + PAGE).forEach((o) => {
          const ref = db.collection('lessonLog').doc(org).collection('entries').doc(o[1]);
          if (o[0] === 'set') b.set(ref, Object.assign({}, want[o[1]], { createdAt: ts() })); else b.delete(ref);
        });
        await b.commit();
      }
      total.created += missing.length; if (args.prune) total.pruned += orphans.length;
    }
  }
  if (!gate.ok && args.apply) log('\nNOT applying: ' + gate.reason);
  log('\nSummary: ' + total.orgs + ' org(s); ' + total.expected + ' ticked lesson(s); ' + total.present + ' already mirrored; ' + total.created + ' created; ' + total.orphans + ' orphan(s)' + (args.prune ? ', ' + total.pruned + ' deleted' : '') + '; ' + total.mismatched + ' differing. Attendance records were not touched.');
  return { total, gate };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.project) { console.error('Refusing to run: --project=<projectId> is required.'); process.exit(1); }
  if (args.apply) { const g = checkApplyAllowed(args, args.project); if (!g.ok) { console.error('Refusing to run: ' + g.reason); process.exit(1); } }
  const { initializeApp, applicationDefault } = require('firebase-admin/app');
  const { getFirestore, FieldValue } = require('firebase-admin/firestore');
  initializeApp({ credential: applicationDefault(), projectId: args.project });
  await run(getFirestore(), args, console.log, () => FieldValue.serverTimestamp());
}

module.exports = { parseArgs, checkApplyAllowed, entriesFromRecords, run };
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
