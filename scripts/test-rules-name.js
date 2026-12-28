#!/usr/bin/env node
/**
 * Emulator test of the PUBLISHED firestore.rules for "edit your own display name": users/{uid}.name, written by the owner as set({name},{merge:true}).
 *   npm --prefix scripts run test:rules-name        (demo project: cannot touch ada-sports-main or ada-handball)
 * Covers: each role (head coach, assistant, HPD, athlete) edits its own name; nobody edits another user's name (athlete, coach, assistant, HPD, another org);
 * the live name is what a coach roster query and an athlete's coach-doc read return afterwards; the owner still cannot change protected fields in the same write.
 */
'use strict';
const fs = require('fs'), path = require('path');
const T = require('@firebase/rules-unit-testing'); const F = require('firebase/firestore');
const { initializeTestEnvironment, assertSucceeds, assertFails } = T;
const { doc, getDoc, getDocs, setDoc, collection, query, where } = F;
const RULES = fs.readFileSync(path.resolve(__dirname, '..', 'firestore.rules'), 'utf8');
const hp = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085').split(':');
let env, pass = 0, fail = 0;
const dbOf = w => env.authenticatedContext(w).firestore();
async function t(name, allowed, who, fn) {
  let ok = false; try { await (allowed ? assertSucceeds : assertFails)(fn(dbOf(who))); ok = true; } catch (e) { ok = false; }
  if (ok) pass++; else fail++; console.log((ok ? 'PASS' : 'FAIL') + '  ' + (allowed ? 'allow ' : 'deny  ') + name);
}
const rename = (uid, name) => db => setDoc(doc(db, 'users/' + uid), { name }, { merge: true });
(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-ada-rules-name', firestore: { rules: RULES, host: hp[0], port: +hp[1] } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => { const db = ctx.firestore(), S = (p, d) => setDoc(doc(db, p), d);
    await S('users/coach1', { uid: 'coach1', role: 'coach', orgId: 'coach1', name: 'Head Coach', assignedAthletes: ['ath1'] });
    await S('users/asst1', { uid: 'asst1', role: 'assistantCoach', orgId: 'coach1', coachId: 'coach1', name: 'Assistant' });
    await S('users/hpd1', { uid: 'hpd1', role: 'hpd', orgId: 'coach1', name: 'Director' });
    await S('users/ath1', { uid: 'ath1', role: 'athlete', orgId: 'coach1', coachId: 'coach1', team: 'Senior', name: 'Athlete One' });
    await S('users/ath2', { uid: 'ath2', role: 'athlete', orgId: 'coach1', coachId: 'coach1', team: 'Senior', name: 'Athlete Two' });
    await S('users/coachB', { uid: 'coachB', role: 'coach', orgId: 'coachB', name: 'Other Coach' }); });
  // ---- each role edits its OWN name
  await t('head coach edits own name', true, 'coach1', rename('coach1', 'Head Coach Renamed'));
  await t('assistant coach edits own name', true, 'asst1', rename('asst1', 'Assistant Renamed'));
  await t('HPD edits own name', true, 'hpd1', rename('hpd1', 'Director Renamed'));
  await t('athlete edits own name', true, 'ath1', rename('ath1', 'Athlete One Renamed'));
  // ---- nobody edits someone else's name
  await t('athlete cannot rename ANOTHER athlete', false, 'ath1', rename('ath2', 'Hacked'));
  await t('athlete cannot rename their coach', false, 'ath1', rename('coach1', 'Hacked'));
  await t('head coach cannot rename an athlete', false, 'coach1', rename('ath2', 'Hacked'));
  await t('assistant cannot rename the head coach', false, 'asst1', rename('coach1', 'Hacked'));
  await t('assistant cannot rename an athlete', false, 'asst1', rename('ath2', 'Hacked'));
  await t('HPD cannot rename anyone else', false, 'hpd1', rename('ath2', 'Hacked'));
  await t('a coach of ANOTHER org cannot rename an athlete', false, 'coachB', rename('ath2', 'Hacked'));
  // ---- the write does not smuggle a protected field in
  await t('owner cannot change role in the same write', false, 'ath2', db => setDoc(doc(db, 'users/ath2'), { name: 'Ok Name', role: 'coach' }, { merge: true }));
  await t('owner cannot change orgId in the same write', false, 'ath2', db => setDoc(doc(db, 'users/ath2'), { name: 'Ok Name', orgId: 'coachB' }, { merge: true }));
  // ---- the new name is what staff and the athlete read afterwards
  const names = async (db) => (await getDocs(query(collection(db, 'users'), where('orgId', '==', 'coach1')))).docs.reduce((m, d) => (m[d.id] = d.data().name, m), {});
  let seen = null;
  await t('coach roster query (users by orgId) succeeds', true, 'coach1', async db => { seen = await names(db); });
  const okRoster = seen && seen.ath1 === 'Athlete One Renamed' && seen.asst1 === 'Assistant Renamed' && seen.coach1 === 'Head Coach Renamed' && seen.ath2 === 'Athlete Two';
  console.log((okRoster ? 'PASS' : 'FAIL') + '  coach roster returns the NEW names (own-edited ath1 / asst1 / coach1) and the untouched ath2 keeps hers  ' + JSON.stringify(seen)); okRoster ? pass++ : fail++;
  let coachSeen = null;
  await t('athlete reads the head coach doc (the Me tab coach name)', true, 'ath1', async db => { coachSeen = (await getDoc(doc(db, 'users/coach1'))).data().name; });
  console.log((coachSeen === 'Head Coach Renamed' ? 'PASS' : 'FAIL') + '  athlete app sees the coach\'s NEW name  ' + coachSeen); coachSeen === 'Head Coach Renamed' ? pass++ : fail++;
  await env.cleanup();
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('crashed', e); process.exit(2); });
