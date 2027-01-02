#!/usr/bin/env node
/**
 * Emulator test of the PROPOSED rules for performance/{orgId}/bouts (docs/performance-bouts.rules.txt).
 * firestore.rules is NOT edited: the proposed block is inserted into an in-memory copy of it for the test only.
 *   npm --prefix scripts run test:rules-performance
 * Demo project (demo-ada-rules-perf): cannot touch ada-sports-main or ada-handball.
 */
'use strict';
const fs = require('fs'), path = require('path');
const T = require('@firebase/rules-unit-testing'); const F = require('firebase/firestore');
const { initializeTestEnvironment, assertSucceeds, assertFails } = T;
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, serverTimestamp, deleteField } = F;
const ROOT = path.resolve(__dirname, '..');
const base = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
const block = fs.readFileSync(path.join(ROOT, 'docs', 'performance-bouts.rules.txt'), 'utf8');
const norm = base.replace(/\r\n/g, '\n'); const k = norm.lastIndexOf('  }\n}');
// the proposed block is inserted only when firestore.rules does not already carry it (once the owner has pasted it in, the file is used as it is)
const RULES = /match \/performance\/\{orgId\}\/bouts\//.test(norm) ? norm : norm.slice(0, k) + block + norm.slice(k);
const hp = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085').split(':');
let env, pass = 0, fail = 0;
const dbOf = w => env.authenticatedContext(w).firestore();
const D = (db, p) => doc(db, p);
const P = 'performance/org1/bouts/';
async function t(name, allowed, who, fn) {
  let ok = false; try { await (allowed ? assertSucceeds : assertFails)(fn(dbOf(who))); ok = true; } catch (e) { ok = false; }
  if (ok) pass++; else fail++; console.log((ok ? 'PASS' : 'FAIL') + '  ' + (allowed ? 'allow ' : 'deny  ') + name);
}
const fam = (a, p) => ({ att: a, pts: p }), Z = fam(0, 0);
const acts = () => ({ attack: fam(6, 4), parry: Z, counter: fam(2, 1), second: Z });
const seg = () => ({ early: acts(), mid: acts(), late: acts() });
const bout = (o) => Object.assign({ athleteUid: 'ath1', date: '2026-12-10', seasonKey: '2026-27', kind: 'training', priority: null, opponent: 'Opp', result: 'W', scoreFor: 5, scoreAgainst: 3, actions: acts(), notes: '', enteredBy: 'coach1', enteredRole: 'coach', verified: true, verifiedBy: 'coach1', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, o || {});
const aBout = o => bout(Object.assign({ enteredBy: 'ath1', enteredRole: 'athlete', verified: false, verifiedBy: null }, o || {}));
(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-ada-rules-perf', firestore: { rules: RULES, host: hp[0], port: +hp[1] } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => { const db = ctx.firestore(), S = (p, d) => setDoc(doc(db, p), d), now = new Date();
    await S('users/coach1', { role: 'coach', orgId: 'org1', name: 'C' }); await S('users/asst1', { role: 'assistantCoach', orgId: 'org1', coachId: 'coach1' });
    await S('users/hpd1', { role: 'hpd', orgId: 'org1' }); await S('users/ath1', { role: 'athlete', orgId: 'org1', team: 'Senior' }); await S('users/ath2', { role: 'athlete', orgId: 'org1', team: 'Senior' });
    await S('users/coachB', { role: 'coach', orgId: 'orgB' }); await S('users/athB', { role: 'athlete', orgId: 'orgB' });
    const base = { athleteUid: 'ath1', date: '2026-12-10', seasonKey: '2026-27', kind: 'training', priority: null, opponent: 'Opp', result: 'W', scoreFor: 5, scoreAgainst: 3, actions: acts(), notes: '', createdAt: now, updatedAt: now };
    await S(P + 'verified1', Object.assign({}, base, { enteredBy: 'coach1', enteredRole: 'coach', verified: true, verifiedBy: 'coach1' }));
    await S(P + 'unver1', Object.assign({}, base, { enteredBy: 'ath1', enteredRole: 'athlete', verified: false, verifiedBy: null }));
    await S(P + 'unverF', Object.assign({}, base, { enteredBy: 'ath1', enteredRole: 'athlete', verified: false, verifiedBy: null }));      // for the format tests
    await S(P + 'unver2', Object.assign({}, base, { enteredBy: 'ath1', enteredRole: 'athlete', verified: false, verifiedBy: null }));
    await S(P + 'other1', Object.assign({}, base, { athleteUid: 'ath2', enteredBy: 'coach1', enteredRole: 'coach', verified: true, verifiedBy: 'coach1' })); });
  const ts = serverTimestamp();
  // ---- read
  await t('coach reads', true, 'coach1', db => getDoc(D(db, P + 'verified1')));
  await t('assistant reads', true, 'asst1', db => getDoc(D(db, P + 'verified1')));
  await t('HPD reads', true, 'hpd1', db => getDoc(D(db, P + 'verified1')));
  await t('coach of ANOTHER org cannot read', false, 'coachB', db => getDoc(D(db, P + 'verified1')));
  await t('athlete reads OWN bout', true, 'ath1', db => getDoc(D(db, P + 'verified1')));
  await t('athlete cannot read another athlete\'s bout', false, 'ath1', db => getDoc(D(db, P + 'other1')));
  await t('athlete query filtered by own uid', true, 'ath1', db => getDocs(query(collection(db, 'performance/org1/bouts'), where('athleteUid', '==', 'ath1'), where('seasonKey', '==', '2026-27'))));
  await t('athlete unfiltered list is refused', false, 'ath1', db => getDocs(collection(db, 'performance/org1/bouts')));
  await t('coach seasonKey-only query', true, 'coach1', db => getDocs(query(collection(db, 'performance/org1/bouts'), where('seasonKey', '==', '2026-27'))));
  await t('athlete of another org cannot read', false, 'athB', db => getDoc(D(db, P + 'verified1')));
  // ---- staff create
  await t('coach creates (verified, verifiedBy self)', true, 'coach1', db => setDoc(D(db, P + 'n1'), bout()));
  await t('assistant creates (enteredRole assistant)', true, 'asst1', db => setDoc(D(db, P + 'n2'), bout({ enteredBy: 'asst1', enteredRole: 'assistant', verifiedBy: 'asst1' })));
  await t('assistant cannot claim enteredRole coach', false, 'asst1', db => setDoc(D(db, P + 'n3'), bout({ enteredBy: 'asst1', enteredRole: 'coach', verifiedBy: 'asst1' })));
  await t('enteredBy must be the caller', false, 'coach1', db => setDoc(D(db, P + 'n4'), bout({ enteredBy: 'asst1' })));
  await t('verifiedBy must be the caller', false, 'coach1', db => setDoc(D(db, P + 'n5'), bout({ verifiedBy: 'asst1' })));
  await t('HPD cannot create', false, 'hpd1', db => setDoc(D(db, P + 'n6'), bout({ enteredBy: 'hpd1' })));
  await t('coach cannot create for an athlete of another org', false, 'coach1', db => setDoc(D(db, P + 'n7'), bout({ athleteUid: 'athB' })));
  await t('coach of another org cannot create here', false, 'coachB', db => setDoc(D(db, P + 'n8'), bout({ enteredBy: 'coachB', verifiedBy: 'coachB' })));
  await t('createdAt must be the server time', false, 'coach1', db => setDoc(D(db, P + 'n9'), bout({ createdAt: new Date('2020-01-01') })));
  await t('competition bout with segments', true, 'coach1', db => setDoc(D(db, P + 'c1'), bout({ kind: 'competition', competitionId: 'cmp1', priority: 'A', segments: seg() })));
  await t('competition bout WITHOUT segments is refused', false, 'coach1', db => setDoc(D(db, P + 'c2'), bout({ kind: 'competition' })));
  await t('training bout WITH segments is refused', false, 'coach1', db => setDoc(D(db, P + 'c3'), bout({ segments: seg() })));
  // ---- stage: pool | de (optional, competition only; a competition bout without stage is DE and needs segments)
  await t('stage pool WITHOUT segments (competition)', true, 'coach1', db => setDoc(D(db, P + 's1'), bout({ kind: 'competition', stage: 'pool', competitionId: 'cmp1', priority: 'A' })));
  await t('stage pool WITH segments is refused', false, 'coach1', db => setDoc(D(db, P + 's2'), bout({ kind: 'competition', stage: 'pool', segments: seg() })));
  await t('stage de WITH segments', true, 'coach1', db => setDoc(D(db, P + 's3'), bout({ kind: 'competition', stage: 'de', segments: seg() })));
  await t('stage de WITHOUT segments is refused', false, 'coach1', db => setDoc(D(db, P + 's4'), bout({ kind: 'competition', stage: 'de' })));
  await t('legacy competition (no stage) WITHOUT segments is refused', false, 'coach1', db => setDoc(D(db, P + 's5'), bout({ kind: 'competition' })));
  await t('legacy competition (no stage) WITH segments still allowed', true, 'coach1', db => setDoc(D(db, P + 's6'), bout({ kind: 'competition', segments: seg() })));
  await t('stage on a TRAINING bout is refused (pool)', false, 'coach1', db => setDoc(D(db, P + 's7'), bout({ stage: 'pool' })));
  await t('stage on a TRAINING bout is refused (de)', false, 'coach1', db => setDoc(D(db, P + 's8'), bout({ stage: 'de', segments: seg() })));
  await t('unknown stage is refused', false, 'coach1', db => setDoc(D(db, P + 's9'), bout({ kind: 'competition', stage: 'semi', segments: seg() })));
  await t('athlete creates OWN pool bout (unverified, no segments)', true, 'ath1', db => setDoc(D(db, P + 's10'), aBout({ kind: 'competition', stage: 'pool' })));
  await t('athlete edits OWN pool bout into DE (stage + segments)', true, 'ath1', db => updateDoc(D(db, P + 's10'), { stage: 'de', segments: seg(), updatedAt: ts }));
  await t('update: dropping segments while stage stays de is refused', false, 'ath1', db => updateDoc(D(db, P + 's10'), { segments: deleteField(), updatedAt: ts }));
  await t('update: de -> pool needs the segments removed in the same write', false, 'ath1', db => updateDoc(D(db, P + 's10'), { stage: 'pool', updatedAt: ts }));
  await t('update: de -> pool WITH segments removed', true, 'ath1', db => updateDoc(D(db, P + 's10'), { stage: 'pool', segments: deleteField(), updatedAt: ts }));
  // ---- format: 'to5' | 'de15' (optional, TRAINING only; separate from stage)
  await t('format to5 on a training bout (coach)', true, 'coach1', db => setDoc(D(db, P + 'f1'), bout({ format: 'to5' })));
  await t('format de15 on a training bout (coach)', true, 'coach1', db => setDoc(D(db, P + 'f2'), bout({ format: 'de15', scoreFor: 15, scoreAgainst: 12 })));
  await t('a training bout without a format is still valid (older bouts)', true, 'coach1', db => setDoc(D(db, P + 'f3'), bout()));
  await t('any other format value is refused (de16)', false, 'coach1', db => setDoc(D(db, P + 'f4'), bout({ format: 'de16' })));
  await t('format must be a string value from the list (number refused)', false, 'coach1', db => setDoc(D(db, P + 'f5'), bout({ format: 5 })));
  await t('format on a COMPETITION bout is refused (pool)', false, 'coach1', db => setDoc(D(db, P + 'f6'), bout({ kind: 'competition', stage: 'pool', format: 'to5' })));
  await t('format on a COMPETITION bout is refused (de)', false, 'coach1', db => setDoc(D(db, P + 'f7'), bout({ kind: 'competition', stage: 'de', segments: seg(), format: 'de15' })));
  await t('athlete creates OWN training bout with format de15', true, 'ath1', db => setDoc(D(db, P + 'f8'), aBout({ format: 'de15', scoreFor: 15, scoreAgainst: 9 })));
  await t('athlete sets the format on OWN unverified bout', true, 'ath1', db => updateDoc(D(db, P + 'unverF'), { format: 'to5', updatedAt: ts }));
  await t('athlete changes the format of OWN unverified bout to an unknown value: refused', false, 'ath1', db => updateDoc(D(db, P + 'unverF'), { format: 'first-to-10', updatedAt: ts }));
  await t('athlete cannot set the format on a VERIFIED bout', false, 'ath1', db => updateDoc(D(db, P + 'verified1'), { format: 'to5', updatedAt: ts }));
  await t('athlete cannot set the format on ANOTHER athlete\'s bout', false, 'ath1', db => updateDoc(D(db, P + 'other1'), { format: 'to5', updatedAt: ts }));
  await t('coach verifies an unverified bout that has a format: the format stays', true, 'coach1', db => updateDoc(D(db, P + 'unverF'), { verified: true, verifiedBy: 'coach1', updatedAt: ts }));
  await t('update: removing the format with the delete marker is allowed', true, 'coach1', db => updateDoc(D(db, P + 'f1'), { format: deleteField(), updatedAt: ts }));
  // the hub desktop form's update patch shapes (every save carries stage / segments / competitionId, or the delete marker)
  await t('hub edit: a legacy competition bout (no stage) is saved as stage de with its segments', true, 'coach1', db => updateDoc(D(db, P + 's6'), { stage: 'de', segments: seg(), actions: acts(), competitionId: deleteField(), opponent: 'Edited', updatedAt: ts }));
  await t('hub edit: a pool bout is saved with stage pool and the segments delete marker', true, 'coach1', db => updateDoc(D(db, P + 's1'), { stage: 'pool', segments: deleteField(), opponent: 'Edited', updatedAt: ts }));
  await t('hub edit: a training bout carries stage + segments + competitionId delete markers (all absent) and is accepted', true, 'coach1', db => updateDoc(D(db, P + 'verified1'), { stage: deleteField(), segments: deleteField(), competitionId: deleteField(), opponent: 'T', updatedAt: ts }));
  await t('hub edit: a de bout saved without its segments is refused', false, 'coach1', db => updateDoc(D(db, P + 's3'), { stage: 'de', segments: deleteField(), updatedAt: ts }));
  await t('points above attempts refused', false, 'coach1', db => setDoc(D(db, P + 'v1'), bout({ actions: { attack: fam(3, 4), parry: Z, counter: Z, second: Z } })));
  await t('attempts above 200 refused', false, 'coach1', db => setDoc(D(db, P + 'v2'), bout({ actions: { attack: fam(201, 1), parry: Z, counter: Z, second: Z } })));
  await t('score above 45 refused', false, 'coach1', db => setDoc(D(db, P + 'v3'), bout({ scoreFor: 46 })));
  await t('opponent above 80 chars refused', false, 'coach1', db => setDoc(D(db, P + 'v4'), bout({ opponent: 'x'.repeat(81) })));
  await t('notes above 500 chars refused', false, 'coach1', db => setDoc(D(db, P + 'v5'), bout({ notes: 'x'.repeat(501) })));
  await t('priority outside A/B/C refused', false, 'coach1', db => setDoc(D(db, P + 'v6'), bout({ priority: 'D' })));
  await t('unknown field refused', false, 'coach1', db => setDoc(D(db, P + 'v7'), bout({ extra: 1 })));
  await t('bad seasonKey refused', false, 'coach1', db => setDoc(D(db, P + 'v8'), bout({ seasonKey: '2026' })));
  await t('bad kind refused', false, 'coach1', db => setDoc(D(db, P + 'v9'), bout({ kind: 'lesson' })));
  // ---- staff update / verify / delete
  await t('coach edits a bout (identity unchanged)', true, 'coach1', db => updateDoc(D(db, P + 'verified1'), { opponent: 'New', updatedAt: ts }));
  await t('assistant verifies an athlete bout', true, 'asst1', db => updateDoc(D(db, P + 'unver2'), { verified: true, verifiedBy: 'asst1', updatedAt: ts }));
  await t('cannot verify as someone else', false, 'coach1', db => updateDoc(D(db, P + 'other1'), { verified: true, verifiedBy: 'asst1', updatedAt: ts }));
  await t('staff cannot change enteredBy', false, 'coach1', db => updateDoc(D(db, P + 'verified1'), { enteredBy: 'asst1', updatedAt: ts }));
  await t('staff cannot change athleteUid', false, 'coach1', db => updateDoc(D(db, P + 'verified1'), { athleteUid: 'ath2', updatedAt: ts }));
  await t('staff cannot change enteredRole', false, 'coach1', db => updateDoc(D(db, P + 'verified1'), { enteredRole: 'athlete', updatedAt: ts }));
  await t('HPD cannot update', false, 'hpd1', db => updateDoc(D(db, P + 'verified1'), { opponent: 'x', updatedAt: ts }));
  await t('HPD cannot delete', false, 'hpd1', db => deleteDoc(D(db, P + 'verified1')));
  await t('coach of another org cannot update', false, 'coachB', db => updateDoc(D(db, P + 'verified1'), { opponent: 'x', updatedAt: ts }));
  await t('assistant deletes a bout', true, 'asst1', db => deleteDoc(D(db, P + 'other1')));
  // ---- athlete
  await t('athlete creates OWN unverified bout', true, 'ath1', db => setDoc(D(db, P + 'a1'), aBout()));
  await t('athlete cannot create for another athlete', false, 'ath1', db => setDoc(D(db, P + 'a2'), aBout({ athleteUid: 'ath2' })));
  await t('athlete cannot create verified', false, 'ath1', db => setDoc(D(db, P + 'a3'), aBout({ verified: true, verifiedBy: 'ath1' })));
  await t('athlete cannot claim enteredRole coach', false, 'ath1', db => setDoc(D(db, P + 'a4'), aBout({ enteredRole: 'coach' })));
  await t('athlete cannot set verifiedBy while unverified', false, 'ath1', db => setDoc(D(db, P + 'a5'), aBout({ verifiedBy: 'coach1' })));
  await t('athlete edits OWN unverified bout', true, 'ath1', db => updateDoc(D(db, P + 'unver1'), { opponent: 'Mine', actions: acts(), updatedAt: ts }));
  await t('athlete cannot verify own bout', false, 'ath1', db => updateDoc(D(db, P + 'unver1'), { verified: true, verifiedBy: 'ath1', updatedAt: ts }));
  await t('athlete cannot edit a VERIFIED bout', false, 'ath1', db => updateDoc(D(db, P + 'verified1'), { opponent: 'x', updatedAt: ts }));
  await t('athlete cannot edit another athlete\'s bout', false, 'ath2', db => updateDoc(D(db, P + 'unver1'), { opponent: 'x', updatedAt: ts }));
  await t('athlete cannot change enteredBy of own bout', false, 'ath1', db => updateDoc(D(db, P + 'unver1'), { enteredBy: 'coach1', updatedAt: ts }));
  await t('athlete cannot delete a VERIFIED bout', false, 'ath1', db => deleteDoc(D(db, P + 'verified1')));
  await t('athlete cannot delete another athlete\'s bout', false, 'ath2', db => deleteDoc(D(db, P + 'unver1')));
  await t('athlete deletes OWN unverified bout', true, 'ath1', db => deleteDoc(D(db, P + 'unver1')));
  await env.cleanup();
  console.log('\nperformance/bouts rules (proposed, emulator): ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e && e.stack || e); process.exit(2); });
