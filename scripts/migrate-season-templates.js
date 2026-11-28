/**
 * ADA Sports — One-time migration: copy every org's existing seasons/{orgId}
 * doc (+ its microcycles subcollection) into a new
 * seasonTemplates/{orgId}/templates/{templateId} doc marked isDefault:true.
 *
 * Foundation stage for per-athlete/per-category season plans — this script
 * only COPIES. It never deletes or modifies the original seasons/{orgId}
 * data; the org-wide singleton keeps working exactly as it does today until
 * a later stage builds the UI on top of the new collections.
 *
 * Scope: ALL orgs, regardless of sport — seasons/{orgId} is not sport-scoped
 * (a coach's data lives under their own uid/orgId no matter which sport
 * folder their app UI happens to be), so this enumerates the top-level
 * `seasons` collection directly rather than going through `users`/coaches
 * the way scripts/backfill-orgs.js does — that script needed coach docs
 * specifically for signup-order logic; here the target set is exactly
 * "every org that currently has a seasons/{orgId} doc", which listing
 * `seasons` itself gives directly, in one query.
 *
 * Run ONCE, locally, with the Firebase Admin SDK service account:
 *   node scripts/migrate-season-templates.js
 *
 * Requires: a service account key JSON — set GOOGLE_APPLICATION_CREDENTIALS
 *   env var to its path before running, e.g.:
 *   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json node scripts/migrate-season-templates.js
 *
 * Safe to re-run: if an org already has a template marked isDefault (e.g.
 * from a prior partial run), that org is skipped entirely rather than
 * creating a duplicate default template.
 *
 * Safety flags (both opt-in — omit both for the full real run, all orgs):
 *   --dry-run       Log exactly what would be created for each org (org id,
 *                    template id, week count) without writing anything.
 *   --org=<orgId>   Process only that one org — for testing on a single
 *                    account before running against everyone. Combine with
 *                    --dry-run to preview a single org with zero writes.
 * e.g. node scripts/migrate-season-templates.js --dry-run --org=abc123
 */

const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

initializeApp({ credential: applicationDefault() });
const db = getFirestore();

// Deterministic id for the migration-created template — easy to recognize
// in Firestore Console, and idempotency is checked by querying isDefault
// rather than by this id, so a fixed id costs nothing.
const DEFAULT_TEMPLATE_ID = 'default';

const DRY_RUN  = process.argv.includes('--dry-run');
const ORG_ARG  = process.argv.find((a) => a.startsWith('--org='));
const ONLY_ORG = ORG_ARG ? ORG_ARG.slice('--org='.length) : null;

async function migrateOrg(orgId, seasonData) {
  const templatesRef = db.collection('seasonTemplates').doc(orgId).collection('templates');

  const existingDefault = await templatesRef.where('isDefault', '==', true).limit(1).get();
  if (!existingDefault.empty) {
    console.log(`  [skip] seasonTemplates/${orgId} already has a default template (${existingDefault.docs[0].id})`);
    return 'skipped';
  }

  const microSnap = await db.collection('seasons').doc(orgId).collection('microcycles').get();

  if (DRY_RUN) {
    console.log(`  [dry-run] would create seasonTemplates/${orgId}/templates/${DEFAULT_TEMPLATE_ID} — ${microSnap.size} microcycle week(s) would be copied`);
    return 'created';
  }

  const templateRef = templatesRef.doc(DEFAULT_TEMPLATE_ID);
  const now = FieldValue.serverTimestamp();

  const batch = db.batch();
  batch.set(templateRef, {
    id: DEFAULT_TEMPLATE_ID,
    name: 'Default',
    isDefault: true,
    startDate: seasonData.startDate || null,
    endDate: seasonData.endDate || null,
    weekPhases: seasonData.weekPhases || [],
    weekEvents: seasonData.weekEvents || {},
    competitions: seasonData.competitions || [],
    camps: seasonData.camps || [],
    createdAt: now,
    updatedAt: now,
    updatedBy: seasonData.updatedBy || null,
  });

  microSnap.docs.forEach((weekDoc) => {
    const d = weekDoc.data();
    batch.set(templateRef.collection('microcycles').doc(weekDoc.id), {
      weekIdx: d.weekIdx,
      plan: d.plan || {},
      updatedAt: d.updatedAt || null,
      updatedBy: d.updatedBy || null,
    });
  });

  await batch.commit();
  console.log(`  [created] seasonTemplates/${orgId}/templates/${DEFAULT_TEMPLATE_ID} — ${microSnap.size} microcycle week(s) copied`);
  return 'created';
}

async function main() {
  if (DRY_RUN) console.log('DRY RUN — no writes will be made.\n');

  let seasonDocs;
  if (ONLY_ORG) {
    console.log(`Scoped to single org: ${ONLY_ORG}`);
    const soloDoc = await db.collection('seasons').doc(ONLY_ORG).get();
    if (!soloDoc.exists) {
      console.log(`No seasons/${ONLY_ORG} doc found — nothing to migrate.`);
      return;
    }
    seasonDocs = [soloDoc];
  } else {
    console.log('Fetching all orgs with an existing seasons/{orgId} doc...');
    const seasonsSnap = await db.collection('seasons').get();
    console.log(`Found ${seasonsSnap.size} season doc(s).`);
    seasonDocs = seasonsSnap.docs;
  }

  let created = 0;
  let skipped = 0;
  let failed = 0;

  for (const seasonDoc of seasonDocs) {
    const orgId = seasonDoc.id;
    try {
      const result = await migrateOrg(orgId, seasonDoc.data());
      if (result === 'created') created++; else skipped++;
    } catch (e) {
      console.error(`  [error] seasonTemplates/${orgId}:`, e.message);
      failed++;
    }
  }

  console.log('\nDone.');
  console.log(`  ${DRY_RUN ? 'Would create' : 'Created'}: ${created}`);
  console.log(`  Skipped (already had a default template): ${skipped}`);
  console.log(`  Failed: ${failed}`);
}

main().catch((e) => {
  console.error('Migration failed:', e);
  process.exit(1);
});
