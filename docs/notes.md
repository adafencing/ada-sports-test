# Notes (archive)

Moved out of CLAUDE.md on 25 December 2026: history, finished-task notes and per-feature detail. CLAUDE.md keeps the rules, architecture and current facts. This is the full previous CLAUDE.md, unedited; treat anything here as a hint to re-verify against the live files, not as current truth.

---

# ADA Sports — Working Rules for Claude Code

Before touching any file in this repo, read this in full. This is a **live,
in-production application** with real coaches and athletes using it right
now. That is the single most important fact about this repo, and it changes
the rules relative to a greenfield project.

If anything here conflicts with a request, this file wins — stop and ask
rather than proceed.

---

## Why this repo is different from a greenfield project

- Real user accounts, real Firestore data, real Firebase project
  (`ada-sports-main`) already in active use.
- A dedicated test project exists: Firebase project ID `ada-handball`
  (display name "ADA Sports TEST" in Firebase Console — the project ID is
  historical/unrelated to the handball sport vertical in this repo, don't
  let the name cause confusion). Local testing points the app at this
  project by swapping which `assets/firebase-config*.js` file is loaded;
  production uses `ada-sports-main`. **Before any write-capable action —
  running a script, deploying a function, publishing rules — confirm which
  project is actually being targeted. Never assume production; never
  assume test. Ask if it isn't explicitly stated.**
- **Local `firebase-config.test.js`/`firebase-config.js` swap — swap as a
  group, never file-by-file.** Every HTML entry point that loads a
  firebase-config file (`login.html`, and each touched vertical's
  `coach-desktop.html`/`coach-mobile.html`/`athlete.html`) does its own
  independent `firebase.auth()`/`firebase.firestore()` init — a signed-in
  session on one project means nothing on another. During an active local
  testing phase, `login.html` and every page a coach could land on from it
  must all point at the same config file at the same time. This was
  learned the hard way, twice, in one session: `login.html` was swapped to
  `ada-handball` while a page it redirects to was still (or was reverted
  back to) `ada-sports-main` — the result was a genuinely valid Auth
  session on `login.html` that appeared as `user: null` the instant the
  redirected-to page's own `auth-gate.js` instance checked it (different
  project = different session store entirely, not a caching or timing
  bug), producing a rapid, credential-free redirect loop between the two
  pages that looked like an app bug and took real diagnostic effort to
  trace back to a config mismatch. Confirm the actual resolved `projectId`
  via `curl` through the running local server (never assume from a prior
  edit — swaps have silently reverted mid-session before) before any
  login-flow testing, and revert every swapped file back to
  `firebase-config.js` together, only once testing across every touched
  vertical is actually complete — not one vertical at a time as each
  individually finishes.
- A mistake here doesn't fail a test — it can break something a coach or
  athlete is relying on today.

## Structural facts about this codebase

- Plain HTML/JS, Firebase **v10 compat SDK** style (`db.collection('x').doc('y')`,
  `firebase.initializeApp(...)`), not the v9+ modular SDK. Don't introduce
  modular-SDK syntax into a file that uses compat style.
- **Six sport verticals** (`fencing/`, `handball/`, `individual-general/`,
  `squash/`, `table-tennis/`, `team-sport/`), each with its own fully
  independent `athlete.html` / `coach-desktop.html` / `coach-mobile.html`.
  There is no shared module system — logic is deliberately duplicated per
  vertical, and one vertical's code should never be assumed to match
  another's without checking the actual file. **`table-tennis` is
  dormant**: confirmed via `signup.html`'s sport-selection dropdown, which
  lists exactly `individual-general`/`fencing`/`squash`/`team-sport`/
  `handball` and nothing else — a new user cannot select Table-Tennis at
  all. No evidence anywhere in this file or the repo of a real
  Table-Tennis org. Mechanical fixes (the kind that are a straight port of
  something already proven on another vertical) have still been applied
  there on the theory that it costs little and saves a future surprise if
  it's ever activated — but feature work and UI-visible fixes generally
  have not kept pace with the other five, and nothing here should be read
  as confirming real usage. **UPDATE 2 November 2026: that "have not kept
  pace" statement is now historical.** The three Table-Tennis pages were
  rebuilt from Individual-General's — see "Table-Tennis Rebuild
  (2 November 2026)" below for what that means, what is still needed to go
  live, and why it is still dormant.
- **Fencing's `athlete.html` resolves `lookupCoachByInviteCode` inline, at
  the point of use, instead of through a separate wrapper function.**
  Squash, Handball, Individual-General, and Team-Sport all share a
  `clbLookupCoachFn(payload)` helper that lazily resolves
  `firebase.app().functions(...)` at call time (their own comment:  the
  SDK's script tags load at the bottom of the file, after this code
  parses, so resolving eagerly would fail). Fencing's `athlete.html` has
  no such wrapper — it calls `firebase.app().functions(...).httpsCallable(...)`
  directly inside the lookup handler. Same lazy-resolve timing, same
  behavior, just not factored into a named function — don't assume
  Fencing has a `clbLookupCoachFn` to call from elsewhere, and don't
  "fix" this divergence by adding one unless asked.
- **Fencing weeks run Sunday–Saturday (`WEEK_START = 0`); weekend Fri + Sat.
  Other sports keep Monday weeks.**
- **`squash` is the pilot vertical.** New features and fixes are built and
  proven on squash first. Do not extend a change to other verticals unless
  explicitly asked to. When a rollout to other verticals is requested,
  check each target vertical's actual current code before porting — do
  not assume squash's exact field names or structure apply everywhere.
  Team-sport verticals and individual-sport verticals have some
  intentionally different fields by design — e.g. team sports use a
  `matchCalendar`, individual sports use a `competitions` calendar. This is
  correct, not a bug to reconcile — never rename one to match the other.
- Firestore Security Rules are **not version-controlled in this repo** —
  there is no `firestore.rules` file. Rules are managed by pasting the full
  rules text directly into the Firebase Console's Rules editor for the
  relevant project. Because they're not in the repo, **always ask for the
  current rules text to be pasted in when a task needs to reason about
  them — never assume you know the live state from a prior session.**
- `functions/index.js` contains real transactional/production-safety logic
  (signup counters, org/athlete lifecycle, cascading deletes, encrypted
  Polar OAuth tokens). Treat changes here with extra scrutiny — understand
  why existing code is written the way it is before changing it. Function
  changes require a manual `firebase deploy --only functions` by the user
  afterward — you cannot deploy them yourself.
- A **PIE integration is planned for the future** but not yet started as of
  this writing. No PIE-related code, schema, or reconciliation document
  exists in this repo yet. Don't search for or assume the existence of PIE
  artifacts. If a task references PIE, treat it as new work to be scoped
  from scratch, not an existing system to reconcile with.

## Season Templates Stage B (whole-season plans + per-athlete overrides)

**Not the same feature as "Session Templates" below — the names are one
letter apart and easy to conflate. This section is `seasonTemplates`
(a coach's reusable whole-season plan). The next section is
`sessionTemplates` (a single reusable session preset). Read "season" vs.
"session" carefully whenever either collection name appears in code or
rules text.**

- Two Firestore collections extend/replace the legacy `seasons/{orgId}`
  singleton: `seasonTemplates/{orgId}/templates/{templateId}` (+ its own
  `microcycles/week_N` subcollection) and `athleteSeasonOverrides/{athleteUid}`
  (+ its own `microcycles/week_N`), rolled out per vertical, squash-first
  per the pilot convention above.
- `currentSeasonTarget` (module-level state) + `seasonDocRef(db, target)`
  (the resolver every season/microcycle read+write in a vertical with this
  feature goes through) recognize three `kind` values: `'template'`
  (`{orgId, templateId}`), `'legacy'` (`{orgId}` — org not yet migrated,
  reads/writes the old `seasons/{orgId}` singleton directly, completely
  unchanged behavior), `'override'` (`{athleteUid}` — one athlete's forked
  plan).
- **Rollout status differs sharply by vertical — confirm before assuming a
  vertical has any of this beyond the basic plumbing:**
  - **Squash**: the full build, through fork-to-override + a Select
    Athlete picker with a contextual "Fork to Custom Season" / "Delete
    Custom Season" banner. Template doc is a full season shape:
    `{id, name, isDefault, startDate, endDate, weekPhases, weekEvents,
    competitions, camps, createdAt, updatedAt, updatedBy}`. A fork copies
    everything in that shape (squash has no `matchCalendar` — that field
    only exists on team-sport verticals).
  - **Handball**: also the full build, but architecturally different by
    necessity, not by drift — Handball's `seasons/{orgId}` doc mixes
    team-shared fields (`weekEvents`/`competitions`/`camps`/
    `matchCalendar`/`matchResults`/`matchStats`/season dates) with
    `weekPhases`, and ONLY `weekPhases` + microcycles are ever
    template/override-scoped. Every team-level field always stays on
    `seasons/{orgId}` regardless of which template or override is active,
    read/written directly (not through `seasonDocRef()`) by
    `autoSaveSeason()`/`doAutoSaveSeasonNow()`/the boot handler. Template/
    override doc shape is narrow: `{weekPhases, isDefault, name,
    createdAt, updatedAt, updatedBy}` (templates) /
    `{weekPhases, forkedFromTemplateId, forkedAt, updatedAt, updatedBy}`
    (overrides) — no dates/events/competitions/camps/match* fields, ever.
    This exists because Handball is a team-sport vertical (a whole roster
    shares one set of fixtures/competitions) unlike squash's individual-
    sport model — the banner wording says "training plan," not "season,"
    for the same reason. Don't simplify one shape to match the other.
  - **Fencing**: full Stage B parity with Squash (confirmed live in code
    this session, correcting an earlier "Slice 1 only" note that no longer
    matches reality) — `loadTemplatesList()`, full template CRUD,
    `switchToAthleteOverride()`, `doForkAthleteToOverride()`/
    `forkAthleteToOverrideFromSeasonView()`, and a Select Athlete/Roster
    banner with "Fork to Custom Season"/"Delete Custom Season" controls,
    same as Squash. Template doc shape matches Squash's full season shape
    (no `matchCalendar`, same as Squash, for the same individual-sport
    reason). A code comment in Fencing's own file confirms this was
    ported from Squash directly. If you ever see a stubbed `throw` on the
    `'override'` branch here again, that's a regression, not the current
    state — re-verify against the live file before trusting this note,
    the same way this note itself was wrong until corrected here.
  - **Individual-General (IG)**: also full Stage A+B parity, ported from
    Fencing this session — same ~31 functions, same template doc shape
    (no `matchCalendar`, individual-sport). **CORRECTED 2 November 2026:
    IG's `coach-mobile.html` IS migrated.** An earlier version of this
    bullet said IG's mobile file had zero `seasonDocRef()`/
    `currentSeasonTarget` references and still read/wrote the legacy
    `seasons/{orgId}` singleton unconditionally — that is no longer true
    (confirmed against the live file, which is what matters):
    `individual-general/coach-mobile.html` defines `currentSeasonTarget` + `seasonDocRef()` (8
    references to `seasonDocRef`), and `loadWeekPlan()` resolves once at
    load to the org's `isDefault` template or `'legacy'`, exactly the
    "Option B" mobile scope described in the last bullet of this section
    (no override switching, no Select Athlete UI). It is the simple fully-
    template-scoped shape (Squash/Fencing style), not Handball's/Team-
    Sport's split. The same is true of the rebuilt Table-Tennis mobile
    file, which is a copy of it.
  - **Team-Sport**: full Stage A+B parity with **Handball** (Team-Sport's
    reference vertical, not Squash — both are team-sport verticals sharing
    the mixed team-level/`weekPhases` doc split described in the Handball
    bullet above, `matchCalendar` included), desktop and mobile, ported
    this session. **One Team-Sport-specific detail worth preserving**: the
    Stage B build caught two Stage-A call sites that had been missed when
    Team-Sport originally got basic `seasonDocRef()` plumbing —
    `confirmResetSeason()` and `wizSaveMicrocycles()` — which were still
    reading/writing the legacy path directly until fixed as part of this
    session's Stage B work. See "Known bug classes" below for the general
    pattern this and two other findings this session fit.
- Per-athlete template resolution order, used consistently everywhere a
  "what does this athlete actually see" question comes up (fork-
  eligibility checks, the athlete app, the Select Athlete banner): the
  athlete's own `users/{uid}.templateId` if set, else the org's
  `isDefault` template — and if neither resolves, surface a clear
  "nothing to show" state (an `alert()`, not a silent default), per the
  no-fabricated-fallback rule above.
- `athleteSeasonOverrides/{athleteUid}` is a deliberately one-way fork —
  there is no "un-fork" action in any vertical that has this feature.
  Confirmed intentional, not a missing feature to build.
- **`coach-mobile.html` now also resolves through `seasonDocRef()`/
  `currentSeasonTarget`, in all four of Squash, Fencing, Handball, and
  Team-Sport — but scoped narrower than desktop ("Option B"):** it
  resolves once at load to the org's `isDefault` template (or `'legacy'`
  if unmigrated) and stays there — **no per-athlete override switching,
  no Select Athlete UI, on mobile, in any vertical.** Before this fix, all
  of these sports' `coach-mobile.html` read/wrote the legacy
  `seasons/{orgId}` singleton directly and unconditionally — for a
  migrated org this was a real, two-way data-invisibility bug (mobile
  never saw desktop's writes, and vice versa), not just a stale-data
  inconvenience. Squash and Fencing route all season/session reads+writes
  through `seasonDocRef()`.
  **Handball's and Team-Sport's `coach-mobile.html` are partial
  exceptions, matching their desktop split described above**:
  `loadWeekPlan()` reads the team doc (`seasons/{orgId}`) directly for
  dates/events/competitions/camps/`matchCalendar`/`matchStats`
  (unchanged, correct — these are permanently team-level) and reads
  `weekPhases` + microcycles through `seasonDocRef()`; `saveMatches()`/
  `saveMatchStats()` correctly still write the team doc directly and must
  never be redirected. Before touching any of these four files' season/
  session read or write paths, confirm which pattern applies — do not
  assume Squash/Fencing's simpler fully-template-scoped shape applies to
  Handball's or Team-Sport's mobile file too.
  **CORRECTED 2 November 2026: Individual-General (and the rebuilt
  Table-Tennis) are also in this group** — their `coach-mobile.html`
  resolves through `seasonDocRef()` the same Option-B way as Squash/
  Fencing (see the IG bullet above). An earlier version of this paragraph
  said IG's mobile file was unmigrated altogether; that was wrong.

## Session Templates

**Not the same feature as "Season Templates Stage B" above — see that
section's disambiguation note.** `sessionTemplates` here is a single
reusable session preset; `seasonTemplates` above is a whole-season plan.

- `sessionTemplates/{orgId}/items/{templateId}` — a coach-owned library of
  reusable single-session presets, live in Squash, Fencing, Handball,
  Individual-General, and Team-Sport (IG's is `coach-desktop.html` only —
  not yet ported to IG's `coach-mobile.html`; Team-Sport is full parity
  with Handball on both `coach-desktop.html` and `coach-mobile.html`,
  ported this session). Session editor UI: a "Session Template"
  field (Load dropdown +
  "Save as Template" button, doesn't close the editor) plus a
  "Manage Session Templates" modal for delete (2-click confirm via the
  shared `resetDelBtn()` pattern). Deleting a template only removes the
  Firestore doc — sessions already built from it are independent copies,
  never touched.
- **Doc shape is identical across every vertical that has the structured
  exercise builder — Squash, Fencing, Handball, Individual-General, and
  Team-Sport all include an `exercises` array snapshot**
  (`{id, exerciseId, name, category, groupId, groupSlot, order,
  targetSets, targetReps, targetWeightKg, targetRestSec, notes}` each) on
  top of the shared `{name, type, duration, rpe, label, createdAt,
  updatedAt, createdBy}` fields, confirmed directly in each vertical's own
  live `promptSaveSessTemplate()`/`loadSessTemplateIntoEditor()` (byte-
  identical doc-construction line across Squash, Handball, and
  Team-Sport). **This corrects a prior stale note in this section** that
  claimed Handball's (and, by the same wrong pairing, Team-Sport's)
  template doc has no `exercises` key "because Handball's session editor
  has no structured exercise builder to capture" — that was true only
  before Handball's coach-side builder was ported from Squash (see
  "Structured Exercise Library" below) and was never updated here
  afterward, directly contradicting that section's own claim that
  Handball has the identical builder. There is currently no vertical with
  `sessionTemplates` live that lacks the `exercises` key; if a future
  vertical is ported without the structured builder, that one (and only
  that one) would legitimately lack it — check the vertical's actual
  session editor fields before assuming either way.
- Save/Load are always independent snapshots (deep-copied per exercise via
  `Object.assign({}, ex)` on both load and save) — never a live reference
  back to the template doc or to the session being edited.

## Structured Exercise Library ("Session Exercises" builder)

**This section is the COACH-facing builder only — the athlete has a
separate, differently-shaped system. See "Athlete-Side Exercise Logging"
below before touching anything under `athlete.html`.**

- `exerciseLibrary/{orgId}/exercises/{exerciseId}` — a coach-owned,
  org-scoped library of exercises with structured fields (category,
  default sets/reps/weight/rest), identical in shape and behavior across
  Squash, Fencing, Handball, Individual-General, and Team-Sport
  (originated as the Squash pilot, later ported verbatim to the other
  four).
- **Present on both `coach-desktop.html` AND `coach-mobile.html` in
  Squash, Fencing, Handball, and Team-Sport** (Team-Sport ported this
  session, full parity with Handball) — the mobile port (22 functions +
  `sessExercises`/`sessExSelected`/`exerciseLibraryCache`/
  `exercisesBuiltinCache`/`EXERCISE_CATEGORIES`/`exerciseLibraryLoaded`/
  `exercisesBuiltinLoaded`/`exPickerTab` state) is function-for-function
  identical to desktop's, confirmed by direct diff across Squash, Fencing,
  and Handball; Team-Sport's mobile port this session followed the same
  pattern but has not yet had the same direct-diff confirmation recorded
  here. **CORRECTED 2 November 2026: Individual-General has this coach-
  side builder on BOTH `coach-desktop.html` and `coach-mobile.html`.** An
  earlier version of this paragraph said IG's mobile file did not have it;
  `individual-general/coach-mobile.html` defines `openExercisePicker`,
  `renderSessExercises`, `groupSelectedSessExercises`, `loadExerciseData`,
  `EXERCISE_CATEGORIES`, `EXERCISE_REC`, etc. The rebuilt Table-Tennis
  mobile file inherits it. (Session Templates, by contrast, really are
  still desktop-only in IG — `sessionTemplates` has zero references in
  IG's mobile file.) **Handball's mobile
  `openSessEditor()` has a real, deliberate divergence from Squash/
  Fencing's mobile version**: it supports true per-session editing within
  a day via a module-level `editingIdx` (`openSessEditor(editIdx,
  dateISO)`, addressing `sessions[dateISO][editingIdx]`) — Squash/Fencing
  mobile only ever edit the first session of a day. Do not port one
  sport's `openSessEditor()` markup verbatim over another's without
  checking this.
- Session editor gets a "Session Exercises" card (between the Training
  Load card and the Save/Delete/Cancel buttons) with an inline sets/reps/
  weight/rest editor per exercise, superset grouping
  (`groupSelectedSessExercises()`/`ungroupSessExercises()`), and an
  "Add Exercise" button opening a three-tab picker: **My Library** (the
  org's own saved exercises, with per-row delete —
  `confirmDeleteLibraryExercise()`/`deleteLibraryExercise()`, same 2-click
  pattern as everywhere else — delete only, no edit/rename), **Built-in**
  (`exercisesBuiltin/{exerciseId}`, a single global, sport-agnostic, admin-
  managed catalog shared by all verticals — seeded via
  `scripts/seed-exercises-builtin.js`, filtered per-picker-open by the
  session's own `trainingTypes`/session-type match, never by discipline),
  and **Custom** (a one-off exercise for just this session, with an
  optional "Save to my library" checkbox).
- The session doc's `exercises` array is always an independent snapshot at
  save time — deleting a library or template exercise never touches a
  session that already has it added.
- **`exercisesBuiltin` read is now open to ANY authenticated user**, not
  just `isCoach()`/`isAssistantCoach()` — rule changed to
  `allow read: if isSignedIn();` to support the athlete's own Built-in
  picker (see below). Write is still Admin-SDK-only, unchanged.
  `exerciseLibrary` (the coach's private library) remains coach/assistant
  read-only — athletes have no access to it, by deliberate choice (see
  the athlete section below for why).
- **`exerciseLibrary/{orgId}` rules block intentionally supports TWO
  subcollections side by side: `/exercises/{id}` (Squash's original,
  already-shipped structured library) and `/items/{id}` (a since-removed,
  simpler free-text version Handball briefly had).** This dual design
  exists because of a real incident: rules were once republished covering
  only `/items/{id}`, based on Handball's code alone, without knowing
  Squash's `/exercises/{id}` feature already existed and depended on the
  same parent path — this silently would have broken Squash's exercise
  library the moment the new rules went live, and the free-text `/items/`
  version has since been removed from every vertical entirely. Recounted
  directly from live code (not incremented from a stale number): all five
  verticals with this library — Squash, Fencing, Handball,
  Individual-General, and Team-Sport — now use `/exercises/{id}` only,
  confirmed via a direct grep for `exerciseLibrary` collection reads
  across every vertical's `coach-desktop.html`/`coach-mobile.html`.
  Before ever changing this rules block:
  confirm what every vertical's live code actually reads/writes under
  `exerciseLibrary/{orgId}` first — don't assume one subcollection name
  covers every vertical just because it's what the vertical you're
  currently looking at uses.

## Athlete-Side Exercise Logging (`athlete.html`, Squash/Fencing/Handball/IG/Team-Sport)

**This section has only ever covered `athlete.html` — never
`coach-desktop.html`/`coach-mobile.html`, confirmed on re-read before this
update.** The coach-side exercise builder is a different system entirely,
covered by "Structured Exercise Library" above.

**Team-Sport now has the full exercise-logging system (picker, sets,
persistence, and — as of today — per-session Edit/Delete too, see below),
built this session from the exact zero-infrastructure starting state this
section used to describe** — the
same-name-different-implementation trap (Team-Sport's `buildPlanInlineForm()`
existed under the same name as the complete version elsewhere, but was
still the pre-exercise-array form: type/duration/RPE/note only) was caught
during a CLAUDE.md audit, not during a build task, and is preserved below
as a cautionary example, not a currently-true state.

**Team-Sport's build used a deliberate hybrid model — worth remembering
for whichever vertical (likely Table-Tennis) ports this next** (update
2 November 2026: Table-Tennis did not get it by a port — its `athlete.html`
was rebuilt wholesale from Individual-General's, so it has IG's version of
everything in this section; see "Table-Tennis Rebuild"):** the
UI-shell structure (`buildPlanInlineForm()`'s field order, and the
`openPlanForm()`/`cancelPlanForm()`/`selectPlanDay()`/`shiftWeek()` reset
call sites) follows **Individual-General's** structure, not Handball's —
Team-Sport's Note field sits last (`Type → Duration → RPE → Note →
Save/Cancel`), matching IG exactly, unlike Handball's `Type → Note →
Duration → RPE` order; `buildPlanFormExercisesHTML()` is inserted after
the `pf-note` textarea and before the buttons div accordingly. The
exercise-array logic and `submitPlanLog()`'s persistence pattern instead
follow **Handball's/Squash's/Fencing's** correct version — explicitly
**not** IG's, which was broken until today's fix (see below) in this same
session. Don't assume "ported from the vertical in the same doc-shape
pairing" is a single consistent choice across every function — UI
placement and persistence logic were modeled on two different reference
verticals here, and that was the correct call, not an inconsistency to
clean up.

**`pfGroupLetter()` is a required dependency that's easy to miss** — used
by `buildPlanFormExercisesHTML()` to render superset-group labels, it
doesn't appear in most mental lists of "the core functions" (it wasn't in
the original Team-Sport build's task scope either, until investigation
caught it) but its absence throws the moment an athlete has any
grouped/superset exercise in their session. Confirm it's present before
treating any future port of this system as complete.

**`seedPlanFormExercisesFromLogged()` confirmed correctly wired into
`openPlanForm()`'s editing branch in Team-Sport's build** — this is the
exact function whose omission caused the historical Fencing/Handball bug
(editing a logged session re-derived exercises from the plan instead of
the athlete's actual saved values); explicitly re-verified here, not
assumed from the port being "the same shape as IG's build."

**IG's `submitPlanLog()` never persisted the exercises array — a real,
now-fixed data-loss bug.** IG's athlete-side exercise-logging UI (picker,
per-set add/remove/complete, notes) was built and shipped earlier this
session, fully functional in the UI, but `submitPlanLog()` was never
updated to include the collected data in its Firestore write —
`_planFormExercises` was read nowhere in the function, and `newSess` had
no `exercises` key at all, in either the append or replace branch. An IG
athlete could add exercises and fill in sets, and every Save silently
discarded all of it with no error. Found and fixed later the same
session, by grafting the `exercisesFinal` recompute block and
`exercises:exercisesFinal` field (already correct in Squash/Fencing/
Handball) into both branches of IG's `submitPlanLog()`, plus the two
`_planFormExercises`/`_planFormAddingExercise` resets in both success
callbacks. **This fix is not retroactive**: any IG athlete session logged
with exercises between the original build and the fix has no recoverable
exercises data — the sets/reps/weights an athlete entered during that
window are permanently gone, only the session's type/duration/RPE/note
survived (those were always written). See "Known bug classes" below —
this is now a named pattern, not a one-off.

**A completely separate system from the coach-side "Session Exercises"
builder above — different data shape, different purpose, never
interchangeable.** The coach's `sessExercises` records a single
*prescription* per exercise (`targetSets`/`targetReps`/`targetWeightKg`/
`targetRestSec` as one value each — "what should happen"). The athlete's
`_planFormExercises` records a *log*: each exercise has a `sets:[]` array
of individually editable, individually completable set objects (`reps`,
`weightKg`, `restSec`, `completed`) — "what actually happened, set by
set." Do not try to replace one system with the other; a coach-planned
exercise's targets are used only to *seed* the athlete's `sets:[]` array
when the Log form opens (`seedPlanFormExercisesFromPlanned()`), after
which they're independent.

- Core functions (`buildPlanInlineForm()`/`buildPlanFormExercisesHTML()`
  render; `addPlanFormSet()`/`removePlanFormSet()` add/remove one set,
  with `removePlanFormSet()` renumbering `setNumber` after a splice;
  `maybeFillBlankSets()` auto-copies Set 1's values into any OTHER
  still-fully-blank set on the same exercise on blur, never overwriting a
  set the athlete already touched) are byte-identical across Squash,
  Fencing, and Handball — confirmed by direct diff repeatedly this
  session. **Individual-General has this full system too, ported this
  session** (picker/sets/persistence, and per-session Edit/Delete added
  today — see below) — the same core functions were ported verbatim, but IG
  needed two additional dependency functions
  (`seedPlanFormExercisesFromPlanned`/`seedPlanFormExercisesFromLogged`)
  not called out in the original port list because IG's underlying
  `_planFormExercises` machinery didn't exist at all before this session
  (unlike the other three, where this task was a picker-only addition to
  an already-existing log form). Confirm both seed functions are present
  before assuming IG's port is otherwise identical in scope to the other
  three. **Team-Sport has this full system too, also built from scratch
  this session** (picker/sets/persistence, and per-session Edit/Delete
  added today — see below; same starting state IG was
  in — zero prior
  `_planFormExercises` machinery) — needed the same two seed functions
  plus `pfGroupLetter()` (see above), and used IG's UI-shell structure
  with Handball's corrected persistence logic rather than a single
  reference vertical for everything.
- **Add Exercise is a two-tab picker (Built-in / Custom)**, entry point
  `togglePlanFormAddExercise()`. **Built-in tab**: name-search over
  `exercisesBuiltin` (loaded once via `loadExerciseData()`); selecting an
  entry creates a `_planFormExercises` entry with `sets:[]` **pre-filled**
  from the catalog's `defaultSets`/`defaultReps`/`defaultWeightKg`/
  `defaultRestSec` (not blank). **Custom tab** is the original
  `addAdHocExercise()` flow (free-text name + category + set count,
  unchanged) — sets start blank here, and `maybeFillBlankSets()` carry-
  forward still applies once the athlete fills in Set 1. Both tabs
  produce a plain `_planFormExercises` entry with `plannedExerciseId:
  null` — downstream code (removal, per-set removal, notes, save) treats
  a Built-in-sourced and a Custom-sourced exercise identically; nothing
  special-cases which tab it came from. **Deliberately no "My Library"
  tab** — that's the coach's private, org-owned data; opening it to
  athlete read was considered and explicitly declined this session
  (exposes a coach's own saved exercise names/notes) in favor of
  Built-in + Custom only.
- **Per-session Edit/Delete uses the session's real array index** —
  `openPlanForm(day, true, false, idx)` / `deletePlanLogSession(day,
  idx)`, one control per logged session, rendered inside the same
  `plannedStack.map((ps,idx)=>...)` loop already used for the per-session
  "Log Session" buttons. **A prior version of this code had a real,
  now-fixed bug**: a single day-level Edit button hardcoded to index `0`
  and a Delete that wiped the entire day's `checkins/{uid}/sessions/{iso}`
  doc (all sessions on that day at once). If you ever see a day-level
  (rather than per-session) Edit/Delete control reappear here, that's a
  regression, not a stylistic choice. **Now live in all five verticals**
  (Squash/Fencing/Handball originally; ported to Individual-General and
  Team-Sport today — see below), including the day-level block's gating
  condition changing from `s.done` to `allLogged` in IG/Team-Sport's port,
  matching what already shipped in Squash/Fencing/Handball (the day-level
  block now renders only "+ Add Extra Session", once every planned
  session for the day has actually been logged — not as soon as the first
  one is).
- **`deletePlanLogSession()` must update the local in-memory cache to the
  actual post-splice document shape, never just `delete` the cache entry
  and re-render.** A prior version deleted the cache key then called a
  re-render path that — depending on vertical — either hit a memoized
  loader that skips the network fetch (Squash) or is an explicitly
  no-fetch, in-memory render (Fencing/Handball); either way the surviving
  session became invisible in the UI until a full reload, even though
  Firestore was correct the whole time. Fixed by setting the cache entry
  (and `_weekLoggedSessions[day]`) to the real remaining data instead of
  deleting it. See "Known bug classes" below — this is a general pattern,
  not vertical-specific. **IG's and Team-Sport's port today follow this
  same discipline** — `_weekLoggedSessions[day]` is set to the real
  post-splice array, never deleted.
- **Gap closed today: `deletePlanLogSession()` and per-session Edit/Delete
  ported to Individual-General and Team-Sport**, from **Handball/Fencing**
  — not Squash. **Squash is NOT an interchangeable reference for this
  specific function**, confirmed by direct read: it uses its own
  `_allCheckinsByDate`/`loadWeekPlan()` preload-cache pattern (a Squash-
  only optimization), while Handball and Fencing are byte-identical here,
  using `_allCheckins`/`renderWeek()`. Porting from Squash would have
  pulled in infrastructure IG/Team-Sport don't have.
  **Two deliberate adaptations from the Handball/Fencing reference, not
  oversights:**
  - **Uses `renderPlan()`, not `renderWeek()`** — `renderWeek()` doesn't
    exist in either IG's or Team-Sport's `athlete.html` and porting it was
    out of scope (it's a much heavier function that rebuilds `sessions[]`
    from the microcycle plan, not a simple re-render). **Concretely, this
    means IG and Team-Sport do NOT get Handball/Fencing's "stale overlaid
    logged-session fields (type/name/rpe/dur/tl/col) revert to the
    original planned values on delete" behavior** — after a delete, a
    previously-overlaid field can stay stale in these two verticals'
    `sessions[]` until a full reload, where Handball/Fencing would revert
    it immediately. This is a known, accepted, pre-existing limitation of
    these two verticals' simpler render path (their existing
    `deletePlanLog()` already had the same limitation before today), not
    a regression introduced by this port — don't "fix" it as a side
    effect of unrelated work without separately scoping it.
  - **No `_allCheckins[iso]=...` cache-sync line** — same exclusion
    already made for today's `submitPlanLog()` exercises-persistence
    work; IG and Team-Sport don't have this cache at all.
  - Confirmed by tracing the actual splice/rewrite code (not assumed from
    the general shape): `exercises` (and every other field) on a
    surviving session object passes through `deletePlanLogSession()`
    completely untouched, since it operates on whole objects sliced
    directly from Firestore, never reconstructed field-by-field.

## Team Daily Load

**Not previously documented in this file for any vertical — added here as
part of documenting Individual-General's current state; full rollout
status across Table-Tennis has not been audited** (update 2 November 2026:
Table-Tennis now has Individual-General's version, desktop only, by the
rebuild — present in code, never exercised in a browser).** Confirmed live in
Squash, Handball, Individual-General (`coach-desktop.html`), and
Team-Sport: `athleteDailyAU(checkinDoc)` (per-athlete daily arbitrary-unit
load), `computeTeamDailyLoad(perAthleteResults)` (mean/population-SD/n/
outliers across the roster for one day), `loadTeamDailyLoad(orgId,
dateStr)`, a "Team Daily Load" card, and `.mc-vtl-bar-wrap`/`.mc-vtl-bar`
vertical-bar CSS on both the Planned TL (`#mc-tl-row`) and Reported TL
(`#mc-reported-row`) rows. **Individual-General: `coach-desktop.html`
only — not present on IG's `coach-mobile.html`.** **Team-Sport: full
parity with Handball, desktop and mobile, ported this session, including
a Reported TL fix alongside the port.** One Team-Sport-specific surprise
worth preserving: the `.mc-vtl-bar-wrap`/`.mc-vtl-bar` vertical-bar CSS
was already present and correct on Team-Sport *before* this feature's
functions/card were ported — it needed no changes. See "Known bug
classes" below for the general pattern this fits (it recurred three times
this session).

## Polar Wearable Integration

**Not previously documented in this file for any vertical — added here as
part of documenting Individual-General's current state; full rollout
status across Table-Tennis has not been audited** (update 2 November 2026:
Table-Tennis now has Individual-General's version, athlete and coach side,
by the rebuild — present in code, never exercised against Polar).** OAuth
connect flow (`connectPolar()` → gender-check →
`startPolarConnectionFlow()` → `polarConnectFn()` → `startPolarConnection`
Cloud Function → redirect to Polar's `authUrl`; `checkPolarRedirectResult()`
handles the `?polar=connected|error` return on reload), a gender-picker
modal (Polar's API requires it), pending-match review
(`polarPendingMatches` collection, `confirmPolarMatch`/`rejectPolarMatch`
Cloud Functions), an HR-zone breakdown chart on the coach side
(`renderZoneChartDesktop`, reading a `zoneSummary` embedded on a checkin
session entry with `source==='polar'`), and a passive "synced from Polar"
provenance label on `coach-mobile.html`'s session history
(`isPolar = s.source==='polar'`). Confirmed live in Squash and Fencing
(both athlete- and coach-side) prior to this session; ported to
Individual-General this session, athlete-side and coach-side, with one
confirmed gap: **IG's `coach-mobile.html` has the provenance label at only
one of its two Fencing call sites** — the week-schedule row site depends
on a `loggedOnly` ad-hoc-session fallback structure that doesn't exist in
IG at all, so that second site was deliberately left unbuilt rather than
shipping a non-functional stub. Confirm which of the two sites you're
touching before assuming IG's coach-mobile.html Polar labeling is
complete. **Team-Sport: full parity with Handball, ported this session,
athlete-side and coach-side — including the coach-mobile.html provenance
label at BOTH call sites, unlike IG's one-of-two gap above.**

## Assistant Coach Role

**Not previously documented in this file for any vertical — added here as
part of documenting Individual-General's current state; full rollout
status across Table-Tennis has not been audited** (update 2 November 2026:
Table-Tennis now has Individual-General's version on `coach-desktop.html`
and `coach-mobile.html` by the rebuild — present in code, never exercised;
its signup path is the shared `signup.html`, which cannot reach Table-
Tennis yet).** A
`role: 'assistantCoach'` value on a `users/{uid}` doc, alongside a head
coach's own `assistantInviteCode` (a separate code space from the athlete
`inviteCode`, generated via the `generateAssistantInviteCode` Cloud
Function). An assistant coach's own doc never gets an `assignedAthletes`
array — that field only ever accumulates on a *head* coach's doc — which
is how the pre-existing "no `assignedAthletes` → query by orgId" fallback
(see `loadTimData()` on `coach-desktop.html`) already shows an assistant
the full team roster with no assistant-specific code. Confirmed live in
Squash and Handball prior to this session; ported to Individual-General
and to Team-Sport this session (`coach-desktop.html` and
`coach-mobile.html` in both, management UI). **The signup/redemption gap
described in an earlier version of this section has since been closed —
see below, don't trust a stale memory of this section over the live
file.** Management UI: Settings role display
(`user.role === 'assistantCoach' ? "Assistant Coach" : "Head Coach"`,
plain string comparison, no helper function), role-gated Settings
sections (Athlete Invite Code hidden from assistants; a new Assistant
Invite Code section — code display, generate/regenerate, linked-assistant
list via `loadAssistantList()` — shown only to head coaches),
`removeAssistant(uid)` (calls `removeAssistantCoach`, a full account
removal, not a soft unlink), and account-deletion role branching
(`deleteAssistantCoachAccount` vs `deleteCoachAccount`, with differing
confirmation copy). **`loadAssistantList()` must query
`users` where `orgId==myOrgId() && role=='assistantCoach'` directly — that
live query is the only source of truth for who a head coach's assistants
are. The old `users/{headCoachUid}.assistants` uid array was never
populated by any code and has been removed (see below).**

**The signup/redemption gap is closed — `signup.html` now has a full
assistant-coach path, confirmed live in the file.** This corrects every
earlier version of this section, which said the path did not exist
anywhere in the codebase; that was true once, is not true now, and should
not be copied forward again without re-checking `signup.html` directly.
Shape of it, as shipped: a secondary entry point ("Option B") — a
`"Assistant coach with an invite code? Redeem it here"` link sitting under
the main Coach/Athlete role toggle, plus a `?role=assistant` query-param
auto-trigger (the URL param's own value is the short, user-facing
`'assistant'` — deliberately not `'assistantCoach'` — but the `users/{uid}`
doc written on submit still stores `role: 'assistantCoach'`, same as the
management UI expects). The invite code is required with no self-org
fallback (unlike the athlete path) — `lookupAssistantCoachByInviteCode` is
called pre-auth to resolve the head coach, and submission is blocked
without a resolved match. Discipline is inherited from the resolved head
coach's own `discipline` field, not re-selected by the assistant.
`buildDest()` has an `assistantCoach` branch alongside `coach`/`athlete`.
**The `users/{headCoachUid}.assistants` array has been removed from the
codebase.** It was never populated: `signup.html` writes only the
assistant's own `users` doc, and `onUserCreated`/`onUserUpdated`/
`onUserDeleted` all skip `assistantCoach` by design. Nothing ever read it
either. `assets/auth-gate.js` no longer copies it into `window.ADA_USER`
(that was its only client-side reference, shared by every vertical). Do
not re-add it or rely on it; use the live `users` query. **Stale values may
still exist in production head-coach docs** (something outside this repo's
code wrote at least one — unexplained); `scripts/cleanup-assistants-array.js`
(dry-run by default, `--project` required, `--apply` needs
`--confirm-project=<same id>`) lists and, if applied, deletes the field —
not yet run against any project. **`removeAssistantCoach` in
`functions/index.js` still contains a harmless `arrayRemove` on
`assistants` (and a matching comment) — deliberately left so no function
deploy was forced; drop it the next time that file is deployed anyway.**
The Console-published Firestore rules also still contain two `allow update`
blocks permitting an assistant to add/remove themselves in that array —
no client code uses them; left in place as harmless.
- **`login.html` handles `assistantCoach` (fixed; confirmed by grep
  2 November 2026).** `login.html`'s `buildDest()` routes
  `role === 'coach' || role === 'assistantCoach'` to the sport folder's
  coach app, and its post-login role message map includes
  `assistantCoach: 'Coach app'` — an assistant who signs in from
  `login.html` lands in the same coach app as a head coach in their
  discipline's folder. `assets/auth-gate.js` has the matching branches in
  its own `buildDest()` and `allowedOnThisPage()` (coaches and assistants
  must be inside their discipline's folder). The three copies of
  `buildDest` (`login.html`, `signup.html`, `auth-gate.js`) are
  independent — an `assistantCoach` branch missing from one still breaks
  that one entry path.
- **Individual-General's `coach-mobile.html` roster-scoping fallback was
  a separate, real bug found and fixed this session** — IG's
  `loadAthletesFromFirestore()` originally had no fallback at all for a
  missing `assignedAthletes` array (unlike `loadTimData()` on
  `coach-desktop.html`, which already had one), so an assistant coach
  would have seen an empty roster on mobile specifically. Fixed by
  porting Fencing's mobile-specific fallback (query `athletes` by orgId,
  then `users` by orgId+role as a free-tier fallback) rather than
  `loadTimData()`'s reversed-order version, to stay internally consistent
  with `coach-mobile.html`'s own pre-existing query order elsewhere in
  that same file.
- **`window.ADA_USER.assignedAthletes` is a one-time boot-time snapshot
  that never live-syncs — a real, platform-wide staleness bug, now fixed.**
  Confirmed in all five of Squash/Fencing/Handball/Individual-General/
  Team-Sport's `coach-desktop.html`: both `refreshTimData()` and
  `loadTimCheckinsForMicro()` now re-fetch the coach's own `users/{uid}`
  doc first, so an athlete who links mid-session (after boot, before a
  page reload) actually shows up when the coach clicks Refresh or opens
  Weekly Plan — before this fix, both functions silently kept trusting
  the stale in-memory array forever. Same bug class as the (now-removed)
  `assistants` array's staleness described above — see "Known bug
  classes" below.
- **`loadTimData()`'s `assignedAthletes` branch queries `users` by `orgId`,
  then filters the results client-side against the assigned-uid set — it
  does not query by a uid list directly.** This is deliberate: Firestore
  security rules are not filters — a list query must structurally match
  the rule's own field comparison (`orgId == myOrgId()`) for Firestore to
  authorize it at all, even when every actual result would individually
  pass a uid-based check. Confirmed live in Individual-General's
  `coach-desktop.html`, with a comment linking Firebase's own docs on this
  exact point. Don't "simplify" this to a direct uid-list query — it would
  be rejected by rules, not just slower.

## Season Grid Marker Conflicts ("Option B": Competition / Camp / Match)

**Not previously documented in this file.** The 52-Week Plan grid stores
one `weekEvents[w]` marker per week — originally built so a week could
only ever hold a single competition OR a single camp, silently dropping
whichever one lost. "Option B" is the fix: a combined
`{type:'both', ...}` shape, a three-case merge (empty slot / own-type
overwrite / merge-into-both) in both `syncCompetitionEvents()` and
`syncCampEvents()`, and a matching self-clear step in each that demotes a
combined slot back to its *surviving* half (never deletes the whole
object, never loses the other half's id) when one side is removed. Shipped
in this order: **Squash** (pilot) → **Fencing**/**Individual-General**
(wave two) → **Handball**/**Team-Sport** (wave three, with a real
divergence — see below). Desktop shows both icons at once
(`.s-event-comp` keeps its usual top-right corner; `.s-event-both-camp`
mirrors the camp icon to top-left so neither overlaps the other); mobile
shows both colored dots side by side in the existing multi-item flex row.
The right-click quick-edit popup gained independent clear buttons
(`popup-clear-comp-btn`/`popup-clear-camp-btn`) so clearing one half of a
combined week never silently takes the other with it. Option A's
`alert()` ("this week already has a marker…") has been fully replaced
everywhere — confirmed via a repo-wide grep for the alert text, zero hits.

**Team-sport specifics — a different collision, not the same one ported
verbatim:**
- **Competition is not a standalone entity for team sports. The Match
  Calendar is the competition.** This was discovered mid-wave-three, not
  assumed going in. The Competition creation/management UI (the
  `comp-overlay` add/edit/delete modal, the legend key, the orphaned
  `openCompFromWeek()`/`openCompResultModal()`, the mobile header button
  and the mobile Competition-Result bottom sheet) has been **removed**
  from Handball and Team-Sport, both `coach-desktop.html` and
  `coach-mobile.html`. `competitions[]` data itself was left untouched —
  removing the UI never mutates stored data — and the read/display logic
  that was already wired to it (`getCompetitionForWeek()`,
  `getCompetitionForDate()`, `syncCompetitionEvents()`, the icon-render
  `'both'`/`'match'` branches) was deliberately **left in place and left
  inert**, not deleted, since `competitions[]` could still hold legacy
  entries from before the removal on some org's stored data — this is not
  provably dead code, just currently unused for these two verticals.
  **A mistake happened and was reverted the same session: a "Competition /
  Game" option was added to Handball's and Team-Sport's right-click popup,
  then taken back out once the above was discovered.** If you ever see
  that option reappear in either vertical's popup, that's the same mistake
  recurring, not a feature — don't re-add it.
- **The real team-sport collision is Match vs. Camp**, and it needed its
  own merge logic, separate from the Competition+Camp one above: combined
  shape `{type:'both', label, calId, fromCalendar:true, matchType,
  campId}`. `syncCalendarToSeason()` (desktop) / `syncMatchEvents()`
  (mobile) and `syncCampEvents()` both gained a `calId`-aware clear/merge
  branch alongside their existing `competitionId`-aware one. The
  Result-row gate was wrong for this case and is now fixed: it keys off
  `ev.calId` (falling back to `ev.competitionId` for backward safety),
  because `matchResults[w]` — the data the row actually displays — is
  keyed by `calId` from the Match Calendar, never by `competitionId`;
  checking only `competitionId` (the original "both" implementation,
  ported straight from the Competition+Camp case) meant the Result row
  stayed hidden for a real scheduled match whenever that week also had a
  camp. The quick-edit popup shows exactly **one** clear option for a
  match+camp week — "Remove camp (keep match)" — because **match removal
  always goes through the Match Calendar; the popup never deletes a
  match.** This reuses the existing `'clear-camp'` branch under the hood
  (no new `saveEventPopup()` logic needed), just with its own button and
  its own visibility condition.
- **Known, unchanged limitation**: if two or more matches land on the same
  week, `weekEvents[w]`/`matchResults[w]` can only hold one — "last match
  in array-processing order wins," same as before this work. Solving this
  was explicitly out of scope and still is.
- **Date auto-align for the quick-add forms** (`onCompStartChange()`/
  `onCampStartChange()` re-sync the End date to Start while End still
  equals the value *this handler itself* last auto-set, never touching a
  value the coach deliberately typed) was built across all 10 files at the
  time. **`onCampStartChange()` is still in all 10** — Camp was never
  removed anywhere. **`onCompStartChange()` is gone from Handball's and
  Team-Sport's desktop and mobile files** (4 of the original 10),
  removed along with the rest of the Competition entity above — confirmed
  live via grep, not carried forward from the original count. It survives
  only in Squash, Fencing, and Individual-General, both platforms.

## Competition Result Vocabulary Alignment

**Not previously documented in this file.** Squash's and Fencing's
Target/Reported-Result dropdowns used to speak two different, unrelated
vocabularies (a medal/placement list for Target, a separate
medal/elimination list for Reported Result), with no way to compare the
two. Both now use Individual-General's exact ranked, round-based
vocabulary (`Final, Top 4, Top 8, Round 16, Round 32, Round 64, Round 96,
Round 128, Round 256`, best→worst) for **both** fields, desktop and
mobile, mirroring IG exactly — including IG's own absence of any
"Custom…" free-text escape hatch, confirmed before porting, not assumed.
`getCompResultOutcome()` (ranks the reported result against the target,
returns `empty`/`unrated`/`achieved`/`missed`) and the matching
`.s-result-cell.achieved/.missed/.unrated/.empty` CSS were ported
verbatim to Squash's and Fencing's **desktop** files only — mobile has the
same dropdown vocabulary but **no** comparison UI, matching IG's own
mobile, which never had one either. **Handball and Team-Sport do not use
this vocabulary at all and were never touched by this work** — they keep
their own W/D/L model, which is correct for a team-sport result, not a
gap. Backward compatibility: an already-stored Target/Result value that
isn't in the new round-based list is never deleted or mutated — it just
no longer matches any dropdown option, so it renders as `unrated` in the
desktop comparison (or an unselected/blank dropdown wherever it's shown).
A legacy value in the old `cr-placement` field with a working "Other…"
escape hatch still displays its original text verbatim there; only the
Target dropdown and mobile's Reported Result list have no such escape
hatch and will show the plain blank state for old data.

**Table-Tennis (2 November 2026): currently uses Individual-General's
round-based list as-is** (`Final, Top 4, Top 8, Round 16, Round 32, Round
64, Round 96, Round 128, Round 256`, with the `F –`/`T4 –`/`T8 –`/`R16 –`…
display labels in the Target dropdown, desktop and mobile). Its previous
Gold/Silver/Bronze/4th/5th-8th/Did not place/Eliminated R1–R3 list was
dropped by the rebuild. **A table-tennis-specific list (group stage, round
of N, quarter-final, semi-final, final, …) is an open decision**, not made
yet — see "Table-Tennis Rebuild". Any value stored under the old Table-
Tennis list renders as `unrated` / a blank dropdown, never mutated, per the
backward-compatibility rule above.

## ada-handball Cloud Functions Deployment Gap

**Discovered this session, not previously documented.** `ada-handball`
(the test project — see "Why this repo is different" above) does not have
the full `functions/index.js` function set deployed. Before today,
`firebase functions:list` against `ada-handball` showed only
`deleteCoachAccount` and `lookupCoachByInviteCode`. Deployed today as part
of this session's Assistant Coach work: `generateAssistantInviteCode`,
`lookupAssistantCoachByInviteCode`, `removeAssistantCoach`,
`deleteAssistantCoachAccount`. **Confirmed NOT deployed to `ada-handball`
as of today**: `checkInviteCodesAvailable`, `onUserCreated`,
`onUserUpdated`, and all Polar functions (`startPolarConnection`,
`confirmPolarMatch`, `rejectPolarMatch`, and any other Polar-related
functions in `functions/index.js`) — plus any other function not in the
two "deployed" lists above; re-run `firebase functions:list` against
`ada-handball` rather than trusting this list if it's been a while, since
functions get deployed incrementally and this snapshot will age.

**This gap caused two real, previously-mysterious bugs this session,
both now explained (not necessarily both fixed):**
- An invite code came out 8 characters instead of the expected 6, for a
  coach on `ada-handball`, because `checkInviteCodesAvailable` isn't
  deployed there — every call silently fell through to the rare
  client-side fallback path instead of the normal server-checked path,
  every single time, not just on rare collision. **Fixed on the UI side**:
  every athlete `athlete.html`'s invite-code input (`#clb-code-input`) now
  has `maxlength="8"`, not `6`, in Squash, Fencing, Handball,
  Individual-General, and Team-Sport — confirmed via grep across all
  five. **CORRECTED 2 November 2026: Table-Tennis's `athlete.html` now has
  `maxlength="8"` too** — it was `"6"` until the rebuild replaced the page
  with a copy of Individual-General's (and with it the old client-side
  `users` list query for coach lookup, which rules do not permit, was
  replaced by the `clbLookupCoachFn` callable pattern). `submitCoachLink()`
  already included the entered code in its `users/{uid}` write payload in
  every vertical that has it — confirmed, not something this fix needed to
  add. (Exact form: Squash/Fencing/Handball write `inviteCode: codeVal`;
  Individual-General, Team-Sport and Table-Tennis write
  `inviteCode: clbSubmittedCode`, the code the lookup actually resolved.)
- A coach on `ada-handball` had no `orgs/{orgId}` doc at all, because
  `onUserCreated` isn't deployed there — nothing was ever listening to
  create it. `scripts/backfill-orgs.js` worked around the missing doc for
  that session but did not explain the root cause at the time; this
  section is that explanation.

**Do not assume `ada-sports-main` (production) has the same gap, or
doesn't — it has not been checked.** Before treating any function as
"deployed everywhere" or planning a migration/rollout that depends on a
specific function being live, run `firebase functions:list` against the
actual target project first; never assume from this list or from
`ada-handball`'s state.

## Table-Tennis Rebuild (2 November 2026)

**What happened.** Instead of porting 20+ features one at a time, the three
Table-Tennis pages (`table-tennis/athlete.html`, `coach-desktop.html`,
`coach-mobile.html`) were **replaced with copies of Individual-General's
current pages** and Table-Tennis-specific content was re-injected from the
old files. Individual-General is the reference for individual-sport
verticals (no `matchCalendar`). The three pages differ from their IG
sources only in the intended replacements below — verified by a full diff
(athlete 4 hunks; coach-desktop 30 hunks, mostly the content-table swaps;
coach-mobile 18 hunks), not assumed. Config: all three load
`firebase-config.test.js` (Table-Tennis was on the production config until
the Phase 1 swap earlier the same day; see the config-swap rule at the top
of this file — the group must be reverted together).

**Re-injected from the old Table-Tennis files (all present now):**
- **Session types**, same eight ids in all three pages (checked by
  execution, colours identical desktop vs. athlete): `technical`,
  `tactical`, `strength`, `conditioning`, `match` (display name "Friendly
  Match"), `competition`, `recovery`, `rest`. IG's `sparring` and `friendly`
  types are gone from every page (desktop type list, mobile `<option>`,
  icon map, `TYPE_COLORS`, `SESS_TYPE_COLORS`, athlete `SESS_TYPES`, all
  phase templates, `EXERCISE_REC`, the "downgrade high-intensity slot"
  check in `generateRecommendedPlan()`, which now looks only at
  `strength`). IG's own athlete page had no `match` type at all (it had
  `sparring`/`friendly`), so a coach-created `match` session had no athlete-
  side label there; Table-Tennis's athlete `SESS_TYPES` is the old one.
  "Friendly" still legitimately appears as the competition importance
  level 1 label and in the `match` display name — not a session type.
- **`PHASE_GUIDANCE`** (Table-Tennis objectives and `durationNote`s —
  multiball, serve/receive, tournament-calendar text),
  **`PHASE_WEEKLY_TEMPLATES`**, **`EXERCISE_REC`** (desktop; mobile gets a
  copy — IG's mobile `EXERCISE_REC` was identical to its desktop one, so the
  swap keeps them identical). `EXERCISE_REC` is keyed only by the six phases
  (`off`, `prep`, `phys`, `precomp`, `comp`, `trans`) and the eight type ids
  above (checked by execution).
- **`PHASE_WEEKLY_TEMPLATES_DELOAD`**: `prep` and `phys` are the old
  Table-Tennis lines. IG's newer `generateRecommendedPlan()` (kept — it has
  the Mujika-style taper, a tournament-week deload, and a bye-week cadence
  that the old Table-Tennis generator lacked) also reads a **`comp`**
  deload entry the old file never had. **That entry is derived: IG's `comp`
  deload with `sparring` → `tactical` (same duration/RPE).** Approved by
  the user for Table-Tennis on 2 November 2026; still worth a coach's eye.
- **`ada:tt:*` localStorage keys**: kept, but note **`ada:tt:` is a generic
  *tooltip* prefix used identically by every vertical** (`season`, `weekly`,
  `team`, `ath-checkin`, `ath-plan`, `mob-weekly`, `mob-team`), not a
  Table-Tennis namespace — localStorage is per-origin, so all verticals
  share these keys. No change was needed.
- **Boot logs**: desktop keeps the 13 `[ADA]` logs (IG already had the same
  13). Mobile — which had none anywhere — gained five `[ADA][mobile]`
  logs: `ada:ready` (uid/role/orgId/orgName/discipline), resolved season
  target, season doc exists, season loaded (start/end/competitions/camps),
  microcycles loaded (count, Monday anchor, current weekIdx). Table-Tennis
  mobile is the only mobile file with boot logging.

**Table-Tennis wording changed** (reviewable list): the "Rail drilling —
focus on tight length and quick recovery to the T" session-label
placeholder (desktop and mobile) → "Serve and receive — focus on third-ball
attack and placement"; the athlete visualization script (steps 3, 5, 6, 7,
9: mat/signature-technique/combination wording → hall, ball-on-table,
footwork, serve, third-ball attack, read-the-topspin-and-block); code
comments naming other verticals; two "individual combat sports" comments.
The desktop welcome text ("…for individual sports…") was already neutral
and was left.

**Decisions recorded (do not change code for them without asking):**
1. **The mobile "briefing" screen stays dropped from Table-Tennis.** The old
   Table-Tennis `coach-mobile.html` (like Squash's) had a `layer-briefing`
   screen (`br-*`/`bk-*` ids, "Team avg", alerts, today's session),
   `goToTodaySession()` and `latestAthleteNote()`; IG's mobile has none of
   it and neither does the rebuilt file.
2. **`WIZ_DUR_DEFAULTS.precomp` stays at 2 weeks in Table-Tennis** (IG's
   value). The old Table-Tennis value was 3.
3. **The derived `comp` deload (`tactical` replacing `sparring`) is
   approved.**
4. **Competition vocabulary is IG's round-based list as-is for now** (see
   "Competition Result Vocabulary Alignment"). A table-tennis-specific list
   is an **open decision**.

**Superseded or dropped** (old Table-Tennis item → status): Gold/Silver/
Bronze… result list → superseded by IG's list; `_autoSaveTimers` 800 ms
debounced save → superseded by IG's immediate-write `autoSaveMicro` (the
"no debounce" bug class below); athlete `_allCheckins`/`_allMicrocycles`/
`_seasonPhaseMap`/`_seasonWeekEvents` preload caches and `renderWeek()` →
superseded by IG's `resolveAthleteSeasonRef`/`renderPlan()` design (so
Table-Tennis, like IG, has the "stale overlaid fields after delete" known
limitation described under Athlete-Side Exercise Logging); `_WELCOME_KEY =
'ada:onboarded_v1'` → superseded by the `onboarded` flag on the user doc;
the mobile briefing screen, `goToTodaySession`, `latestAthleteNote` and
their ids → dropped (decision 1). The old duplicate `getCompetitionForDate`
(desktop) and duplicate `enterApp` (mobile) are gone — checked: no
duplicate function names in the rebuilt desktop or mobile file.

**Nutrition card demo data (inherited from IG, unchanged, reported only):**
`athlete.html` has a hard-coded `const macros=[{l:'Protein',v:62,t:148,…},
{l:'UH',v:145,t:340,…},{l:'Masti',v:28,t:82,…}]` — placeholder numbers, not
read from anywhere, with Serbian-language labels (`UH` and `Masti`, which
look like carbohydrate and fat). It is in IG's page too and therefore in
every page rebuilt from it.

**Status: still dormant, NOT live.** The pages exist, parse (`node --check`
clean, one `</style>`, no Cyrillic) and pass the date/season execution
harness (below), but have **never been loaded in a browser** against a
Table-Tennis org. What is still needed to go live:
1. **`signup.html` has no `table-tennis` option** (its list is `individual-
   general`/`fencing`/`squash`/`team-sport`/`handball`) — nobody can create
   a Table-Tennis org or athlete. `login.html`, `auth-gate.js` (folder name
   = discipline value `'table-tennis'`), `netlify.toml` (`/table-tennis/*`)
   and `sw.js` (precache list) already handle the folder; `sitemap.xml`
   lists no sport pages. None of those files were edited by the rebuild.
2. **Confirm Firestore rules and Cloud Functions on the target project**
   (rules text must be pasted — not in repo; run `firebase functions:list`).
   The rebuilt pages depend on `lookupCoachByInviteCode`, the four
   assistant-coach functions, `checkInviteCodesAvailable`, `onUserCreated`/
   `onUserUpdated`, and (for Polar) the Polar functions — several of which
   are known not to be deployed on `ada-handball`. Polar's callback also
   defaults to the squash athlete page when no allowed `returnPath` is
   sent (`startPolarConnection`).
3. **Decide the competition result vocabulary.**
4. **`table-tennis/_backup_pre_rebuild/` must not ship.** The rebuild made
   it (old three pages + a `README-DELETE-AFTER-SIGNOFF.txt`) because
   `netlify.toml` serves `/table-tennis/*`, so anything in that folder would
   be public. **When the 2 November 2026 date-fix task started, the folder
   no longer existed on disk — Claude did not delete it.** This is not a git
   repo, so the pre-rebuild Table-Tennis pages are no longer recoverable
   from it; if a copy is still wanted it has to come from outside the repo.
   Confirm the folder is absent before any deploy.
5. Browser-test (see the list the rebuild task produced: coach, athlete,
   assistant, template switching, exercise logging, marker overlap, mobile
   and desktop) on `ada-handball` with a Table-Tennis test org.

**Test harness note.** The rebuild and date-fix work used purpose-written
Node harnesses that extract the *real* functions from the pages and run
them against a fake Firestore under `TZ=Europe/Budapest` and `TZ=UTC`
(other named zones cannot be executed in this sandbox). They were first
written in a session scratchpad and have since been **saved in the repo
under `scripts/date-tests/`** (README there; `run-all.js` for the
current-week / week-navigation functions, `season-harness.js` for season
resolution and date mapping).

## Current-Week and Week-Navigation Date Fixes (2 November 2026)

**Fixed in all six verticals** — first in Individual-General and
Table-Tennis (2 November 2026), then in Squash, Fencing, Handball and
Team-Sport (same day, a second task that copied the shipped IG functions
verbatim into the defective ones only; see the table below). Nothing else
was changed in those files. Test harnesses live in **`scripts/date-tests/`**
(see its README; run `node scripts/date-tests/run-all.js`).
- **`computeCurrentWeek()` (desktop) and `computeCurrentSeasonWeek()`
  (mobile)** now compute `Math.max(0, Math.min(NUM_WEEKS-1,
  Math.floor(daysBetweenLocalDates(getSeasonMondayAnchor(), todayMidnight)
  / 7)))`. Two defects before: desktop measured from `seasonStartDate`
  instead of the Monday anchor (so for a season that doesn't start on a
  Monday, "current week" was a week behind on the days of each week
  that precede the start's weekday — 51 of 104 Monday/Sunday checks failed
  for a Wednesday start), and both divided a raw-ms difference by a fixed week length
  (off by one week at 00:30 local on spring-forward weeks; and at 23:55 on
  fall-back weeks).
- **`changeWeek()` (mobile)** now builds `thisMon` at local midnight and
  derives both bounds from `daysBetweenLocalDates()`: `minOffset` = whole
  weeks from `thisMon` to the season's Monday anchor; `maxOffset` = the
  week containing the season's last day (`seasonEndDate` is start + 52
  weeks, i.e. the day *after* the last day, so it uses `seasonEndDate − 1
  day`), **capped at the grid's last week (`NUM_WEEKS − 1`)**. Before:
  `thisMon` carried the current time of day while `seasonStartDate` is local
  midnight, so for any Monday-start season `minOffset` was one week too low
  (the user could step one week before the season), and for a non-Monday
  start `maxOffset` pointed at calendar week 52, which the 52-week grid
  doesn't have. `weekOffset` keeps its established meaning everywhere else
  (calendar weeks relative to the current Monday, as used by
  `getWeekIdxFromOffset()` and `jumpToWeek()`) — only the clamp changed.
- **`daysBetweenLocalDates()` was added to IG's and Table-Tennis's
  `coach-desktop.html`** (copy of Handball's desktop helper, placed after
  `getSeasonMondayAnchor()`); their desktops did not have it. The mobile
  files already had it.
- **Execution results** (real functions extracted from the shipped files,
  independent calendar-day reference, seasons starting Mon 2 Mar 2026, Wed
  4 Mar 2026 and Mon 5 Oct 2026, every day of each season plus 14 days of
  margin either side, at 00:30, 12:00 and 23:55, Europe/Budapest and UTC):
  39 suites / 31,500 checks per run, **0 failures** for IG and Table-
  Tennis in both zones; the pre-fix code run as a control **failed 17
  suites in Budapest and 10 in UTC**. Assertions include: min and max
  offsets exact; stepping to the minimum shows season week 0 and never
  below; stepping to the maximum shows week 51; `changeWeek(0)` doesn't
  move in-season; `CURRENT_WEEK`/`SEASON_CURRENT_WEEK` never below 0.
- **Squash, Fencing, Handball, Team-Sport — fixed in a second pass, same
  day.** State found by reading each file first, and what was done (line
  numbers as of the fix):

  | File | Function | Found | Done |
  |---|---|---|---|
  | squash `coach-desktop.html` | `computeCurrentWeek` `:1528` | defective (raw-ms from `seasonStartDate`) | replaced; `daysBetweenLocalDates` added `:1595` |
  | fencing `coach-desktop.html` | `computeCurrentWeek` `:1524` | defective | replaced; helper added `:1591` |
  | handball `coach-desktop.html` | `computeCurrentWeek` `:1579`, helper `:1646` | already correct, byte-identical to the reference | untouched |
  | team-sport `coach-desktop.html` | `computeCurrentWeek` `:1529`, helper `:1596` | already correct, byte-identical | untouched |
  | squash `coach-mobile.html` | `computeCurrentSeasonWeek` `:3041`, `changeWeek` `:1676` | both defective | both replaced |
  | fencing `coach-mobile.html` | `computeCurrentSeasonWeek` `:2887`, `changeWeek` `:1617` | both defective | both replaced |
  | handball `coach-mobile.html` | `computeCurrentSeasonWeek` `:2850`, `changeWeek` `:1613` | `computeCurrentSeasonWeek` measured from `seasonStartDate` (a week behind for non-Monday starts); `changeWeek` max one week past the grid | both replaced |
  | team-sport `coach-mobile.html` | `computeCurrentSeasonWeek` `:2701`, `changeWeek` `:1467` | same as handball | both replaced |

  Every `getSeasonMondayAnchor()` and every mobile `daysBetweenLocalDates()`
  was already byte-identical to the reference. **No structural divergence
  made a plain copy unsafe:** all four mobile files have the same
  `weekOffset` consumers (`getWeekDates()` — identical in all four,
  `changeWeek()`, `jumpToWeek()`, the week label, a reset to 0), Squash and
  Fencing additionally `getWeekIdxFromOffset()`/`renderCompBanner()` (read-
  only users of `weekOffset`), and Handball's/Team-Sport's per-index session
  editing (`editingIdx`) is unrelated to `weekOffset`. `weekOffset` semantics
  (calendar weeks from the current Monday) are unchanged. **No exceptions:**
  all three functions are now correct in all six verticals.
  Note this fixes those three functions only — it does not touch
  `wizComputePlan()`'s `dateToWeek()` or the other raw-ms locations listed
  under Open follow-ups.
- **Execution results, all six verticals** (`scripts/date-tests/run-all.js`):
  the current files pass **0 of 39 suites failing, 31,500 checks per run**
  in both Europe/Budapest and UTC for all six; the pre-fix baselines in
  `scripts/date-tests/baseline/` are the control and fail (IG and
  Table-Tennis: 17/39 suites in Budapest, 10/39 in UTC; see the Open
  follow-ups note for the other four). `scripts/date-tests/season-harness.js`
  (season-target resolution, microcycle→date mapping, athlete resolver and
  base week) passes 55 of 55 suites for IG and Table-Tennis in both zones —
  the 7 suites it failed before the first fix now pass.

## Athlete-Side Season Resolution, Week Index and Week Navigation

**Package A and Package B athlete changes** (the user's names for two
batches of `athlete.html` work; what they contain, confirmed against the
live files — present in all six `athlete.html` files, Table-Tennis via the
rebuild; the split of items between "A" and "B" was not recorded):
- **Monday week index fix.** `loadWeekPlan()` snaps the season start to its
  Monday (`mondayAnchor`), computes `baseWeekIdx` from
  `daysBetweenLocalDates(mondayAnchor, todayMidnight) / 7` (DST-safe, no
  raw-ms), stores `_seasonMonAnchor`/`_seasonBaseWeekIdx`, and
  `buildWeekDatesOffset()` walks forward from the anchor with `setDate()`.
  Executed 2 November 2026 for all three test seasons: base week index and
  the Monday–Sunday dates both match an independent reference at every
  Monday and Sunday in Budapest and UTC. (Its forward-shift lines
  `seasonMaxOffset`/`checkinsEndISO` are still raw-ms — see Open follow-ups.)
- **Labelled exercise columns.** Under each logged exercise that has sets,
  a header row labels the inputs `Reps` / `Kg` / `Rest (s)` (`.pf-col-h`
  spans in `buildPlanFormExercisesHTML()`, drawn only when the exercise has
  at least one set); `pfCategoryLabel()` maps a category id to its label
  from `EXERCISE_CATEGORIES`.
- **Week select.** A `<select id="plan-week-select">` ("Jump to week") in
  the Plan screen, filled by `syncWeekSelect(phaseMap)` (one option per
  week from `seasonMinOffset` to `seasonMaxOffset`, capped at season week
  51, each labelled "W<n> · <phase> · <date range>" with "This week ·" on
  the current one; the row stays hidden until the season has loaded; a
  "today" button `plan-week-today` is enabled only when the current week is
  in range and not already shown) and handled by `jumpToWeekOffset(n)`
  (refuses offsets outside `seasonMinOffset`/`seasonMaxOffset`, clears the
  plan-form state, then calls `loadWeekPlan(currentOrgId, n)`). Week number
  and dates come from `_seasonBaseWeekIdx`/`buildWeekDatesOffset()` only.

**Per-athlete template resolution on the athlete side** (`resolveAthleteSeasonRef()`
+ `getAthleteSeasonRefCached()`). Live in **Individual-General, Team-Sport
and (rebuilt) Table-Tennis**; Squash, Fencing and Handball also have
`resolveAthleteSeasonRef()` but **not** the `getAthleteSeasonRefCached()`
memo wrapper: Fencing's and Handball's `loadWeekPlan()` call the resolver
directly on every load (so they re-resolve on each week change and do not
have limitation 1–2 below in the same form), Squash memoizes through its
own `preloadSeasonData()`. Order, read-only (athlete.html never writes season
data): the athlete's own `athleteSeasonOverrides/{uid}` doc if it exists →
`users/{uid}.templateId` → the org's `isDefault` template → the legacy
`seasons/{orgId}` singleton. Executed against a fake Firestore for each
branch plus the memo (reuse for the same `orgId|uid`, re-resolve for a
different org). **Known limitations, none fixed:**
1. **The result is pinned for the whole page session, including the
   fallback.** `getAthleteSeasonRefCached()` memoizes per `orgId|uid` and
   only drops the cache on a rejected promise. If the first resolution
   fell through to the legacy `seasons/{orgId}` singleton (for example
   because the org had no default template yet), a template created or
   migrated afterwards is not picked up until the athlete reloads.
2. **Coach-side changes are seen only after an athlete reload** — assigning
   a different template, forking the athlete to a custom season, deleting
   the fork, or changing the org default does nothing to an already-open
   athlete page.
3. **A deleted assigned template shows an empty plan.** When
   `users/{uid}.templateId` is set, the resolver returns that template's
   doc reference without checking it exists and does **not** fall back to
   the org default; if the template was deleted, `seasonDoc.exists` is
   false and the week renders as "Plan not created".
   Related: the older rule in "Season Templates Stage B" that "if neither
   resolves, surface a clear 'nothing to show' state (an `alert()`)" is a
   *coach-side* rule; the athlete resolver instead falls back silently to
   the legacy singleton.

## Fencing: programmes (SOTC / Reserve), attendance by programme, five-tab coach mobile

- **Programmes are SOTC and Reserve.** Legacy `C` and `Academy` values on `users/{uid}.programme` are READ as Reserve (`hubProgramme()` in `hub-constants.js`); nothing is rewritten by the pages. `scripts/migrate-programme-reserve.js` (dry-run by default, `--project` required, `--apply --confirm-project=<same id>`, idempotent) rewrites them; **it has not been run against any project**. The Firestore rules still accept `C`/`Academy` as legacy values — **tightening the rules to SOTC/Reserve only must come AFTER the migration has been run on every project** (paste the live rules first; they are not in the repo).
- **ATTENDANCE IS NOW DECOUPLED FROM THE TRAINING PLAN (supersedes the plan-driven chip/slot wording in the next two bullets).** Every day has two fixed sessions, "Training 1" / "Training 2" (AR تدريب 1 / تدريب 2), record ids `{date}_t1` / `{date}_t2` (stored title `Training n`, type `fencing`), on the hub Attendance page, the standalone app and coach mobile (`HubAtt.dayItems`). No templates, microcycles, recommended weeks or individual days are read by attendance (`HubAtt.slotsFor`/`listFor`, the "+ New session" chip, the Individual tag and `scripts/diagnose-attendance-plan.console.js` are gone; the shared `HubPlanned` functions stay for Training / the athlete app / the Weekly plan). Every session lists ALL fencers in ONE grouped list (Senior · SOTC … U14 · Reserve, then Other) on the hub, the standalone app and coach mobile, built by the shared `HubAtt.groups`/`HubAtt.sorted` (the hub's SOTC | Reserve toggle is gone; the Reports page keeps its Programme filter). Old records (other ids: `_am_fencing`, `_day_*`, `_x_*`…) are not converted: they show as extra chips with their stored title and stay editable. Reports / CSV / athlete profile count ALL records of the period (old and new); there is no Fencing vs S&C split, session filter or CSV type column any more (P/L/I/E/A, Lessons and Total % stay). The Weekly plan page (periodization/weeks) no longer shows a per-session attendance "✓ p/t" tick or link (removed); it keeps only the week attendance total in its summary strip. The Attendance page's `?slot=` deep link is gone with it (`?date=` still works).
- **Attendance is taken by programme** (hub Attendance page, standalone attendance app, coach mobile): shared logic in `fencing-hub/assets/hub-attendance.js` (`HubAtt`). Record id `{date}_{slotKey}` is unchanged; the record gains `programme` and keeps `teams` (union of the athletes' categories) + `lessons` + the `lessonLog` mirror. Marks are P / I / A (legacy L / E still display, count in Reports and are kept on save). **Both programmes share one record per slot**, and the record carries NO `programme` field (nothing read it): a save writes only the listed athletes' marks/lessons (merge keeps everyone else's), and the hub page's `recordIsMine` is marks-based. **Coach mobile's Attendance tab (changed after 11f591b) has no programme filter**: one list of ALL fencers grouped by category then programme (Senior·SOTC, Senior·Reserve, U20·SOTC … U14·Reserve; names A–Z inside a group; a small header above each non-empty group; fencers without a category or programme last under "Other"; the category label stays on each row; **the Athletes tab uses the same order, headers and one shared helper — `fencerGroups()` in the page — and keeps its "N no check-in" summary on top**). The header is one row (padding 14px 16px): title + subtitle on the left, the EN | عربي pill and the profile button — an initials circle only (36px, no name, no chevron; the full name is in its menu; aria-label "Profile – <name>"), shown by `ada:ready`, before that `#hub-user` is `display:none`, so no empty slot — flush right, session chips ONLY from the day's effective plan (`HubAtt.slotsFor`; no plan = "No training planned"; no ad-hoc sessions), each session saved on its own and then locked (chip ✓, "Saved", button Edit); Athletes/Performance keep the SOTC | Reserve filter (in a bar under the header).
- **`fencing/coach-mobile.html` is five tabs** (Attendance, Training, Season, Athletes, Performance, last tab remembered per device), in Fencing Hub style, EN/AR via `hub-i18n.js` (`mob.*` keys). **Later polish (after the attendance simplification):** header subtitle "Team Saudi · Fencing" with a compact EN | عربي pill; **Training has no "Build week"** (the week shows the effective week as before); **the Athletes list has no SOTC | Reserve filter** (one list, SOTC then Reserve then name, category + programme labels; only Performance keeps the filter); the athlete detail has a chevron back button and owns one history entry (phone Back returns to the list); its recovery card is coach-facing (score ring, check-in time from the doc's `updatedAt`/`submittedAt` (a Firestore Timestamp or an ISO string, shown as local HH:MM; older check-ins saved before `fencing/athlete.html`'s `saveWellness` started writing `updatedAt: serverTimestamp()` have none, so the line falls back to "Checked in today") — the five answers as 5-segment bars, last check-in when none today). **Removed from mobile** (still on desktop/hub where they existed): Home/briefing, notes, injury editing, remove-athlete, the individual-plan (`IndPlan`) panel and its own `AdjCore` copy (mobile now uses `hub-planned.js`'s), the camps modal (camps are read-only), Publish/Draft (one Save), assistant-code UI (the hub profile menu has invite codes; delete-account lives in that menu). Training adds "Build week" (recommended 5+1, copy previous, week templates). Session save/delete are per-index (deleting one session no longer wipes the day). Competition-result option labels and `EXERCISE_REC` text are still English-only. Test: `scripts/browser-tests/coach-mobile.js` (390px, EN + AR; in `--fast ada`).
- **Which plan a fencer is on (Attendance, coach mobile): `users.templateId` when that template exists, else the org default** — `HubPlanned.tplFor()` / `followedPlanId()`, the same rule as the athlete app; `getAthletePlan(db, org, uid, team, date, templateId)` (and `getPlan`/`getAthleteRange`) take the athlete's `templateId` (null = none). Omitting the argument (undefined) keeps the older team-field rule (`pickTemplate`) for callers with no athlete document. Coach mobile's Training/Season tabs open on the org default (else first by name) — no per-device "last used template" memory any more (desktop keeps its own). Test: `scripts/test-mobile-plan-parity.js`.
- `HubPlanned.getAthleteRange()` (added to `hub-planned.js`) returns the planned entries per date for one athlete (team week as saved or recommended, athlete phase overrides, athlete day docs); used by the mobile load chart; covered in `scripts/test-planned-sessions.js`.

- **Fencing desktop camps are editable (after 11f591b): click the camp marker on the Season grid, or a row in the Camps list → an "Edit camp" modal (title, location, start, end; Save / Delete with a second click; end ≥ start) that updates the same stored camp in the season doc's `camps` array.** Head coach only (`campEditable()` = `ADA_USER.role === 'coach'` and not an individual/athlete season); assistants and HPD get no cursor and no modal. The camp model has NO notes field. Note that the existing Camps modal add/delete and the Competitions UI are NOT role-gated on the desktop page, and the Firestore rules let an assistant write `seasonTemplates` — this edit is the only camp path gated to the head coach. `fencing/coach-desktop.html` has no i18n, so the new labels are English only.
- **`scripts/browser-tests/coach-mobile.js` (and `fencing/coach-mobile.html`'s own history): the committed files are the source of truth.** Both were first produced by a throw-away generator kept outside the repo (a scratchpad); it is out of date — both files have been hand-edited since (athlete-mode camps, camp-field carry-over, camp edit). **Edit them directly; never regenerate them.**
- **Athlete-mode camps (individual plan, after 6072a5d):** in the Season grid's athlete mode the head coach can edit / remove / add camps for ONE athlete. Stored in `athleteAdjustments/{org}/athletes/{uid}` as `addCamps` [{id,title,location,startDate,endDate}] (≤30), `skipCampIds` (≤60) and `campOverrides` {teamCampId: {title,location,startDate,endDate}} (≤60) — the published rules already allow exactly these keys. One shared reader, `AdjCore.effectiveCamps(teamCamps, adj)` (team − skipped, overrides applied, + own; items carry `individual` / `edited`), next to `effectiveCompetitions` (AdjCore is a byte-identical copy in hub-planned.js, coach-desktop.html and athlete.html; coach-mobile loads hub-planned.js), used by ADA athlete mode (grid, Weekly Plan banner, Camps list), the hub Individual plan page + print, Weekly Plan (hub, athlete view), Athlete Profile, coach mobile (read-only) and the athlete app's "Coming up". Saves rebuild the three fields whole from the in-memory list vs the team's (`saveAthleteSeason`), so orphans vanish; `buildAthleteDoc` carries the camp fields from `ext`, so competition/phase saves (ADA, mobile, hub) never wipe them. Delete of a team camp = "Remove for this athlete" (skip, Restore in the banner); an edited team camp has "Back to team version". Assistants/HPD: view only. Team-mode camp edit is unchanged.

## Known bug classes to watch for

- **No debounce on an autosave-style function without explicit
  flush-before-navigate protection.** A real bug hit independently in
  Handball, Fencing, and Squash: `autoSaveMicro()`'s `setTimeout(...,
  800)` debounce could silently drop a write if a second save for the same
  week landed within the 800ms window (e.g. two quick edits, or a save
  immediately followed by navigating away) — no error, no console
  warning, just a lost session. Fixed everywhere by firing the write
  immediately instead of debouncing (every call site is already a single,
  deliberate, already-confirmed commit — Save/Delete in the session
  editor, Copy Plan, Apply Template, Delete Selected — not rapid-fire
  continuous input, so a debounce bought no real coalescing benefit).
  Treat any new or modified autosave-style function the same way: either
  no debounce, or a debounce with a real flush-on-navigate/flush-on-unmount
  guard — never a bare `setTimeout` assumed to be "probably fine."
- **Delete-then-cache-invalidate, without a matching refetch capability
  in whatever re-render follows, silently hides surviving data.** A
  partial-delete function that mutates Firestore correctly but then does
  `delete localCache[key]` and calls a render function that reads from
  that same cache without a network round trip (a memoized loader, or an
  explicitly documented "pure in-memory, no Firestore calls" render) will
  show the wrong state until a full reload — looks exactly like data
  loss, isn't. Fix is to write the *correct* post-mutation shape into the
  cache, never just delete it, before calling a no-fetch render. Confirmed
  this session in `deletePlanLogSession()` across all three verticals;
  audit any new partial-update-then-rerender code for the same shape.
- **A stale-looking "secondary" UI surface can be silently reading/
  writing an old data path after a main path migrates.** When
  `seasons/{orgId}` was superseded by `seasonTemplates`/
  `athleteSeasonOverrides`, every vertical's `coach-desktop.html` was
  migrated — but `coach-mobile.html` was not audited at the same time,
  and in Squash it had turned out to have an entire second, independent
  season/session-editing surface (not just the exercise builder) still
  writing to the legacy singleton, producing genuine two-way blindness
  between mobile and desktop/athlete for any migrated org. When a data
  path changes, audit **every** file/surface that reads or writes it —
  `coach-desktop.html`, `coach-mobile.html`, and `athlete.html` per
  vertical are independent copies and none can be assumed migrated just
  because another one was.
- **A sparse test fixture can look exactly like a rendering bug.** Mobile/
  athlete views default to the coach's real current calendar week. A test
  org whose seeded microcycle docs don't happen to cover that specific
  week (e.g. only weeks 0-4 and week 14 seeded, but "this week" is now
  week 15) will show an empty week that is visually indistinguishable
  from "sessions aren't loading" — but navigating to a week that actually
  has seeded data shows it fine. Before treating "no sessions showing" as
  a code bug, confirm real seeded data actually exists for the specific
  week being viewed, not just for the org in general.
- **A target vertical can already have a piece of the feature you're about
  to port, even when the feature as a whole is missing.** This recurred
  three times in one session: Individual-General's vertical-bar CSS for
  Team Daily Load, and — when porting Season Templates Stage B and Team
  Daily Load to Team-Sport — two Stage-A call sites (`confirmResetSeason()`,
  `wizSaveMicrocycles()`) that turned out to have been missed in an
  earlier, partial `seasonDocRef()` migration, plus Team Daily Load's own
  `.mc-vtl-bar-wrap`/`.mc-vtl-bar` CSS, which was already present and
  correct on Team-Sport before this session's port and needed no changes.
  Don't assume a vertical has either "all of it" or "none of it" — check
  the actual current file for partial prior work before porting, in both
  directions: missed call sites that still need the fix, and already-done
  pieces that don't need re-touching. **Recurred again across later
  sessions, with the DST date-mapping audit as the clearest case**:
  Handball's and Team-Sport's desktop files had already had
  `computeCurrentWeek()` and `wizComputePlan()`'s `dateToWeek()` fixed with
  `daysBetweenLocalDates()` as a side effect of an earlier, differently-
  scoped task (the match-vs-camp marker work), while Squash's, Fencing's,
  and Individual-General's desktop equivalents had not — the two groups
  looked identical at a glance (same function names, same surrounding
  code) but were in genuinely different states, confirmed only by grepping
  each file for `daysBetweenLocalDates` rather than trusting either "it's
  probably fixed everywhere by now" or "it's probably still broken
  everywhere" as a default. (Update 2 November 2026: IG's, then
  Squash's and Fencing's desktop `computeCurrentWeek()` have since been
  fixed too — all six verticals now have it; see "Current-Week and Week-
  Navigation Date Fixes".)
- **Date/week boundary math is its own recurring bug class — raw
  millisecond arithmetic on `Date` objects breaks at week boundaries in
  two different, independently-discovered ways.** (a) *Boundary
  construction*: `getWeeksForDateRange()` originally built a week's
  start/end by adding raw milliseconds to a Monday anchor; the anchor's
  own time-of-day was midnight, but the function's own `start`/`end`
  inputs were parsed at local noon — so a week's computed end (`we`)
  landed at midnight on its 7th day, *before* that same day's noon-parsed
  comparison value, and a competition/camp whose date fell on a week's
  *last* day silently matched no week at all. Fixed with explicit
  `new Date(Y, M, D, 12, 0, 0)` construction off `getSeasonMondayAnchor()`
  instead of raw-ms addition, in all six mobile files (Squash, Fencing,
  Individual-General, Handball, Team-Sport, Table-Tennis) — desktop
  versions were already built this way and needed no fix, confirmed per
  file, not assumed. (b) *DST drift*: separately,
  `Math.floor((dateA.getTime() - dateB.getTime()) / (7*24*3600*1000))` —
  dividing a raw millisecond difference by a fixed week-length constant —
  is off by one week for any date landing exactly on a week boundary, for
  every date after a spring-forward transition (confirmed by execution:
  30 of 104 Monday/Sunday checks failed on a season starting 1 March 2026
  under Europe/Budapest; 0 of 104 failed on an October-start season,
  since `Math.floor()` only tips the wrong way for a *lost* hour, not a
  gained one). Fixed with a `daysBetweenLocalDates()` helper
  (`Date.UTC()` of each date's Y/M/D, `Math.round()` of the difference
  over `86400000`) — confirmed present, by grep, in `fencing/coach-mobile.html`,
  `handball/coach-desktop.html`, `handball/coach-mobile.html`,
  `individual-general/coach-mobile.html`, `squash/coach-mobile.html`,
  `table-tennis/athlete.html`, `table-tennis/coach-mobile.html`,
  `team-sport/coach-desktop.html`, and `team-sport/coach-mobile.html`
  (update 2 November 2026: also now `individual-general/coach-desktop.html`,
  `table-tennis/coach-desktop.html`, `squash/coach-desktop.html` and
  `fencing/coach-desktop.html`, added by the current-week fix — every
  desktop file now has it; and `table-tennis/coach-mobile.html` is now a
  copy of IG's).
  The highest-severity instance was `getWeekIdxForDate()` — the function
  `saveSessionToFirestore()` calls to decide which
  `microcycles/week_N` document a newly-logged session is written into —
  confirmed via execution that a session logged on an affected date was
  written into the *wrong week's document*, a real data-filing mistake,
  not a display bug. **One location needed a structurally different fix,
  not the helper**: the microcycle-load reverse mapping (`weekMon = new
  Date(start.getTime() + weekIdx*7*24*3600*1000)`, then `dayDate =
  weekMon.getTime() + i*24*3600*1000` — converting a *stored* `weekIdx`
  back into a calendar date) adds time rather than subtracting it, so
  `daysBetweenLocalDates()` doesn't apply; fixed with a `setDate()`-walk
  instead (the same style `getWeekStartDate()` already uses), confirmed
  present, by grep, in exactly the six mobile files above. **Existing
  data is not repaired by any of this** — a session already filed under
  the wrong `week_N` before the fix landed stays there; these fixes only
  stop new mis-filing, they don't find or move what's already wrong (see
  "Open follow-ups" at the end of this file). **Sandbox limitation**:
  named non-UTC time zones (e.g. `America/Phoenix`) silently fail to take
  effect via the `TZ` environment variable in this Node/Windows sandbox —
  only the literal system zone (Europe/Budapest) and the special-cased
  string `UTC` actually execute under a different offset; a fixed-offset,
  non-DST zone's behavior can be reasoned about but not executed here.
- **CORRECTION 2 November 2026 to the next bullet: its `changeWeek()` claim
  was wrong, and `changeWeek()` was fixed.** Executed again against an
  independent calendar-day reference, for every day of three seasons at
  00:30, 12:00 and 23:55 (not only at midnight), `changeWeek()`'s old
  clamp disagreed in UTC as well as Budapest — so it is a time-of-day bug,
  not a DST one. Its `thisMon` operand carried the *current time of day*
  while `seasonStartDate` is local midnight, so for a Monday-start season
  `minOffset` was exactly one week too low (the user could step one week
  before the season start). The earlier "zero disagreements" result is
  consistent with a run whose clock sat at exactly 00:00 (which removes
  the time-of-day term) — the original harness is not in the repo, so this
  is an inference, not something re-measured. See
  "Current-Week and Week-Navigation Date Fixes (2 November 2026)". The
  lesson stands, and is sharper: freeze the clock at several times of day,
  not just at midnight, and compare to a reference built from calendar
  days, not from the code's own `Date` arithmetic.
- **Execute date logic — do not just trace it.** A raw-ms date computation
  that looks structurally identical to a confirmed bug can still be
  provably safe, and reading the code will not tell you which. Mobile's
  `changeWeek()` computes its navigation clamp with the exact same
  `Math.floor((dateA.getTime() - dateB.getTime()) / (7*24*3600*1000))`
  shape as every broken function above — tracing it predicts the same
  failure. Executed against a full spring-forward-spanning season, it
  produced zero disagreements with the DST-safe reference. The reason
  only shows up in the arithmetic, not in the shape of the code: its own
  `thisMon` operand is already built via a DST-safe `setDate()` walk
  before the raw-ms subtraction runs, and the specific direction of that
  subtraction happens not to tip `Math.floor()`'s boundary the way the
  broken functions' subtractions do. Treat every "this one looks the same
  as that other broken one" judgment as a hypothesis to execute, not a
  conclusion to ship — build a small harness that runs the *actual shipped
  function* (not a reimplementation of it) against every Monday and Sunday
  of a season spanning a DST transition, and only then decide.
  (Such a harness now exists: `scripts/date-tests/` — `run.js` takes any
  vertical's files by path, and `baseline/` holds the pre-fix functions as a
  control that must fail.)
- **A UI can be fully built, wired, and visually working, while never
  actually persisting the data it collects, if the save-path function
  isn't updated in the same pass.** Confirmed this session: Individual-
  General's athlete-side exercise-logging system (`_planFormExercises` —
  picker, per-set add/remove/complete, notes) was built and shipped
  earlier in the session with every rendering/mutation function correct,
  but `submitPlanLog()` — the function that actually writes to
  Firestore — was never updated to include an `exercises` key on the
  session object it saves. The bug was invisible to manual UI testing:
  the picker opened, sets could be added and edited, nothing looked
  wrong — because the UI reads and writes its own in-memory state
  correctly right up until the Save button fires; only a check of the
  actual Firestore write (or a reload after saving) would have caught it.
  Found later the same session when the save-path was audited directly
  against Squash/Fencing/Handball's correct `submitPlanLog()` (see
  "Athlete-Side Exercise Logging" above for the fix and its non-
  retroactive data-loss note). **This is a distinct pattern from the
  "stale secondary surface" bug class above** — that one is about a
  surface continuing to read/write an *old* path after a migration; this
  one is about a *new* feature's UI shipping without ever being wired
  into its own persistence layer in the first place, so there's no "old
  path" being hit — there's just a silent no-op where a write should be.
  Before treating any newly-built or newly-ported log/form feature as
  done, confirm the exact field it collects is actually present in the
  Firestore write (or in the document after a real save+reload), not just
  present and behaving correctly in the in-memory state object — a
  passing visual test is not evidence the persistence layer was touched.

## Investigation-first protocol

Before proposing any change:
1. **Confirm the issue still exists as described**, against the actual
   current file — not a description of a past state, not a prior session's
   summary, not a remembered line number.
2. **Stay scoped to the vertical(s) actually named in the request** — for
   most work, that's squash alone. Don't expand scope to other verticals
   without being asked.
3. **Search for related Cloud Function logic** that might already handle
   the case, before assuming client-side code is the only place a fix is
   needed.
4. **If the change touches a field name, document shape, or collection
   path, ask for the current Firestore rules text** rather than assuming
   what's live.

## Change discipline

- **Propose the exact diff before applying it** for anything non-trivial —
  literal before/after, not a description. For small, clearly-scoped fixes
  where the task explicitly asks for direct implementation, proceed and
  report the diff afterward — match whatever the specific prompt asks for.
- **One change at a time.** Don't bundle an unrelated cleanup into a
  requested fix, even a small one — flag adjacent issues found along the
  way rather than fixing them silently; let the user decide.
- **Never fabricate a fallback.** If a field, document, or collection
  doesn't exist for a given athlete/org, that's a real "no data" state —
  don't default it to an empty object, a zero, or a plausible-looking guess.
- **`{merge:true}` on all Firestore writes.**
- **`var` (not `const`/`let`) for any module-level variable referenced by
  an inline `onclick`/`onchange` HTML attribute handler** — a `let`/`const`
  declared this way can silently fail to be visible where the inline
  handler expects it.
- **Local date handling only** — `getFullYear()`/`getMonth()`/`getDate()`,
  never `toISOString().slice(0,10)` for a date (that's UTC and can be off
  by a day depending on timezone).
- **Validation pipeline before delivering any HTML file change:**
  `node --check` on every extracted inline `<script>` block; `</style>`
  count (expect exactly 1 per file); Cyrillic/non-ASCII character scan
  (expect 0 — a signal of encoding corruption); full diff review against
  the current file confirming only intended lines changed.
- **Shared hub assets are cache-busted by content hash.** The Fencing Hub pages (and `apps/attendance/login.html`, the root `sw.js` and `apps/attendance/sw.js` precache lists) reference `hub-i18n.js`, `hub-constants.js` and `hub.css` as `...?v=<first 8 hex chars of the file's SHA-256>`. **After changing hub-i18n.js, hub-constants.js or hub.css, run `node scripts/stamp-assets.js`** (idempotent; `--check` exits 1 if any reference is stale; `apps/attendance/build.js` also runs it before copying).
- **Test runner.** While building: `node scripts/run-tests.js --fast <area>`
  (areas: attendance, periodization, performance, profiles, ada, hub-home,
  rules, scripts; `--list` shows what each runs). Before push:
  `node scripts/run-tests.js --full`. The runner starts and watches its own
  static servers (a busy :5500/:5600 is never touched — it picks free
  ports), runs browser suites in parallel (`--workers N`, default 3) and the
  rules suites against ONE local emulator (`--rules-separate` = the old
  one-emulator-per-suite way). It reads/writes no Firebase project.
- **Dependency changes must be committed immediately** — this project is
  worked on from two different machines, and uncommitted dependency drift
  between them has caused real problems before.

## Required Fix Report format (last message of every change, then STOP)

```
CHANGE:
ISSUE CONFIRMED: yes/no, as originally described or different — explain

SCOPE: which vertical(s)/file(s) this touched, and confirmation nothing
  outside that scope was modified

RELATED CLOUD FUNCTION LOGIC: found / not found — where checked

SECURITY RULES: rules text was / was not provided for this task — impact
  assessed if provided / flagged as unverified if not — N/A if no
  schema/field/path change was made

FILES MODIFIED:
DIFF (literal before/after):

VALIDATION: node --check result / </style> count / Cyrillic scan result /
  diff reviewed

RISK ASSESSMENT: what could this break, for whom, and how would you know

TARGET PROJECT: ada-sports-main (production) or ada-handball (test) — for
  any task that reads/writes Firestore directly (scripts, function deploys)

RECOMMENDATION: Proceed / Requires review / Blocked
```

## What NOT to do without explicit sign-off

- Do not rename any existing field, collection, or document path.
- Do not touch `functions/index.js`'s athlete/org lifecycle logic without
  explicit instruction and extra scrutiny.
- Do not introduce a new dependency, build step, or framework.
- Do not run any script or deploy any function without first confirming
  which Firebase project (`ada-sports-main` vs `ada-handball`) it targets.
- Do not extend a fix or feature beyond the vertical(s) explicitly named.

## Open follow-ups

Not urgent, not yet scoped into a task — flagged here so they aren't lost,
not fixed by writing them down.

- **Orphaned assistant docs on head-coach deletion**: when a head coach
  deletes their account, `deleteCoachAccount` (`functions/index.js`) does
  not touch their assistants' `users` docs — they are left behind with a
  dead `coachId` and `orgId` (the `orgs/{orgId}` doc is removed by
  `onUserDeleted`). Such an assistant can still log in but sees nothing.
  Not yet scoped; needs a decision on delete-vs-detach.
- **Drop the `assistants` `arrayRemove` from `removeAssistantCoach`**
  (`functions/index.js` ~lines 588 comment, 619-626) the next time functions
  are deployed anyway; and run `scripts/cleanup-assistants-array.js`
  (dry-run first) against each project to clear stale values.
- **The low-exposure DST batch, confirmed real but not yet fixed**:
  `wizComputePlan()`'s `dateToWeek()` on Squash/Fencing/IG desktop (still
  raw-ms, unlike Handball's/Team-Sport's already-fixed equivalent);
  `computeCurrentWeek()`/`computeCurrentSeasonWeek()`/`changeWeek()` —
  **UPDATE 2 November 2026: all three functions are now fixed in all six
  verticals — see "Current-Week and Week-Navigation Date Fixes". The defect was also wider than
  "narrow midnight-adjacent": it was a whole-week error for non-Monday
  starts (desktop) and a wrong clamp at every time of day (`changeWeek`).**
  (Note the first item above also applies to the rebuilt Table-Tennis
  desktop: its `dateToWeek()` is IG's copy, still raw-ms.) Also in the
  batch: the `calcMonotony()`/`calcStrain()`/7- and 14-day chart loops
  (`Date.now()-i*86400000`); the "acuteTL" line (pairs a raw, non-midnight
  `Date.now()` against a UTC-midnight checkin date — a different,
  previously-unflagged line from `calcACWR()`, which is safe); and
  `athlete.html`'s `seasonMaxOffset`/`checkinsEndISO` forward-shift lines.
  All confirmed vulnerable in principle; none executed to failure with the
  same rigor as the fixed locations above, and none fixed yet.
- **Handball's `syncCampEvents()`/`syncCalendarToSeason()` still carry
  vestigial `existingBefore`/`branch`/`weeksForCamp` variables** left
  behind when `[DEBUG-MARKER]` logging was stripped — confirmed inert
  (execution-tested identically with or without them), not cleaned up
  because doing so would have gone beyond "only log lines changed" in
  that task's own diff requirement. Team-Sport's equivalent functions
  don't have this debris (debug logging was never added there).
- **Duplicate top-level function names, confirmed present, not fixed**:
  `enterApp` in Squash's, Fencing's, and Handball's `coach-mobile.html`
  (re-confirmed 2 November 2026); `getCompetitionForDate` in Table-Tennis's
  `coach-desktop.html` **— gone: the rebuild replaced that file, and neither
  the rebuilt Table-Tennis nor Individual-General has any duplicate
  top-level function name in desktop or mobile.**
- **Mobile has no boot-time console logging anywhere (except Table-Tennis,
  as of 2 November 2026, which has five `[ADA][mobile]` boot logs)** — every debugging
  session that needed to see what mobile actually loaded/computed on
  startup had to add temporary logging first. Worth a standing,
  low-noise boot log (season doc shape, resolved template target, weekIdx
  anchor) the next time mobile boot behavior needs investigating, so it
  doesn't have to be re-added from scratch each time.
- **`getWeekIdxForDate()`/`getWeekDates()`/`changeWeek()`/
  `computeCurrentSeasonWeek()` each re-derive their own Monday anchor
  inline** (parse season start, roll back to Monday, by hand, in four
  separate places per file) instead of sharing one helper the way desktop
  already shares `getSeasonMondayAnchor()`. Never consolidated because no
  task has touched all four at once — worth doing if a future date-logic
  task touches even two of them. (Partly changed 2 November 2026: in every
  vertical's mobile file `changeWeek()` and `computeCurrentSeasonWeek()` now
  call `getSeasonMondayAnchor()`; `getWeekIdxForDate()` and `getWeekDates()`
  still re-derive it inline.)
- **Table-Tennis's overall audit status — superseded 2 November 2026.**
  It was confirmed dormant (see "Structural facts") and had received only
  the mechanical DST fixes. It has since been rebuilt from Individual-
  General (see "Table-Tennis Rebuild"), so its rollout status for Season
  Templates, Session Templates (desktop only), the Structured Exercise
  Library (desktop + mobile), Team Daily Load (desktop only), Polar and
  Assistant Coach is now **present in code, identical to IG's, and
  unexercised in a browser** — not "unconfirmed" and not "confirmed
  working".
- **Table-Tennis go-live list** (details in "Table-Tennis Rebuild"): add a
  `table-tennis` option to `signup.html`; confirm rules and deployed
  functions on the target project; decide the competition result
  vocabulary; make sure `table-tennis/_backup_pre_rebuild/` is absent
  before any deploy (it was already absent on 2 November 2026 and was not
  removed by Claude); browser-test on `ada-handball`.
- **Table-Tennis review items**: the derived `comp` deload (`tactical` for
  `sparring`) is approved but has not been looked at by a coach; the
  hard-coded demo nutrition card (`UH`/`Masti`, Serbian labels, fake
  numbers) ships in every vertical's athlete page; `WIZ_DUR_DEFAULTS.
  precomp` (2) differs from the old Table-Tennis value (3) by decision;
  the mobile briefing screen stays dropped by decision.
- **Remaining date work after the 2 November 2026 fixes**: the
  three current-week / week-navigation functions are done in all six
  verticals. Still raw-ms and untouched: `wizComputePlan()`'s
  `dateToWeek()` in Squash, Fencing, IG and Table-Tennis desktop;
  `jumpToWeek()`'s `Math.round(... / 604800000)` (tolerant of the DST hour,
  so low risk, but raw-ms); the `calcMonotony()`/`calcStrain()`/chart loops
  and the "acuteTL" line; `athlete.html`'s forward-shift lines
  (`seasonMaxOffset`, `checkinsEndISO`) in every vertical. Extend
  `scripts/date-tests/` to cover each before fixing it. One fix at a time,
  per "Change discipline".
- **Control baselines are frozen.** `scripts/date-tests/baseline/*.pre-fix.js`
  deliberately hold the *defective* functions; if someone "fixes" them the
  control stops proving the harness detects the bug (`run-all.js` then
  reports `NOT DETECTED`).
- **The execution harnesses are now saved in the repo**
  (`scripts/date-tests/`, 2 November 2026) — resolved. Gaps: they cover the
  current-week / week-navigation functions (all verticals) and the season-
  resolution / date-mapping paths (IG/Table-Tennis shape only); there is no
  runner wired into any CI, it is a manual `node` command; and only
  Europe/Budapest and UTC can be executed in this sandbox.
- **Athlete-side season resolution limitations** (session-pinned fallback,
  coach changes seen only after reload, deleted assigned template shows an
  empty plan) — see "Athlete-Side Season Resolution…"; unscoped.
- **Squash/Fencing/Handball `athlete.html` have no memoized resolver**
  (they re-resolve per load); IG/Team-Sport/Table-Tennis do. Whether they
  should converge is undecided.
- **IG's `coach-mobile.html` still lacks Session Templates, Team Daily
  Load and one of two Polar provenance call sites** (unchanged from the
  sections above; Table-Tennis inherits the same gaps).
- **The match-vs-camp multi-match-per-week limitation is still
  unsolved**: if two or more matches land on the same week,
  `weekEvents[w]`/`matchResults[w]` can only hold one, and the last match
  processed wins. Explicitly out of scope for the marker-conflict work
  above, and still out of scope.
- **No week-level match banner exists in the team verticals' microcycle
  detail view** — the Competition/Camp banner there has no match
  equivalent, so a scheduled match shows its badge/dot on the season grid
  but no banner when a coach opens that week's detail panel. Noticed
  during the marker-conflict work, not fixed (out of scope for that task).
- **Production migration checklist**, none of these have been confirmed
  done against `ada-sports-main`:
  - Individual-General's and Team-Sport's Season Templates Stage B
    migration status in production — confirmed shipped in code, not
    confirmed rolled out to any real org.
  - Whether the `exercisesBuiltin: allow read: if isSignedIn();` rule
    change has actually been published to `ada-sports-main`'s live rules
    (rules aren't version-controlled here — always ask for the current
    pasted-in text rather than assuming this shipped everywhere the code
    did), and whether any other rules-adjacent comment in the live rules
    text is now stale the way the `lookupAssistantCoachByInviteCode` code
    comment was.
  - Run `firebase functions:list` against `ada-sports-main` before
    assuming any function discussed in this file is deployed there —
    this file's Cloud Functions notes are about `ada-handball` only and
    have never been checked against production.
  - Whether any org still has documents under the removed, free-text
    `exerciseLibrary/{orgId}/items/{id}` shape — the dual-subcollection
    rules support was kept specifically because this was never confirmed
    empty.
  - The local `firebase-config.test.js`/`firebase-config.js` swap must be
    reverted as a group before shipping anything — confirm no file was
    left pointed at `ada-handball`. **As of 2 November 2026 that group
    includes `table-tennis/athlete.html`, `coach-desktop.html` and
    `coach-mobile.html`**, which were moved from `firebase-config.js` to
    `firebase-config.test.js` (in one pass, with `login.html` and
    `signup.html` already on the test config) as the first step of the
    Table-Tennis rebuild; the rebuilt pages inherited the test line from
    IG. `sw.js` also precaches `/assets/firebase-config.js` (the
    production config) — unchanged, and independent of which config a page
    loads.
  - Whether any real Team-Sport or Handball org has non-empty
    `competitions[]` data predating the Competition-UI removal — the
    removal was built to leave such data untouched and its read/display
    logic inert, but no live org has actually been checked.
  - Whether any session is currently filed under the wrong
    `microcycles/week_N` document from before the DST/boundary fixes
    above landed — those fixes stop new mis-filing, they don't find or
    repair what's already wrong.
