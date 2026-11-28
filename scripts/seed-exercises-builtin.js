/**
 * ADA Sports — One-time seed: populate exercisesBuiltin with ADA's curated
 * starter exercise set. Global, sport-agnostic S&C exercises (strength/
 * conditioning/plyometric/core) — shared as-is across every vertical with
 * the structured exercise builder (originated as the squash pilot, now also
 * ported to Fencing); no discipline field, since nothing in this set is
 * sport-specific in substance.
 *
 * exercisesBuiltin/{exerciseId} is global and admin-managed (see firestore
 * rules: allow write: if false — Admin SDK / Firebase Console only). This
 * script is the only way these docs get created or updated.
 *
 * Deliberately NOT touching EXERCISE_REC (the free-text phase-based
 * recommendation chips in squash/coach-desktop.html) — per the Phase 1
 * schema proposal, that system stays as-is; this is new, separate,
 * structured data.
 *
 * Run ONCE, locally, with the Firebase Admin SDK service account:
 *   node scripts/seed-exercises-builtin.js
 *
 * Requires: a service account key JSON — set GOOGLE_APPLICATION_CREDENTIALS
 *   env var to its path before running, e.g.:
 *   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json node scripts/seed-exercises-builtin.js
 *
 * Safe to re-run: each doc is written with {merge:true} keyed by a fixed
 * slug id, so re-running just re-applies the same fields rather than
 * creating duplicates.
 *
 * defaultWeightKg is null for bodyweight/plyometric/interval work where a
 * template load doesn't make sense; loaded strength exercises carry a
 * sensible intermediate-athlete starting point a coach edits per athlete
 * once added to their own exerciseLibrary or directly into a session.
 */

const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

initializeApp({ credential: applicationDefault() });
const db = getFirestore();

// trainingTypes values are drawn only from the existing sessionTypes ids
// (squash/coach-desktop.html) so exercises browse/filter consistently with
// the session-type taxonomy coaches already know: technical, tactical,
// strength, conditioning, match, competition, recovery.
const EXERCISES = [
  {
    id: 'back-squat',
    name: 'Back Squat — lower body compound strength',
    category: 'strength',
    trainingTypes: ['strength'],
    defaultSets: 4, defaultReps: 5, defaultWeightKg: 40, defaultRestSec: 120,
  },
  {
    id: 'romanian-deadlift',
    name: 'Romanian Deadlift — posterior chain strength',
    category: 'strength',
    trainingTypes: ['strength'],
    defaultSets: 3, defaultReps: 8, defaultWeightKg: 30, defaultRestSec: 90,
  },
  {
    id: 'bulgarian-split-squat',
    name: 'Bulgarian Split Squat — unilateral lower body strength',
    category: 'strength',
    trainingTypes: ['strength', 'conditioning'],
    defaultSets: 3, defaultReps: 8, defaultWeightKg: 12, defaultRestSec: 75,
  },
  {
    id: 'single-arm-db-row',
    name: 'Single-Arm Dumbbell Row — upper pull, racket-sport shoulder balance',
    category: 'strength',
    trainingTypes: ['strength'],
    defaultSets: 3, defaultReps: 10, defaultWeightKg: 16, defaultRestSec: 60,
  },
  {
    id: 'copenhagen-plank',
    name: 'Copenhagen Plank — adductor strength, groin injury prevention (20–30s hold each side)',
    category: 'core_stability', // isometric hip-adductor hold, not a loaded lift — reclassified from 'strength'

    trainingTypes: ['strength', 'recovery'],
    defaultSets: 3, defaultReps: 1, defaultWeightKg: null, defaultRestSec: 45,
  },
  {
    id: 'cable-pallof-press',
    name: 'Cable Pallof Press — anti-rotation core stability',
    category: 'core_stability', // canonical anti-rotation core exercise — reclassified from 'strength'

    trainingTypes: ['strength'],
    defaultSets: 3, defaultReps: 12, defaultWeightKg: 10, defaultRestSec: 45,
  },
  {
    id: 'shuttle-sprints-10x15m',
    name: 'Repeated Sprint Shuttles — 15m shuttle repeated efforts',
    category: 'speed_agility', // short max-effort repeated sprints — reclassified from 'conditioning'

    trainingTypes: ['conditioning', 'match'],
    defaultSets: 10, defaultReps: 1, defaultWeightKg: null, defaultRestSec: 30,
  },
  {
    id: 'court-interval-circuit',
    name: 'Court Interval Circuit — max-effort work-to-rest intervals',
    category: 'conditioning',
    trainingTypes: ['conditioning'],
    defaultSets: 6, defaultReps: 1, defaultWeightKg: null, defaultRestSec: 90,
  },
  {
    id: 'bike-intervals',
    name: 'Stationary Bike Intervals — low-impact conditioning',
    category: 'conditioning',
    trainingTypes: ['conditioning', 'recovery'],
    defaultSets: 8, defaultReps: 1, defaultWeightKg: null, defaultRestSec: 30,
  },
  {
    id: 'agility-ladder-multidirectional',
    name: 'Multi-Directional Agility Ladder — footwork and change-of-direction conditioning',
    category: 'speed_agility', // footwork/change-of-direction drill — reclassified from 'conditioning'

    trainingTypes: ['conditioning', 'technical'],
    defaultSets: 5, defaultReps: 1, defaultWeightKg: null, defaultRestSec: 60,
  },
  {
    id: 'lateral-bounds',
    name: 'Lateral Bounds — lunge and recovery power',
    category: 'plyometric',
    trainingTypes: ['strength', 'conditioning'],
    defaultSets: 4, defaultReps: 6, defaultWeightKg: null, defaultRestSec: 60,
  },
  {
    id: 'box-jump',
    name: 'Box Jump — explosive lower body power',
    category: 'plyometric',
    trainingTypes: ['strength'],
    defaultSets: 4, defaultReps: 6, defaultWeightKg: null, defaultRestSec: 90,
  },
  {
    id: 'med-ball-rotational-throw',
    name: 'Medicine Ball Rotational Throw — rotational power transfer',
    category: 'plyometric',
    trainingTypes: ['strength', 'conditioning'],
    defaultSets: 3, defaultReps: 8, defaultWeightKg: 4, defaultRestSec: 60,
  },
  {
    id: 'split-squat-jump',
    name: 'Split-Squat Jump — single-leg power, lunge-recovery transfer',
    category: 'plyometric',
    trainingTypes: ['strength'],
    defaultSets: 4, defaultReps: 6, defaultWeightKg: null, defaultRestSec: 90,
  },
];

async function main() {
  console.log(`Seeding ${EXERCISES.length} exercisesBuiltin docs...`);

  let created = 0;
  let updated = 0;

  for (const ex of EXERCISES) {
    const ref = db.collection('exercisesBuiltin').doc(ex.id);
    const existing = await ref.get();
    const isNew = !existing.exists;

    await ref.set(ex, { merge: true });

    console.log(`  [${isNew ? 'created' : 'updated'}] exercisesBuiltin/${ex.id}`);
    if (isNew) created++; else updated++;
  }

  console.log('\nDone.');
  console.log(`  Created: ${created}`);
  console.log(`  Updated: ${updated}`);
}

main().catch((e) => {
  console.error('Seed failed:', e);
  process.exit(1);
});
