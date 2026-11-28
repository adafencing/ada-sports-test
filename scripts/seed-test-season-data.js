/**
 * ADA Sports — One-time seed: fake coach + athlete + season + microcycles,
 * written directly via the Admin SDK, to test the season-templates migration
 * without going through signup / invite-code / any Cloud Function.
 *
 * Creates (squash pilot vertical):
 *   users/test-coach-001        role:'coach',   orgId:'test-coach-001'
 *   users/test-athlete-001      role:'athlete', orgId:'test-coach-001', coachId:'test-coach-001'
 *   seasons/test-coach-001                       — shape matches autoSaveSeason() in
 *                                                   squash/coach-desktop.html exactly
 *   seasons/test-coach-001/microcycles/week_0..3 — shape matches autoSaveMicro() exactly
 *
 * 'test-coach-001' / 'test-athlete-001' are deliberately obvious fake uids —
 * not real Firebase Auth users, just Firestore docs keyed the same way real
 * ones would be. orgId == coach uid, matching the real signup.html pattern
 * (signup.html:374).
 *
 * seasons/{orgId}.weekPhases is written as a full 52-entry array (matching
 * NUM_WEEKS in squash/coach-desktop.html) with only the first 4 weeks given
 * a real phase — weeks 4..51 are 'none', same as an untouched real season
 * doc. Only week_0..week_3 microcycle docs are seeded to match.
 *
 * Run ONCE, locally, with the Firebase Admin SDK service account:
 *   node scripts/seed-test-season-data.js
 *
 * Requires: a service account key JSON — set GOOGLE_APPLICATION_CREDENTIALS
 *   env var to its path before running, e.g.:
 *   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json node scripts/seed-test-season-data.js
 *
 * ⚠ CONFIRM GOOGLE_APPLICATION_CREDENTIALS POINTS AT THE ada-handball TEST
 *   PROJECT'S SERVICE ACCOUNT KEY BEFORE RUNNING — never ada-sports-main.
 *   This script prints the project id it resolved before writing anything,
 *   as a last-chance sanity check.
 *
 * Safe to re-run: every write uses {merge:true} keyed by fixed doc ids, so
 * re-running just re-applies the same fields rather than creating duplicates.
 */

const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const app = initializeApp({ credential: applicationDefault() });
const db = getFirestore();

const TEST_COACH_UID = 'test-coach-001';
const TEST_ATHLETE_UID = 'test-athlete-001';
const ORG_ID = TEST_COACH_UID; // coach's own uid is their orgId, per the real signup pattern
const DISCIPLINE = 'squash'; // pilot vertical — matches signup.html's sport-select value

const NUM_WEEKS = 52; // must match squash/coach-desktop.html's NUM_WEEKS
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// toISO must use LOCAL date components, same rule as squash/coach-desktop.html's
// toISO() — toISOString() gives UTC date which can be off by a day.
function toISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(d, n) {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + n);
  return copy;
}

// First 4 weeks carry a real phase (enough to exercise the migration);
// the remaining 48 stay 'none', matching an untouched real season doc.
const SEEDED_PHASES = ['prep', 'prep', 'phys', 'precomp'];

function buildWeekPhases() {
  const arr = Array(NUM_WEEKS).fill('none');
  SEEDED_PHASES.forEach((phase, i) => { arr[i] = phase; });
  return arr;
}

// Minimal hand-written weekly session templates — same {id,type,duration,rpe,
// label,recommended} session shape squash/coach-desktop.html's
// generateRecommendedPlan() produces, just not derived from its phase tables
// (this script has no DOM/app context to import them from).
const WEEK_SESSION_TEMPLATES = [
  { Mon: 'conditioning', Tue: 'strength', Wed: 'technical', Thu: 'conditioning', Fri: 'strength', Sat: 'technical', Sun: 'rest' }, // week_0 — prep
  { Mon: 'conditioning', Tue: 'strength', Wed: 'technical', Thu: 'conditioning', Fri: 'strength', Sat: 'technical', Sun: 'rest' }, // week_1 — prep
  { Mon: 'strength', Tue: 'technical', Wed: 'pressure', Thu: 'conditioning', Fri: 'technical', Sat: 'pressure', Sun: 'recovery' }, // week_2 — phys
  { Mon: 'technical', Tue: 'pressure', Wed: 'tactical', Thu: 'recovery', Fri: 'technical', Sat: 'rest', Sun: 'rest' }, // week_3 — precomp
];

const SESSION_DEFAULTS = {
  technical: { dur: 75, rpe: 6 },
  tactical: { dur: 60, rpe: 7 },
  strength: { dur: 60, rpe: 8 },
  conditioning: { dur: 45, rpe: 6 },
  pressure: { dur: 60, rpe: 8 },
  recovery: { dur: 40, rpe: 2 },
  rest: { dur: 0, rpe: 0 },
};

function buildWeekPlan(weekIdx) {
  const template = WEEK_SESSION_TEMPLATES[weekIdx];
  const plan = {};
  DAYS.forEach((day) => {
    const type = template[day];
    const defaults = SESSION_DEFAULTS[type];
    plan[day] = [{
      id: `seed-${weekIdx}-${day.toLowerCase()}`,
      type,
      duration: defaults.dur,
      rpe: defaults.rpe,
      label: '',
      recommended: true,
    }];
  });
  return plan;
}

async function main() {
  const projectId = app.options.projectId || app.options.credential.projectId;
  console.log(`Resolved Firebase project: ${projectId}`);
  console.log('This must be the ada-handball TEST project — never ada-sports-main.\n');

  console.log(`Seeding fake coach users/${TEST_COACH_UID}...`);
  await db.collection('users').doc(TEST_COACH_UID).set({
    role: 'coach',
    uid: TEST_COACH_UID,
    name: 'Test Coach (seed data)',
    email: 'test-coach-001@example.invalid',
    orgId: ORG_ID,
    orgName: 'Test Coach (seed data)',
    discipline: DISCIPLINE,
    inviteCode: 'TEST01',
    assignedAthletes: [TEST_ATHLETE_UID],
    createdAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  console.log(`Seeding fake athlete users/${TEST_ATHLETE_UID}...`);
  await db.collection('users').doc(TEST_ATHLETE_UID).set({
    role: 'athlete',
    uid: TEST_ATHLETE_UID,
    name: 'Test Athlete (seed data)',
    email: 'test-athlete-001@example.invalid',
    orgId: ORG_ID,
    coachId: TEST_COACH_UID,
    discipline: DISCIPLINE,
    createdAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  const seasonStart = new Date(new Date().getFullYear(), 5, 1); // same default anchor as coach-desktop.html
  const seasonEnd = addDays(seasonStart, NUM_WEEKS * 7);

  console.log(`Seeding season doc seasons/${ORG_ID}...`);
  await db.collection('seasons').doc(ORG_ID).set({
    startDate: toISO(seasonStart),
    endDate: toISO(seasonEnd),
    weekPhases: buildWeekPhases(),
    weekEvents: {},
    competitions: [],
    camps: [],
    updatedAt: new Date().toISOString(),
    updatedBy: TEST_COACH_UID,
  }, { merge: true });

  for (let weekIdx = 0; weekIdx < WEEK_SESSION_TEMPLATES.length; weekIdx++) {
    console.log(`Seeding seasons/${ORG_ID}/microcycles/week_${weekIdx}...`);
    await db.collection('seasons').doc(ORG_ID)
      .collection('microcycles').doc(`week_${weekIdx}`).set({
        weekIdx,
        plan: buildWeekPlan(weekIdx),
        updatedAt: new Date().toISOString(),
        updatedBy: TEST_COACH_UID,
      }, { merge: true });
  }

  console.log('\nDone.');
  console.log('='.repeat(50));
  console.log(`TEST ORG ID (--org for the migration script): ${ORG_ID}`);
  console.log('='.repeat(50));
}

main().catch((e) => {
  console.error('Seed failed:', e);
  process.exit(1);
});
