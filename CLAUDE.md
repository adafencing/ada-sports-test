# ADA Sports — Working Rules for Claude Code

This is a **live, in-production application** with real coaches and athletes. If anything here conflicts with a request, this file wins — stop and ask.
Long history, finished-task notes and per-feature detail live in `docs/notes.md` (an archive: re-verify against live files before trusting it).

## Testing rules

- After a change, run ONLY the affected area: `node scripts/run-tests.js --fast <area>` (areas: attendance, periodization, performance, profiles, ada, hub-home, rules, scripts; `--list` shows what each runs). One area unless the change spans more.
- `--full` only before a push, or when asked.
- Don't re-run suites that already passed.
- A suite that fails under parallel load and passes alone is **reported, not investigated** (the runner marks it `FLAKY under load`).
- Report format (last message): what changed, the test summary line, anything the user must decide — no long lists. For code changes also give the Fix Report (below) unless the user asked for a short report.

## Why this repo is different

- Real Firestore data, real Firebase project `ada-sports-main` (production). Test project: ID `ada-handball` (display name "ADA Sports TEST"; the ID is historical, unrelated to the handball vertical). Local testing swaps which `assets/firebase-config*.js` is loaded.
- **Before any write-capable action (script, function deploy, rules publish) confirm which project is targeted. Never assume production; never assume test. Ask if not stated.**
- **Config swap is by group, never file-by-file.** `login.html`, `signup.html`, `teamsaudi/index.html`, `teamsaudi/signup.html` and every page a coach/athlete can land on from it (each touched vertical's `coach-desktop.html`/`coach-mobile.html`/`athlete.html`) must load the SAME config at the same time — each page inits its own Auth, and a session on one project is invisible on another (mismatch = a credential-free redirect loop between login and the app). Confirm the resolved `projectId` via `curl` through the running local server before login testing; revert the whole group together once testing is complete. `sw.js` precaches `/assets/firebase-config.js` (production) independently.
- A mistake here can break something a coach or athlete is using today.

## Architecture

- Plain HTML/JS, Firebase **v10 compat SDK** (`db.collection('x').doc('y')`). Never introduce modular-SDK syntax into a compat file.
- **Six verticals** (`fencing/`, `handball/`, `individual-general/` (IG), `squash/`, `table-tennis/`, `team-sport/`), each with independent `athlete.html` / `coach-desktop.html` / `coach-mobile.html`. Logic is deliberately duplicated per vertical; never assume one vertical's code matches another's — check the file.
- **`squash` is the pilot vertical**: build and prove there first. Don't extend a change to other verticals unless asked; when asked, check each target's actual code first.
- Team sports (Handball, Team-Sport) use `matchCalendar`; individual sports (Squash, Fencing, IG, Table-Tennis) use `competitions`. Intentional — never rename one to match the other. For team sports the Match Calendar *is* the competition (Competition UI removed; `competitions[]` data left inert; do not re-add a "Competition / Game" popup option).
- **`table-tennis` is dormant**: its three pages are a copy of IG's (rebuilt 2 Nov 2026), never loaded in a browser against a real org; `signup.html` has no `table-tennis` option. Go-live needs: signup option, rules + functions confirmed on the target project, a decision on the competition result vocabulary (currently IG's round list), `table-tennis/_backup_pre_rebuild/` absent before deploy, browser testing on `ada-handball`.
- **Fencing weeks run Sunday–Saturday (`WEEK_START = 0`), weekend Fri + Sat.** Other sports use Monday weeks.
- Fencing `athlete.html` calls `lookupCoachByInviteCode` inline (no `clbLookupCoachFn` wrapper, unlike the other verticals). Don't "fix" this unless asked.
- **Firestore rules live in the repo: `firestore.rules` (root) is the source of truth; the Console of each project must match it (publish by pasting that file).** Check the file, not memory, when a task touches a field or path; ask the user only whether a project's published rules are current. Rules are not filters: a list query must structurally match the rule's own field comparison (e.g. `loadTimData()` queries `users` by `orgId` then filters client-side).
- `functions/index.js` holds real transactional logic (signup counters, org/athlete lifecycle, cascading deletes, encrypted Polar tokens). Change with extra scrutiny; deploy is a manual `firebase deploy --only functions` by the user. Run `firebase functions:list` against the target project before assuming a function is deployed (`ada-handball` is known to lack `checkInviteCodesAvailable`, `onUserCreated`/`onUserUpdated` and the Polar functions; production unchecked).
- A PIE integration is planned but not started; no PIE code or docs exist.

## Season plans (`seasonTemplates`, `athleteSeasonOverrides`) — NOT the same as `sessionTemplates`

- Collections: `seasonTemplates/{orgId}/templates/{id}` (+ `microcycles/week_N`), `athleteSeasonOverrides/{athleteUid}` (+ `microcycles`), legacy singleton `seasons/{orgId}`. `currentSeasonTarget` + `seasonDocRef(db, target)` resolve `kind` `'template'` / `'legacy'` / `'override'`; every season/microcycle read+write goes through it.
- Full Stage A+B (templates CRUD, fork-to-override, Select Athlete banner) in Squash, Fencing, IG (and Table-Tennis copy). **Handball and Team-Sport are different by design**: only `weekPhases` + microcycles are template/override-scoped; team-level fields (`weekEvents`/`competitions`/`camps`/`matchCalendar`/`matchResults`/`matchStats`/season dates) always stay on `seasons/{orgId}`, read/written directly, never via `seasonDocRef()` (`saveMatches()`/`saveMatchStats()` must never be redirected). Don't simplify one shape to match the other.
- Per-athlete resolution everywhere: `athleteSeasonOverrides/{uid}` if present → `users/{uid}.templateId` → org `isDefault` template → legacy singleton. Coach side with nothing resolvable: clear `alert()`, no silent default.
- Override fork is deliberately one-way (no un-fork).
- **`coach-mobile.html` (all verticals) resolves once at load to the org default template (or legacy) — no override switching, no Select Athlete UI. EXCEPTION: `fencing/coach-mobile.html` HAS an athlete mode (an "Individual plan" dropdown of the athletes with an individual plan, `enterAthleteMode`, its own `saveAthleteSeason` / `saveAthleteDay` writing `athleteAdjustments`); AdjCore comes from `hub-planned.js` (the three AdjCore source copies are hub-planned.js, coach-desktop.html, athlete.html).** Handball/Team-Sport mobile read team fields from `seasons/{orgId}` and only `weekPhases`/microcycles through `seasonDocRef()`.
- Athlete side: `resolveAthleteSeasonRef()` (IG/Team-Sport/Table-Tennis memoize it per `orgId|uid` for the page session). Known limits, unfixed: result pinned for the session (including a legacy fallback), coach changes seen only after athlete reload, a deleted assigned template shows an empty plan.
- Option B markers: `weekEvents[w]` can hold `{type:'both', …}` (competition+camp; for team sports match+camp with `calId`/`campId`). Sync functions merge and self-clear to the surviving half; quick-edit popup has independent clear buttons. Known unsolved: two matches in one week → last wins.

## Session Templates, Exercise Library, Athlete exercise logging

- `sessionTemplates/{orgId}/items/{id}` — reusable single-session presets (Squash, Fencing, Handball, IG desktop only, Team-Sport). Doc: `{name, type, duration, rpe, label, createdAt, updatedAt, createdBy, exercises[]}`; save/load are independent deep copies (`Object.assign({}, ex)`).
- `exerciseLibrary/{orgId}/exercises/{id}` — coach-owned structured library (all five non-dormant verticals; desktop + mobile except where noted). The rules block also supports legacy `/items/{id}` (removed free-text version, never confirmed empty) — before changing it, check what every vertical reads/writes. `exercisesBuiltin/{id}` is a global admin-seeded catalog (`scripts/seed-exercises-builtin.js`), readable by any signed-in user, write Admin-SDK only. Session `exercises` arrays are independent snapshots.
- Handball mobile `openSessEditor(editIdx, dateISO)` edits per-session via `editingIdx`; Squash/Fencing mobile edit only the day's first session. Don't port one over another.
- **Athlete logging is a different system from the coach builder**: coach `sessExercises` = one prescription per exercise; athlete `_planFormExercises` = a log with `sets:[]` (`reps, weightKg, restSec, completed`). Coach targets only *seed* sets (`seedPlanFormExercisesFromPlanned`; editing a logged session uses `seedPlanFormExercisesFromLogged`). Two-tab picker (Built-in / Custom); deliberately no My Library tab (private to coach). `pfGroupLetter()` is a required dependency.
- Per-session Edit/Delete use the real array index (`openPlanForm(day,true,false,idx)`, `deletePlanLogSession(day,idx)`); a day-level Edit/Delete is a regression. `deletePlanLogSession()` must write the real post-splice data into the local cache (never just `delete` the key). IG/Team-Sport use `renderPlan()` and have no `_allCheckins` cache (accepted: stale overlaid fields after delete until reload). Squash uses its own preload cache — not a reference for this function.
- `submitPlanLog()` must persist `exercises` (`exercisesFinal`) — IG once shipped a UI that never saved it.
- Team Daily Load (`athleteDailyAU`, `computeTeamDailyLoad`, `loadTeamDailyLoad`, `.mc-vtl-bar*`): Squash, Handball, Team-Sport (desktop + mobile), IG/Table-Tennis desktop only. Polar integration (`connectPolar`, `polarPendingMatches`, Polar Cloud Functions, HR-zone chart): Squash, Fencing, IG, Team-Sport, Table-Tennis copy; IG mobile has the provenance label at one of two sites.
- Competition result vocabulary: Squash, Fencing, IG, Table-Tennis use the round list (`Final, Top 4, Top 8, Round 16 … Round 256`) for Target and Reported Result, with `getCompResultOutcome()` on Squash/Fencing desktop only; Handball/Team-Sport use W/D/L. Old stored values are never mutated; they render as `unrated`/blank.

## Assistant coach role

- `role: 'assistantCoach'` on `users/{uid}`; the head coach has `assistantInviteCode` (generated by `generateAssistantInviteCode`). An assistant has no `assignedAthletes`, so the existing "no `assignedAthletes` → query by orgId" fallback shows the full roster.
- Management UI (Settings role display, assistant code section for head coaches, `loadAssistantList()`, `removeAssistant`, role-branched account deletion) in Squash, Handball, IG, Team-Sport. **`loadAssistantList()` queries `users` where `orgId==myOrgId() && role=='assistantCoach'` — that live query is the only source of truth.** The `users/{head}.assistants` array is removed from code and must not be re-added (stale values may remain in production docs; `scripts/cleanup-assistants-array.js` — dry-run by default, `--project` required, `--apply --confirm-project=<id>` — not yet run anywhere; `removeAssistantCoach` still has a harmless `arrayRemove` to drop at the next functions deploy).
- Signup path: `signup.html` has "Redeem assistant code" (also `?role=assistant`); required code, no self-org fallback, `lookupAssistantCoachByInviteCode` pre-auth, discipline inherited from the head coach, stored `role: 'assistantCoach'`. The three independent `buildDest()` copies (`login.html`, `signup.html`, `assets/auth-gate.js`) must each handle `assistantCoach`.
- `window.ADA_USER.assignedAthletes` is a boot-time snapshot: `refreshTimData()` and `loadTimCheckinsForMicro()` re-fetch the coach's `users/{uid}` first (five desktop verticals).

## Fencing

- **Team Saudi site (teamsaudi.netlify.app):** `/teamsaudi/` (sign in) and `/teamsaudi/signup.html` (Athlete | Assistant coach, sport fixed to fencing, a code from a coach of another sport is refused) are the ONLY sign-in/sign-up for fencing: auth-gate sends a signed-out fencing page to `/teamsaudi/?next=`, every fencing sign-out goes to `/teamsaudi/` (the standalone Attendance app keeps `/login.html`), hub sign-up links are `<origin>/teamsaudi/signup.html?role=&code=`, fencing/hub pages link `/teamsaudi/manifest.webmanifest` (name Team Saudi Fencing, short_name / iOS title TS Fencing, start_url `/teamsaudi/`). The logic is NOT duplicated: `assets/login-core.js` and `assets/signup-core.js` are the one implementation for `login.html`/`signup.html` AND the Team Saudi pages (optional `window.ADA_LOGIN_CFG` / `ADA_SIGNUP_CFG`: wording via `teamsaudi/ts-i18n.js`, `discipline`, `defaultRole`, `resetContinueUrl`); `test-auth-gate.js` extracts `buildDest`/`landing` from them. `netlify.toml` redirects `/` to `/teamsaudi/` (per repo, not per site: it would also hit an ADA site built from the same file). The domain must be in each Firebase project's Authorized domains for the password-reset continue URL (without it the mail is sent with no continue URL). Test: `scripts/browser-tests/teamsaudi.js`, `scripts/test-teamsaudi.js`.
- **Programmes are SOTC and Reserve.** Legacy `C`/`Academy` on `users/{uid}.programme` are READ as Reserve (`hubProgramme()`); `scripts/migrate-programme-reserve.js` (dry-run default, `--project`, `--apply --confirm-project=<id>`) rewrites them — **not run anywhere**. Rules still accept the legacy values; tighten them only AFTER the migration ran on every project (paste live rules first).
- **Attendance is decoupled from the training plan.** Two fixed sessions per day, "Training 1"/"Training 2" (AR تدريب 1/تدريب 2), record ids `{date}_t1`/`{date}_t2` (title `Training n`, type `fencing`) in `attendance/{org}/records`, on the hub Attendance page, the standalone app and coach mobile (`HubAtt.dayItems`). No templates/microcycles/plans are read. Every session lists ALL fencers in ONE grouped list (Senior · SOTC … U14 · Reserve, then Other) built by shared `HubAtt.groups`/`HubAtt.sorted` (the hub's programme toggle is gone; Reports keeps its Programme filter). Marks P/I/A (legacy L/E still display, count, and are kept on save). A save writes only the listed athletes' marks/lessons (merge keeps others'); the record has NO `programme` field; `teams` = union of the athletes' categories; `lessonLog` mirror kept. Old records (other ids like `_am_fencing`, `_day_*`, `_x_*`) are not converted: they show as extra chips with their stored title and stay editable. Reports/CSV/profile count ALL records of the period; no Fencing-vs-S&C split. The Weekly plan page shows only the week attendance total (no per-session tick/link); `?date=` deep link works, `?slot=` is gone. Each session is saved on its own, then locked (chip ✓, Edit).
- Report Register: legend shows P/I/A/Unmarked (L/E only when the period has such marks); two-row header grouped by day (weekday + dd/mm, then session `1`/`2`, old records AM/PM/time with a title tooltip); sessions ordered t1, t2, then old by time.
- **`fencing/coach-mobile.html` is five tabs** (Attendance, Training, Season, Athletes, Performance; last tab remembered per device), Fencing Hub style, EN/AR via `hub-i18n.js` (`mob.*`). Attendance and Athletes share one grouped list (`HubAtt.groups`; Athletes keeps its "N no check-in" summary); only Performance keeps the SOTC | Reserve filter. Header: title + subtitle left, EN | عربي pill and an initials-only profile circle right. Athlete detail owns one history entry (phone Back returns to the list); its recovery card is coach-facing. Removed from mobile (still on desktop/hub): Home/briefing, notes, injury editing, remove-athlete, IndPlan panel, camps modal (camps read-only), Publish/Draft, assistant-code UI. Training "Build week" is available (recommended 5+1, copy previous, week templates); session save/delete are per-index. English-only: competition-result labels and `EXERCISE_REC`. Test: `scripts/browser-tests/coach-mobile.js`. **The committed `coach-mobile.html` and its test are the source of truth — edit directly, never regenerate.**
- **Which plan a fencer is on (coach mobile, athlete app): `users.templateId` if that template exists, else the org default** (`HubPlanned.tplFor()`/`followedPlanId()`; `getAthletePlan(db, org, uid, team, date, templateId)` — `undefined` keeps the older team-field `pickTemplate` rule). Mobile Training/Season open on the org default (else first by name). `HubPlanned.getAthleteRange()` feeds the mobile load chart.
- **Desktop camps editable** (click a camp marker or a Camps-list row → "Edit camp" modal; head coach only via `campEditable()`; no notes field; English only). **Athlete-mode camps**: per-athlete `addCamps` (≤30), `skipCampIds` (≤60), `campOverrides` (≤60) in `athleteAdjustments/{org}/athletes/{uid}`; single reader `AdjCore.effectiveCamps(teamCamps, adj)` (byte-identical copies in `hub-planned.js`, `coach-desktop.html`, `athlete.html`); saves rebuild the three fields whole; `buildAthleteDoc` carries them so other saves never wipe them. Assistants/HPD view only.
- Fencing Hub assets: `fencing-hub/assets/hub-attendance.js` (`HubAtt`), `hub-planned.js` (`HubPlanned`, `AdjCore`), `hub-i18n.js` (`hubT`, `hubOpt`, `hubFmtDate`), `hub-constants.js`. Line endings differ per file (e.g. `fencing-hub/attendance/index.html` and `fencing/coach-mobile.html` are CRLF): preserve each file's EOL when editing.

## Invite / link codes

- ONE definition: `assets/invite-code.js` (`ADA_INVITE.LENGTH = 8`, `normalize` = trim + upper case + drop anything not A-Z0-9 + cut at 8, never padded, so older 6-character codes still resolve; `generate`; `clean`). Used by `signup.html` (athlete + assistant fields, `?code=` links, coach code generator) and `fencing/athlete.html` (Link to coach). Code inputs carry NO `maxlength` (a native limit would cut a pasted "ABCD 2345" before the handler strips the space). `functions/index.js` `ASSISTANT_CODE_LENGTH` must equal it (needs a manual functions deploy). Other verticals' `athlete.html` still carry their own `maxlength="8"` input and the old inline `toUpperCase().replace(...)`; `judo/`, `karate/`, `other/`, `tennis/` `athlete.html` still say `maxlength="6"` (not one of the six verticals; untouched). Test: `scripts/test-invite-code.js`.
- Hub athlete-groups save (`saveField`): a team change writes `{team, templateId}` in one update; if the project's published rules refuse that combined form (`permission-denied`), it retries as `{team}` then `{templateId}`. Errors name the failing field(s). Diagnosis tools: `scripts/diagnose-groups-save.js` (`npm --prefix scripts run diagnose:groups`, rules emulator), `scripts/diagnose-athlete-doc.console.js` (read-only hub console snippet).

## Dates and weeks (recurring bug class)

- **Local dates only**: `getFullYear()/getMonth()/getDate()`, never `toISOString().slice(0,10)`.
- Raw-ms date arithmetic breaks in two ways: (a) mixing midnight and noon-parsed operands at week boundaries; (b) dividing a raw ms difference by a fixed week length (off by one after DST changes). Use `daysBetweenLocalDates()` (present in every desktop and mobile file) and `setDate()` walks (`getSeasonMondayAnchor()` on desktop). `getWeeksForDateRange()` (mobile) builds boundaries with explicit `new Date(Y,M,D,12,0,0)`.
- Fixed in all six verticals (2 Nov 2026): `computeCurrentWeek()` (desktop), `computeCurrentSeasonWeek()` and `changeWeek()` (mobile). Athlete `loadWeekPlan()` computes `baseWeekIdx` from the Monday anchor with `daysBetweenLocalDates()`; the athlete app has a "Jump to week" select (`syncWeekSelect`, `jumpToWeekOffset`).
- **Execute date logic, don't just trace it**: run the shipped functions (extracted by `scripts/date-tests/`, README there; `node scripts/date-tests/run-all.js`; `season-harness.js`) at several times of day against an independent calendar-day reference, under `Europe/Budapest` and `UTC` (other named zones don't take effect in this sandbox). `scripts/date-tests/baseline/*.pre-fix.js` are frozen controls — never "fix" them.
- Existing data filed under a wrong `microcycles/week_N` before the fixes is not repaired.
- Still raw-ms, unfixed, low exposure: `wizComputePlan()`'s `dateToWeek()` (Squash, Fencing, IG, Table-Tennis desktop), `jumpToWeek()`'s `Math.round(…/604800000)`, `calcMonotony()`/`calcStrain()`/chart loops (`Date.now()-i*86400000`), the "acuteTL" line, athlete `seasonMaxOffset`/`checkinsEndISO`. Extend `scripts/date-tests/` before fixing each, one at a time.

## Known bug classes

- **Autosave without flush**: no debounced `autoSaveMicro()`-style write without flush-on-navigate. Current code writes immediately.
- **Delete-then-invalidate**: after a partial delete, write the real post-mutation shape into the cache before a no-fetch render.
- **Stale secondary surface**: when a data path changes, audit every file that reads/writes it (`coach-desktop`, `coach-mobile`, `athlete` are independent per vertical).
- **Partially ported feature**: a target vertical may already have part of a feature, or miss call sites of an earlier migration. Grep the actual file in both directions before porting.
- **UI built but never persisted**: confirm the field is in the actual Firestore write (or the doc after save+reload), not just in in-memory state.
- **Sparse test fixture**: an empty-looking week may just be unseeded; check seeded data covers the week being viewed.

## Investigation-first protocol

1. Confirm the issue still exists in the actual current file (not a summary or remembered line number).
2. Stay scoped to the vertical(s) named (usually squash only).
3. Search Cloud Function logic that might already handle the case.
4. If a field name, document shape or collection path is touched, read `firestore.rules` and update it in the same change.

## Change discipline

- Propose the exact diff first for anything non-trivial; for small, explicitly-directed fixes, implement and report the diff after.
- One change at a time; flag adjacent issues, don't fix them silently.
- Never fabricate a fallback: a missing field/doc is a real "no data" state.
- `{merge:true}` on all Firestore writes.
- `var` (not `const`/`let`) for module-level variables referenced by inline `onclick`/`onchange` attributes.
- Validation before delivering any HTML change: `node --check` on every extracted inline `<script>`; `</style>` count exactly 1 per file; Cyrillic/non-ASCII corruption scan (expect 0); diff review confirming only intended lines changed.
- **Shared hub assets are cache-busted by content hash** (`?v=<8 hex of SHA-256>`). After changing `hub-i18n.js`, `hub-constants.js`, `hub-attendance.js`, `hub.css` or similar, run `node scripts/stamp-assets.js` (`--check` exits 1 if stale; `apps/attendance/build.js` runs it too). Run `node scripts/check-i18n.js` after i18n changes.
- The test runner starts its own static servers on free ports, runs browser suites in parallel (`--workers N`, default 3) and the rules suites against one local emulator; it touches no Firebase project.
- **Dependency changes must be committed immediately** (the project is worked on from two machines).

## Required Fix Report format (code changes)

```
CHANGE:
ISSUE CONFIRMED: yes/no — as described or different
SCOPE: vertical(s)/file(s) touched; nothing outside modified
RELATED CLOUD FUNCTION LOGIC: found / not found — where checked
SECURITY RULES: provided / not provided — impact or "unverified"; N/A if no schema/field/path change
FILES MODIFIED:
DIFF (literal before/after):
VALIDATION: node --check / </style> count / Cyrillic scan / diff reviewed
RISK ASSESSMENT:
TARGET PROJECT: ada-sports-main or ada-handball (only for tasks that read/write Firestore)
RECOMMENDATION: Proceed / Requires review / Blocked
```

## Not without explicit sign-off

- Renaming any field, collection or document path.
- Touching `functions/index.js` athlete/org lifecycle logic.
- New dependencies, build steps or frameworks.
- Running any script or deploying any function before confirming the target project.
- Extending a fix beyond the named vertical(s).

## Open follow-ups (unscoped)

- Deleting a head coach leaves their assistants' `users` docs orphaned (dead `coachId`/`orgId`); needs a delete-vs-detach decision.
- Drop the `assistants` `arrayRemove` from `removeAssistantCoach` at the next functions deploy; run `cleanup-assistants-array.js` (dry-run first) per project.
- Handball's `syncCampEvents()`/`syncCalendarToSeason()` carry inert leftover variables (`existingBefore`, `branch`, `weeksForCamp`).
- Duplicate top-level `enterApp` in Squash/Fencing/Handball `coach-mobile.html`.
- `getWeekIdxForDate()`/`getWeekDates()` (mobile) still derive the Monday anchor inline instead of via `getSeasonMondayAnchor()`.
- Mobile has no standing boot log except Table-Tennis (`[ADA][mobile]`).
- Hard-coded demo nutrition card (`UH`/`Masti`, fake numbers) ships in every `athlete.html`.
- IG mobile lacks Session Templates, Team Daily Load and one Polar label site. No week-level match banner in team verticals' microcycle detail.
- Table-Tennis: derived `comp` deload (`tactical` for `sparring`) not coach-reviewed; `WIZ_DUR_DEFAULTS.precomp` is 2 (old value 3); mobile briefing screen stays dropped by decision.
- **Production checklist (none confirmed against `ada-sports-main`)**: IG/Team-Sport Season Templates migration status; whether `exercisesBuiltin` `allow read: if isSignedIn();` is published; `firebase functions:list` on production; any docs under removed `exerciseLibrary/{org}/items`; the config swap reverted as a group (`table-tennis/*`, `login.html`, `signup.html` currently on `firebase-config.test.js`); non-empty `competitions[]` on real Team-Sport/Handball orgs; sessions filed under wrong `week_N` before the date fixes.
