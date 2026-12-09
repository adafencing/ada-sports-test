# Team Saudi Attendance — standalone site

The hub's Attendance app (`fencing-hub/attendance/`) packaged as its own Netlify site, built from this
repo. Same Firebase project, same auth gate, same `attendance/{orgId}/records` data. **No source is
duplicated**: `build.js` copies the pages and shared assets into `dist/` at build time. The hub at
`/fencing-hub/attendance/` is unaffected.

## Files here
| File | Purpose |
|---|---|
| `build.js` | Node built-ins only. Copies files into `dist/` at the same paths, injects `window.ADA_APP_HOME` into the **copies**, optionally swaps the Firebase config, and fails if any local reference in `dist/` does not resolve. |
| `netlify.toml` | `publish = "dist"`, `command = "node build.js"`, `/` and `/fencing-hub/` -> `/fencing-hub/attendance/` (302), no-cache for `/sw.js`, noindex. |
| `login.html` | Email + password sign-in, forgot password. No sign-up (accounts are created in ADA). Honours `?next=` for paths under `/fencing-hub/attendance/` only. |
| `site.webmanifest`, `sw.js`, `icons/` | PWA: name "Team Saudi Attendance", start `/fencing-hub/attendance/`, theme `#204F35`. `make-icons.ps1` regenerates `icons/` from `assets/team-saudi-logo.png` (one-time, Windows). |
| `serve.local.json` | Mirrors the redirects (cleanUrls is limited to `/fencing-hub/**` so `serve` resolves directory indexes without rewriting `/login.html`) for local testing only (not deployed). |

## How the standalone behaviour works
`assets/auth-gate.js` has a small hook: if `window.ADA_APP_HOME` is set, a signed-out user goes to
`/login.html?next=<path>`, and a role/discipline mismatch shows "This app is for coaches" (with a Sign
out button) instead of redirecting to ADA pages that do not exist here. With it unset the gate behaves
exactly as before. `node scripts/test-auth-gate.js` checks both modes (and compares against the frozen
pre-hook gate in `scripts/fixtures/`).

## Netlify setup
New site -> same repo -> **Base directory `apps/attendance`** (build command and publish dir come from `netlify.toml`).

## Cache-busting

The shared hub files (`hub-i18n.js`, `hub-constants.js`, `hub.css`) are referenced as `?v=<8-char content hash>` in the pages and in both `sw.js` precache lists. After changing hub-i18n.js, hub-constants.js or hub.css, run `node scripts/stamp-assets.js`. `build.js` runs it too (so a build never ships stale hashes); `node scripts/stamp-assets.js --check` fails if anything is stale.

## Build and test locally
```
node apps/attendance/build.js
npx serve apps/attendance/dist -l 5600 -c ../serve.local.json
# open http://localhost:5600/  (redirects to /fencing-hub/attendance/, then to /login.html?next=... when signed out)
```

## Firebase project
Default: `ada-handball` (test) via `assets/firebase-config.test.js`.
To switch **this site only** to production, set `ADA_FIREBASE=production` in this Netlify site's
environment variables and redeploy (uses `assets/firebase-config.js`, `ada-sports-main`). The hub is untouched.
Before switching, confirm on `ada-sports-main`:
- the `attendance/{orgId}/records` Firestore rules are published (rules are not in this repo);
- the new site's domain is in Firebase Auth -> Authorized domains, and the web API key has no referrer restriction that excludes it;
- the org's users, `seasonTemplates` and `users` docs exist there.
Sign-in state is per origin: coaches sign in once on this site even if already signed in on the main one.
