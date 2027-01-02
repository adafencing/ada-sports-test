#!/usr/bin/env node
/**
 * Emulator test of the PROPOSED rules for athleteAdjustments (docs/athlete-adjustments.rules.txt). firestore.rules is NOT edited: the block is inserted into
 * an in-memory copy for the test (skipped when the file already carries it).
 *   npm --prefix scripts run test:rules-adjustments        (demo project: cannot touch ada-sports-main or ada-handball)
 */
'use strict';
const fs = require('fs'), path = require('path');
const T = require('@firebase/rules-unit-testing'); const F = require('firebase/firestore');
const { initializeTestEnvironment, assertSucceeds, assertFails } = T;
const { doc, getDoc, getDocs, setDoc, deleteDoc, updateDoc, collection, query, where, serverTimestamp } = F;
const ROOT = path.resolve(__dirname, '..');
const norm = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8').replace(/\r\n/g, '\n');
const block = fs.readFileSync(path.join(ROOT, 'docs', 'athlete-adjustments.rules.txt'), 'utf8');
// the rules under test: firestore.rules when its athleteAdjustments block already allows competitionPriority; otherwise the block of docs/athlete-adjustments.rules.txt
// replaces whatever athleteAdjustments block firestore.rules carries (or is appended to it). firestore.rules itself is never written.
const hasBlock = /match \/athleteAdjustments\/\{orgId\}\/athletes\//.test(norm), repoReady = hasBlock && /competitionPriority/.test(norm);
function stripBlock(s) { const i = s.indexOf('match /athleteAdjustments/'); if (i < 0) return s; const lineStart = s.lastIndexOf('\n', i) + 1; let d = 0, j = s.indexOf('{', s.indexOf('{athleteUid}', i) + 12); for (; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}') { d--; if (d === 0) break; } } return s.slice(0, lineStart) + s.slice(j + 1); }
const base = hasBlock ? stripBlock(norm) : norm, kk = base.lastIndexOf('  }\n}');
const RULES = repoReady ? norm : base.slice(0, kk) + block + base.slice(kk);
console.log('rules under test: ' + (repoReady ? 'firestore.rules (already has competitionPriority)' : 'firestore.rules + docs/athlete-adjustments.rules.txt (firestore.rules has no competitionPriority yet)'));
const hp = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085').split(':');
let env, pass = 0, fail = 0;
const dbOf = w => env.authenticatedContext(w).firestore();
const D = (db, p) => doc(db, p);
const A = 'athleteAdjustments/org1/athletes/ath1', DAY = A + '/days/2026-12-20';
async function t(name, allowed, who, fn) {
  let ok = false; try { await (allowed ? assertSucceeds : assertFails)(fn(dbOf(who))); ok = true; } catch (e) { ok = false; }
  if (ok) pass++; else fail++; console.log((ok ? 'PASS' : 'FAIL') + '  ' + (allowed ? 'allow ' : 'deny  ') + name);
}
const sess = [{ id: 'a1', type: 'technical', label: 'AM Technical', duration: 60, rpe: 5, recommended: false }];
const day = (o) => Object.assign({ athleteUid: 'ath1', date: '2026-12-20', sessions: sess, reason: 'Injury', updatedBy: 'org1', updatedAt: serverTimestamp() }, o || {});
const comp = (o) => Object.assign({ athleteUid: 'ath1', addCompetitions: [{ id: 'c1', name: 'Open', date: '2026-12-26', priority: 'B' }], skipCompetitionIds: ['t1'], updatedBy: 'org1', updatedAt: serverTimestamp() }, o || {});
(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-ada-rules-aa', firestore: { rules: RULES, host: hp[0], port: +hp[1] } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => { const db = ctx.firestore(), S = (p, d) => setDoc(doc(db, p), d), now = new Date();
    await S('users/org1', { role: 'coach', orgId: 'org1' }); await S('users/asst1', { role: 'assistantCoach', orgId: 'org1', coachId: 'org1' });
    await S('users/hpd1', { role: 'hpd', orgId: 'org1' }); await S('users/ath1', { role: 'athlete', orgId: 'org1', team: 'Senior' }); await S('users/ath2', { role: 'athlete', orgId: 'org1' });
    await S('users/orgB', { role: 'coach', orgId: 'orgB' }); await S('users/athB', { role: 'athlete', orgId: 'orgB' });
    await S('users/coach2', { role: 'coach', orgId: 'org1' });                // a second "coach" doc in the org that is not the head coach (uid != orgId)
    await S(A, { athleteUid: 'ath1', addCompetitions: [], skipCompetitionIds: [], updatedBy: 'org1', updatedAt: now });
    await S(DAY, { athleteUid: 'ath1', date: '2026-12-20', sessions: [], reason: '', updatedBy: 'org1', updatedAt: now });
    await S('athleteAdjustments/org1/athletes/ath2/days/2026-12-20', { athleteUid: 'ath2', date: '2026-12-20', sessions: [], reason: '', updatedBy: 'org1', updatedAt: now }); });
  // ---- read
  for (const [who, nm] of [['org1', 'head coach'], ['asst1', 'assistant'], ['hpd1', 'HPD']]) {
    await t(nm + ' reads the athlete doc', true, who, db => getDoc(D(db, A)));
    await t(nm + ' reads a day', true, who, db => getDoc(D(db, DAY)));
    await t(nm + ' lists the days with a date range', true, who, db => getDocs(query(collection(db, A + '/days'), where('date', '>=', '2026-12-01'), where('date', '<=', '2026-12-31'))));
  }
  await t('athlete reads OWN doc', true, 'ath1', db => getDoc(D(db, A)));
  await t('athlete reads OWN day', true, 'ath1', db => getDoc(D(db, DAY)));
  await t('athlete lists OWN days', true, 'ath1', db => getDocs(query(collection(db, A + '/days'), where('date', '>=', '2026-12-01'))));
  await t('athlete cannot read ANOTHER athlete\'s doc', false, 'ath2', db => getDoc(D(db, A)));
  await t('athlete cannot read ANOTHER athlete\'s day', false, 'ath2', db => getDoc(D(db, DAY)));
  await t('athlete cannot list ANOTHER athlete\'s days', false, 'ath2', db => getDocs(collection(db, A + '/days')));
  await t('athlete of another org cannot read', false, 'athB', db => getDoc(D(db, A)));
  await t('coach of another org cannot read the doc', false, 'orgB', db => getDoc(D(db, A)));
  await t('coach of another org cannot read a day', false, 'orgB', db => getDoc(D(db, DAY)));
  await t('an athlete may read their own doc that does not exist yet', true, 'ath2', db => getDoc(D(db, 'athleteAdjustments/org1/athletes/ath2')));
  // ---- day writes
  await t('head coach creates a day (id = date)', true, 'org1', db => setDoc(D(db, A + '/days/2026-12-21'), day({ date: '2026-12-21' })));
  await t('head coach saves an individual REST day (sessions = [])', true, 'org1', db => setDoc(D(db, A + '/days/2026-12-22'), day({ date: '2026-12-22', sessions: [], reason: '' })));
  await t('head coach updates (replaces) an existing day', true, 'org1', db => setDoc(D(db, DAY), day()));
  await t('head coach deletes a day (Reset to team plan)', true, 'org1', db => deleteDoc(D(db, DAY)));
  await t('the day id must equal its date', false, 'org1', db => setDoc(D(db, A + '/days/2026-12-23'), day({ date: '2026-12-24' })));
  await t('a bad date is refused', false, 'org1', db => setDoc(D(db, A + '/days/23-12-2026'), day({ date: '23-12-2026' })));
  await t('athleteUid must equal the path uid', false, 'org1', db => setDoc(D(db, A + '/days/2026-12-25'), day({ date: '2026-12-25', athleteUid: 'ath2' })));
  await t('updatedBy must be the caller', false, 'org1', db => setDoc(D(db, A + '/days/2026-12-25'), day({ date: '2026-12-25', updatedBy: 'someone' })));
  await t('updatedAt must be the server time', false, 'org1', db => setDoc(D(db, A + '/days/2026-12-25'), day({ date: '2026-12-25', updatedAt: new Date('2020-01-01') })));
  await t('reason longer than 120 is refused', false, 'org1', db => setDoc(D(db, A + '/days/2026-12-25'), day({ date: '2026-12-25', reason: 'x'.repeat(121) })));
  await t('reason of exactly 120 is allowed', true, 'org1', db => setDoc(D(db, A + '/days/2026-12-25'), day({ date: '2026-12-25', reason: 'x'.repeat(120) })));
  await t('sessions must be a list', false, 'org1', db => setDoc(D(db, A + '/days/2026-12-25'), day({ date: '2026-12-25', sessions: { a: 1 } })));
  await t('more than 8 sessions is refused', false, 'org1', db => setDoc(D(db, A + '/days/2026-12-25'), day({ date: '2026-12-25', sessions: new Array(9).fill(sess[0]) })));
  await t('an unknown field is refused', false, 'org1', db => setDoc(D(db, A + '/days/2026-12-25'), day({ date: '2026-12-25', extra: 1 })));
  await t('a missing field (reason) is refused', false, 'org1', db => { const d = day({ date: '2026-12-25' }); delete d.reason; return setDoc(D(db, A + '/days/2026-12-25'), d); });
  await t('a day for an athlete of ANOTHER org is refused', false, 'org1', db => setDoc(D(db, 'athleteAdjustments/org1/athletes/athB/days/2026-12-25'), day({ date: '2026-12-25', athleteUid: 'athB' })));
  await t('assistant cannot write a day', false, 'asst1', db => setDoc(D(db, A + '/days/2026-12-26'), day({ date: '2026-12-26', updatedBy: 'asst1' })));
  await t('assistant cannot delete a day', false, 'asst1', db => deleteDoc(D(db, 'athleteAdjustments/org1/athletes/ath2/days/2026-12-20')));
  await t('HPD cannot write a day', false, 'hpd1', db => setDoc(D(db, A + '/days/2026-12-26'), day({ date: '2026-12-26', updatedBy: 'hpd1' })));
  await t('the athlete cannot write their own day', false, 'ath1', db => setDoc(D(db, A + '/days/2026-12-26'), day({ date: '2026-12-26', updatedBy: 'ath1' })));
  await t('the athlete cannot delete their own day', false, 'ath1', db => deleteDoc(D(db, 'athleteAdjustments/org1/athletes/ath1/days/2026-12-21')));
  await t('a second coach doc of the org (uid != orgId) cannot write', false, 'coach2', db => setDoc(D(db, A + '/days/2026-12-26'), day({ date: '2026-12-26', updatedBy: 'coach2' })));
  await t('coach of another org cannot write here', false, 'orgB', db => setDoc(D(db, A + '/days/2026-12-26'), day({ date: '2026-12-26', updatedBy: 'orgB' })));
  // ---- athlete (competitions) doc writes
  await t('head coach writes the competitions doc', true, 'org1', db => setDoc(D(db, A), comp()));
  await t('head coach writes an empty competitions doc', true, 'org1', db => setDoc(D(db, 'athleteAdjustments/org1/athletes/ath2'), comp({ athleteUid: 'ath2', addCompetitions: [], skipCompetitionIds: [] })));
  await t('addCompetitions must be a list', false, 'org1', db => setDoc(D(db, A), comp({ addCompetitions: 'x' })));
  await t('more than 30 added competitions is refused', false, 'org1', db => setDoc(D(db, A), comp({ addCompetitions: new Array(31).fill({ id: 'c', name: 'n', date: '2026-12-26', priority: 'A' }) })));
  await t('more than 60 skipped ids is refused', false, 'org1', db => setDoc(D(db, A), comp({ skipCompetitionIds: new Array(61).fill('t') })));
  await t('skipCompetitionIds must be a list', false, 'org1', db => setDoc(D(db, A), comp({ skipCompetitionIds: 'x' })));
  await t('an unknown field on the competitions doc is refused', false, 'org1', db => setDoc(D(db, A), comp({ extra: 1 })));
  await t('athleteUid must equal the path uid', false, 'org1', db => setDoc(D(db, A), comp({ athleteUid: 'ath2' })));
  await t('updatedBy must be the caller', false, 'org1', db => setDoc(D(db, A), comp({ updatedBy: 'x' })));
  await t('updatedAt must be the server time', false, 'org1', db => setDoc(D(db, A), comp({ updatedAt: new Date('2020-01-01') })));
  await t('assistant cannot write the competitions doc', false, 'asst1', db => setDoc(D(db, A), comp({ updatedBy: 'asst1' })));
  await t('HPD cannot write the competitions doc', false, 'hpd1', db => setDoc(D(db, A), comp({ updatedBy: 'hpd1' })));
  await t('the athlete cannot write their competitions doc', false, 'ath1', db => setDoc(D(db, A), comp({ updatedBy: 'ath1' })));
  // ---- competitionPriority (the athlete's own A/B/C label per team competition)
  await t('head coach writes a valid competitionPriority map', true, 'org1', db => setDoc(D(db, A), comp({ competitionPriority: { t1: 'A', t2: 'C' } })));
  await t('competitionPriority may be an empty map', true, 'org1', db => setDoc(D(db, A), comp({ competitionPriority: {} })));
  await t('a doc without competitionPriority is still valid (older documents)', true, 'org1', db => setDoc(D(db, A), comp()));
  const big = n => { const o = {}; for (let i = 0; i < n; i++) o['t' + i] = 'B'; return o; };
  await t('exactly 60 competitionPriority entries is allowed', true, 'org1', db => setDoc(D(db, A), comp({ competitionPriority: big(60) })));
  await t('more than 60 competitionPriority entries is refused', false, 'org1', db => setDoc(D(db, A), comp({ competitionPriority: big(61) })));
  await t('competitionPriority must be a map (list refused)', false, 'org1', db => setDoc(D(db, A), comp({ competitionPriority: ['A'] })));
  await t('competitionPriority must be a map (string refused)', false, 'org1', db => setDoc(D(db, A), comp({ competitionPriority: 'A' })));
  await t('assistant cannot write competitionPriority', false, 'asst1', db => setDoc(D(db, A), comp({ updatedBy: 'asst1', competitionPriority: { t1: 'A' } })));
  await t('HPD cannot write competitionPriority', false, 'hpd1', db => setDoc(D(db, A), comp({ updatedBy: 'hpd1', competitionPriority: { t1: 'A' } })));
  await t('the athlete cannot write competitionPriority', false, 'ath1', db => setDoc(D(db, A), comp({ updatedBy: 'ath1', competitionPriority: { t1: 'A' } })));
  await t('a second coach doc (uid != orgId) cannot write competitionPriority', false, 'coach2', db => setDoc(D(db, A), comp({ updatedBy: 'coach2', competitionPriority: { t1: 'A' } })));
  await t('coach of another org cannot write competitionPriority', false, 'orgB', db => setDoc(D(db, A), comp({ updatedBy: 'orgB', competitionPriority: { t1: 'A' } })));
  await t('an athlete reads their OWN competitionPriority (the doc)', true, 'ath1', db => getDoc(D(db, A)));
  await t('another athlete cannot read it', false, 'ath2', db => getDoc(D(db, A)));
  await t('head coach writes it with the athlete of the path (athleteUid check still applies)', false, 'org1', db => setDoc(D(db, A), comp({ athleteUid: 'ath2', competitionPriority: { t1: 'A' } })));
  // ---- phaseOverrides (the athlete's own phase for single weeks; "_start" = the team start date they were made against) and competitionResults (target / result / notes per competition)
  const bigMap = (n, v) => { const o = {}; for (let i = 0; i < n; i++) o['k' + i] = v; return o; };
  await t('head coach writes a valid phaseOverrides map (+ _start)', true, 'org1', db => setDoc(D(db, A), comp({ phaseOverrides: { '3': 'prep', '30': 'comp', _start: '2026-11-29' } })));
  await t('phaseOverrides may be an empty map', true, 'org1', db => setDoc(D(db, A), comp({ phaseOverrides: {} })));
  await t('a doc without phaseOverrides is still valid (older documents)', true, 'org1', db => setDoc(D(db, A), comp()));
  await t('exactly 53 phaseOverrides entries (52 weeks + _start) is allowed', true, 'org1', db => setDoc(D(db, A), comp({ phaseOverrides: bigMap(53, 'prep') })));
  await t('more than 53 phaseOverrides entries is refused', false, 'org1', db => setDoc(D(db, A), comp({ phaseOverrides: bigMap(54, 'prep') })));
  await t('phaseOverrides must be a map (list refused)', false, 'org1', db => setDoc(D(db, A), comp({ phaseOverrides: ['prep'] })));
  await t('phaseOverrides must be a map (string refused)', false, 'org1', db => setDoc(D(db, A), comp({ phaseOverrides: 'prep' })));
  await t('assistant cannot write phaseOverrides', false, 'asst1', db => setDoc(D(db, A), comp({ updatedBy: 'asst1', phaseOverrides: { '3': 'prep' } })));
  await t('HPD cannot write phaseOverrides', false, 'hpd1', db => setDoc(D(db, A), comp({ updatedBy: 'hpd1', phaseOverrides: { '3': 'prep' } })));
  await t('the athlete cannot write phaseOverrides', false, 'ath1', db => setDoc(D(db, A), comp({ updatedBy: 'ath1', phaseOverrides: { '3': 'prep' } })));
  await t('coach of another org cannot write phaseOverrides', false, 'orgB', db => setDoc(D(db, A), comp({ updatedBy: 'orgB', phaseOverrides: { '3': 'prep' } })));
  await t('head coach writes a valid competitionResults map (target, result, notes)', true, 'org1', db => setDoc(D(db, A), comp({ competitionResults: { t1: { target: 'Top 8', result: 'Top 4', notes: 'Strong pool' }, ind1: { target: '', result: '', notes: 'x' } } })));
  await t('competitionResults may be an empty map', true, 'org1', db => setDoc(D(db, A), comp({ competitionResults: {} })));
  await t('a doc without competitionResults is still valid (older documents)', true, 'org1', db => setDoc(D(db, A), comp()));
  await t('exactly 90 competitionResults entries is allowed', true, 'org1', db => setDoc(D(db, A), comp({ competitionResults: bigMap(90, { target: 'a', result: 'b', notes: '' }) })));
  await t('more than 90 competitionResults entries is refused', false, 'org1', db => setDoc(D(db, A), comp({ competitionResults: bigMap(91, { target: 'a', result: 'b', notes: '' }) })));
  await t('competitionResults must be a map (list refused)', false, 'org1', db => setDoc(D(db, A), comp({ competitionResults: [{ target: 'a' }] })));
  await t('competitionResults must be a map (string refused)', false, 'org1', db => setDoc(D(db, A), comp({ competitionResults: 'x' })));
  await t('assistant cannot write competitionResults', false, 'asst1', db => setDoc(D(db, A), comp({ updatedBy: 'asst1', competitionResults: { t1: { target: 'a' } } })));
  await t('HPD cannot write competitionResults', false, 'hpd1', db => setDoc(D(db, A), comp({ updatedBy: 'hpd1', competitionResults: { t1: { target: 'a' } } })));
  const sotcRes = { target: '', result: '', notes: '', placement: 3, reachedDE: true, priority: 'A', compName: 'Cup', compDate: '2026-12-01', boutsComplete: true, boutsCompleteBy: 'hpd1' };
  await t('SOTC: the assistant cannot write a placement or the All bouts analysed tick', false, 'asst1', db => setDoc(D(db, A), comp({ updatedBy: 'asst1', competitionResults: { t1: Object.assign({}, sotcRes, { boutsCompleteBy: 'asst1' }) } })));
  await t('SOTC: the assistant cannot write a placement alone', false, 'asst1', db => setDoc(D(db, A), comp({ updatedBy: 'asst1', competitionResults: { t1: { target: '', result: '', notes: '', placement: 3, reachedDE: true } } })));
  await t('SOTC: HPD cannot write a placement or the All bouts analysed tick', false, 'hpd1', db => setDoc(D(db, A), comp({ updatedBy: 'hpd1', competitionResults: { t1: sotcRes } })));
  await t('SOTC: HPD cannot write the tick alone', false, 'hpd1', db => setDoc(D(db, A), comp({ updatedBy: 'hpd1', competitionResults: { t1: { target: '', result: '', notes: '', boutsComplete: true } } })));
  await t('SOTC: the head coach CAN write both (control)', true, 'org1', db => setDoc(D(db, A), comp({ updatedBy: 'org1', competitionResults: { t1: Object.assign({}, sotcRes, { boutsCompleteBy: 'org1' }) } })));
  await t('the athlete cannot write competitionResults', false, 'ath1', db => setDoc(D(db, A), comp({ updatedBy: 'ath1', competitionResults: { t1: { target: 'a' } } })));
  await t('coach of another org cannot write competitionResults', false, 'orgB', db => setDoc(D(db, A), comp({ updatedBy: 'orgB', competitionResults: { t1: { target: 'a' } } })));
  await t('both new maps together are valid in one document', true, 'org1', db => setDoc(D(db, A), comp({ phaseOverrides: { '3': 'prep' }, competitionResults: { t1: { target: 'Top 8', result: '', notes: '' } } })));
  await t('an athlete reads their OWN document with phaseOverrides + competitionResults', true, 'ath1', db => getDoc(D(db, A)));
  await t('another athlete cannot read it', false, 'ath2', db => getDoc(D(db, A)));
  // ---- camps for one athlete: addCamps (<= 30, list), skipCampIds (<= 60, list), campOverrides (<= 60, map) - all optional; the head coach only
  const cmp = (i) => ({ id: 'ic' + i, title: 'Camp ' + i, location: 'X', startDate: '2026-12-01', endDate: '2026-12-03' });
  const bigList = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const ovr = { title: 'Edited', location: 'Y', startDate: '2026-12-02', endDate: '2026-12-04' };
  await t('camps: head coach writes addCamps + skipCampIds + campOverrides together', true, 'org1', db => setDoc(D(db, A), comp({ addCamps: [cmp(1)], skipCampIds: ['k2'], campOverrides: { k1: ovr } })));
  await t('camps: a document without any camp field is still valid (older documents)', true, 'org1', db => setDoc(D(db, A), comp()));
  await t('camps: empty addCamps / skipCampIds / campOverrides are valid', true, 'org1', db => setDoc(D(db, A), comp({ addCamps: [], skipCampIds: [], campOverrides: {} })));
  await t('camps: exactly 30 addCamps is allowed', true, 'org1', db => setDoc(D(db, A), comp({ addCamps: bigList(30, cmp) })));
  await t('camps: 31 addCamps is refused', false, 'org1', db => setDoc(D(db, A), comp({ addCamps: bigList(31, cmp) })));
  await t('camps: exactly 60 skipCampIds is allowed', true, 'org1', db => setDoc(D(db, A), comp({ skipCampIds: bigList(60, i => 'k' + i) })));
  await t('camps: 61 skipCampIds is refused', false, 'org1', db => setDoc(D(db, A), comp({ skipCampIds: bigList(61, i => 'k' + i) })));
  await t('camps: exactly 60 campOverrides entries is allowed', true, 'org1', db => setDoc(D(db, A), comp({ campOverrides: bigMap(60, ovr) })));
  await t('camps: 61 campOverrides entries is refused', false, 'org1', db => setDoc(D(db, A), comp({ campOverrides: bigMap(61, ovr) })));
  await t('camps: addCamps must be a list (map refused)', false, 'org1', db => setDoc(D(db, A), comp({ addCamps: { a: cmp(1) } })));
  await t('camps: skipCampIds must be a list (string refused)', false, 'org1', db => setDoc(D(db, A), comp({ skipCampIds: 'k1' })));
  await t('camps: campOverrides must be a map (list refused)', false, 'org1', db => setDoc(D(db, A), comp({ campOverrides: [ovr] })));
  await t('camps: an unknown key next to the camp fields is refused (campOverride, singular)', false, 'org1', db => setDoc(D(db, A), comp({ addCamps: [cmp(1)], campOverride: { k1: ovr } })));
  await t('camps: an unknown key (camps) is refused', false, 'org1', db => setDoc(D(db, A), comp({ camps: [cmp(1)] })));
  await t('camps: the assistant cannot write camp fields', false, 'asst1', db => setDoc(D(db, A), comp({ updatedBy: 'asst1', addCamps: [cmp(1)] })));
  await t('camps: HPD cannot write camp fields', false, 'hpd1', db => setDoc(D(db, A), comp({ updatedBy: 'hpd1', skipCampIds: ['k1'] })));
  await t('camps: the athlete cannot write camp fields', false, 'ath1', db => setDoc(D(db, A), comp({ updatedBy: 'ath1', campOverrides: { k1: ovr } })));
  await t('camps: a coach of another org cannot write camp fields', false, 'orgB', db => setDoc(D(db, A), comp({ updatedBy: 'orgB', addCamps: [cmp(1)] })));
  await t('camps: camp fields need updatedBy == caller (wrong updatedBy refused)', false, 'org1', db => setDoc(D(db, A), comp({ updatedBy: 'someone', addCamps: [cmp(1)] })));
  await t('an unknown field next to the new maps is still refused', false, 'org1', db => setDoc(D(db, A), comp({ phaseOverrides: { '3': 'prep' }, competitionResult: {} })));
  // ---- resultsOnly (a document created by the first saved result of a fencer without an individual plan) and the SOTC fields inside competitionResults entries
  await t('resultsOnly: true is valid with a result entry carrying placement / reachedDE / priority / compName / compDate / boutsComplete*', true, 'org1', db => setDoc(D(db, A), comp({ resultsOnly: true, competitionResults: { t1: { target: '', result: '', notes: '', placement: 5, reachedDE: true, priority: 'A', compName: 'Open', compDate: '2026-11-05', boutsComplete: true, boutsCompleteBy: 'org1' } } })));
  await t('resultsOnly: false is valid', true, 'org1', db => setDoc(D(db, A), comp({ resultsOnly: false })));
  await t('resultsOnly must be a boolean (string refused)', false, 'org1', db => setDoc(D(db, A), comp({ resultsOnly: 'yes' })));
  await t('resultsOnly: the athlete cannot write it (nor placement / boutsComplete inside a result)', false, 'ath1', db => setDoc(D(db, A), comp({ updatedBy: 'ath1', resultsOnly: true, competitionResults: { t1: { target: '', result: '', notes: '', placement: 1, boutsComplete: true } } })));
  await t('resultsOnly: the assistant cannot write it', false, 'asst1', db => setDoc(D(db, A), comp({ updatedBy: 'asst1', resultsOnly: true })));
  await t('resultsOnly: HPD cannot write it', false, 'hpd1', db => setDoc(D(db, A), comp({ updatedBy: 'hpd1', resultsOnly: true })));
  await t('head coach deletes the competitions doc', true, 'org1', db => deleteDoc(D(db, A)));
  await t('assistant cannot delete it', false, 'asst1', db => deleteDoc(D(db, 'athleteAdjustments/org1/athletes/ath2')));
  await t('a collection-level path that is not covered stays closed (athleteAdjustments/{org} itself)', false, 'org1', db => setDoc(D(db, 'athleteAdjustments/org1'), { x: 1 }));
  await env.cleanup();
  console.log('\ntest-rules-adjustments: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
