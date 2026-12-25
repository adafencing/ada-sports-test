#!/usr/bin/env node
/**
 * Diagnosis (rules emulator, demo project only): the hub athlete-groups save (saveField in fencing-hub/athlete-profiles/groups/index.html)
 * for a fencer who SIGNED UP HIMSELF and then LINKED to the coach, against one who signed up with the coach's code.
 * Every field the real pages write is reproduced from the pages' own code (signup.html athleteDoc, fencing/athlete.html submitCoachLink).
 *   npm --prefix scripts run diagnose:groups
 */
'use strict';
const fs = require('fs'), path = require('path');
const T = require('@firebase/rules-unit-testing'), F = require('firebase/firestore');
const { initializeTestEnvironment, assertSucceeds, assertFails } = T;
const { doc, setDoc, updateDoc, writeBatch, arrayUnion, deleteField, serverTimestamp, getDoc } = F;
const ROOT = path.resolve(__dirname, '..'), RULES = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
const hp = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085').split(':');
const CODE = 'ABCD2345';
/* the same rules WITHOUT the combined "team + templateId" block (what a project would have if that block was never published) */
const i0 = RULES.indexOf('// Hub: setting/changing an athlete\'s team also attaches'), i1 = RULES.indexOf('// Hub Athlete Profile: coach/assistant may set ONLY');
const RULES_OLD = RULES.slice(0, i0) + RULES.slice(i1);
if (i0 < 0 || i1 < 0) throw new Error('rules markers not found');
async function scenario(label, RULESTEXT) {
  console.log('\n===== ' + label + ' =====');
  const env = await initializeTestEnvironment({ projectId: 'demo-ada-diag', firestore: { rules: RULESTEXT, host: hp[0], port: +hp[1] } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => { const db = ctx.firestore();
    await setDoc(doc(db, 'users/coach'), { role: 'coach', uid: 'coach', name: 'Head', orgId: 'coach', inviteCode: CODE, assignedAthletes: [] });
    await setDoc(doc(db, 'orgs/coach'), { athleteCount: 0, athleteLimit: 50 }); });
  const _c = {}; const as = (uid) => _c[uid] || (_c[uid] = env.authenticatedContext(uid).firestore());
  // --- fencer A (the failing one): signs up with NO code (signup.html: orgId = own uid, coachId null, no inviteCode), later links (athlete.html submitCoachLink batch)
  await assertSucceeds(setDoc(doc(as('selfA'), 'users/selfA'), { role: 'athlete', uid: 'selfA', name: 'Self A', email: 'a@x', orgId: 'selfA', coachId: null, discipline: 'fencing', createdAt: serverTimestamp() }));
  { const b = writeBatch(as('selfA')); b.update(doc(as('selfA'), 'users/selfA'), { coachId: 'coach', orgId: 'coach', inviteCode: CODE }); b.update(doc(as('selfA'), 'users/coach'), { assignedAthletes: arrayUnion('selfA') });
    try { await b.commit(); console.log('link batch: OK'); } catch (e) { console.log('link batch FAILED:', e.code || e.message); } }
  // --- fencer B (works): signs up WITH the code (signup.html: coachId/orgId set at create, inviteCode = typed code)
  await assertSucceeds(setDoc(doc(as('codeB'), 'users/codeB'), { role: 'athlete', uid: 'codeB', name: 'Code B', email: 'b@x', orgId: 'coach', coachId: 'coach', discipline: 'fencing', inviteCode: CODE, createdAt: serverTimestamp() }));
  const dump = async (id) => { let s; await env.withSecurityRulesDisabled(async c => { s = (await getDoc(doc(c.firestore(), 'users/' + id))).data(); }); return Object.keys(s).sort().map(k => k + '=' + JSON.stringify(s[k] && s[k].toDate ? 'Timestamp' : s[k])).join(', '); };
  console.log('A doc: ' + await dump('selfA')); console.log('B doc: ' + await dump('codeB'));
  const coach = as('coach');
  const WRITES = [['team=Senior + templateId "T1" (team has a plan)', { team: 'Senior', templateId: 'T1' }], ['team=Senior + templateId deleted (no plan)', { team: 'Senior', templateId: deleteField() }],
    ['team cleared', { team: null, templateId: deleteField() }], ['programme=Reserve', { programme: 'Reserve' }], ['location=Riyadh', { location: 'Riyadh' }]];
  for (const id of ['selfA', 'codeB']) for (const [n, p] of WRITES) {
    try { await updateDoc(doc(coach, 'users/' + id), p); console.log((id + '          ').slice(0, 7), 'OK     ', n); } catch (e) { console.log((id + '          ').slice(0, 7), 'DENIED ', n, '-', e.code); } }
  // --- data variants of the failing fencer (each on its own doc), for the coach's team write {team:'Senior', templateId:'T1'} and programme
  const VAR = { 'has templateId T1 already': { templateId: 'T1' }, 'team: empty string': { team: '' }, 'programme: empty string': { programme: '' }, 'location: "Jeddah" (not allowed)': { location: 'Jeddah' }, 'orgId = own uid (never re-pointed)': { orgId: 'VAR' }, 'role missing': { role: null } };
  let n = 0;
  for (const [vn, extra] of Object.entries(VAR)) { const id = 'v' + (++n); await env.withSecurityRulesDisabled(async c => { const d = Object.assign({ role: 'athlete', uid: id, name: vn, orgId: 'coach', coachId: 'coach' }, extra); if (d.orgId === 'VAR') d.orgId = id; if (d.role === null) delete d.role; await setDoc(doc(c.firestore(), 'users/' + id), d); });
    const r = []; for (const [wn, p] of [['team+templateId', { team: 'Senior', templateId: 'T2' }], ['programme', { programme: 'Reserve' }]]) { try { await updateDoc(doc(coach, 'users/' + id), p); r.push(wn + ' OK'); } catch (e) { r.push(wn + ' DENIED'); } } console.log('variant [' + vn + ']: ' + r.join(' | ')); }
  await env.cleanup();
}
(async () => { await scenario('rules = repo firestore.rules', RULES); await scenario('rules WITHOUT the combined team+templateId block', RULES_OLD); })().catch(e => { console.error(e); process.exit(1); });
