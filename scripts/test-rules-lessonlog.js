#!/usr/bin/env node
/**
 * Emulator test of the PROPOSED rules for lessonLog/{orgId}/entries (docs/lesson-log.rules.txt) + the attendance batch the hub writes (record + mirror in ONE batch).
 * firestore.rules is NOT edited: the block is inserted into an in-memory copy for the test (skipped when the file already carries it).
 *   npm --prefix scripts run test:rules-lessonlog        (demo project: cannot touch ada-sports-main or ada-handball)
 */
'use strict';
const fs = require('fs'), path = require('path');
const T = require('@firebase/rules-unit-testing'); const F = require('firebase/firestore');
const { initializeTestEnvironment, assertSucceeds, assertFails } = T;
const { doc, getDoc, getDocs, setDoc, deleteDoc, updateDoc, collection, query, where, serverTimestamp, writeBatch, deleteField } = F;
const ROOT = path.resolve(__dirname, '..');
const norm = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8').replace(/\r\n/g, '\n');
const block = fs.readFileSync(path.join(ROOT, 'docs', 'lesson-log.rules.txt'), 'utf8');
const k = norm.lastIndexOf('  }\n}');
const RULES = /match \/lessonLog\/\{orgId\}\/entries\//.test(norm) ? norm : norm.slice(0, k) + block + norm.slice(k);
const hp = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085').split(':');
let env, pass = 0, fail = 0;
const dbOf = w => env.authenticatedContext(w).firestore();
const D = (db, p) => doc(db, p);
const P = 'lessonLog/org1/entries/';
async function t(name, allowed, who, fn) {
  let ok = false; try { await (allowed ? assertSucceeds : assertFails)(fn(dbOf(who))); ok = true; } catch (e) { ok = false; }
  if (ok) pass++; else fail++; console.log((ok ? 'PASS' : 'FAIL') + '  ' + (allowed ? 'allow ' : 'deny  ') + name);
}
const entry = (o) => Object.assign({ athleteUid: 'ath1', date: '2026-12-02', recordId: '2026-12-02_am_fencing', enteredBy: 'coach1', createdAt: serverTimestamp() }, o || {});
const ID = '2026-12-02_am_fencing_ath1';
(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-ada-rules-ll', firestore: { rules: RULES, host: hp[0], port: +hp[1] } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => { const db = ctx.firestore(), S = (p, d) => setDoc(doc(db, p), d), now = new Date();
    await S('users/coach1', { role: 'coach', orgId: 'org1' }); await S('users/asst1', { role: 'assistantCoach', orgId: 'org1', coachId: 'coach1' });
    await S('users/hpd1', { role: 'hpd', orgId: 'org1' }); await S('users/ath1', { role: 'athlete', orgId: 'org1', team: 'Senior' }); await S('users/ath2', { role: 'athlete', orgId: 'org1' });
    await S('users/coachB', { role: 'coach', orgId: 'orgB' }); await S('users/athB', { role: 'athlete', orgId: 'orgB' });
    await S('attendance/org1/records/2026-12-02_am_fencing', { orgId: 'org1', date: '2026-12-02', type: 'fencing', marks: { ath1: { s: 'P', note: '' } }, lessons: { ath1: true }, takenBy: 'coach1', updatedBy: 'coach1' });
    await S('attendance/org1/records/2026-12-03_am_fencing', { orgId: 'org1', date: '2026-12-03', type: 'fencing', marks: { ath1: { s: 'P', note: '' } }, takenBy: 'coach1', updatedBy: 'coach1' });
    const e = (id, uid, date) => S(P + id, { athleteUid: uid, date, recordId: id.slice(0, id.length - uid.length - 1), enteredBy: 'coach1', createdAt: now });
    await e(ID, 'ath1', '2026-12-02'); await e('2026-12-01_am_fencing_ath2', 'ath2', '2026-12-01'); await e('2026-12-05_am_fencing_ath1', 'ath1', '2026-12-05'); });
  // ---- read
  await t('coach reads an entry', true, 'coach1', db => getDoc(D(db, P + ID)));
  await t('assistant reads an entry', true, 'asst1', db => getDoc(D(db, P + ID)));
  await t('HPD reads an entry', true, 'hpd1', db => getDoc(D(db, P + ID)));
  await t('staff range query on date (the hub: one single-field range)', true, 'coach1', db => getDocs(query(collection(db, 'lessonLog/org1/entries'), where('date', '>=', '2026-12-01'))));
  await t('coach of ANOTHER org cannot read', false, 'coachB', db => getDoc(D(db, P + ID)));
  await t('athlete of another org cannot read', false, 'athB', db => getDoc(D(db, P + ID)));
  await t('athlete reads OWN entry', true, 'ath1', db => getDoc(D(db, P + ID)));
  await t('athlete cannot read ANOTHER athlete\'s entry', false, 'ath1', db => getDoc(D(db, P + '2026-12-01_am_fencing_ath2')));
  await t('athlete query filtered by own uid (equality only)', true, 'ath1', db => getDocs(query(collection(db, 'lessonLog/org1/entries'), where('athleteUid', '==', 'ath1'))));
  await t('athlete unfiltered list is refused', false, 'ath1', db => getDocs(collection(db, 'lessonLog/org1/entries')));
  await t('athlete list filtered by ANOTHER uid is refused', false, 'ath1', db => getDocs(query(collection(db, 'lessonLog/org1/entries'), where('athleteUid', '==', 'ath2'))));
  // ---- staff create
  await t('coach creates an entry (id = recordId_uid)', true, 'coach1', db => setDoc(D(db, P + '2026-12-03_am_fencing_ath1'), entry({ date: '2026-12-03', recordId: '2026-12-03_am_fencing' })));
  await t('assistant creates an entry', true, 'asst1', db => setDoc(D(db, P + '2026-12-03_am_fencing_ath2'), entry({ athleteUid: 'ath2', date: '2026-12-03', recordId: '2026-12-03_am_fencing', enteredBy: 'asst1' })));
  await t('an ad-hoc record id works too ({date}_x_{base36})', true, 'coach1', db => setDoc(D(db, P + '2026-12-04_x_k3j9_ath1'), entry({ date: '2026-12-04', recordId: '2026-12-04_x_k3j9' })));
  await t('entry id must equal recordId_uid', false, 'coach1', db => setDoc(D(db, P + 'wrong-id'), entry()));
  await t('entry id with another uid is refused', false, 'coach1', db => setDoc(D(db, P + '2026-12-02_am_fencing_ath2'), entry()));
  await t('recordId must start with the date', false, 'coach1', db => setDoc(D(db, P + '2026-12-09_am_fencing_ath1'), entry({ recordId: '2026-12-09_am_fencing' })));
  await t('enteredBy must be the caller', false, 'coach1', db => setDoc(D(db, P + '2026-12-06_am_fencing_ath1'), entry({ date: '2026-12-06', recordId: '2026-12-06_am_fencing', enteredBy: 'asst1' })));
  await t('createdAt must be the server time', false, 'coach1', db => setDoc(D(db, P + '2026-12-07_am_fencing_ath1'), entry({ date: '2026-12-07', recordId: '2026-12-07_am_fencing', createdAt: new Date('2020-01-01') })));
  await t('an athlete of another org cannot get an entry', false, 'coach1', db => setDoc(D(db, P + '2026-12-08_am_fencing_athB'), entry({ athleteUid: 'athB', date: '2026-12-08', recordId: '2026-12-08_am_fencing' })));
  await t('an unknown field is refused', false, 'coach1', db => setDoc(D(db, P + '2026-12-10_am_fencing_ath1'), entry({ date: '2026-12-10', recordId: '2026-12-10_am_fencing', extra: 1 })));
  await t('a missing field (recordId) is refused', false, 'coach1', db => { const e = entry({ date: '2026-12-11' }); delete e.recordId; return setDoc(D(db, P + '2026-12-11_am_fencing_ath1'), e); });
  await t('a bad date is refused', false, 'coach1', db => setDoc(D(db, P + '12/02/2026_am_fencing_ath1'), entry({ date: '12/02/2026', recordId: '12/02/2026_am_fencing' })));
  await t('coach of another org cannot create here', false, 'coachB', db => setDoc(D(db, P + '2026-12-12_am_fencing_ath1'), entry({ date: '2026-12-12', recordId: '2026-12-12_am_fencing', enteredBy: 'coachB' })));
  await t('HPD cannot create', false, 'hpd1', db => setDoc(D(db, P + '2026-12-13_am_fencing_ath1'), entry({ date: '2026-12-13', recordId: '2026-12-13_am_fencing', enteredBy: 'hpd1' })));
  await t('an ATHLETE cannot create their own entry', false, 'ath1', db => setDoc(D(db, P + '2026-12-14_am_fencing_ath1'), entry({ date: '2026-12-14', recordId: '2026-12-14_am_fencing', enteredBy: 'ath1' })));
  // ---- no update
  await t('coach cannot update an entry (create / delete only)', false, 'coach1', db => updateDoc(D(db, P + ID), { enteredBy: 'coach1' }));
  await t('coach cannot overwrite an existing entry with set', false, 'coach1', db => setDoc(D(db, P + ID), entry()));
  await t('athlete cannot update their entry', false, 'ath1', db => updateDoc(D(db, P + ID), { date: '2026-12-09' }));
  // ---- delete
  await t('coach deletes an entry', true, 'coach1', db => deleteDoc(D(db, P + '2026-12-05_am_fencing_ath1')));
  await t('assistant deletes an entry', true, 'asst1', db => deleteDoc(D(db, P + '2026-12-01_am_fencing_ath2')));
  await t('deleting an entry that does not exist (an old tick with no mirror) is allowed for staff', true, 'coach1', db => deleteDoc(D(db, P + '2026-11-01_am_fencing_ath1')));
  await t('HPD cannot delete', false, 'hpd1', db => deleteDoc(D(db, P + ID)));
  await t('athlete cannot delete', false, 'ath1', db => deleteDoc(D(db, P + ID)));
  await t('coach of another org cannot delete', false, 'coachB', db => deleteDoc(D(db, P + ID)));
  // ---- the attendance save: record + mirror in ONE batch (what the hub writes)
  await t('batch: record (merge, lessons tick) + create entry succeeds as ONE batch', true, 'coach1', db => { const b = writeBatch(db);
    b.set(D(db, 'attendance/org1/records/2026-12-03_am_fencing'), { orgId: 'org1', date: '2026-12-03', type: 'fencing', marks: { ath1: { s: 'P', note: '' } }, lessons: { ath1: true }, updatedBy: 'coach1', updatedAt: serverTimestamp() }, { merge: true });
    b.set(D(db, P + '2026-12-15_am_fencing_ath1'), entry({ date: '2026-12-15', recordId: '2026-12-15_am_fencing' })); return b.commit(); });
  await t('batch: un-tick = record lessons deleteField + entry delete, ONE batch', true, 'asst1', db => { const b = writeBatch(db);
    b.set(D(db, 'attendance/org1/records/2026-12-02_am_fencing'), { orgId: 'org1', type: 'fencing', marks: { ath1: { s: 'P', note: '' } }, lessons: { ath1: deleteField() }, updatedBy: 'asst1', updatedAt: serverTimestamp() }, { merge: true });
    b.delete(D(db, P + ID)); return b.commit(); });
  await t('batch: an invalid entry fails the WHOLE batch (the record write is not applied either)', false, 'coach1', db => { const b = writeBatch(db);
    b.set(D(db, 'attendance/org1/records/2026-12-03_am_fencing'), { orgId: 'org1', type: 'fencing', marks: { ath1: { s: 'P', note: '' } }, lessons: { ath2: true }, updatedBy: 'coach1', updatedAt: serverTimestamp() }, { merge: true });
    b.set(D(db, P + 'bad-id'), entry()); return b.commit(); });
  await env.withSecurityRulesDisabled(async ctx => { const s = await getDoc(doc(ctx.firestore(), 'attendance/org1/records/2026-12-03_am_fencing')); const l = s.data().lessons || {};
    const okAtomic = l.ath2 === undefined; if (okAtomic) pass++; else fail++; console.log((okAtomic ? 'PASS' : 'FAIL') + '  atomic: the record of the failed batch has no lessons.ath2'); });
  await env.cleanup();
  console.log('\nlessonLog rules (proposed, emulator): ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e && e.stack || e); process.exit(2); });
