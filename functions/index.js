/**
 * ADA Sports — Entitlement Cloud Functions
 * Firebase Functions v2 (Node.js), Firestore triggers.
 *
 * Responsibilities:
 *  1. When a coach's users/{uid} doc is created, create the matching orgs/{orgId}
 *     doc with a tier decided by signup order (first FOUNDER_COACH_LIMIT coaches
 *     ever get 'founder', everyone after gets 'free'). Decision + counter increment
 *     happen inside a single Firestore transaction, so this is race-safe even under
 *     concurrent signups.
 *  2. Keep orgs/{orgId}.athleteCount in sync whenever an athlete users/{uid} doc
 *     is created or deleted.
 *
 * Enforcement of the actual cap happens in firestore.rules, not here — this file
 * only maintains the counters and tier assignment that the rules read.
 *
 * Deploy: firebase deploy --only functions
 */

const { onDocumentCreated, onDocumentUpdated, onDocumentDeleted } = require('firebase-functions/v2/firestore');
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const crypto = require('crypto');

initializeApp();
const db = getFirestore();
const auth = getAuth();

const FOUNDER_COACH_LIMIT   = 50;  // first N coaches (by signup order) get founder tier
const FOUNDER_ATHLETE_LIMIT = 20;
const FREE_ATHLETE_LIMIT    = 5;
const COACH_LIMIT           = 1;   // current schema: 1 coach == 1 org, always

const COUNTERS_DOC = db.collection('meta').doc('counters');

// ---- Polar AccessLink (v3) config ----
// client_id is not sensitive — it's meant to appear in browser-visible
// authorization URLs — so it's a plain constant, not a secret.
const POLAR_CLIENT_ID    = '8719c211-4087-44c4-87be-22a48508266b';
const POLAR_REDIRECT_URI = 'https://adasports.tech/polar/callback';
const POLAR_AUTH_URL     = 'https://flow.polar.com/oauth2/authorization';
const POLAR_TOKEN_URL    = 'https://polarremote.com/v2/oauth2/token';
const POLAR_API_BASE     = 'https://www.polaraccesslink.com';
const POLAR_SCOPE        = 'accesslink.read_all';
// Reject a polarOAuthState doc as stale if the callback shows up later than
// this — the athlete presumably closed the tab or Polar's own auth screen
// timed out. 10 minutes is generous for a "connect my watch" click-through.
const POLAR_STATE_MAX_AGE_MS = 10 * 60 * 1000;

// client_secret and the token-encryption key ARE sensitive — pulled from
// Secret Manager at request time via defineSecret, never hardcoded, never
// logged. Both onCall/onRequest functions below that touch either one must
// list it in their `secrets: [...]` option or the bound value comes back
// undefined at runtime.
const polarClientSecret = defineSecret('POLAR_CLIENT_SECRET');
const polarTokenEncKey  = defineSecret('POLAR_TOKEN_ENC_KEY');

/**
 * AES-256-GCM encrypt/decrypt for the Polar access token at rest.
 * Not because Firestore rules can't be trusted in principle, but because
 * this session's own history (four org-scoping rule bugs found and fixed)
 * is the concrete argument for not relying on rules alone to protect a live
 * third-party credential. Key lives only in Secret Manager, decrypted only
 * inside Cloud Functions — never sent to, or readable by, the client.
 *
 * Output format: "<iv-b64>.<authTag-b64>.<ciphertext-b64>" — a single string
 * so it stores as one Firestore field, no nested object needed.
 */
function encryptPolarToken(plainText, keyB64) {
  const key = Buffer.from(keyB64, 'base64');
  const iv = crypto.randomBytes(12); // 96-bit IV, standard for GCM
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString('base64'), authTag.toString('base64'), encrypted.toString('base64')].join('.');
}

function decryptPolarToken(payload, keyB64) {
  const [ivB64, tagB64, dataB64] = String(payload).split('.');
  const key = Buffer.from(keyB64, 'base64');
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Fires on ANY users/{uid} creation. Branches on role.
 * Combined into one function (rather than two separate triggers on the same
 * path) to keep the role-branching logic in one place.
 *
 * role === 'assistantCoach' is deliberately not handled here — an assistant
 * coach is attached to their head coach's existing orgId (see
 * generateAssistantInviteCode / lookupAssistantCoachByInviteCode below) and
 * must never get an orgs/{orgId} doc, tier, or athleteLimit of their own.
 *
 * Only fires on document CREATION — an athlete linking to a coach after
 * their initial signup is an UPDATE to an existing doc, not a create, and
 * is handled separately by onUserUpdated below.
 */
exports.onUserCreated = onDocumentCreated('users/{uid}', async (event) => {
  const snap = event.data;
  if (!snap) return;
  const data = snap.data();
  if (!data || !data.role) return;

  if (data.role === 'coach') {
    await handleCoachCreated(data);
  } else if (data.role === 'athlete') {
    await handleAthleteCreated(data);
  }
});

async function handleCoachCreated(data) {
  const orgId = data.orgId; // by current schema, orgId === coach uid
  if (!orgId) return;

  const orgRef = db.collection('orgs').doc(orgId);

  await db.runTransaction(async (tx) => {
    const orgSnap = await tx.get(orgRef);
    if (orgSnap.exists) return; // idempotency guard — safe on function retries

    const counterSnap = await tx.get(COUNTERS_DOC);
    const coachSignupCount = (counterSnap.exists && counterSnap.data().coachSignupCount) || 0;

    const isFounder = coachSignupCount < FOUNDER_COACH_LIMIT;

    tx.set(orgRef, {
      tier:          isFounder ? 'founder' : 'free',
      earlyAdopter:  isFounder,
      athleteLimit:  isFounder ? FOUNDER_ATHLETE_LIMIT : FREE_ATHLETE_LIMIT,
      coachLimit:    COACH_LIMIT,
      athleteCount:  0,
      signupOrder:   coachSignupCount + 1, // 1-indexed, useful for support/debugging
      createdAt:     FieldValue.serverTimestamp(),
    });

    tx.set(COUNTERS_DOC, { coachSignupCount: coachSignupCount + 1 }, { merge: true });
  });
}

async function handleAthleteCreated(data) {
  const orgId = data.orgId;
  if (!orgId) return;

  // If this fails (org doc not yet created — see race note below), it's a no-op.
  // athleteCount will be off by one in that rare edge case; acceptable trade-off
  // given the security rule fails closed (blocks signup) rather than open.
  await db.collection('orgs').doc(orgId)
    .update({ athleteCount: FieldValue.increment(1) })
    .catch((e) => {
      console.error(`Failed to increment athleteCount for org ${orgId}:`, e.message);
    });
}

/**
 * Keeps orgs/{orgId}.athleteCount accurate when an EXISTING athlete's orgId
 * changes — linking to a coach for the first time after a self-org signup,
 * switching from one coach to another, or unlinking back to self-org.
 *
 * This is the piece handleAthleteCreated (above) can't cover: that only
 * fires on onDocumentCreated, i.e. brand-new docs at signup time. An athlete
 * who signs up self-org and links to a coach LATER is doing an update to an
 * already-existing doc, which never fires the create trigger — so without
 * this, a coach's athleteCount silently never increments for any athlete
 * who links post-signup rather than joining directly via invite code at
 * signup time (see athleteSignupAllowed's orgId == athleteUid branch).
 *
 * Symmetric: decrements the OLD org (if any) and increments the NEW org (if
 * any), same tolerant fire-and-log-don't-throw pattern as the rest of this
 * file — a self-org orgId has no orgs/{orgId} doc to update in the first
 * place, so that side is just a harmless no-op via the .catch().
 */
exports.onUserUpdated = onDocumentUpdated('users/{uid}', async (event) => {
  const before = event.data && event.data.before && event.data.before.data();
  const after  = event.data && event.data.after  && event.data.after.data();
  if (!before || !after) return;
  if (after.role !== 'athlete') return;

  const oldOrgId = before.orgId;
  const newOrgId = after.orgId;
  if (oldOrgId === newOrgId) return; // no org change — nothing to reconcile

  const ops = [];
  if (oldOrgId) {
    ops.push(
      db.collection('orgs').doc(oldOrgId)
        .update({ athleteCount: FieldValue.increment(-1) })
        .catch((e) => {
          console.error(`Failed to decrement athleteCount for org ${oldOrgId}:`, e.message);
        })
    );
  }
  if (newOrgId) {
    ops.push(
      db.collection('orgs').doc(newOrgId)
        .update({ athleteCount: FieldValue.increment(1) })
        .catch((e) => {
          console.error(`Failed to increment athleteCount for org ${newOrgId}:`, e.message);
        })
    );
  }
  await Promise.all(ops);
});

/**
 * Keep athleteCount accurate when an athlete account is deleted
 * (e.g. via the existing in-app "Delete Account" flow), and clean up the
 * orgs/{orgId} doc entirely when a COACH account is deleted.
 *
 * The client-side delete flow (confirmDeleteAccount() in coach-desktop.html)
 * cannot touch orgs/* itself — writes there are Admin-SDK-only by rule — so
 * this is the only place that org doc ever gets removed.
 *
 * Deliberately NOT decremented here: meta/counters.coachSignupCount. That
 * counter tracks how many coaches have EVER signed up, to keep the founder
 * cutoff (first 50) fair — if it went down on deletion, a later signup could
 * wrongly reclaim a founder slot that was already spent.
 *
 * role === 'assistantCoach' also deliberately falls through both branches
 * below untouched — deleting an assistant coach must not decrement the head
 * coach's athleteCount or delete the shared orgs/{orgId} doc, since the
 * assistant never owned either. See deleteAssistantCoachAccount below for
 * their actual delete path.
 */
exports.onUserDeleted = onDocumentDeleted('users/{uid}', async (event) => {
  const snap = event.data;
  if (!snap) return;
  const data = snap.data();
  if (!data || !data.orgId) return;

  if (data.role === 'athlete') {
    await db.collection('orgs').doc(data.orgId)
      .update({ athleteCount: FieldValue.increment(-1) })
      .catch((e) => {
        console.error(`Failed to decrement athleteCount for org ${data.orgId}:`, e.message);
      });
    return;
  }

  if (data.role === 'coach') {
    await db.collection('orgs').doc(data.orgId).delete()
      .catch((e) => {
        console.error(`Failed to delete orgs/${data.orgId} after coach deletion:`, e.message);
      });
  }
});

/**
 * Checks a batch of candidate invite codes for availability, used by
 * uniqueInviteCode() during coach signup. Runs with Admin SDK privileges so
 * the client never needs direct list access to the `users` collection for
 * this — that broad access is exactly what the removed
 * `allow list: if isSignedIn() && request.query.limit <= 1` rule allowed,
 * and it had no way to scope it to "just checking one field's uniqueness"
 * versus "read any arbitrary user document."
 */
exports.checkInviteCodesAvailable = onCall(
  { region: 'asia-southeast1' },
  async (request) => {
    const raw = (request.data && request.data.codes) || [];
    if (!Array.isArray(raw) || !raw.length) {
      throw new HttpsError('invalid-argument', 'codes must be a non-empty array.');
    }
    const codes = raw
      .map((c) => String(c).trim().toUpperCase())
      .filter(Boolean)
      .slice(0, 10); // Firestore 'in' query limit

    if (!codes.length) {
      throw new HttpsError('invalid-argument', 'codes must contain at least one non-empty value.');
    }

    const snap = await db.collection('users')
      .where('inviteCode', 'in', codes)
      .get();

    const taken = snap.docs.map((d) => d.data().inviteCode);
    return { taken };
  }
);

/**
 * Public invite-code lookup, callable BEFORE the visitor has an account.
 *
 * Runs with Admin SDK privileges (bypasses Firestore rules entirely), which is
 * the whole point: the client-side pre-signup check has no auth session yet,
 * so a direct Firestore query from the browser is correctly blocked by rules
 * (`allow list: if isSignedIn()...`). Routing the lookup through this function
 * instead means it works identically whether the visitor is signed in or not,
 * and it only ever returns the minimal, non-sensitive fields needed to show
 * "linked to coach: X" — never the coach's full user document (email, uid
 * roster, etc.), which a public Firestore rule would have had to expose.
 */
exports.lookupCoachByInviteCode = onCall(
  { region: 'asia-southeast1' },
  async (request) => {
    const raw = (request.data && request.data.code) || '';
    const code = String(raw).trim().toUpperCase();
    if (!code) {
      throw new HttpsError('invalid-argument', 'Invite code is required.');
    }

    const snap = await db.collection('users')
      .where('role', '==', 'coach')
      .where('inviteCode', '==', code)
      .limit(1)
      .get();

    if (snap.empty) {
      return { found: false };
    }

    const doc = snap.docs[0];
    const d = doc.data();
    return {
      found: true,
      uid: doc.id,
      orgId: d.orgId || doc.id,
      name: d.name || '',
      discipline: d.discipline || '',
    };
  }
);

/**
 * Deletes a coach's account and all associated data server-side, replacing
 * the previous client-side sequence in confirmDeleteAccount()
 * (coach-desktop.html), which had no rule permission to write to athlete
 * docs and left accounts half-deleted on any mid-sequence failure.
 *
 * Runs with Admin SDK privileges so it can, in one pass:
 *   - unlink every assigned athlete by resetting them to a proper self-org
 *     (orgId: their own uid, per schema) rather than orgId: '' — the old
 *     client code left unlinked athletes with an invalid empty orgId.
 *   - delete the coach's season + microcycle docs.
 *   - delete the coach's users/{uid} doc — this fires onUserDeleted above,
 *     which removes orgs/{orgId}, so that cleanup is not duplicated here.
 *   - delete the Firebase Auth user.
 *
 * The client still handles password re-authentication before calling this —
 * re-checking a password requires the client Auth SDK and is the accepted
 * UX confirmation step for a destructive action; it's not a security
 * dependency of this function, which independently trusts only
 * request.auth.uid.
 */
exports.deleteCoachAccount = onCall(
  { region: 'asia-southeast1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in.');
    }
    const uid = request.auth.uid;

    const userRef = db.collection('users').doc(uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists) {
      throw new HttpsError('not-found', 'Account not found.');
    }
    const data = userSnap.data();
    if (data.role !== 'coach') {
      throw new HttpsError('permission-denied', 'Only coach accounts can be deleted with this function.');
    }

    const orgId = data.orgId || uid;
    const assignedAthletes = Array.isArray(data.assignedAthletes) ? data.assignedAthletes : [];

    // Collect every write, then commit in chunks of <=500 (Firestore batch
    // limit), so a large roster or multi-year season history can't overflow
    // a single batch.
    const ops = [];

    assignedAthletes.forEach((athUid) => {
      // set+merge rather than update: tolerates a stale assignedAthletes
      // entry pointing at an athlete doc that no longer exists, instead of
      // aborting the whole batch on a NOT_FOUND.
      ops.push({
        ref: db.collection('users').doc(athUid),
        data: { orgId: athUid, coachId: FieldValue.delete() },
        merge: true,
      });
    });

    const microSnap = await db.collection('seasons').doc(orgId).collection('microcycles').get();
    microSnap.docs.forEach((d) => ops.push({ ref: d.ref, delete: true }));

    ops.push({ ref: db.collection('seasons').doc(orgId), delete: true });

    // Delete every template under seasonTemplates/{orgId}/templates, including
    // each template's own microcycles subcollection. A coach may have
    // multiple templates (e.g. "U15", "Senior Squad"), each with up to a
    // full season's worth of weekly plans — folded into the same ops[] +
    // 500-chunk commit loop below rather than a separate batch.
    //
    // Deliberately NOT touching athleteSeasonOverrides/{athleteUid} for this
    // coach's former athletes — an athlete keeps their personalized season
    // after leaving, even though forkedFromTemplateId will point at a
    // now-deleted template. Intentional, not an oversight.
    const templatesSnap = await db.collection('seasonTemplates').doc(orgId).collection('templates').get();
    for (const templateDoc of templatesSnap.docs) {
      const templateMicroSnap = await templateDoc.ref.collection('microcycles').get();
      templateMicroSnap.docs.forEach((d) => ops.push({ ref: d.ref, delete: true }));
      ops.push({ ref: templateDoc.ref, delete: true });
    }

    ops.push({ ref: userRef, delete: true });

    for (let i = 0; i < ops.length; i += 500) {
      const batch = db.batch();
      ops.slice(i, i + 500).forEach((op) => {
        if (op.delete) batch.delete(op.ref);
        else batch.set(op.ref, op.data, { merge: true });
      });
      await batch.commit();
    }

    // Auth deletion happens last and can't be rolled back — all Firestore
    // state above is already fully committed by this point.
    await auth.deleteUser(uid).catch((e) => {
      console.error(`Failed to delete Auth user ${uid} after Firestore cleanup:`, e.message);
      throw new HttpsError('internal', 'Account data was removed, but the login credential could not be deleted. Contact support.');
    });

    return { success: true };
  }
);

const ASSISTANT_CODE_LENGTH = 8;   // = ADA_INVITE.LENGTH in assets/invite-code.js (athlete codes are generated client-side at signup); older 6-character codes keep working
// Excludes O/0 and I/1 — visually ambiguous when a coach reads the code aloud
// or an assistant retypes it from a photo of a whiteboard.
const ASSISTANT_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomAssistantCode(length) {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ASSISTANT_CODE_CHARS[Math.floor(Math.random() * ASSISTANT_CODE_CHARS.length)];
  }
  return out;
}

/**
 * Generates (or returns the existing) invite code a head coach can share
 * with an assistant coach. Stored on the head coach's own users/{uid} doc
 * as `assistantInviteCode` — a field deliberately separate from the
 * athlete-facing `inviteCode`, so the two code spaces can never collide
 * with each other's signup flow even if a code string happened to match.
 *
 * Idempotent by default: calling this again just returns the code already
 * on file, so re-opening the "Invite Assistant Coach" UI doesn't silently
 * invalidate a code the coach already texted someone. Pass
 * { regenerate: true } to force a fresh one (e.g. the old code leaked).
 *
 * Only a signed-in coach (role === 'coach') may call this — assistant
 * coaches cannot invite further assistants, and athletes cannot invite
 * anyone.
 */
exports.generateAssistantInviteCode = onCall(
  { region: 'asia-southeast1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const uid = request.auth.uid;
    const callerRef = db.collection('users').doc(uid);
    const callerSnap = await callerRef.get();
    if (!callerSnap.exists || callerSnap.data().role !== 'coach') {
      throw new HttpsError('permission-denied', 'Only head coaches can invite assistant coaches.');
    }

    const existing = callerSnap.data().assistantInviteCode;
    const forceNew = !!(request.data && request.data.regenerate);
    if (existing && !forceNew) {
      return { code: existing };
    }

    // Retry on collision against both code fields — the ~1.3 billion possible
    // codes make collisions rare, but check anyway rather than trust probability.
    let code;
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = randomAssistantCode(ASSISTANT_CODE_LENGTH);
      const [byInvite, byAssistant] = await Promise.all([
        db.collection('users').where('inviteCode', '==', candidate).limit(1).get(),
        db.collection('users').where('assistantInviteCode', '==', candidate).limit(1).get(),
      ]);
      if (byInvite.empty && byAssistant.empty) { code = candidate; break; }
    }
    if (!code) {
      throw new HttpsError('internal', 'Could not generate a unique code — please try again.');
    }

    await callerRef.set(
      { assistantInviteCode: code, assistantInviteCodeCreatedAt: FieldValue.serverTimestamp() },
      { merge: true }
    );

    return { code };
  }
);

/**
 * Public lookup for an assistant-coach invite code, callable BEFORE the
 * visitor has an account — mirrors lookupCoachByInviteCode's shape and
 * privacy rationale (Admin SDK bypass, minimal fields returned), but reads
 * the assistantInviteCode field instead. signup.html's assistant-coach path
 * calls this to resolve which head coach (and orgId) the new assistant
 * account should attach to.
 */
exports.lookupAssistantCoachByInviteCode = onCall(
  { region: 'asia-southeast1' },
  async (request) => {
    const raw = (request.data && request.data.code) || '';
    const code = String(raw).trim().toUpperCase();
    if (!code) {
      throw new HttpsError('invalid-argument', 'Invite code is required.');
    }

    const snap = await db.collection('users')
      .where('role', '==', 'coach')
      .where('assistantInviteCode', '==', code)
      .limit(1)
      .get();

    if (snap.empty) {
      return { found: false };
    }

    const doc = snap.docs[0];
    const d = doc.data();
    return {
      found: true,
      uid: doc.id,
      orgId: d.orgId || doc.id,
      name: d.name || '',
      discipline: d.discipline || '',
    };
  }
);

/**
 * Assistant coaches deleting their own account only ever need to remove
 * their own users/{uid} doc and Auth user — they never owned the head
 * coach's athletes, season, or microcycles, only had scoped rule-based
 * access to them, so there is nothing else to clean up or re-org.
 *
 * Intentionally not shared code with deleteCoachAccount above: that
 * function's athlete re-org and season/microcycle deletion steps would be
 * actively wrong to run for an assistant, since an assistant never owns
 * that data.
 */
exports.deleteAssistantCoachAccount = onCall(
  { region: 'asia-southeast1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const uid = request.auth.uid;
    const snap = await db.collection('users').doc(uid).get();
    if (!snap.exists || snap.data().role !== 'assistantCoach') {
      throw new HttpsError('permission-denied', 'This function is only for assistant coach accounts.');
    }

    await db.collection('users').doc(uid).delete();

    await auth.deleteUser(uid).catch((e) => {
      console.error(`Failed to delete Auth user ${uid}:`, e.message);
      throw new HttpsError('internal', 'Account data was removed, but the login credential could not be deleted. Contact support.');
    });

    return { success: true };
  }
);

/**
 * Lets a head coach remove one of THEIR OWN assistant coaches. There is no
 * softer "unlink but keep the account" option here, unlike athletes — an
 * assistant coach account has no data of its own (no athletes, no season)
 * to fall back to as a self-org, so a detached assistant account would just
 * be a dead end. Removal is equivalent to that assistant calling
 * deleteAssistantCoachAccount on themselves, just initiated by their head
 * coach instead — full account + Auth deletion, plus (unlike the assistant's
 * own self-delete path) cleaning up the stale entry this would otherwise
 * leave behind in the head coach's own `assistants` array.
 */
exports.removeAssistantCoach = onCall(
  { region: 'asia-southeast1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const callerUid = request.auth.uid;
    const callerSnap = await db.collection('users').doc(callerUid).get();
    if (!callerSnap.exists || callerSnap.data().role !== 'coach') {
      throw new HttpsError('permission-denied', 'Only head coaches can remove an assistant coach.');
    }

    const assistantUid = (request.data && request.data.assistantUid) || '';
    if (!assistantUid) {
      throw new HttpsError('invalid-argument', 'assistantUid is required.');
    }

    const assistantRef = db.collection('users').doc(assistantUid);
    const assistantSnap = await assistantRef.get();
    if (!assistantSnap.exists || assistantSnap.data().role !== 'assistantCoach') {
      throw new HttpsError('not-found', 'Assistant coach account not found.');
    }
    // Must be MY assistant — a coach cannot remove another coach's staff.
    if (assistantSnap.data().coachId !== callerUid) {
      throw new HttpsError('permission-denied', 'This assistant coach is not linked to your account.');
    }

    await assistantRef.delete();

    await db.collection('users').doc(callerUid).update({
      assistants: FieldValue.arrayRemove(assistantUid)
    }).catch((e) => {
      // Non-fatal — the assistant's account and access are already fully
      // gone by this point; a stale uid left in the array is a cosmetic
      // display issue only, same class as the athleteCount race noted above.
      console.error(`Failed to clean up assistants array for coach ${callerUid}:`, e.message);
    });

    await auth.deleteUser(assistantUid).catch((e) => {
      console.error(`Failed to delete Auth user ${assistantUid}:`, e.message);
      throw new HttpsError('internal', 'Assistant data was removed, but the login credential could not be deleted. Contact support.');
    });

    return { success: true };
  }
);

/**
 * Cheap open-redirect guard for the `returnPath` an athlete's client passes
 * into startPolarConnection — that value round-trips through polarOAuthState
 * and ends up as the Location header polarOAuthCallback redirects the
 * browser to, so it must be pinned to our own domain and file pattern
 * rather than trusted as-is, even though only an authenticated athlete can
 * set it in the first place.
 */
function isAllowedReturnPath(path) {
  return typeof path === 'string' &&
    path.startsWith('https://adasports.tech/') &&
    path.endsWith('athlete.html');
}

/**
 * Step 1 of the Polar connect flow: called from the athlete's own client
 * (squash athlete.html for this pilot) when they tap "Connect Polar". Only
 * responsibility here is to mint a single-use `state` value tied to this
 * athlete + org, and hand back the URL to send their browser to.
 *
 * Does NOT touch Polar's API at all — no secret needed here, deliberately,
 * so this function has the smallest possible attack surface of the three
 * pieces of the flow.
 */
exports.startPolarConnection = onCall(
  { region: 'asia-southeast1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const uid = request.auth.uid;
    const userSnap = await db.collection('users').doc(uid).get();
    if (!userSnap.exists || userSnap.data().role !== 'athlete') {
      throw new HttpsError('permission-denied', 'Only athlete accounts can connect a Polar device.');
    }
    const orgId = userSnap.data().orgId || uid;

    const requestedReturnPath = request.data && request.data.returnPath;
    const returnPath = isAllowedReturnPath(requestedReturnPath)
      ? requestedReturnPath
      : 'https://adasports.tech/squash/athlete.html'; // pilot default

    const state = crypto.randomBytes(24).toString('base64url');
    await db.collection('polarOAuthState').doc(state).set({
      athleteUid: uid,
      orgId,
      returnPath,
      createdAt: FieldValue.serverTimestamp(),
    });

    const authUrl = `${POLAR_AUTH_URL}?response_type=code`
      + `&client_id=${encodeURIComponent(POLAR_CLIENT_ID)}`
      + `&redirect_uri=${encodeURIComponent(POLAR_REDIRECT_URI)}`
      + `&scope=${encodeURIComponent(POLAR_SCOPE)}`
      + `&state=${encodeURIComponent(state)}`;

    return { authUrl };
  }
);

/**
 * Step 2 of the Polar connect flow: Polar redirects the athlete's browser
 * here directly (GET, not a callable) after they approve or deny access —
 * this is why it's onRequest, the only HTTP-triggered function in this
 * file, rather than onCall like everything else.
 *
 * Every exit path ends in a redirect back to `returnPath` with a `?polar=`
 * result flag, never a raw JSON/error response — the athlete only ever
 * sees their own app's UI, whatever it chooses to show for each flag value.
 * That client-side handling doesn't exist yet as of this Stage 1 delivery —
 * it's a Stage 4 client UI item — so until then a failed or successful
 * connection redirects correctly but the athlete.html page won't visibly
 * react to the flag yet.
 */
exports.polarOAuthCallback = onRequest(
  { region: 'asia-southeast1', secrets: [polarClientSecret, polarTokenEncKey] },
  async (req, res) => {
    const FALLBACK_RETURN = 'https://adasports.tech/squash/athlete.html';
    const finish = (returnPath, result, reason) => {
      const target = isAllowedReturnPath(returnPath) ? returnPath : FALLBACK_RETURN;
      const suffix = reason ? `&reason=${encodeURIComponent(reason)}` : '';
      res.redirect(302, `${target}?polar=${result}${suffix}`);
    };

    const { code, state, error } = req.query;

    if (error) {
      // Athlete denied access, or Polar itself errored — no state lookup
      // possible/needed since we don't know which athlete this was without
      // a valid state param.
      return finish(FALLBACK_RETURN, 'error', String(error));
    }
    if (!code || !state) {
      return finish(FALLBACK_RETURN, 'error', 'missing_code_or_state');
    }

    const stateRef = db.collection('polarOAuthState').doc(String(state));
    const stateSnap = await stateRef.get();
    if (!stateSnap.exists) {
      return finish(FALLBACK_RETURN, 'error', 'invalid_state');
    }
    const stateData = stateSnap.data();
    const returnPath = stateData.returnPath || FALLBACK_RETURN;

    // Single-use: delete immediately after reading, before any network call,
    // so a retried/duplicated callback request can't replay the same state.
    await stateRef.delete();

    const createdAtMs = stateData.createdAt && stateData.createdAt.toMillis
      ? stateData.createdAt.toMillis() : 0;
    if (!createdAtMs || Date.now() - createdAtMs > POLAR_STATE_MAX_AGE_MS) {
      return finish(returnPath, 'error', 'state_expired');
    }

    const { athleteUid, orgId } = stateData;

    // --- Exchange authorization code for an access token ---
    let accessToken, polarUserId;
    try {
      const basicAuth = Buffer.from(`${POLAR_CLIENT_ID}:${polarClientSecret.value()}`).toString('base64');
      const tokenResp = await fetch(POLAR_TOKEN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Accept': 'application/json',
          'Authorization': `Basic ${basicAuth}`,
        },
        // redirect_uri included per OAuth2 RFC 6749 §4.1.3 — required to
        // match the authorization request's redirect_uri when one was
        // supplied there (it was, in startPolarConnection above). Omitting
        // it caused a 401 unauthorized_client from Polar's token endpoint.
        body: new URLSearchParams({ grant_type: 'authorization_code', code: String(code), redirect_uri: POLAR_REDIRECT_URI }),
      });
      if (!tokenResp.ok) {
        const bodyText = await tokenResp.text().catch(() => '');
        console.error(`Polar token exchange failed (${tokenResp.status}) for athlete ${athleteUid}:`, bodyText);
        return finish(returnPath, 'error', 'token_exchange_failed');
      }
      const tokenJson = await tokenResp.json();
      accessToken = tokenJson.access_token;
      polarUserId = tokenJson.x_user_id;
      if (!accessToken || polarUserId === undefined || polarUserId === null) {
        console.error(`Polar token response missing fields for athlete ${athleteUid}:`, tokenJson);
        return finish(returnPath, 'error', 'token_exchange_failed');
      }
    } catch (e) {
      console.error(`Polar token exchange threw for athlete ${athleteUid}:`, e.message);
      return finish(returnPath, 'error', 'token_exchange_failed');
    }

    // --- Register the user against this client (required before any data
    // calls; 409 means already registered from a prior connect — ignorable) ---
    try {
      const regResp = await fetch(`${POLAR_API_BASE}/v3/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ 'member-id': athleteUid }),
      });
      if (!regResp.ok && regResp.status !== 409) {
        const bodyText = await regResp.text().catch(() => '');
        console.error(`Polar user registration failed (${regResp.status}) for athlete ${athleteUid}:`, bodyText);
        return finish(returnPath, 'error', 'registration_failed');
      }
    } catch (e) {
      console.error(`Polar user registration threw for athlete ${athleteUid}:`, e.message);
      return finish(returnPath, 'error', 'registration_failed');
    }

    // --- Encrypt + store the connection ---
    try {
      const encryptedToken = encryptPolarToken(accessToken, polarTokenEncKey.value());
      const connRef = db.collection('polarConnections').doc(athleteUid);
      const existing = await connRef.get();

      const payload = {
        athleteUid,
        orgId,
        polarUserId: String(polarUserId),
        accessToken: encryptedToken,
        status: 'active',
        lastError: null,
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (!existing.exists) {
        payload.connectedAt = FieldValue.serverTimestamp();
      }
      await connRef.set(payload, { merge: true });
    } catch (e) {
      console.error(`Failed to store polarConnections for athlete ${athleteUid}:`, e.message);
      return finish(returnPath, 'error', 'storage_failed');
    }

    return finish(returnPath, 'connected');
  }
);

// ═══════════════════════════════════════════════════════════════
// POLAR STAGE 2 — polling, Banister TRIMP, match-and-confirm
// ═══════════════════════════════════════════════════════════════

const { onSchedule } = require('firebase-functions/v2/scheduler');

const POLAR_TRANSACTIONS_PATH = (userId) => `/v3/users/${userId}/exercise-transactions`;
const BANISTER_B = { male: 1.92, female: 1.67 };

/**
 * ISO 8601 duration ("PT58M23S") → seconds. Polar's exercise summary
 * reports duration this way, not as a plain number.
 */
function parseIsoDuration(iso) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(iso || '');
  if (!m) return 0;
  const h = parseInt(m[1] || 0, 10), mnt = parseInt(m[2] || 0, 10), s = parseFloat(m[3] || 0);
  return h * 3600 + mnt * 60 + s;
}

/**
 * Parses a Polar sample-data response into {offsetSec, hr}[].
 *
 * NOT FULLY VERIFIED AGAINST A REAL RESPONSE — built against the
 * "recording-rate" + comma-separated "data" string pattern that's
 * consistently referenced across third-party Polar integrations, since
 * Polar's own reference docs for this specific endpoint don't show an
 * example body. On the first real poll, the raw response is logged before
 * parsing (see fetchExerciseHrSamples) specifically so this can be
 * corrected quickly if the real shape differs, rather than silently
 * producing wrong TRIMP numbers.
 */
function parseHrSampleResponse(body) {
  if (!body) return [];
  const rate = body['recording-rate'] || body.recordingRate || 1;
  const raw = body.data;
  if (typeof raw !== 'string' || !raw.length) return [];
  return raw.split(',').map((v, i) => {
    const hr = parseInt(v, 10);
    return isNaN(hr) ? null : { offsetSec: i * rate, hr };
  }).filter(Boolean);
}

/**
 * Banister TRIMP, computed in ~60-second segments rather than one
 * whole-exercise average — see the Stage 2 design discussion: squash's
 * rally/rest structure means a single average HR badly understates true
 * load. Each segment's partial TRIMP uses that segment's own average HR
 * and its own actual duration (the final segment is whatever's left of
 * exerciseDurationSec, not assumed to be a full 60s).
 *
 * Returns { trimp, zoneSummary } — zoneSummary is independent of the TRIMP
 * formula itself (5 %HRmax bands, seconds in each), purely for the
 * optional zone-breakdown display.
 */
function computeBanisterTrimp(samples, exerciseDurationSec, hrMax, hrRest, gender) {
  const emptyZones = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };
  if (!samples || !samples.length || !hrMax || !hrRest || hrMax <= hrRest) {
    return { trimp: 0, zoneSummary: emptyZones };
  }
  const b = gender === 'female' ? BANISTER_B.female : BANISTER_B.male;
  const hrr = hrMax - hrRest;

  const windows = [];
  let curStart = 0, curSamples = [];
  for (const s of samples) {
    if (s.offsetSec >= curStart + 60 && curSamples.length) {
      windows.push({ start: curStart, samples: curSamples });
      curStart = 60 * Math.floor(s.offsetSec / 60);
      curSamples = [];
    }
    curSamples.push(s);
  }
  if (curSamples.length) windows.push({ start: curStart, samples: curSamples });

  let totalTrimp = 0;
  const zoneSummary = { ...emptyZones };

  windows.forEach((w, i) => {
    const nextStart = (i + 1 < windows.length) ? windows[i + 1].start : exerciseDurationSec;
    const durationMin = Math.max(0, nextStart - w.start) / 60;
    if (durationMin <= 0) return;
    const avgHr = w.samples.reduce((s, x) => s + x.hr, 0) / w.samples.length;
    const hrRatio = Math.min(1, Math.max(0, (avgHr - hrRest) / hrr));
    totalTrimp += durationMin * hrRatio * 0.64 * Math.exp(b * hrRatio);

    const pctMax = avgHr / hrMax;
    const durationSec = durationMin * 60;
    const zoneKey = pctMax < 0.6 ? 'z1' : pctMax < 0.7 ? 'z2' : pctMax < 0.8 ? 'z3' : pctMax < 0.9 ? 'z4' : 'z5';
    zoneSummary[zoneKey] += durationSec;
  });

  return {
    trimp: Math.round(totalTrimp * 10) / 10,
    zoneSummary: Object.fromEntries(Object.entries(zoneSummary).map(([k, v]) => [k, Math.round(v)])),
  };
}

/** Thin GET wrapper for authenticated Polar v3 API calls. */
async function polarGet(path, accessToken) {
  return fetch(`${POLAR_API_BASE}${path}`, {
    headers: { 'Authorization': `Bearer ${accessToken}`, 'Accept': 'application/json' },
  });
}

/**
 * Fetches raw HR samples for one exercise: list available sample types,
 * find the heart-rate one, fetch it. Logs the raw response on first use
 * per exercise (not just on parse failure) — see parseHrSampleResponse's
 * note on why this endpoint's exact shape isn't fully confirmed yet.
 */
async function fetchExerciseHrSamples(userId, transactionId, exerciseId, accessToken) {
  const availResp = await polarGet(
    `${POLAR_TRANSACTIONS_PATH(userId)}/${transactionId}/exercises/${exerciseId}/samples`, accessToken);
  if (!availResp.ok) {
    console.warn(`No samples available for exercise ${exerciseId} (${availResp.status})`);
    return [];
  }
  const availBody = await availResp.json().catch(() => null);
  const sampleList = (availBody && (availBody['samples'] || availBody['available-samples'])) || [];
  const hrEntry = sampleList.find((s) =>
    (s['sample-type'] || s.sampleType || '').toUpperCase().includes('HEARTRATE'));
  if (!hrEntry) {
    console.warn(`No HEARTRATE sample type for exercise ${exerciseId}. Available types:`, JSON.stringify(sampleList));
    return [];
  }
  const typeId = hrEntry['sample-type'] || hrEntry.sampleType || hrEntry.id;
  const dataResp = await polarGet(
    `${POLAR_TRANSACTIONS_PATH(userId)}/${transactionId}/exercises/${exerciseId}/samples/${encodeURIComponent(typeId)}`,
    accessToken);
  if (!dataResp.ok) {
    console.warn(`Failed to fetch HR samples for exercise ${exerciseId} (${dataResp.status})`);
    return [];
  }
  const dataBody = await dataResp.json().catch(() => null);
  // Logged unconditionally on first fetch — cheap, and the fastest way to
  // confirm/correct parseHrSampleResponse's assumed shape against reality.
  console.log(`Raw HR sample response for exercise ${exerciseId}:`, JSON.stringify(dataBody).slice(0, 500));
  return parseHrSampleResponse(dataBody);
}

/**
 * Calendar-date + time-proximity match against that day's existing
 * checkins sessions[] entries (see Stage 2 schema discussion — matching is
 * necessarily day-granular for entries without a startTime, sub-day for
 * ones that have it). Returns { matchedDate, matchedSessionEntryId,
 * matchConfidence }.
 */
function matchExerciseToSession(exerciseStart, existingDaySessions) {
  const matchedDate = toISODateUTC(exerciseStart);
  if (!existingDaySessions || !existingDaySessions.length) {
    return { matchedDate, matchedSessionEntryId: null, matchConfidence: 'low' };
  }
  let best = null, bestDeltaMs = Infinity;
  for (const entry of existingDaySessions) {
    if (!entry.startTime) continue;
    const delta = Math.abs(new Date(entry.startTime).getTime() - exerciseStart.getTime());
    if (delta < bestDeltaMs) { bestDeltaMs = delta; best = entry; }
  }
  if (best && bestDeltaMs <= 90 * 60 * 1000) {
    return { matchedDate, matchedSessionEntryId: best.id, matchConfidence: 'high' };
  }
  return { matchedDate, matchedSessionEntryId: null, matchConfidence: 'medium' };
}

/** ISO date (YYYY-MM-DD) from a Date, using UTC components — see Stage 1's
 * date-handling learning: Polar's start-time has no timezone info, so this
 * is treated as-is rather than converted, which is a known simplification
 * worth revisiting if athletes ever train across very different timezones
 * than where Cloud Functions run (UTC). */
function toISODateUTC(d) {
  return d.toISOString().slice(0, 10);
}

/**
 * Runs every 30 minutes. For each active Polar connection: opens an
 * exercise transaction, processes any new exercises (skips exercises
 * already recorded via polarExerciseId, in case a transaction gets
 * reprocessed), computes TRIMP + zones, matches against that day's
 * checkins, writes a polarPendingMatches doc, then commits — per Polar's
 * transaction model, nothing already fetched will reappear on a future
 * poll once committed.
 */
exports.pollPolarExercises = onSchedule(
  { schedule: 'every 30 minutes', region: 'asia-southeast1', secrets: [polarTokenEncKey], timeoutSeconds: 300 },
  async () => {
    const connsSnap = await db.collection('polarConnections').where('status', '==', 'active').get();
    for (const connDoc of connsSnap.docs) {
      const conn = connDoc.data();
      const athleteUid = conn.athleteUid;
      let accessToken;
      try {
        accessToken = decryptPolarToken(conn.accessToken, polarTokenEncKey.value());
      } catch (e) {
        console.error(`Failed to decrypt token for athlete ${athleteUid}:`, e.message);
        continue;
      }

      const userSnap = await db.collection('users').doc(athleteUid).get();
      const userData = userSnap.exists ? userSnap.data() : {};
      const { hrMax, hrRest, gender } = userData;
      if (!hrMax || !hrRest || !gender) {
        console.warn(`Skipping athlete ${athleteUid}: missing hrMax/hrRest/gender.`);
        continue;
      }

      try {
        const createResp = await fetch(`${POLAR_API_BASE}${POLAR_TRANSACTIONS_PATH(conn.polarUserId)}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${accessToken}`, 'Accept': 'application/json' },
        });
        if (createResp.status === 204) continue; // no new data for this athlete
        if (!createResp.ok) {
          console.error(`Failed to create transaction for athlete ${athleteUid} (${createResp.status})`);
          continue;
        }
        const createBody = await createResp.json();
        const transactionId = createBody['transaction-id'] || createBody.transactionId;
        if (!transactionId) { console.error(`No transaction-id in response for athlete ${athleteUid}`); continue; }

        const listResp = await polarGet(
          `${POLAR_TRANSACTIONS_PATH(conn.polarUserId)}/${transactionId}`, accessToken);
        const listBody = listResp.ok ? await listResp.json().catch(() => null) : null;
        const exerciseUrls = (listBody && listBody.exercises) || [];

        for (const exerciseUrl of exerciseUrls) {
          const exerciseId = String(exerciseUrl).split('/').pop();

          const alreadyProcessed = await db.collection('polarPendingMatches')
            .where('athleteUid', '==', athleteUid)
            .where('polarExerciseId', '==', exerciseId)
            .limit(1).get();
          if (!alreadyProcessed.empty) continue;

          const summaryResp = await polarGet(
            `${POLAR_TRANSACTIONS_PATH(conn.polarUserId)}/${transactionId}/exercises/${exerciseId}`, accessToken);
          if (!summaryResp.ok) { console.warn(`Failed exercise summary ${exerciseId} (${summaryResp.status})`); continue; }
          const summary = await summaryResp.json();

          const exerciseStart = new Date(summary['start-time'] || summary.startTime);
          const exerciseDurationSec = parseIsoDuration(summary.duration);
          const avgHr = (summary['heart-rate'] && summary['heart-rate'].average) || null;
          const maxHr = (summary['heart-rate'] && summary['heart-rate'].maximum) || null;

          const hrSamples = await fetchExerciseHrSamples(conn.polarUserId, transactionId, exerciseId, accessToken);
          const { trimp, zoneSummary } = computeBanisterTrimp(hrSamples, exerciseDurationSec, hrMax, hrRest, gender);

          const dayDoc = await db.collection('checkins').doc(athleteUid)
            .collection('sessions').doc(toISODateUTC(exerciseStart)).get();
          const existingSessions = dayDoc.exists ? (dayDoc.data().sessions || []) : [];
          const { matchedDate, matchedSessionEntryId, matchConfidence } =
            matchExerciseToSession(exerciseStart, existingSessions);

          await db.collection('polarPendingMatches').add({
            athleteUid, orgId: conn.orgId,
            polarExerciseId: exerciseId,
            exerciseStartTime: exerciseStart,
            exerciseDurationSec, avgHr, maxHr,
            trimpLoad: trimp, zoneSummary,
            matchedDate, matchedSessionEntryId, matchConfidence,
            status: 'pending',
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        await fetch(`${POLAR_API_BASE}${POLAR_TRANSACTIONS_PATH(conn.polarUserId)}/${transactionId}`, {
          method: 'PUT',
          headers: { 'Authorization': `Bearer ${accessToken}` },
        }).catch((e) => console.error(`Failed to commit transaction for athlete ${athleteUid}:`, e.message));

      } catch (e) {
        console.error(`Polling failed for athlete ${athleteUid}:`, e.message);
      }
    }
  }
);

/**
 * Athlete confirms a pending match: merges the TRIMP load into the matched
 * day's checkins doc — either enriching an existing sessions[] entry
 * (matchedSessionEntryId set) or appending a new one — then recomputes
 * that day's top-level tl the same way submitPlanLog does client-side, so
 * getTotalTL (and everything built on it: ACWR, monotony, strain) picks it
 * up with zero changes on the reading side.
 */
exports.confirmPolarMatch = onCall(
  { region: 'asia-southeast1' },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in required.');
    const matchId = request.data && request.data.matchId;
    if (!matchId) throw new HttpsError('invalid-argument', 'matchId is required.');

    const matchRef = db.collection('polarPendingMatches').doc(matchId);
    const matchSnap = await matchRef.get();
    if (!matchSnap.exists) throw new HttpsError('not-found', 'Match not found.');
    const match = matchSnap.data();
    if (match.athleteUid !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'Not your match to confirm.');
    }
    if (match.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'This match was already confirmed or rejected.');
    }

    const dayRef = db.collection('checkins').doc(match.athleteUid).collection('sessions').doc(match.matchedDate);
    const daySnap = await dayRef.get();
    const existing = daySnap.exists ? (daySnap.data().sessions || []) : [];

    let updatedSessions;
    if (match.matchedSessionEntryId) {
      updatedSessions = existing.map((s) => s.id === match.matchedSessionEntryId
        ? { ...s, tl: match.trimpLoad, startTime: match.exerciseStartTime, source: 'polar', zoneSummary: match.zoneSummary }
        : s);
    } else {
      updatedSessions = existing.concat([{
        id: 'polar_' + match.polarExerciseId,
        type: 'training',
        name: 'Polar Synced Session',
        duration: Math.round((match.exerciseDurationSec || 0) / 60),
        tl: match.trimpLoad,
        startTime: match.exerciseStartTime,
        source: 'polar',
        zoneSummary: match.zoneSummary,
        note: '',
      }]);
    }
    const combinedTL = updatedSessions.reduce((s, x) => s + (x.tl || 0), 0);

    await dayRef.set({ date: match.matchedDate, sessions: updatedSessions, tl: combinedTL }, { merge: true });
    await matchRef.update({ status: 'confirmed', updatedAt: FieldValue.serverTimestamp() });

    return { success: true };
  }
);

exports.rejectPolarMatch = onCall(
  { region: 'asia-southeast1' },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in required.');
    const matchId = request.data && request.data.matchId;
    if (!matchId) throw new HttpsError('invalid-argument', 'matchId is required.');

    const matchRef = db.collection('polarPendingMatches').doc(matchId);
    const matchSnap = await matchRef.get();
    if (!matchSnap.exists) throw new HttpsError('not-found', 'Match not found.');
    if (matchSnap.data().athleteUid !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'Not your match to reject.');
    }
    if (matchSnap.data().status !== 'pending') {
      throw new HttpsError('failed-precondition', 'This match was already confirmed or rejected.');
    }

    await matchRef.update({ status: 'rejected', updatedAt: FieldValue.serverTimestamp() });
    return { success: true };
  }
);
