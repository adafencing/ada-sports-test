#!/usr/bin/env node
/**
 * Firestore security-rules tests for the hub / ADA paths. Runs the repo-root firestore.rules against the Firestore EMULATOR.
 *
 *   npm --prefix scripts install          (dev deps: @firebase/rules-unit-testing, firebase, firebase-tools; see scripts/package.json)
 *   npm --prefix scripts run test:rules   (starts the emulator with "firebase emulators:exec", runs this file inside it)
 *
 * Needs a Java runtime (JRE 21+) on PATH for the emulator. The rules text is passed in the test setup (initializeTestEnvironment), so
 * firebase.json needs no "firestore" section. Project id "demo-ada-rules" is a demo project: nothing here can touch ada-sports-main or ada-handball.
 *
 * Case kinds:  rule = the documented behaviour of the rules  |  need = something the live pages do (they read / write exactly this),
 * so a failing "need" case is reported as RULE vs APP MISMATCH with the proposed change left to the owner. firestore.rules is never edited here.
 *
 * Covered: users (owner / coach / assistant / athlete field limits, signup + relink), attendance, weekNotes, athletePlans,
 * seasonTemplates + microcycles (+ the athlete read fallback), weekTemplates, the HPD role (read-only across its org, write denied everywhere,
 * nobody can sign up as 'hpd') and the hub comments (hpdComments: roles, authorRole, own edit / delete, resolve = head coach on top-level only,
 * field limits).
 */
'use strict';
const fs = require('fs'), path = require('path');
let T;
try { T = require('@firebase/rules-unit-testing'); } catch (e) { console.error('Missing dev dependencies: run  npm --prefix scripts install'); process.exit(2); }
const F = require('firebase/firestore');
const { initializeTestEnvironment, assertSucceeds, assertFails } = T;
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, serverTimestamp, deleteField, runTransaction, writeBatch } = F;

const ROOT = path.resolve(__dirname, '..');
const RULES = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
const PROJECT = 'demo-ada-rules';
const hostPort = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085').split(':');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* limits the Athlete Profile page enforces (read from the page, so a change there is tested here) */
const lim = /var INFO_LIMITS = \{ fieLicence: (\d+), club: (\d+), nationality: (\d+), rank: \[(\d+), (\d+)\], height: \[(\d+), (\d+)\], reach: \[(\d+), (\d+)\] \}/.exec(read('fencing-hub/athlete-profiles/athlete/index.html'));
const PAGE = lim ? { fie: +lim[1], club: +lim[2], nat: +lim[3], rank: [+lim[4], +lim[5]], height: [+lim[6], +lim[7]], reach: [+lim[8], +lim[9]] } : null;

let env, pass = 0, fail = 0; const results = [], mismatches = [];
const U = { hpdA: 'hpdA', hpdB: 'hpdB', coachA: 'coachA', asstA: 'asstA', ath1: 'ath1', ath2: 'ath2', athT: 'athT', athDef: 'athDef', coachB: 'coachB', asstB: 'asstB', athB: 'athB', coachFull: 'coachFull', newbie: 'newbie', stranger: 'stranger' };

async function seed() {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore(), S = (p, d) => setDoc(doc(db, p), d);
    await S('users/coachA', { uid: 'coachA', role: 'coach', orgId: 'coachA', name: 'Coach A', inviteCode: 'ABC123', assistantInviteCode: 'ASST01', assignedAthletes: ['ath1'], assistants: [] });
    await S('users/asstA', { uid: 'asstA', role: 'assistantCoach', orgId: 'coachA', coachId: 'coachA', name: 'Assistant A' });
    await S('users/ath1', { uid: 'ath1', role: 'athlete', orgId: 'coachA', coachId: 'coachA', name: 'Ath One', team: 'Senior', programme: 'SOTC', location: 'Dammam', templateId: 'T1' });
    await S('users/ath2', { uid: 'ath2', role: 'athlete', orgId: 'coachA', coachId: 'coachA', name: 'Ath Two', team: 'U20' });
    await S('users/athT', { uid: 'athT', role: 'athlete', orgId: 'coachA', coachId: 'coachA', name: 'Ath T', templateId: 'T2' });
    await S('users/athDef', { uid: 'athDef', role: 'athlete', orgId: 'coachA', coachId: 'coachA', name: 'Ath Default' });
    await S('users/coachB', { uid: 'coachB', role: 'coach', orgId: 'coachB', name: 'Coach B', inviteCode: 'BBB222', assistantInviteCode: 'ASST02' });
    await S('users/asstB', { uid: 'asstB', role: 'assistantCoach', orgId: 'coachB', coachId: 'coachB' });
    await S('users/athB', { uid: 'athB', role: 'athlete', orgId: 'coachB', coachId: 'coachB', name: 'Ath B' });
    await S('users/coachFull', { uid: 'coachFull', role: 'coach', orgId: 'coachFull', inviteCode: 'FULL01' });
    await S('users/hpdA', { uid: 'hpdA', role: 'hpd', orgId: 'coachA', name: 'HPD A' });
    await S('users/hpdB', { uid: 'hpdB', role: 'hpd', orgId: 'coachB', name: 'HPD B' });
    await S('athletes/ath1', { orgId: 'coachA', name: 'Ath One' });
    await S('checkins/ath1/sessions/2026-09-08', { date: '2026-09-08', tl: 300 });
    await S('athleteSeasonOverrides/ath1', { weekPhases: [], forkedFromTemplateId: 'T1', updatedAt: '2026-01-01T00:00:00.000Z' });
    await S('athleteSeasonOverrides/ath1/microcycles/week_1', { weekIdx: 1, plan: {}, updatedAt: '2026-01-01T00:00:00.000Z' });
    { const NOW = '2026-12-10T09:00:00.000Z', C = (uid, role, over) => Object.assign({ targetType: 'week', targetId: 'T1_week_3', text: 'Check the load of this week', authorUid: uid, authorRole: role, parentId: null, resolved: false, createdAt: NOW, updatedAt: NOW }, over || {});
      await S('hpdComments/coachA/comments/c_hpd', C('hpdA', 'hpd'));
      await S('hpdComments/coachA/comments/c_coach', C('coachA', 'coach'));
      await S('hpdComments/coachA/comments/c_asst', C('asstA', 'assistant'));
      await S('hpdComments/coachA/comments/c_reply', C('hpdA', 'hpd', { parentId: 'c_hpd' }));
      await S('hpdComments/coachA/comments/c_done', C('hpdA', 'hpd', { resolved: true }));
      await S('hpdComments/coachA/comments/c_reply_done', C('coachA', 'coach', { parentId: 'c_done', resolved: true })); }
    await S('orgs/coachA', { athleteCount: 4, athleteLimit: 5 });
    await S('orgs/coachB', { athleteCount: 1, athleteLimit: 5 });
    await S('orgs/coachFull', { athleteCount: 5, athleteLimit: 5 });
    await S('seasonTemplates/coachA/templates/T1', { name: 'Senior plan', team: 'Senior', isDefault: true, startDate: '2026-09-06', weekPhases: [], updatedAt: '2026-01-01T00:00:00.000Z' });
    await S('seasonTemplates/coachA/templates/T2', { name: 'Other plan', team: 'U20', isDefault: false, startDate: '2026-09-06', weekPhases: [] });
    await S('seasonTemplates/coachA/templates/T1/microcycles/week_1', { weekIdx: 1, plan: {}, updatedAt: '2026-01-01T00:00:00.000Z', updatedBy: 'coachA' });
    await S('seasonTemplates/coachA/templates/T2/microcycles/week_1', { weekIdx: 1, plan: {}, updatedAt: '2026-01-01T00:00:00.000Z', updatedBy: 'coachA' });
    await S('seasonTemplates/coachA/weekTemplates/WT1', { name: 'Heavy week', plan: { Sun: [], Mon: [] }, createdBy: 'coachA', updatedAt: new Date('2026-01-05') });
    await S('attendance/coachA/records/2026-09-08_am_fencing', { orgId: 'coachA', date: '2026-09-08', type: 'fencing', title: 'Technical', marks: { ath1: { s: 'P', note: '' } }, takenBy: 'coachA', updatedBy: 'coachA' });
    await S('weekNotes/coachA/targets/tpl_T1/weeks/week_1', { orgId: 'coachA', weekPriority: 'x', updatedBy: 'coachA' });
    await S('athletePlans/coachA/athletes/ath1/seasons/2026-27', { orgId: 'coachA', athleteUid: 'ath1', seasonKey: '2026-27', status: 'draft', updatedBy: 'coachA' });
  });
}
const dbOf = who => who === 'anon' ? env.unauthenticatedContext().firestore() : env.authenticatedContext(who).firestore();

/* one case: who, what (db => promise), expected allowed?, kind (rule | need) */
async function t(name, who, fn, allowed, kind) {
  kind = kind || 'rule';
  await seed();
  let ok = false, detail = '';
  try { if (allowed) await assertSucceeds(fn(dbOf(who), who)); else await assertFails(fn(dbOf(who), who)); ok = true; }
  catch (e) { detail = String(e && e.message || e).split('\n')[0].slice(0, 160); }
  if (ok) pass++; else { fail++; console.log('FAIL  [' + kind + '] ' + name + (detail ? '  ' + detail : '')); if (kind === 'need') mismatches.push(name + (detail ? ' - ' + detail : '')); }
  results.push({ name, ok, kind });
}
const allow = (n, w, f, k) => t(n, w, f, true, k), deny = (n, w, f, k) => t(n, w, f, false, k);
const D = (db, p) => doc(db, p);

/* ───────────────────────────── USERS ───────────────────────────── */
async function users() {
  const g = (db, id) => getDoc(D(db, 'users/' + id));
  // reads
  await allow('users: the owner reads their own doc', U.ath1, db => g(db, 'ath1'));
  await deny('users: an athlete cannot read another athlete', U.ath1, db => g(db, 'ath2'));
  await deny('users: an anonymous user cannot read', 'anon', db => g(db, 'ath1'));
  await allow('users: an athlete reads THEIR head coach doc (coachId match)', U.ath1, db => g(db, 'coachA'));
  await deny('users: an athlete cannot read another org\'s coach', U.ath1, db => g(db, 'coachB'));
  await allow('users: the head coach reads one athlete of the org (get)', U.coachA, db => g(db, 'ath1'), 'need');
  await deny('users: the head coach cannot read an athlete of another org', U.coachA, db => g(db, 'athB'));
  await allow('users: an assistant reads an athlete of the org', U.asstA, db => g(db, 'ath1'), 'need');
  await allow('users: an assistant reads the head coach doc of the org', U.asstA, db => g(db, 'coachA'));
  await deny('users: an assistant cannot read another org\'s athlete', U.asstA, db => g(db, 'athB'));
  await allow('users: the coach lists their athletes (where orgId == own org) - the hub roster query', U.coachA, db => getDocs(query(collection(db, 'users'), where('orgId', '==', 'coachA'), where('role', '==', 'athlete'))), 'need');
  await allow('users: the assistant lists the same roster', U.asstA, db => getDocs(query(collection(db, 'users'), where('orgId', '==', 'coachA'), where('role', '==', 'athlete'))), 'need');
  await deny('users: the coach cannot list another org', U.coachA, db => getDocs(query(collection(db, 'users'), where('orgId', '==', 'coachB'))));
  await deny('users: an unfiltered list of users is denied', U.coachA, db => getDocs(collection(db, 'users')));
  await deny('users: an athlete cannot list users', U.ath1, db => getDocs(query(collection(db, 'users'), where('orgId', '==', 'coachA'))));
  // owner updates
  await allow('users: the owner updates harmless fields (name, onboarded)', U.ath1, db => updateDoc(D(db, 'users/ath1'), { name: 'New Name', onboarded: true }));
  for (const f of ['role', 'orgId', 'uid', 'coachId', 'templateId', 'team', 'programme', 'location', 'fieLicence', 'rankWorld', 'rankNational'])
    await deny('users: the owner cannot change ' + f + ' on their own doc', U.ath2, db => updateDoc(D(db, 'users/ath2'), { [f]: f === 'rankWorld' || f === 'rankNational' ? 5 : 'x' }));
  await deny('users attach: an athlete cannot write team + templateId on their own doc', U.ath2, db => updateDoc(D(db, 'users/ath2'), { team: 'U20', templateId: 'T2' }));
  await deny('users attach: an athlete cannot write team + templateId on another athlete', U.ath1, db => updateDoc(D(db, 'users/ath2'), { team: 'U20', templateId: 'T2' }));
  await deny('users attach: the HPD is read-only (team + templateId denied)', U.hpdA, db => updateDoc(D(db, 'users/ath2'), { team: 'U20', templateId: 'T2' }));
  await deny('users: a coach (owner) cannot change their own orgId', U.coachA, db => updateDoc(D(db, 'users/coachA'), { orgId: 'coachB' }));
  await allow('users: the owner deletes their own doc', U.ath2, db => deleteDoc(D(db, 'users/ath2')));
  await deny('users: nobody else deletes it (coach)', U.coachA, db => deleteDoc(D(db, 'users/ath2')));
  // create
  await allow('users create: a coach creates their own doc with orgId == uid', U.newbie, db => setDoc(D(db, 'users/newbie'), { uid: 'newbie', role: 'coach', orgId: 'newbie' }));
  await deny('users create: a coach cannot claim another orgId', U.newbie, db => setDoc(D(db, 'users/newbie'), { uid: 'newbie', role: 'coach', orgId: 'coachA' }));
  await deny('users create: a role outside coach / athlete / assistantCoach', U.newbie, db => setDoc(D(db, 'users/newbie'), { uid: 'newbie', role: 'admin', orgId: 'newbie' }));
  await deny('users create: uid field must equal the auth uid', U.newbie, db => setDoc(D(db, 'users/newbie'), { uid: 'someone', role: 'coach', orgId: 'newbie' }));
  await deny('users create: nobody creates another user\'s doc', U.newbie, db => setDoc(D(db, 'users/stranger'), { uid: 'stranger', role: 'coach', orgId: 'stranger' }));
  await allow('users create: a self-org athlete (orgId == own uid)', U.newbie, db => setDoc(D(db, 'users/newbie'), { uid: 'newbie', role: 'athlete', orgId: 'newbie' }));
  await allow('users create: an athlete joins an org with the right invite code (capacity free)', U.newbie, db => setDoc(D(db, 'users/newbie'), { uid: 'newbie', role: 'athlete', orgId: 'coachA', coachId: 'coachA', inviteCode: 'ABC123' }));
  await deny('users create: ...with a wrong code', U.newbie, db => setDoc(D(db, 'users/newbie'), { uid: 'newbie', role: 'athlete', orgId: 'coachA', coachId: 'coachA', inviteCode: 'WRONG1' }));
  await deny('users create: ...with no code', U.newbie, db => setDoc(D(db, 'users/newbie'), { uid: 'newbie', role: 'athlete', orgId: 'coachA', coachId: 'coachA' }));
  await deny('users create: ...into a full org (athleteCount == athleteLimit) even with the right code', U.newbie, db => setDoc(D(db, 'users/newbie'), { uid: 'newbie', role: 'athlete', orgId: 'coachFull', coachId: 'coachFull', inviteCode: 'FULL01' }));
  await allow('users create: an assistant joins with the head coach\'s assistant code', U.newbie, db => setDoc(D(db, 'users/newbie'), { uid: 'newbie', role: 'assistantCoach', orgId: 'coachA', coachId: 'coachA', inviteCode: 'ASST01' }));
  await deny('users create: an assistant with a wrong code', U.newbie, db => setDoc(D(db, 'users/newbie'), { uid: 'newbie', role: 'assistantCoach', orgId: 'coachA', coachId: 'coachA', inviteCode: 'NOPE00' }));
  await deny('users create: an assistant with the ATHLETE invite code', U.newbie, db => setDoc(D(db, 'users/newbie'), { uid: 'newbie', role: 'assistantCoach', orgId: 'coachA', coachId: 'coachA', inviteCode: 'ABC123' }));
  await deny('users create: an assistant with no coachId', U.newbie, db => setDoc(D(db, 'users/newbie'), { uid: 'newbie', role: 'assistantCoach', orgId: 'coachA', inviteCode: 'ASST01' }));
  // athlete re-link
  await allow('users relink: an athlete switches to another org with the right code (orgId, coachId, inviteCode only)', U.athDef, db => updateDoc(D(db, 'users/athDef'), { orgId: 'coachB', coachId: 'coachB', inviteCode: 'BBB222' }));
  await deny('users relink: ...with a wrong code', U.athDef, db => updateDoc(D(db, 'users/athDef'), { orgId: 'coachB', coachId: 'coachB', inviteCode: 'WRONG1' }));
  await deny('users relink: ...touching another field at the same time', U.athDef, db => updateDoc(D(db, 'users/athDef'), { orgId: 'coachB', coachId: 'coachB', inviteCode: 'BBB222', name: 'x' }));
  // assignedAthletes / assistants self add + remove
  await allow('users: an athlete adds themselves to their coach\'s assignedAthletes', U.ath2, db => updateDoc(D(db, 'users/coachA'), { assignedAthletes: ['ath1', 'ath2'] }));
  await allow('users: an athlete removes themselves from assignedAthletes', U.ath1, db => updateDoc(D(db, 'users/coachA'), { assignedAthletes: [] }));
  await deny('users: an athlete cannot change another field of the coach doc', U.ath1, db => updateDoc(D(db, 'users/coachA'), { inviteCode: 'HACKED' }));
  await allow('users: an assistant adds themselves to the head coach\'s assistants array', U.asstA, db => updateDoc(D(db, 'users/coachA'), { assistants: ['asstA'] }));
  await deny('users: an assistant cannot write any other field of the head coach doc', U.asstA, db => updateDoc(D(db, 'users/coachA'), { assistantInviteCode: 'X' }));
  // coach / assistant -> athlete doc
  for (const [who, label] of [[U.coachA, 'coach'], [U.asstA, 'assistant']]) {
    await allow('users: the ' + label + ' sets an athlete\'s templateId (only that field)', who, db => updateDoc(D(db, 'users/ath2'), { templateId: 'T2' }), 'need');
    await allow('users: the ' + label + ' sets templateId null (templateId-only write: follow the org default)', who, db => updateDoc(D(db, 'users/ath2'), { templateId: null }), 'need');
    await allow('users: the ' + label + ' DELETES templateId (templateId-only write)', who, db => updateDoc(D(db, 'users/ath2'), { templateId: deleteField() }), 'need');
    for (const bad of [123, true, ['T2'], { id: 'T2' }]) await deny('users: the ' + label + ' cannot write a non-string templateId on its own (' + JSON.stringify(bad) + ')', who, db => updateDoc(D(db, 'users/ath2'), { templateId: bad }));
    await deny('users: the ' + label + ' cannot set templateId together with another field', who, db => updateDoc(D(db, 'users/ath2'), { templateId: 'T2', name: 'x' }));
    await deny('users: the ' + label + ' cannot edit an athlete of ANOTHER org', who, db => updateDoc(D(db, 'users/athB'), { templateId: 'T2' }));
    await deny('users: the ' + label + ' cannot edit a field outside the three lists (name)', who, db => updateDoc(D(db, 'users/ath2'), { name: 'Renamed' }));
    await deny('users: the ' + label + ' cannot edit another coach\'s doc', who, db => updateDoc(D(db, 'users/coachB'), { team: 'Senior' }));
    // groups
    await allow('users groups: the ' + label + ' sets team + programme + location (valid values)', who, db => updateDoc(D(db, 'users/ath2'), { team: 'U17', programme: 'Academy', location: 'Riyadh' }), 'need');
    for (const tm of ['Senior', 'U20', 'U17', 'U14']) await allow('users groups: the ' + label + ' sets team ' + tm, who, db => updateDoc(D(db, 'users/ath2'), { team: tm }), 'need');
    for (const pr of ['SOTC', 'C', 'Academy']) await allow('users groups: the ' + label + ' sets programme ' + pr, who, db => updateDoc(D(db, 'users/ath2'), { programme: pr }), 'need');
    await allow('users groups: the ' + label + ' clears a group (null, as the Groups page does)', who, db => updateDoc(D(db, 'users/ath1'), { team: null, programme: null, location: null }), 'need');
    await deny('users groups: the ' + label + ' cannot set an unknown team', who, db => updateDoc(D(db, 'users/ath2'), { team: 'U99' }));
    await deny('users groups: the ' + label + ' cannot set an unknown programme', who, db => updateDoc(D(db, 'users/ath2'), { programme: 'VIP' }));
    await deny('users groups: the ' + label + ' cannot set an unknown location', who, db => updateDoc(D(db, 'users/ath2'), { location: 'Jeddah' }));
    await deny('users groups: the ' + label + ' cannot set an empty-string team (the page writes null to clear)', who, db => updateDoc(D(db, 'users/ath2'), { team: '' }));
    await deny('users groups: the ' + label + ' cannot mix a group field with a profile field', who, db => updateDoc(D(db, 'users/ath2'), { team: 'U17', club: 'X' }));
    // Team + templateId in ONE write (Groups / Category plans attach the athlete to the plan of their team)
    await allow('users attach: the ' + label + ' sets team + templateId (a string) in ONE update', who, db => updateDoc(D(db, 'users/ath2'), { team: 'U20', templateId: 'T2' }), 'need');
    await allow('users attach: the ' + label + ' sets team + programme + location + templateId in ONE update', who, db => updateDoc(D(db, 'users/ath2'), { team: 'U17', programme: 'C', location: 'Dammam', templateId: 'T1' }), 'need');
    await allow('users attach: the ' + label + ' sets team and DELETES templateId (a team without a plan: deleteField)', who, db => updateDoc(D(db, 'users/ath1'), { team: 'U14', templateId: deleteField() }), 'need');
    await allow('users attach: the ' + label + ' CLEARS the team and deletes templateId in ONE update ({team: null, templateId: deleteField()})', who, db => updateDoc(D(db, 'users/ath1'), { team: null, templateId: deleteField() }), 'need');
    await allow('users attach: the ' + label + ' clears the team with templateId null', who, db => updateDoc(D(db, 'users/ath2'), { team: null, templateId: null }), 'need');
    await deny('users attach: the ' + label + ' cannot clear the team with a non-string templateId', who, db => updateDoc(D(db, 'users/ath2'), { team: null, templateId: 5 }));
    await allow('users attach: the ' + label + ' sets team + templateId null', who, db => updateDoc(D(db, 'users/ath2'), { team: 'U20', templateId: null }), 'need');
    await allow('users attach: a batch of combined team + templateId updates (Groups bulk edit)', who, db => { const b = writeBatch(db); b.update(D(db, 'users/ath1'), { team: 'U20', templateId: 'T2' }); b.update(D(db, 'users/ath2'), { team: 'U20', templateId: 'T2' }); return b.commit(); }, 'need');
    for (const bad of [123, true, ['T1'], { id: 'T1' }]) await deny('users attach: the ' + label + ' cannot write a non-string templateId with a team change (' + JSON.stringify(bad) + ')', who, db => updateDoc(D(db, 'users/ath2'), { team: 'U14', templateId: bad }));
    await deny('users attach: the ' + label + ' cannot add an extra key (club) to team + templateId', who, db => updateDoc(D(db, 'users/ath2'), { team: 'U20', templateId: 'T2', club: 'X' }));
    await deny('users attach: the ' + label + ' cannot add an extra key (name) to team + templateId', who, db => updateDoc(D(db, 'users/ath2'), { team: 'U20', templateId: 'T2', name: 'x' }));
    await deny('users attach: the ' + label + ' cannot combine templateId with a protected key (role / orgId)', who, db => updateDoc(D(db, 'users/ath2'), { team: 'U20', templateId: 'T2', role: 'coach' }));
    await deny('users attach: an unknown team is still refused together with templateId', who, db => updateDoc(D(db, 'users/ath2'), { team: 'U99', templateId: 'T2' }));
    await deny('users attach: the ' + label + ' cannot attach an athlete of ANOTHER org', who, db => updateDoc(D(db, 'users/athB'), { team: 'U20', templateId: 'T2' }));
    // profile fields
    await allow('users profile: the ' + label + ' sets every profile field (page-valid values)', who, db => updateDoc(D(db, 'users/ath2'), { dob: '2008-04-02', hand: 'L', fieLicence: 'FIE-123', club: 'Riyadh FC', nationality: 'KSA', rankWorld: 120, rankNational: 3, heightCm: 178, reachCm: 182 }), 'need');
    await allow('users profile: the ' + label + ' clears every profile field (null)', who, db => updateDoc(D(db, 'users/ath2'), { dob: null, hand: null, fieLicence: null, club: null, nationality: null, rankWorld: null, rankNational: null, heightCm: null, reachCm: null }), 'need');
    const P = (f, v) => db => updateDoc(D(db, 'users/ath2'), { [f]: v });
    await allow('users profile: dob of 10 characters', who, P('dob', '2008-04-02')); await deny('users profile: dob of 11 characters', who, P('dob', '2008-04-02x'));
    await allow('users profile: hand R', who, P('hand', 'R')); await allow('users profile: hand L', who, P('hand', 'L')); await deny('users profile: hand X', who, P('hand', 'X')); await deny('users profile: hand empty string', who, P('hand', ''));
    await allow('users profile: fieLicence 40 chars', who, P('fieLicence', 'x'.repeat(40))); await deny('users profile: fieLicence 41 chars', who, P('fieLicence', 'x'.repeat(41)));
    await allow('users profile: club 120 chars', who, P('club', 'x'.repeat(120))); await deny('users profile: club 121 chars', who, P('club', 'x'.repeat(121)));
    await allow('users profile: nationality 60 chars', who, P('nationality', 'x'.repeat(60))); await deny('users profile: nationality 61 chars', who, P('nationality', 'x'.repeat(61)));
    for (const f of ['rankWorld', 'rankNational']) { await allow('users profile: ' + f + ' 1', who, P(f, 1)); await allow('users profile: ' + f + ' 9999', who, P(f, 9999)); await deny('users profile: ' + f + ' 0', who, P(f, 0)); await deny('users profile: ' + f + ' 10000', who, P(f, 10000)); await deny('users profile: ' + f + ' as a string', who, P(f, '5')); }
    await allow('users profile: heightCm 100 and 250', who, P('heightCm', 100)); await allow('users profile: heightCm 250', who, P('heightCm', 250)); await deny('users profile: heightCm 99', who, P('heightCm', 99)); await deny('users profile: heightCm 251', who, P('heightCm', 251));
    await allow('users profile: reachCm 100', who, P('reachCm', 100)); await allow('users profile: reachCm 260', who, P('reachCm', 260)); await deny('users profile: reachCm 99', who, P('reachCm', 99)); await deny('users profile: reachCm 261', who, P('reachCm', 261));
    // everything the PAGE accepts must pass (its own limits, read from the page source)
    if (PAGE) {
      const pv = { dob: '2026-12-31', hand: 'R', fieLicence: 'f'.repeat(PAGE.fie), club: 'c'.repeat(PAGE.club), nationality: 'n'.repeat(PAGE.nat), rankWorld: PAGE.rank[0], rankNational: PAGE.rank[1], heightCm: PAGE.height[0], reachCm: PAGE.reach[1] };
      await allow('users profile [page limits]: the ' + label + ' writes the LARGEST values the Athlete Profile page accepts (fieLicence ' + PAGE.fie + ', club ' + PAGE.club + ', nationality ' + PAGE.nat + ')', who, db => updateDoc(D(db, 'users/ath2'), pv), 'need');
      await allow('users profile [page limits]: ...and the other boundary (rank ' + PAGE.rank[1] + ', height ' + PAGE.height[1] + ', reach ' + PAGE.reach[0] + ')', who, db => updateDoc(D(db, 'users/ath2'), { rankWorld: PAGE.rank[1], rankNational: PAGE.rank[0], heightCm: PAGE.height[1], reachCm: PAGE.reach[0] }), 'need');
      await allow('users profile [page limits]: a batch of group updates (Groups page bulk edit) for several athletes', who, db => { const b = writeBatch(db); b.update(D(db, 'users/ath1'), { team: 'U20' }); b.update(D(db, 'users/ath2'), { team: 'U20' }); return b.commit(); }, 'need');
    }
  }
  await deny('users: the head coach cannot edit the profile fields of their OWN coach doc through the athlete rules', U.coachA, db => updateDoc(D(db, 'users/coachA'), { club: 'X', team: 'Senior' }));
}

/* ───────────────────────────── ATTENDANCE ───────────────────────────── */
async function attendance() {
  const P = 'attendance/coachA/records/', id = '2026-09-10_pm_fencing';
  const rec = (uid, over) => Object.assign({ orgId: 'coachA', date: '2026-09-10', time: '', type: 'fencing', title: 'Bouting', location: '', teams: ['Senior'], marks: { ath1: { s: 'P', note: '' }, ath2: { s: 'L', note: '' } }, takenBy: uid, updatedBy: uid, updatedAt: serverTimestamp(), sourceRef: null }, over || {});
  for (const [who, label] of [[U.coachA, 'coach'], [U.asstA, 'assistant']]) {
    await allow('attendance: the ' + label + ' reads a record', who, db => getDoc(D(db, P + '2026-09-08_am_fencing')), 'need');
    await allow('attendance: the ' + label + ' lists a day (where date == ...)', who, db => getDocs(query(collection(db, 'attendance/coachA/records'), where('date', '==', '2026-09-08'))), 'need');
    await allow('attendance: the ' + label + ' creates a record (orgId, type, marks map, takenBy = updatedBy = self) with merge set, as the page does', who, (db, w) => setDoc(D(db, P + id), rec(w), { merge: true }), 'need');
    await allow('attendance: a record with a lessons map {uid: true} is accepted (Performance SE lessons; no rules change needed)', who, (db, w) => setDoc(D(db, P + id), rec(w, { lessons: { ath1: true } }), { merge: true }), 'need');
    await allow('attendance: a lesson tick is removed with deleteField() on an existing record', who, (db, w) => setDoc(D(db, P + '2026-09-08_am_fencing'), { orgId: 'coachA', type: 'fencing', marks: { ath1: { s: 'P', note: '' } }, lessons: { ath1: deleteField() }, updatedBy: w, updatedAt: serverTimestamp() }, { merge: true }), 'need');
    await allow('attendance: lessons ticked on an existing record (merge set, takenBy kept)', who, (db, w) => setDoc(D(db, P + '2026-09-08_am_fencing'), { orgId: 'coachA', type: 'fencing', marks: { ath1: { s: 'P', note: '' } }, lessons: { ath1: true }, updatedBy: w, updatedAt: serverTimestamp() }, { merge: true }), 'need');
    await allow('attendance: type sc is allowed', who, (db, w) => setDoc(D(db, P + id), rec(w, { type: 'sc' })));
    await deny('attendance: another type is denied', who, (db, w) => setDoc(D(db, P + id), rec(w, { type: 'sparring' })));
    await deny('attendance: marks that is not a map', who, (db, w) => setDoc(D(db, P + id), rec(w, { marks: ['P'] })));
    await deny('attendance: orgId of another org inside the record', who, (db, w) => setDoc(D(db, P + id), rec(w, { orgId: 'coachB' })));
    await deny('attendance: takenBy must be the creator', who, (db, w) => setDoc(D(db, P + id), rec(w, { takenBy: 'someoneElse' })));
    await deny('attendance: updatedBy must be the creator on create', who, (db, w) => setDoc(D(db, P + id), rec(w, { updatedBy: 'someoneElse' })));
    const many = n => { const m = {}; for (let i = 0; i < n; i++) m['a' + i] = { s: 'P', note: '' }; return m; };
    await allow('attendance: 150 marks', who, (db, w) => setDoc(D(db, P + id), rec(w, { marks: many(150) }))); await deny('attendance: 151 marks', who, (db, w) => setDoc(D(db, P + id), rec(w, { marks: many(151) })));
    await allow('attendance: the ' + label + ' edits a record taken by the head coach (takenBy kept, updatedBy = self) via merge set - a second coach editing the first one\'s record', who, (db, w) => setDoc(D(db, P + '2026-09-08_am_fencing'), { orgId: 'coachA', type: 'fencing', title: 'Technical 2', marks: { ath2: { s: 'L', note: '' } }, updatedBy: w, updatedAt: serverTimestamp() }, { merge: true }), 'need');
    await allow('attendance: a mark can be removed with deleteField() (the page sends FieldValue.delete() for unmarked athletes)', who, (db, w) => setDoc(D(db, P + '2026-09-08_am_fencing'), { orgId: 'coachA', type: 'fencing', marks: { ath1: deleteField() }, updatedBy: w }, { merge: true }), 'need');
    await deny('attendance: takenBy cannot be changed on update', who, (db, w) => updateDoc(D(db, P + '2026-09-08_am_fencing'), { takenBy: 'someoneElse', updatedBy: w }));
    await deny('attendance: updatedBy must be the editor on update', who, (db, w) => updateDoc(D(db, P + '2026-09-08_am_fencing'), { updatedBy: 'coachB' }));
    await deny('attendance: the other org\'s coach / assistant cannot read or write', who === U.coachA ? U.coachB : U.asstB, db => getDoc(D(db, P + '2026-09-08_am_fencing')));
  }
  await deny('attendance: another org\'s coach cannot create in this org', U.coachB, (db, w) => setDoc(D(db, P + id), rec(w)));
  await deny('attendance: another org\'s assistant cannot write', U.asstB, (db, w) => setDoc(D(db, P + id), rec(w)));
  await deny('attendance: an athlete cannot read', U.ath1, db => getDoc(D(db, P + '2026-09-08_am_fencing')));
  await deny('attendance: an athlete cannot write', U.ath1, (db, w) => setDoc(D(db, P + id), rec(w)));
  await deny('attendance: an anonymous user cannot read', 'anon', db => getDoc(D(db, P + '2026-09-08_am_fencing')));
  await allow('attendance: the head coach deletes a record', U.coachA, db => deleteDoc(D(db, P + '2026-09-08_am_fencing')));
  await deny('attendance: an assistant cannot delete a record', U.asstA, db => deleteDoc(D(db, P + '2026-09-08_am_fencing')));
  // the legacy alias: a record saved as {date}_day_fencing is just another id in the same path
  await allow('attendance: an OLD {date}_day_* record (alias of the AM slot) is updated by an assistant like any other record', U.asstA, async (db, w) => {
    await env.withSecurityRulesDisabled(async c => setDoc(doc(c.firestore(), P + '2026-09-08_day_fencing'), { orgId: 'coachA', date: '2026-09-08', type: 'fencing', marks: {}, takenBy: 'coachA', updatedBy: 'coachA' }));
    return setDoc(D(db, P + '2026-09-08_day_fencing'), { orgId: 'coachA', type: 'fencing', marks: { ath1: { s: 'P', note: '' } }, updatedBy: w, updatedAt: serverTimestamp() }, { merge: true });
  }, 'need');
}

/* ───────────────────────────── WEEK NOTES ───────────────────────────── */
async function weekNotes() {
  const P = 'weekNotes/coachA/targets/tpl_T1/weeks/';
  for (const [who, label] of [[U.coachA, 'coach'], [U.asstA, 'assistant']]) {
    await allow('weekNotes: the ' + label + ' reads', who, db => getDoc(D(db, P + 'week_1')), 'need');
    await allow('weekNotes: the ' + label + ' saves one field with {merge:true} (orgId + updatedBy + updatedAt, as saveNote does)', who, (db, w) => setDoc(D(db, P + 'week_2'), { adjustment: 'Reduce Thursday', orgId: 'coachA', updatedBy: w, updatedAt: serverTimestamp() }, { merge: true }), 'need');
    await allow('weekNotes: ...and a second field on the existing doc', who, (db, w) => setDoc(D(db, P + 'week_1'), { monitoringNote: 'Knee', orgId: 'coachA', updatedBy: w, updatedAt: serverTimestamp() }, { merge: true }), 'need');
    await deny('weekNotes: a write without orgId', who, (db, w) => setDoc(D(db, P + 'week_3'), { adjustment: 'x', updatedBy: w }));
    await deny('weekNotes: a write with the wrong orgId', who, (db, w) => setDoc(D(db, P + 'week_3'), { adjustment: 'x', orgId: 'coachB', updatedBy: w }));
    await deny('weekNotes: updatedBy must be the writer', who, (db) => setDoc(D(db, P + 'week_3'), { adjustment: 'x', orgId: 'coachA', updatedBy: 'someoneElse' }));
    await deny('weekNotes: no updatedBy', who, (db) => setDoc(D(db, P + 'week_3'), { adjustment: 'x', orgId: 'coachA' }));
    await allow('weekNotes: the individual-plan target (ath_<uid>) works the same', who, (db, w) => setDoc(D(db, 'weekNotes/coachA/targets/ath_ath1/weeks/week_1'), { weekPriority: 'x', orgId: 'coachA', updatedBy: w }, { merge: true }), 'need');
  }
  await deny('weekNotes: another org\'s coach cannot read', U.coachB, db => getDoc(D(db, P + 'week_1')));
  await deny('weekNotes: another org\'s coach cannot write', U.coachB, (db, w) => setDoc(D(db, P + 'week_3'), { adjustment: 'x', orgId: 'coachA', updatedBy: w }));
  await deny('weekNotes: an athlete cannot read', U.ath1, db => getDoc(D(db, P + 'week_1')));
  await deny('weekNotes: an athlete cannot write', U.ath1, (db, w) => setDoc(D(db, P + 'week_3'), { adjustment: 'x', orgId: 'coachA', updatedBy: w }));
}

/* ───────────────────────────── ATHLETE PLANS (Individual plans) ───────────────────────────── */
async function athletePlans() {
  const P = 'athletePlans/coachA/athletes/ath1/seasons/';
  const plan = (w, over) => Object.assign({ orgId: 'coachA', athleteUid: 'ath1', seasonKey: '2026-27', status: 'draft', updatedBy: w, updatedAt: serverTimestamp(), objectives: [] }, over || {});
  for (const [who, label] of [[U.coachA, 'coach'], [U.asstA, 'assistant']]) {
    await allow('athletePlans: the ' + label + ' reads', who, db => getDoc(D(db, P + '2026-27')), 'need');
    await allow('athletePlans: the ' + label + ' lists the seasons of an athlete', who, db => getDocs(collection(db, 'athletePlans/coachA/athletes/ath1/seasons')), 'need');
    await allow('athletePlans: the ' + label + ' saves a section with {merge:true} (orgId, athleteUid, seasonKey, status, updatedBy)', who, (db, w) => setDoc(D(db, P + '2026-27'), plan(w), { merge: true }), 'need');
    await allow('athletePlans: status approved', who, (db, w) => setDoc(D(db, P + '2027-28'), plan(w, { status: 'approved', seasonKey: '2027-28' })));
    await deny('athletePlans: any other status', who, (db, w) => setDoc(D(db, P + '2027-28'), plan(w, { status: 'final' })));
    await deny('athletePlans: athleteUid must equal the path athlete', who, (db, w) => setDoc(D(db, P + '2027-28'), plan(w, { athleteUid: 'ath2' })));
    await deny('athletePlans: orgId must equal the path org', who, (db, w) => setDoc(D(db, P + '2027-28'), plan(w, { orgId: 'coachB' })));
    await deny('athletePlans: updatedBy must be the writer', who, (db) => setDoc(D(db, P + '2027-28'), plan('someoneElse')));
    await deny('athletePlans: an athlete of ANOTHER org cannot get a plan in this org', who, (db, w) => setDoc(D(db, 'athletePlans/coachA/athletes/athB/seasons/2026-27'), plan(w, { athleteUid: 'athB' })));
  }
  await deny('athletePlans: another org\'s coach cannot read', U.coachB, db => getDoc(D(db, P + '2026-27')));
  await deny('athletePlans: another org\'s coach cannot write', U.coachB, (db, w) => setDoc(D(db, P + '2026-27'), plan(w)));
  await deny('athletePlans: the athlete cannot read their own plan (no athlete access)', U.ath1, db => getDoc(D(db, P + '2026-27')));
  await deny('athletePlans: the athlete cannot write', U.ath1, (db, w) => setDoc(D(db, P + '2026-27'), plan(w)));
}

/* ───────────────────────────── SEASON TEMPLATES + MICROCYCLES ───────────────────────────── */
async function seasonTemplates() {
  const T1 = 'seasonTemplates/coachA/templates/T1', W = T1 + '/microcycles/week_';
  for (const [who, label] of [[U.coachA, 'coach'], [U.asstA, 'assistant']]) {
    await allow('seasonTemplates: the ' + label + ' reads a template and lists the templates', who, async db => { await getDoc(D(db, T1)); await getDocs(collection(db, 'seasonTemplates/coachA/templates')); }, 'need');
    await allow('seasonTemplates: the ' + label + ' updates a field of a template (Season / Mesocycle pages: tx.update field + updatedAt + updatedBy)', who, (db, w) => runTransaction(db, async tx => { const s = await tx.get(D(db, T1)); tx.update(D(db, T1), { mesocycles: [], updatedAt: '2026-02-01T00:00:00.000Z', updatedBy: w }); }), 'need');
    await allow('seasonTemplates: the ' + label + ' creates a template', who, db => setDoc(D(db, 'seasonTemplates/coachA/templates/T9'), { name: 'New', team: 'U17', isDefault: false }));
    await allow('microcycles: the ' + label + ' reads a week and lists the weeks', who, async db => { await getDoc(D(db, W + 1)); await getDocs(collection(db, T1 + '/microcycles')); }, 'need');
    await allow('microcycles: the ' + label + ' saves an EXISTING week in a transaction (get + tx.update plan, weekIdx, updatedAt, updatedBy) - the Weekly plan editor / ADA', who, (db, w) => runTransaction(db, async tx => { await tx.get(D(db, W + 1)); tx.update(D(db, W + 1), { plan: { Sun: [] }, weekIdx: 1, updatedAt: '2026-03-03T00:00:00.000Z', updatedBy: w }); }), 'need');
    await allow('microcycles: the ' + label + ' CREATES a new week in a transaction (get + tx.set) - the guarded create of an unsaved week', who, (db, w) => runTransaction(db, async tx => { const s = await tx.get(D(db, W + 7)); if (s.exists()) throw new Error('exists'); tx.set(D(db, W + 7), { weekIdx: 7, plan: { Sun: [] }, updatedAt: '2026-03-03T00:00:00.000Z', updatedBy: w }); }), 'need');
    await allow('microcycles: ADA\'s autosave (set with merge) works', who, (db, w) => setDoc(D(db, W + 8), { weekIdx: 8, plan: {}, updatedAt: '2026-03-03T00:00:00.000Z', updatedBy: w }, { merge: true }), 'need');
    await allow('microcycles: the ' + label + ' deletes a week (season reset clears them)', who, db => deleteDoc(D(db, W + 1)), 'need');
  }
  await deny('seasonTemplates: another org\'s coach cannot read', U.coachB, db => getDoc(D(db, T1)));
  await deny('seasonTemplates: another org\'s coach cannot write', U.coachB, db => updateDoc(D(db, T1), { name: 'x' }));
  await deny('seasonTemplates: another org\'s assistant cannot write', U.asstB, db => updateDoc(D(db, T1), { name: 'x' }));
  await deny('microcycles: another org\'s coach cannot read or write', U.coachB, async db => { await getDoc(D(db, W + 1)); });
  await deny('microcycles: another org\'s assistant cannot write', U.asstB, db => setDoc(D(db, W + 1), { plan: {} }));
  // athletes: only their own template (or, without one, the org's default)
  await allow('seasonTemplates: an athlete reads THEIR template (templateId == T1)', U.ath1, db => getDoc(D(db, T1)), 'need');
  await deny('seasonTemplates: ...but not another template of the org', U.ath1, db => getDoc(D(db, 'seasonTemplates/coachA/templates/T2')));
  await allow('seasonTemplates: an athlete WITHOUT a templateId reads the org default template', U.athDef, db => getDoc(D(db, T1)), 'need');
  await deny('seasonTemplates: ...and not a non-default one', U.athDef, db => getDoc(D(db, 'seasonTemplates/coachA/templates/T2')));
  await allow('seasonTemplates: an athlete with templateId T2 reads T2', U.athT, db => getDoc(D(db, 'seasonTemplates/coachA/templates/T2')), 'need');
  await deny('seasonTemplates: an athlete cannot write a template', U.ath1, db => updateDoc(D(db, T1), { name: 'x' }));
  await deny('seasonTemplates: an athlete of another org cannot read', U.athB, db => getDoc(D(db, T1)));
  await allow('microcycles: an athlete reads a week of THEIR template', U.ath1, db => getDoc(D(db, W + 1)), 'need');
  await deny('microcycles: ...not of another template', U.ath1, db => getDoc(D(db, 'seasonTemplates/coachA/templates/T2/microcycles/week_1')));
  await allow('microcycles: an athlete without templateId reads a week of the default template', U.athDef, db => getDoc(D(db, W + 1)), 'need');
  await deny('microcycles: ...not of a non-default template', U.athDef, db => getDoc(D(db, 'seasonTemplates/coachA/templates/T2/microcycles/week_1')));
  await deny('microcycles: an athlete cannot write a week', U.ath1, db => setDoc(D(db, W + 1), { plan: {} }));
  await deny('seasonTemplates: anonymous cannot read', 'anon', db => getDoc(D(db, T1)));
}

/* ───────────────────────────── WEEK TEMPLATES (My week templates) ───────────────────────────── */
async function weekTemplates() {
  const P = 'seasonTemplates/coachA/weekTemplates/', plan = { Sun: [{ id: 'a', type: 'technical', label: 'AM Speed', duration: 60, rpe: 6, recommended: false }], Mon: [{ id: 'rest', type: 'rest', duration: 0, rpe: 0, label: '', recommended: true }] };
  const good = (w, over) => Object.assign({ name: 'Taper week', plan, createdBy: w, updatedAt: serverTimestamp() }, over || {});
  // head coach
  await allow('weekTemplates: the head coach CREATES a template (name, plan, createdBy, updatedAt) with the page\'s merge set', U.coachA, (db, w) => setDoc(D(db, P + 'WT2'), good(w), { merge: true }), 'need');
  await allow('weekTemplates: ...and with a plain set', U.coachA, (db, w) => setDoc(D(db, P + 'WT2'), good(w)));
  await allow('weekTemplates: the head coach UPDATES one (same fields, createdBy kept)', U.coachA, (db, w) => setDoc(D(db, P + 'WT1'), good(w, { name: 'Heavy week v2' }), { merge: true }), 'need');
  await allow('weekTemplates: the head coach updates with updateDoc', U.coachA, (db, w) => updateDoc(D(db, P + 'WT1'), { name: 'Renamed', updatedAt: serverTimestamp() }));
  await allow('weekTemplates: the head coach DELETES one', U.coachA, db => deleteDoc(D(db, P + 'WT1')), 'need');
  await allow('weekTemplates: the head coach reads and lists them', U.coachA, async db => { await getDoc(D(db, P + 'WT1')); await getDocs(collection(db, 'seasonTemplates/coachA/weekTemplates')); }, 'need');
  await allow('weekTemplates: name of exactly 60 characters', U.coachA, (db, w) => setDoc(D(db, P + 'WT2'), good(w, { name: 'n'.repeat(60) })));
  await allow('weekTemplates: a 1-character name', U.coachA, (db, w) => setDoc(D(db, P + 'WT2'), good(w, { name: 'x' })));
  // assistant
  await allow('weekTemplates: an assistant READS (get)', U.asstA, db => getDoc(D(db, P + 'WT1')));
  await allow('weekTemplates: an assistant lists', U.asstA, db => getDocs(collection(db, 'seasonTemplates/coachA/weekTemplates')));
  await deny('weekTemplates: an assistant cannot create', U.asstA, (db, w) => setDoc(D(db, P + 'WT2'), good(w)));
  await deny('weekTemplates: an assistant cannot create even with createdBy = the head coach', U.asstA, (db) => setDoc(D(db, P + 'WT2'), good('coachA')));
  await deny('weekTemplates: an assistant cannot update', U.asstA, db => updateDoc(D(db, P + 'WT1'), { name: 'x' }));
  await deny('weekTemplates: an assistant cannot delete', U.asstA, db => deleteDoc(D(db, P + 'WT1')));
  // other org / athlete / anonymous
  await deny('weekTemplates: another org\'s coach cannot read', U.coachB, db => getDoc(D(db, P + 'WT1')));
  await deny('weekTemplates: another org\'s coach cannot list', U.coachB, db => getDocs(collection(db, 'seasonTemplates/coachA/weekTemplates')));
  await deny('weekTemplates: another org\'s coach cannot create in this org', U.coachB, (db, w) => setDoc(D(db, P + 'WT2'), good(w)));
  await deny('weekTemplates: another org\'s coach cannot delete', U.coachB, db => deleteDoc(D(db, P + 'WT1')));
  await deny('weekTemplates: another org\'s assistant cannot read', U.asstB, db => getDoc(D(db, P + 'WT1')));
  await deny('weekTemplates: an athlete cannot read', U.ath1, db => getDoc(D(db, P + 'WT1')));
  await deny('weekTemplates: an athlete cannot write', U.ath1, (db, w) => setDoc(D(db, P + 'WT2'), good(w)));
  await deny('weekTemplates: anonymous cannot read', 'anon', db => getDoc(D(db, P + 'WT1')));
  await deny('weekTemplates: anonymous cannot write', 'anon', db => setDoc(D(db, P + 'WT2'), { name: 'x', plan, createdBy: 'x', updatedAt: 1 }));
  // field validation
  await deny('weekTemplates: an EXTRA field is denied (orgId)', U.coachA, (db, w) => setDoc(D(db, P + 'WT2'), good(w, { orgId: 'coachA' })));
  await deny('weekTemplates: an extra field is denied on update too', U.coachA, db => updateDoc(D(db, P + 'WT1'), { extra: 1 }));
  await deny('weekTemplates: a name of 61 characters is denied', U.coachA, (db, w) => setDoc(D(db, P + 'WT2'), good(w, { name: 'n'.repeat(61) })));
  await deny('weekTemplates: an update to a 61-character name is denied', U.coachA, db => updateDoc(D(db, P + 'WT1'), { name: 'n'.repeat(61) }));
  await deny('weekTemplates: an empty name is denied', U.coachA, (db, w) => setDoc(D(db, P + 'WT2'), good(w, { name: '' })));
  await deny('weekTemplates: a non-string name is denied', U.coachA, (db, w) => setDoc(D(db, P + 'WT2'), good(w, { name: 42 })));
  await deny('weekTemplates: a plan that is a list is denied', U.coachA, (db, w) => setDoc(D(db, P + 'WT2'), good(w, { plan: [] })));
  await deny('weekTemplates: a plan that is a string is denied', U.coachA, (db, w) => setDoc(D(db, P + 'WT2'), good(w, { plan: 'x' })));
  await deny('weekTemplates: createdBy must be the writer (spoofed)', U.coachA, (db) => setDoc(D(db, P + 'WT2'), good('someoneElse')));
  await deny('weekTemplates: createdBy cannot be changed on update', U.coachA, db => updateDoc(D(db, P + 'WT1'), { createdBy: 'asstA' }));
  await deny('weekTemplates: no createdBy at all', U.coachA, (db) => setDoc(D(db, P + 'WT2'), { name: 'x', plan, updatedAt: serverTimestamp() }));
  await deny('weekTemplates: nested path under a template doc is not covered (default deny)', U.coachA, (db, w) => setDoc(D(db, P + 'WT1/sub/x'), { a: 1 }));
}

/* ───────────────────────────── HPD (High Performance Director): read-only across the org ─────────────────────────────
   Role 'hpd' is set up by hand (users/{uid}.role = 'hpd', orgId = head coach uid): the users CREATE rule only allows coach / athlete / assistantCoach. */
async function hpd() {
  const TPL = 'seasonTemplates/coachA/templates/T1', WK = TPL + '/microcycles/week_1';
  const REC = 'attendance/coachA/records/2026-09-08_am_fencing', NOTE = 'weekNotes/coachA/targets/tpl_T1/weeks/week_1', PLAN = 'athletePlans/coachA/athletes/ath1/seasons/2026-27';
  const OV = 'athleteSeasonOverrides/ath1', SES = 'checkins/ath1/sessions/2026-09-08';
  // ---- HPD of the org: READ
  const reads = [
    ['users: a staff user doc of the org (the head coach)', db => getDoc(D(db, 'users/coachA'))],
    ['users: an athlete doc of the org (get)', db => getDoc(D(db, 'users/ath1'))],
    ['users: the roster list (where orgId == own org and role == athlete) - the hub roster query', db => getDocs(query(collection(db, 'users'), where('orgId', '==', 'coachA'), where('role', '==', 'athlete')))],
    ['athletes (legacy collection): get', db => getDoc(D(db, 'athletes/ath1'))],
    ['athletes (legacy collection): list where orgId == own org', db => getDocs(query(collection(db, 'athletes'), where('orgId', '==', 'coachA')))],
    ['seasonTemplates/templates: get', db => getDoc(D(db, TPL))],
    ['seasonTemplates/templates: list', db => getDocs(collection(db, 'seasonTemplates/coachA/templates'))],
    ['microcycles: get a week', db => getDoc(D(db, WK))],
    ['microcycles: list the weeks', db => getDocs(collection(db, TPL + '/microcycles'))],
    ['attendance: get a record', db => getDoc(D(db, REC))],
    ['attendance: list a day (where date == ...)', db => getDocs(query(collection(db, 'attendance/coachA/records'), where('date', '==', '2026-09-08')))],
    ['weekNotes: get', db => getDoc(D(db, NOTE))],
    ['athletePlans: get', db => getDoc(D(db, PLAN))],
    ['athletePlans: list the seasons of an athlete', db => getDocs(collection(db, 'athletePlans/coachA/athletes/ath1/seasons'))],
    ['checkins sessions: get one (athlete of the org)', db => getDoc(D(db, SES))],
    ['checkins sessions: list the sessions of an athlete of the org', db => getDocs(collection(db, 'checkins/ath1/sessions'))],
    ['athleteSeasonOverrides: get', db => getDoc(D(db, OV))],
    ['athleteSeasonOverrides/microcycles: get', db => getDoc(D(db, OV + '/microcycles/week_1'))],
    ['athleteSeasonOverrides/microcycles: list', db => getDocs(collection(db, OV + '/microcycles'))]
  ];
  for (const [n, fn] of reads) await allow('hpd READ ok - ' + n, U.hpdA, fn, 'need');
  // ---- HPD of ANOTHER org: every one of those reads is denied
  for (const [n, fn] of reads) await deny('hpd of another org cannot read - ' + n, U.hpdB, fn);
  await deny('hpd: the roster query of ANOTHER org is denied', U.hpdA, db => getDocs(query(collection(db, 'users'), where('orgId', '==', 'coachB'), where('role', '==', 'athlete'))));
  await deny('hpd: an unfiltered list of users is denied', U.hpdA, db => getDocs(collection(db, 'users')));
  await deny('hpd: an athlete doc of ANOTHER org is denied (get)', U.hpdA, db => getDoc(D(db, 'users/athB')));
  await deny('hpd: attendance of another org is denied', U.hpdA, db => getDoc(D(db, 'attendance/coachB/records/x')));
  await deny('hpd: the weekTemplates library (not part of the HPD read set) is denied', U.hpdA, db => getDoc(D(db, 'seasonTemplates/coachA/weekTemplates/WT1')));
  await deny('hpd: an anonymous user cannot read what the HPD reads', 'anon', db => getDoc(D(db, TPL)));
  // ---- HPD WRITE: denied everywhere
  const W = [
    ['users: change an athlete (templateId)', db => updateDoc(D(db, 'users/ath1'), { templateId: 'T2' })],
    ['users: change an athlete group (team)', db => updateDoc(D(db, 'users/ath1'), { team: 'U20' })],
    ['users: change an athlete profile field (club)', db => updateDoc(D(db, 'users/ath1'), { club: 'X' })],
    ['users: change the head coach doc', db => updateDoc(D(db, 'users/coachA'), { name: 'x' })],
    ['users: delete an athlete', db => deleteDoc(D(db, 'users/ath1'))],
    ['users: create a doc for someone else', db => setDoc(D(db, 'users/stranger'), { uid: 'stranger', role: 'coach', orgId: 'coachA' })],
    ['athletes (legacy): update', db => updateDoc(D(db, 'athletes/ath1'), { name: 'x' })],
    ['attendance: create a record', (db, w) => setDoc(D(db, 'attendance/coachA/records/2026-09-12_am_fencing'), { orgId: 'coachA', date: '2026-09-12', type: 'fencing', marks: {}, takenBy: w, updatedBy: w })],
    ['attendance: update a record', (db, w) => updateDoc(D(db, REC), { updatedBy: w })],
    ['attendance: delete a record', db => deleteDoc(D(db, REC))],
    ['weekNotes: write', (db, w) => setDoc(D(db, NOTE), { weekPriority: 'x', orgId: 'coachA', updatedBy: w }, { merge: true })],
    ['athletePlans: write', (db, w) => setDoc(D(db, PLAN), { orgId: 'coachA', athleteUid: 'ath1', seasonKey: '2026-27', status: 'draft', updatedBy: w }, { merge: true })],
    ['athletePlans: delete', db => deleteDoc(D(db, PLAN))],
    ['seasonTemplates: update a template', db => updateDoc(D(db, TPL), { name: 'x' })],
    ['seasonTemplates: create a template', db => setDoc(D(db, 'seasonTemplates/coachA/templates/T9'), { name: 'New', team: 'U17', isDefault: false })],
    ['seasonTemplates: delete a template', db => deleteDoc(D(db, TPL))],
    ['microcycles: write a week', (db, w) => setDoc(D(db, WK), { weekIdx: 1, plan: {}, updatedAt: '2026-03-03T00:00:00.000Z', updatedBy: w }, { merge: true })],
    ['microcycles: delete a week', db => deleteDoc(D(db, WK))],
    ['weekTemplates: create', (db, w) => setDoc(D(db, 'seasonTemplates/coachA/weekTemplates/WT2'), { name: 'x', plan: {}, createdBy: w, updatedAt: serverTimestamp() })],
    ['weekTemplates: delete', db => deleteDoc(D(db, 'seasonTemplates/coachA/weekTemplates/WT1'))],
    ['checkins sessions: create for an athlete', db => setDoc(D(db, 'checkins/ath1/sessions/2026-09-20'), { date: '2026-09-20', tl: 100 })],
    ['checkins sessions: update an athlete\'s session', db => updateDoc(D(db, SES), { tl: 1 })],
    ['checkins sessions: delete an athlete\'s session', db => deleteDoc(D(db, SES))],
    ['athleteSeasonOverrides: write', db => setDoc(D(db, OV), { weekPhases: [] }, { merge: true })],
    ['athleteSeasonOverrides: delete', db => deleteDoc(D(db, OV))],
    ['athleteSeasonOverrides/microcycles: write', db => setDoc(D(db, OV + '/microcycles/week_2'), { plan: {} })],
    ['athleteSeasonOverrides/microcycles: delete', db => deleteDoc(D(db, OV + '/microcycles/week_1'))]
  ];
  for (const [n, fn] of W) await deny('hpd WRITE denied - ' + n, U.hpdA, fn);
  // ---- the HPD's own users doc: the owner rules apply as for everybody (harmless fields only), never role / orgId
  await allow('hpd: updates a harmless field of their OWN doc (name) like any owner', U.hpdA, db => updateDoc(D(db, 'users/hpdA'), { name: 'New Name' }));
  await deny('hpd: cannot change their own role', U.hpdA, db => updateDoc(D(db, 'users/hpdA'), { role: 'coach' }));
  await deny('hpd: cannot change their own orgId (move to another org)', U.hpdA, db => updateDoc(D(db, 'users/hpdA'), { orgId: 'coachB' }));
  // ---- nobody can SIGN UP as an hpd
  const signup = (over) => db => setDoc(D(db, 'users/newbie'), Object.assign({ uid: 'newbie', role: 'hpd', orgId: 'newbie' }, over || {}));
  await deny('signup: role hpd with a self org (orgId == own uid)', U.newbie, signup());
  await deny('signup: role hpd in an existing org (orgId = coachA)', U.newbie, signup({ orgId: 'coachA' }));
  await deny('signup: role hpd in an existing org with the athlete invite code', U.newbie, signup({ orgId: 'coachA', coachId: 'coachA', inviteCode: 'ABC123' }));
  await deny('signup: role hpd in an existing org with the assistant invite code', U.newbie, signup({ orgId: 'coachA', coachId: 'coachA', inviteCode: 'ASST01' }));
  await deny('signup: role hpd with the head coach\'s uid as orgId and coachId', U.newbie, signup({ orgId: 'coachA', coachId: 'coachA' }));
  await deny('relink: an existing athlete cannot turn their own doc into an hpd', U.ath2, db => updateDoc(D(db, 'users/ath2'), { role: 'hpd' }));
  await deny('relink: a head coach cannot turn their own doc into an hpd', U.coachA, db => updateDoc(D(db, 'users/coachA'), { role: 'hpd' }));
  await deny('relink: an assistant cannot turn their own doc into an hpd', U.asstA, db => updateDoc(D(db, 'users/asstA'), { role: 'hpd' }));
}

/* ───────────────────────────── HUB COMMENTS: hpdComments/{orgId}/comments/{commentId} ───────────────────────────── */
async function comments() {
  const P = 'hpdComments/coachA/comments/';
  const NOW = '2026-12-10T09:00:00.000Z';
  const cm = (uid, role, over) => Object.assign({ targetType: 'week', targetId: 'T1_week_3', text: 'Check the load of this week', authorUid: uid, authorRole: role, parentId: null, resolved: false, createdAt: NOW, updatedAt: NOW }, over || {});
  const ROLE_OF = { hpdA: 'hpd', coachA: 'coach', asstA: 'assistant' };
  // ---- read
  for (const who of [U.hpdA, U.coachA, U.asstA]) {
    await allow('comments: ' + ROLE_OF[who] + ' of the org reads a comment', who, db => getDoc(D(db, P + 'c_hpd')), 'need');
    await allow('comments: ' + ROLE_OF[who] + ' of the org lists all comments of the org (Home "Open comments")', who, db => getDocs(collection(db, 'hpdComments/coachA/comments')), 'need');
    await allow('comments: ' + ROLE_OF[who] + ' of the org lists the comments of one target (where targetType == ... and targetId == ...)', who, db => getDocs(query(collection(db, 'hpdComments/coachA/comments'), where('targetType', '==', 'week'), where('targetId', '==', 'T1_week_3'))), 'need');
  }
  for (const who of [U.hpdB, U.coachB, U.asstB]) await deny('comments: ' + (who === U.hpdB ? 'hpd' : who === U.coachB ? 'head coach' : 'assistant') + ' of ANOTHER org cannot read', who, db => getDoc(D(db, P + 'c_hpd')));
  await deny('comments: another org cannot list', U.hpdB, db => getDocs(collection(db, 'hpdComments/coachA/comments')));
  await deny('comments: an athlete cannot read', U.ath1, db => getDoc(D(db, P + 'c_hpd')));
  await deny('comments: an athlete cannot list', U.ath1, db => getDocs(collection(db, 'hpdComments/coachA/comments')));
  await deny('comments: an anonymous user cannot read', 'anon', db => getDoc(D(db, P + 'c_hpd')));
  // ---- create: each role with ITS authorRole
  for (const who of [U.hpdA, U.coachA, U.asstA]) {
    const r = ROLE_OF[who];
    await allow('comments create: ' + r + ' creates a comment (all nine fields, authorRole ' + r + ', resolved false, no parent)', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r)), 'need');
    await allow('comments create: ' + r + ' replies (parentId = the id of a comment)', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { parentId: 'c_hpd' })), 'need');
    for (const [tt, ti] of [['season', 'T1'], ['mesocycle', 'T1_meso_2'], ['week', 'T1_week_11'], ['athletePlan', 'ath1_2026-27'], ['athlete', 'ath1']])
      await allow('comments create: ' + r + ' on target type ' + tt, who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { targetType: tt, targetId: ti })));
    // wrong authorRole
    for (const bad of ['hpd', 'coach', 'assistant', 'admin', ''].filter(x => x !== r)) await deny('comments create: ' + r + ' with authorRole "' + bad + '" is denied', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, bad)));
    await deny('comments create: ' + r + ' cannot write as someone else (authorUid)', who, (db) => setDoc(D(db, P + 'new1'), cm('someoneElse', r)));
    await allow('comments create: text of exactly 2000 characters', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { text: 't'.repeat(2000) })));
    await deny('comments create: text of 2001 characters is denied', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { text: 't'.repeat(2001) })));
    await allow('comments create: text of 1 character', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { text: 'x' })));
    await deny('comments create: empty text is denied', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { text: '' })));
    await deny('comments create: a non-string text is denied', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { text: 42 })));
    await deny('comments create: an EXTRA field is denied', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { extra: 1 })));
    await deny('comments create: an extra field "orgId" is denied', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { orgId: 'coachA' })));
    await deny('comments create: a MISSING field (no parentId) is denied', who, (db, w) => { const d = cm(w, r); delete d.parentId; return setDoc(D(db, P + 'new1'), d); });
    await deny('comments create: a missing updatedAt is denied', who, (db, w) => { const d = cm(w, r); delete d.updatedAt; return setDoc(D(db, P + 'new1'), d); });
    await deny('comments create: resolved true on create is denied', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { resolved: true })));
    await deny('comments create: an unknown targetType is denied', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { targetType: 'org' })));
    await deny('comments create: an empty targetId is denied', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { targetId: '' })));
    await allow('comments create: a targetId of 200 characters', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { targetId: 'x'.repeat(200) })));
    await deny('comments create: a targetId of 201 characters is denied', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { targetId: 'x'.repeat(201) })));
    await deny('comments create: a non-string parentId is denied', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { parentId: 7 })));
    await deny('comments create: createdAt that is not a string is denied', who, (db, w) => setDoc(D(db, P + 'new1'), cm(w, r, { createdAt: new Date() })));
  }
  await deny('comments create: a head coach of ANOTHER org cannot comment here', U.coachB, (db, w) => setDoc(D(db, P + 'new1'), cm(w, 'coach')));
  await deny('comments create: an hpd of ANOTHER org cannot comment here', U.hpdB, (db, w) => setDoc(D(db, P + 'new1'), cm(w, 'hpd')));
  await deny('comments create: an athlete cannot comment', U.ath1, (db, w) => setDoc(D(db, P + 'new1'), cm(w, 'athlete')));
  await deny('comments create: an athlete cannot comment even claiming to be an assistant', U.ath1, (db, w) => setDoc(D(db, P + 'new1'), cm(w, 'assistant')));
  await deny('comments create: an anonymous user cannot comment', 'anon', (db) => setDoc(D(db, P + 'new1'), cm('x', 'hpd')));
  // ---- edit OWN text
  for (const [who, id] of [[U.hpdA, 'c_hpd'], [U.coachA, 'c_coach'], [U.asstA, 'c_asst']]) {
    const r = ROLE_OF[who];
    await allow('comments edit: ' + r + ' edits the text of their OWN comment (text + updatedAt only)', who, db => updateDoc(D(db, P + id), { text: 'Edited text', updatedAt: '2026-12-11T09:00:00.000Z' }), 'need');
    await deny('comments edit: ' + r + ' own comment with text over 2000 characters', who, db => updateDoc(D(db, P + id), { text: 't'.repeat(2001), updatedAt: NOW }));
    await deny('comments edit: ' + r + ' own comment with an empty text', who, db => updateDoc(D(db, P + id), { text: '', updatedAt: NOW }));
    await deny('comments edit: ' + r + ' cannot change authorRole of their own comment (to another role)', who, db => updateDoc(D(db, P + id), { authorRole: r === 'coach' ? 'hpd' : 'coach', updatedAt: NOW }));
    await deny('comments edit: ' + r + ' cannot change authorUid of their own comment', who, db => updateDoc(D(db, P + id), { authorUid: 'someoneElse' }));
    await deny('comments edit: ' + r + ' cannot move their own comment to another target', who, db => updateDoc(D(db, P + id), { targetId: 'T9_week_1' }));
    await deny('comments edit: ' + r + ' cannot add an extra field to their own comment', who, db => updateDoc(D(db, P + id), { text: 'x', extra: 1 }));
    await deny('comments edit: ' + r + ' cannot resolve their own comment together with a text edit', who, db => updateDoc(D(db, P + id), { text: 'x', resolved: true }));
    await deny('comments edit: ' + r + ' cannot detach their own reply / comment from its parent (parentId)', who, db => updateDoc(D(db, P + id), { parentId: 'c_hpd', updatedAt: NOW }));
    await allow('comments delete: ' + r + ' deletes their OWN comment', who, db => deleteDoc(D(db, P + id)), 'need');
  }
  // ---- someone else's comment: edit + delete denied
  await deny('comments edit: an assistant cannot edit the HPD\'s comment', U.asstA, db => updateDoc(D(db, P + 'c_hpd'), { text: 'hijacked', updatedAt: NOW }));
  await deny('comments edit: the HEAD COACH cannot edit the HPD\'s text', U.coachA, db => updateDoc(D(db, P + 'c_hpd'), { text: 'hijacked', updatedAt: NOW }));
  await deny('comments edit: the HPD cannot edit the head coach\'s text', U.hpdA, db => updateDoc(D(db, P + 'c_coach'), { text: 'hijacked', updatedAt: NOW }));
  await deny('comments edit: the HPD cannot edit the assistant\'s text', U.hpdA, db => updateDoc(D(db, P + 'c_asst'), { text: 'hijacked', updatedAt: NOW }));
  await deny('comments edit: the assistant cannot edit the head coach\'s text', U.asstA, db => updateDoc(D(db, P + 'c_coach'), { text: 'hijacked', updatedAt: NOW }));
  await deny('comments edit: the head coach cannot edit the assistant\'s text', U.coachA, db => updateDoc(D(db, P + 'c_asst'), { text: 'hijacked', updatedAt: NOW }));
  await deny('comments edit: the head coach cannot edit the text AND resolve someone else\'s comment in one write', U.coachA, db => updateDoc(D(db, P + 'c_hpd'), { text: 'hijacked', resolved: true, updatedAt: NOW }));
  await deny('comments edit: the head coach of ANOTHER org cannot edit', U.coachB, db => updateDoc(D(db, P + 'c_coach'), { text: 'x', updatedAt: NOW }));
  await deny('comments edit: an athlete cannot edit', U.ath1, db => updateDoc(D(db, P + 'c_hpd'), { text: 'x', updatedAt: NOW }));
  await deny('comments delete: the head coach cannot delete the HPD\'s comment', U.coachA, db => deleteDoc(D(db, P + 'c_hpd')));
  await deny('comments delete: the HPD cannot delete the head coach\'s comment', U.hpdA, db => deleteDoc(D(db, P + 'c_coach')));
  await deny('comments delete: an assistant cannot delete the HPD\'s comment', U.asstA, db => deleteDoc(D(db, P + 'c_hpd')));
  await deny('comments delete: the HPD cannot delete an assistant\'s comment', U.hpdA, db => deleteDoc(D(db, P + 'c_asst')));
  await deny('comments delete: the head coach cannot delete an assistant\'s comment', U.coachA, db => deleteDoc(D(db, P + 'c_asst')));
  await deny('comments delete: the head coach of ANOTHER org cannot delete', U.coachB, db => deleteDoc(D(db, P + 'c_coach')));
  await deny('comments delete: the HPD of ANOTHER org cannot delete', U.hpdB, db => deleteDoc(D(db, P + 'c_hpd')));
  await deny('comments delete: an athlete cannot delete', U.ath1, db => deleteDoc(D(db, P + 'c_hpd')));
  await deny('comments delete: an anonymous user cannot delete', 'anon', db => deleteDoc(D(db, P + 'c_hpd')));
  // ---- resolve / reopen: head coach only, top-level comments only
  await allow('comments resolve: the head coach resolves a top-level comment of the HPD (resolved + updatedAt only)', U.coachA, db => updateDoc(D(db, P + 'c_hpd'), { resolved: true, updatedAt: '2026-12-11T09:00:00.000Z' }), 'need');
  await allow('comments resolve: ...and reopens a resolved one', U.coachA, db => updateDoc(D(db, P + 'c_done'), { resolved: false, updatedAt: '2026-12-11T09:00:00.000Z' }), 'need');
  await allow('comments resolve: the head coach resolves a top-level comment of an assistant', U.coachA, db => updateDoc(D(db, P + 'c_asst'), { resolved: true, updatedAt: NOW }));
  await allow('comments resolve: the head coach resolves their own top-level comment', U.coachA, db => updateDoc(D(db, P + 'c_coach'), { resolved: true, updatedAt: NOW }));
  await deny('comments resolve: a REPLY cannot be resolved (parentId set) - by the head coach', U.coachA, db => updateDoc(D(db, P + 'c_reply'), { resolved: true, updatedAt: NOW }));
  await deny('comments resolve: a reply cannot be reopened either', U.coachA, db => updateDoc(D(db, P + 'c_reply_done'), { resolved: false, updatedAt: NOW }));
  await deny('comments resolve: an ASSISTANT cannot resolve a comment of the HPD', U.asstA, db => updateDoc(D(db, P + 'c_hpd'), { resolved: true, updatedAt: NOW }));
  await deny('comments resolve: an assistant cannot resolve their own comment', U.asstA, db => updateDoc(D(db, P + 'c_asst'), { resolved: true, updatedAt: NOW }));
  await deny('comments resolve: an assistant cannot reopen', U.asstA, db => updateDoc(D(db, P + 'c_done'), { resolved: false, updatedAt: NOW }));
  await deny('comments resolve: the HPD cannot resolve their own comment', U.hpdA, db => updateDoc(D(db, P + 'c_hpd'), { resolved: true, updatedAt: NOW }));
  await deny('comments resolve: the HPD cannot reopen', U.hpdA, db => updateDoc(D(db, P + 'c_done'), { resolved: false, updatedAt: NOW }));
  await deny('comments resolve: the head coach of ANOTHER org cannot resolve', U.coachB, db => updateDoc(D(db, P + 'c_hpd'), { resolved: true, updatedAt: NOW }));
  await deny('comments resolve: an athlete cannot resolve', U.ath1, db => updateDoc(D(db, P + 'c_hpd'), { resolved: true, updatedAt: NOW }));
  await deny('comments resolve: resolved must be a boolean', U.coachA, db => updateDoc(D(db, P + 'c_hpd'), { resolved: 'yes', updatedAt: NOW }));
  await deny('comments resolve: the head coach cannot change another field together with resolved (text)', U.coachA, db => updateDoc(D(db, P + 'c_hpd'), { resolved: true, text: 'x', updatedAt: NOW }));
  await deny('comments resolve: the head coach cannot change another field together with resolved (authorRole)', U.coachA, db => updateDoc(D(db, P + 'c_hpd'), { resolved: true, authorRole: 'coach', updatedAt: NOW }));
  await deny('comments resolve: the head coach cannot change only a field other than resolved / updatedAt (targetId)', U.coachA, db => updateDoc(D(db, P + 'c_hpd'), { targetId: 'T9_week_1', updatedAt: NOW }));
  // ---- no other paths
  await deny('comments: a nested path under a comment is not covered (default deny)', U.hpdA, (db, w) => setDoc(D(db, P + 'c_hpd/sub/x'), { a: 1 }));
  await deny('comments: a comment doc directly under hpdComments/{orgId} is not covered', U.hpdA, (db) => setDoc(D(db, 'hpdComments/coachA'), { a: 1 }));
}

(async () => {
  if (!PAGE) console.log('NOTE  could not read INFO_LIMITS from the Athlete Profile page; the "[page limits]" cases are skipped');
  env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { rules: RULES, host: hostPort[0], port: +hostPort[1] } });
  const groups = [['users', users], ['attendance', attendance], ['weekNotes', weekNotes], ['athletePlans', athletePlans], ['seasonTemplates + microcycles', seasonTemplates], ['weekTemplates', weekTemplates], ['hpd (read-only role) + signup', hpd], ['hub comments (hpdComments)', comments]];
  const counts = {};
  for (const [name, fn] of groups) { const before = results.length; await fn(); const sl = results.slice(before); counts[name] = { pass: sl.filter(x => x.ok).length, fail: sl.filter(x => !x.ok).length }; }
  await env.cleanup();
  console.log('\nFirestore rules (firestore.rules, emulator): ' + pass + ' passed, ' + fail + ' failed');
  Object.keys(counts).forEach(k => console.log('  ' + k + ': ' + counts[k].pass + ' passed, ' + counts[k].fail + ' failed'));
  const names = Object.keys(counts), empty = names.filter(k => counts[k].pass + counts[k].fail === 0), sum = names.reduce((n, k) => n + counts[k].pass + counts[k].fail, 0);
  console.log('TOTAL across ' + names.length + ' of ' + groups.length + ' groups: ' + names.reduce((n, k) => n + counts[k].pass, 0) + ' passed, ' + names.reduce((n, k) => n + counts[k].fail, 0) + ' failed (' + sum + ' cases; the line above is this same total)' + (empty.length ? '  SKIPPED/EMPTY: ' + empty.join(', ') : '  no group skipped or empty'));
  if (empty.length || sum !== pass + fail) { console.log('FAIL  a group ran no cases, or the per-group counts do not add up to the total'); fail++; }
  if (mismatches.length) { console.log('\nRULE vs APP MISMATCH (a "need" case failed - the live page does this, the rules refuse it):'); mismatches.forEach(m => console.log('  - ' + m)); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e && e.stack || e); process.exit(2); });
