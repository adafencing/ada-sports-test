/**
 * ADA Sports - One-off sync: attach every athlete to the plan of their team (users/{uid}.templateId).
 *
 * Why: setting an athlete's Team in the hub now also writes templateId = pickTemplate(templates, team).id in the same update (Groups, Category plans). Athletes whose team was set
 * before that change can disagree: team U20 but no templateId (they follow the org default) or a templateId of another plan. This script brings them in line.
 *
 * Rule (the SAME code as the hub: HubPlanned.attachToTeam / pickTemplate from fencing-hub/assets/hub-planned.js, loaded here):
 *   expected = pickTemplate(the org's plans, athlete.team)      -> its id; a team without a plan -> no templateId (the field is deleted: the athlete follows the org default)
 *   a write happens only where the stored templateId differs from expected.
 *   no team at all -> expected = the org default: templateId is removed (no team = no team plan = default), like a cleared team in Groups.
 * Athletes that have an individual plan (athleteAdjustments/{org}/athletes/{uid} exists) AND whose followed plan would change are LISTED and
 * SKIPPED (there is no --force: move those one at a time in the hub, where the coach is asked first). Only users/{uid}.templateId is ever written; nothing else, no other collection.
 *
 * DRY-RUN BY DEFAULT. Writes nothing unless --apply AND --confirm-project=<same project id> are both given.
 *
 *   node scripts/sync-athlete-plans.js --project=<projectId>
 *   node scripts/sync-athlete-plans.js --project=<projectId> --apply --confirm-project=<projectId>
 *
 * --project is required (no default - never assume production or test). Requires GOOGLE_APPLICATION_CREDENTIALS for that same project.
 * Idempotent: a second run finds nothing to do.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');

function loadHubPlanned() {
  const ctx = vm.createContext({ Number, Math, Date, String, Array, Object, JSON, parseInt, Promise, RegExp, console });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'fencing-hub', 'assets', 'hub-planned.js'), 'utf8') + '\n;this.HP = HubPlanned;', ctx);
  return ctx.HP;
}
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

/* Pure planning step. athletes: [{id, data}], plansByOrg: {orgId: [{id, name, isDefault, team}]}, indivByOrg: {orgId: {uid: true}}.
   Returns {writes: [{id, orgId, name, team (null = no team), from: stored, to: expected|null}], skipped: [{id, orgId, name, team, ...}], ok: n (already right)}. */
function plan(athletes, plansByOrg, indivByOrg, HP) {
  HP = HP || loadHubPlanned();
  const out = { writes: [], skipped: [], ok: 0 };
  athletes.slice().sort((a, b) => (a.data.orgId || '').localeCompare(b.data.orgId || '') || (a.data.name || a.id).localeCompare(b.data.name || b.id)).forEach((a) => {
    const d = a.data, orgId = d.orgId || '', team = d.team || null;
    const tpls = plansByOrg[orgId] || [], stored = d.templateId || null, at = HP.attachToTeam(tpls, { templateId: stored }, team);
    if (stored === at.templateId) { out.ok++; return; }
    const row = { id: a.id, orgId, name: d.name || a.id, team, from: stored, to: at.templateId, noPlan: at.noPlan };
    if (at.changes && indivByOrg[orgId] && indivByOrg[orgId][a.id]) out.skipped.push(Object.assign(row, { fromName: nameOf(tpls, at.from), toName: nameOf(tpls, at.to) }));
    else out.writes.push(row);
  });
  return out;
}
function nameOf(tpls, id) { const t = tpls.filter((x) => x.id === id)[0]; return t ? t.name : '(none)'; }

async function run(db, args, log, fieldDelete, HP) {
  HP = HP || loadHubPlanned();
  const projectId = args.project;
  log((args.apply ? 'APPLY requested' : 'DRY-RUN') + ' - project ' + projectId);
  const usnap = await db.collection('users').where('role', '==', 'athlete').get();
  const athletes = usnap.docs.map((d) => ({ id: d.id, data: d.data() }));
  const orgs = {}; athletes.forEach((a) => { if (a.data.orgId) orgs[a.data.orgId] = true; });
  const plansByOrg = {}, indivByOrg = {};
  for (const orgId of Object.keys(orgs).sort()) {
    const t = await db.collection('seasonTemplates').doc(orgId).collection('templates').get();
    plansByOrg[orgId] = t.docs.map((d) => { const x = d.data() || {}; return { id: d.id, name: x.name || '(untitled)', isDefault: !!x.isDefault, team: x.team || null }; });
    const ad = await db.collection('athleteAdjustments').doc(orgId).collection('athletes').get();
    indivByOrg[orgId] = {}; ad.docs.forEach((d) => { if ((d.data() || {}).resultsOnly !== true) indivByOrg[orgId][d.id] = true; });      // a results-only document is not an individual plan
  }
  const p = plan(athletes, plansByOrg, indivByOrg, HP);
  p.writes.forEach((w) => log('  ~ ' + w.orgId + '  ' + w.name + ' [' + (w.team || 'no team') + ']  templateId ' + (w.from || '(none)') + ' -> ' + (w.to || '(deleted: ' + (w.team ? w.team + ' has no plan' : 'no team') + ', follows the org default)')));
  p.skipped.forEach((w) => log('  ! SKIPPED (has an individual plan, plan would change ' + w.fromName + ' -> ' + w.toName + ')  ' + w.orgId + '  ' + w.name + ' [' + (w.team || 'no team') + ']  - move in the hub (Groups / Category plans), where the coach is asked'));
  const gate = checkApplyAllowed(args, projectId);
  let written = 0;
  if (gate.ok && p.writes.length) {
    for (let i = 0; i < p.writes.length; i += 400) {
      const b = db.batch();
      p.writes.slice(i, i + 400).forEach((w) => { b.update(db.collection('users').doc(w.id), { templateId: w.to === null ? fieldDelete() : w.to }); written++; });
      await b.commit();
    }
  } else if (args.apply && !gate.ok) log('\nNOT applying: ' + gate.reason);
  log('\nSummary: ' + p.writes.length + ' to ' + (gate.ok ? 'write (written ' + written + ')' : 'write (dry-run: nothing written)') + ', ' + p.skipped.length + ' skipped (individual plan), ' + p.ok + ' already right');
  return { plan: p, written, gate };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.project) { console.error('Refusing to run: --project=<projectId> is required.'); process.exit(1); }
  if (args.apply) { const g = checkApplyAllowed(args, args.project); if (!g.ok) { console.error('Refusing to run: ' + g.reason); process.exit(1); } }
  const { initializeApp, applicationDefault } = require('firebase-admin/app');
  const { getFirestore, FieldValue } = require('firebase-admin/firestore');
  initializeApp({ credential: applicationDefault(), projectId: args.project });
  await run(getFirestore(), args, console.log, () => FieldValue.delete());
}

module.exports = { parseArgs, checkApplyAllowed, plan, run, loadHubPlanned };
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
