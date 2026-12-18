/**
 * ADA Sports — Create / complete orgs/{orgId} for coaches that have none (or a hand-made, incomplete one).
 *
 * Why: orgs/{orgId} is created by the onUserCreated Cloud Function (functions/index.js, handleCoachCreated). On a project where that function is not
 * deployed (ada-handball), a new coach gets no org doc and athleteSignupAllowed() in the rules (needs athleteCount < athleteLimit) refuses every athlete link.
 * This script does what the function would have done, with the SAME fields and defaults:
 *   tier ('founder' while the signup counter is < 50, else 'free'), earlyAdopter (= founder), athleteLimit (founder 20 / free 5), coachLimit 1,
 *   athleteCount, signupOrder (counter + 1), createdAt, and meta/counters.coachSignupCount (+1 per doc it creates, like the function).
 * Differences from the function, on purpose: athleteCount starts at the REAL number of athletes with that orgId (not 0), createdAt is the coach's own
 * users.createdAt when it exists, and coaches are processed oldest first.
 *
 * Existing org docs are only COMPLETED: a missing field is added, a present field is never changed. athleteLimit is never changed (a hand-made limit such as
 * 50 stays). A stored athleteCount that differs from the real count is REPORTED, and only changed with --fix-count. Other fields (and unknown ones) are untouched.
 * Assistant coaches (role 'assistantCoach') never get an org doc. Attendance records, users docs and Auth are never touched.
 *
 * DRY-RUN BY DEFAULT. Writes nothing unless --apply AND --confirm-project=<same project id> are both given.
 *
 *   node scripts/backfill-org-doc.js --project=<projectId>
 *   node scripts/backfill-org-doc.js --project=<projectId> --apply --confirm-project=<projectId> [--fix-count]
 *
 * --project is required (no default - never assume production or test). Requires GOOGLE_APPLICATION_CREDENTIALS for that same project.
 */
'use strict';

const FOUNDER_COACH_LIMIT = 50, FOUNDER_ATHLETE_LIMIT = 20, FREE_ATHLETE_LIMIT = 5, COACH_LIMIT = 1;   // = functions/index.js

function parseArgs(argv) {
  const out = { project: null, apply: false, fixCount: false, confirmProject: null };
  for (const a of argv) {
    if (a === '--apply') out.apply = true;
    else if (a === '--fix-count') out.fixCount = true;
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
const millis = (v) => (v && typeof v.toMillis === 'function') ? v.toMillis() : (v && typeof v.seconds === 'number') ? v.seconds * 1000 : (typeof v === 'string' ? Date.parse(v) || 0 : 0);

/* Pure planning step. coaches: [{id, data}], athletes: [{data}], orgs: {orgId: data|null}, counter: number. Returns {actions[], counterAfter, reports[]}. */
function plan(coaches, athletes, orgs, counter, opts) {
  opts = opts || {};
  const real = {};
  athletes.forEach((a) => { const o = a.data.orgId; if (o) real[o] = (real[o] || 0) + 1; });
  const sorted = coaches.slice().sort((a, b) => (millis(a.data.createdAt) - millis(b.data.createdAt)) || (a.id < b.id ? -1 : 1));
  let c = counter;                                                     // the signup counter, never lowered; at least the highest signupOrder already stored
  Object.keys(orgs).forEach((k) => { const so = orgs[k] && orgs[k].signupOrder; if (typeof so === 'number' && so > c) c = so; });
  const actions = [], reports = [];
  sorted.forEach((co) => {
    const orgId = co.data.orgId || co.id, cur = orgs[orgId] || null, n = real[orgId] || 0;
    const createdAt = co.data.createdAt || null;
    if (!cur) {
      const founder = c < FOUNDER_COACH_LIMIT;
      const doc = { tier: founder ? 'founder' : 'free', earlyAdopter: founder, athleteLimit: founder ? FOUNDER_ATHLETE_LIMIT : FREE_ATHLETE_LIMIT, coachLimit: COACH_LIMIT, athleteCount: n, signupOrder: c + 1, createdAt: createdAt || 'SERVER_TIMESTAMP' };
      c += 1; actions.push({ kind: 'create', orgId, doc });
      return;
    }
    const add = {};
    const tier = cur.tier !== undefined ? cur.tier : (c < FOUNDER_COACH_LIMIT ? 'founder' : 'free');
    if (cur.tier === undefined) add.tier = tier;
    if (cur.earlyAdopter === undefined) add.earlyAdopter = tier === 'founder';
    if (cur.athleteLimit === undefined) add.athleteLimit = tier === 'founder' ? FOUNDER_ATHLETE_LIMIT : FREE_ATHLETE_LIMIT;
    if (cur.coachLimit === undefined) add.coachLimit = COACH_LIMIT;
    if (cur.athleteCount === undefined) add.athleteCount = n;
    if (cur.signupOrder === undefined) { c += 1; add.signupOrder = c; }
    if (cur.createdAt === undefined) add.createdAt = createdAt || 'SERVER_TIMESTAMP';
    const differs = cur.athleteCount !== undefined && cur.athleteCount !== n;
    if (differs) reports.push({ orgId, stored: cur.athleteCount, real: n, fixed: !!opts.fixCount });
    if (differs && opts.fixCount) add.athleteCount = n;
    if (Object.keys(add).length) actions.push({ kind: 'complete', orgId, add });
  });
  return { actions, counterAfter: c, reports };
}

async function run(db, args, log, ts) {
  log = log || console.log; ts = ts || (() => 'SERVER_TIMESTAMP');
  const projectId = args.project;
  log('Project: ' + projectId);
  log('Mode:    ' + (args.apply ? 'APPLY requested' : 'DRY-RUN (no writes)') + (args.fixCount ? ' + fix-count' : ''));
  const coaches = (await db.collection('users').where('role', '==', 'coach').get()).docs.map((d) => ({ id: d.id, data: d.data() }));
  const athletes = (await db.collection('users').where('role', '==', 'athlete').get()).docs.map((d) => ({ data: d.data() }));
  const orgs = {};
  for (const co of coaches) { const id = co.data.orgId || co.id; const s = await db.collection('orgs').doc(id).get(); orgs[id] = s.exists ? s.data() : null; }
  const cs = await db.collection('meta').doc('counters').get();
  const counter = (cs.exists && cs.data().coachSignupCount) || 0;
  const p = plan(coaches, athletes, orgs, counter, { fixCount: args.fixCount });
  log('\n' + coaches.length + ' coach(es), ' + athletes.length + ' athlete(s); signup counter = ' + counter);
  p.actions.forEach((a) => {
    if (a.kind === 'create') log('  + create orgs/' + a.orgId + '  ' + JSON.stringify(Object.assign({}, a.doc, { createdAt: typeof a.doc.createdAt === 'string' ? a.doc.createdAt : '(coach createdAt)' })));
    else log('  ~ complete orgs/' + a.orgId + '  adds ' + JSON.stringify(Object.assign({}, a.add, a.add.createdAt !== undefined ? { createdAt: typeof a.add.createdAt === 'string' ? a.add.createdAt : '(coach createdAt)' } : {})));
  });
  p.reports.forEach((r) => log('  ! orgs/' + r.orgId + ' athleteCount is ' + r.stored + ' but ' + r.real + ' athlete(s) have this orgId' + (r.fixed ? '  (will be fixed)' : '  (left as it is; pass --fix-count)')));
  if (!p.actions.length && !p.reports.length) log('  nothing to do: every coach has a complete org doc and the counts match');
  const gate = checkApplyAllowed(args, projectId);
  let written = 0;
  if (gate.ok && (p.actions.length || p.counterAfter > counter)) {
    const b = db.batch();
    p.actions.forEach((a) => {
      const ref = db.collection('orgs').doc(a.orgId); const fix = (o) => { const r = Object.assign({}, o); if (r.createdAt === 'SERVER_TIMESTAMP') r.createdAt = ts(); return r; };
      if (a.kind === 'create') b.set(ref, fix(a.doc)); else b.update(ref, fix(a.add));
      written++;
    });
    if (p.counterAfter > counter) b.set(db.collection('meta').doc('counters'), { coachSignupCount: p.counterAfter }, { merge: true });
    await b.commit();
  } else if (args.apply && !gate.ok) log('\nNOT applying: ' + gate.reason);
  log('\nSummary: ' + p.actions.filter((a) => a.kind === 'create').length + ' to create, ' + p.actions.filter((a) => a.kind === 'complete').length + ' to complete, ' + p.reports.length + ' count mismatch(es); ' + written + ' org doc(s) written; counter ' + counter + ' -> ' + (gate.ok ? p.counterAfter : counter + ' (dry-run would set ' + p.counterAfter + ')') + '. Users, attendance and Auth were not touched.');
  return { plan: p, written, gate, counter };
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

module.exports = { parseArgs, checkApplyAllowed, plan, run };
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
