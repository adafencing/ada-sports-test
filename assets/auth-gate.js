/**
 * ADA Sports — Unified Auth Gate v3
 * Handles all roles: superadmin | admin | coach | assistantCoach | athlete | hpd (High Performance Director: the Fencing Hub only, read-only)
 * Single users/{uid} read with retry. Sets window.ADA_USER, fires ada:ready.
 * Replaces both auth-gate.js and coach-auth-gate.js.
 */
(function () {
  const auth = firebase.auth();
  const db   = firebase.firestore();

  // Offline data cache — lets the app open and show last-synced data with
  // no network, and queues writes to sync once back online. synchronizeTabs
  // matters because a coach can have two ADA tabs open at once.
  try {
    db.enablePersistence({ synchronizeTabs: true }).catch(function (err) {
      if (err.code !== 'failed-precondition' && err.code !== 'unimplemented') {
        console.warn('[ada] Firestore persistence not enabled:', err.code);
      }
    });
  } catch (e) {}

  // Loading overlay
  const overlay = document.createElement('div');
  overlay.id = 'ada-auth-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:#0A1409;display:flex;align-items:center;justify-content:center;z-index:9999;flex-direction:column;gap:12px';
  overlay.innerHTML = `
    <div style="width:36px;height:36px;border:3px solid rgba(255,255,255,0.1);border-top-color:#4ade80;border-radius:50%;animation:_ag_spin 0.8s linear infinite"></div>
    <div style="font-family:'IBM Plex Mono',monospace;font-size:0.72rem;color:#5A7A58">Loading...</div>
    <style>@keyframes _ag_spin{to{transform:rotate(360deg)}}</style>`;
  document.body.appendChild(overlay);

  async function getWithRetry(ref, retries, delayMs) {
    retries  = retries  || 3;
    delayMs  = delayMs  || 900;
    for (var i = 0; i < retries; i++) {
      var doc = await ref.get();
      if (doc.exists) return doc;
      if (i < retries - 1) await new Promise(function(r){ setTimeout(r, delayMs); });
    }
    return null;
  }

  // Compute correct destination — mirrors buildDest in login/index/signup
  function buildDest(role, discipline) {
    if (role === 'superadmin') return '/superadmin/';
    if (role === 'admin')      return '/admin/';
    if (role === 'athlete')    return '/' + (discipline||'other') + '/athlete.html';
    if (role === 'hpd')        return '/fencing-hub/';          // the HPD lives in the Fencing Hub only
    if (role === 'coach' || role === 'assistantCoach') {
      if (discipline === 'fencing' && role === 'assistantCoach') return '/fencing/coach-mobile.html';   // fencing assistant: the mobile coach app on any device (no Hub, no desktop app)
      if (discipline === 'fencing') return '/fencing-hub/';   // fencing head coach: the Fencing Hub first; every other sport unchanged
      var app = window.innerWidth <= 768 ? 'coach-mobile.html' : 'coach-desktop.html';
      return '/' + (discipline||'other') + '/' + app;
    }
    return '/login.html';
  }

  // Role + discipline → expected path check (prevents wrong-role or wrong-sport access)
  function allowedOnThisPage(role, discipline) {
    var path = window.location.pathname;
    if (role === 'superadmin') return path.indexOf('/superadmin/') === 0;
    if (role === 'admin')      return path.indexOf('/admin/')      === 0;
    // High Performance Director: /fencing-hub and /fencing-hub/... ONLY (never an ADA page of any sport, whatever the discipline field says)
    if (role === 'hpd')        return path === '/fencing-hub' || path.indexOf('/fencing-hub/') === 0;
    // Fencing role split (not in the standalone Attendance app): the Fencing Hub and fencing/coach-desktop.html are for the head coach (and the HPD, hub only).
    // An assistant coach works on fencing/coach-mobile.html only; an athlete never opens the desktop coach app. Anything else here falls through to the folder rule below.
    var inDesk = /^\/fencing\/coach-desktop(\.html)?$/.test(path);
    if (role === 'athlete' && (inDesk || /^\/fencing\/coach-mobile(\.html)?$/.test(path))) return false;   // an athlete never opens a fencing coach app (HPD: not in /fencing/ at all, so already sent to the Hub)
    if (role === 'assistantCoach' && !window.ADA_APP_HOME && (inDesk || path === '/fencing-hub' || path.indexOf('/fencing-hub/') === 0)) return false;   // the standalone Attendance app (ADA_APP_HOME) stays open to assistants
    // Coaches (head + assistant) and athletes must be inside their sport folder
    var sportFolder = '/' + (discipline||'other') + '/';
    if (role === 'coach' || role === 'assistantCoach') {
      // Coaches may also use their discipline's hub (e.g. /fencing-hub/). Athletes may not.
      var hub = '/' + (discipline||'other') + '-hub';
      return path.indexOf(sportFolder) === 0 || path === hub || path.indexOf(hub + '/') === 0;
    }
    if (role === 'athlete') return path.indexOf(sportFolder) === 0;
    return false;
  }

  // Standalone-app hook. A host page (e.g. the standalone Attendance site)
  // can set window.ADA_APP_HOME before this script runs. Then: signed-out
  // users go to /login.html?next=<current path>, and a role/discipline
  // mismatch shows a "coaches only" screen instead of redirecting into ADA
  // pages that don't exist on that site. With ADA_APP_HOME unset, none of
  // this runs and behaviour is exactly as before.
  function goLogin() {
    if (window.ADA_APP_HOME) {
      window.location.href = '/login.html?next=' +
        encodeURIComponent(window.location.pathname + window.location.search);
    } else if (/^\/fencing(-hub)?(\/|$)/.test(window.location.pathname)) {
      // a fencing page (ADA deep link, hub page): the Team Saudi sign-in page sends the user back here when the path is allowed for them (it runs assets/login-core.js, as login.html does)
      window.location.href = '/teamsaudi/?next=' + encodeURIComponent(window.location.pathname + window.location.search + window.location.hash);
    } else {
      window.location.href = '/login.html';
    }
  }

  // Translated when the host page loaded fencing-hub/assets/hub-i18n.js (hubT); plain English otherwise.
  function gateText(key, fallback, vars) {
    if (typeof window.hubT === 'function') { var v = window.hubT(key, vars); if (v !== key) return v; }
    return fallback;
  }

  function showCoachesOnly(email, hubLink) {
    overlay.style.cssText = 'position:fixed;inset:0;background:#14301F;display:flex;align-items:center;justify-content:center;z-index:9999;flex-direction:column;gap:14px;padding:24px;text-align:center;font-family:Inter,system-ui,sans-serif;color:#fff';
    overlay.innerHTML = '';
    var h = document.createElement('div');
    h.style.cssText = 'font-size:1.25rem;font-weight:700';
    h.textContent = gateText('common.coachesOnly', 'This app is for coaches');
    var p = document.createElement('div');
    p.style.cssText = 'font-size:.9rem;opacity:.85;max-width:360px';
    p.textContent = (email ? gateText('common.signedInAs', 'Signed in as ' + email + '.', { email: email }) + ' ' : '') +
      gateText('common.useCoachAccount', 'Please sign in with a coach or assistant coach account.');
    var b = document.createElement('button');
    b.type = 'button';
    b.style.cssText = 'min-height:44px;padding:0 20px;border:0;border-radius:10px;background:#67C29A;color:#14301F;font-weight:700;font-size:.9rem;cursor:pointer';
    b.textContent = gateText('common.signOut', 'Sign out');
    b.addEventListener('click', function () {
      auth.signOut().then(goLogin, goLogin);
    });
    overlay.appendChild(h); overlay.appendChild(p);
    if (hubLink) {                                   // the HPD has no use for the standalone app: point to the Fencing Hub
      var a = document.createElement('a');
      a.href = window.ADA_HUB_URL || '/fencing-hub/';
      a.style.cssText = 'display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:10px;background:#fff;color:#14301F;font-weight:700;font-size:.9rem;text-decoration:none';
      a.textContent = gateText('common.hpdHubLink', 'Open the Fencing Hub');
      overlay.appendChild(a);
    }
    overlay.appendChild(b);
  }

  auth.onAuthStateChanged(async function(user) {
    if (!user) {
      if (window.ADA_SIGNING_OUT) return;     // the hub's Sign out button navigates itself once the sign-out is done
      goLogin();
      return;
    }

    try {
      var userDoc = await getWithRetry(db.collection('users').doc(user.uid));

      if (!userDoc || !userDoc.exists) {
        await auth.signOut();
        goLogin();
        return;
      }

      var ud   = userDoc.data();
      var role = ud.role;

      // The HPD never uses the standalone Attendance app: the existing "coaches only" screen, with a link to the hub
      if (role === 'hpd' && window.ADA_APP_HOME) { showCoachesOnly(ud.email || user.email || '', true); return; }

      // Redirect if on wrong app or wrong sport folder
      if (!allowedOnThisPage(role, ud.discipline)) {
        if (window.ADA_APP_HOME) { showCoachesOnly(ud.email || user.email || ''); return; }
        window.location.href = buildDest(role, ud.discipline);
        return;
      }

      // Build ADA_USER — superset of all role fields
      window.ADA_USER = {
        uid:      user.uid,
        email:    ud.email    || user.email || '',
        name:     ud.name     || '',
        role:     role,
        orgId:    ud.orgId    || '',
        orgName:  ud.orgName  || '',
        teamId:   ud.teamId   || null,
        teamName: ud.teamName || '',
        // Roster assignment for coaches/staff — array of athlete uids, or null if unset
        assignedAthletes: Array.isArray(ud.assignedAthletes) ? ud.assignedAthletes : null,
        // Coach/staff context (discipline: kata/kumite/both, coachRole: Head Coach/etc.)
        discipline: ud.discipline || null,
        coachRole:  ud.coachRole  || null,
        inviteCode: ud.inviteCode  || null,
        coachId:    ud.coachId     || null,
        // Assistant-coach feature: assistantInviteCode + assistantInviteCodeCreatedAt
        // live on the HEAD coach's own doc (set by generateAssistantInviteCode in
        // functions/index.js). Null for athletes, assistants themselves, and any
        // head coach who hasn't generated a code yet. (The old `assistants` uid
        // array was never populated and has been removed — list assistants by
        // querying users on orgId + role, as loadAssistantList() does.)
        assistantInviteCode: ud.assistantInviteCode || null,
        // Per-account onboarding flag (Firestore-backed, NOT localStorage —
        // a browser-local flag would incorrectly apply to every account that
        // ever signs in on that browser, not just the one that dismissed it)
        onboarded:  ud.onboarded === true
      };

      // Expose db globally (coach-desktop.html uses window.db)
      window.db = db;

      overlay.remove();
      window.dispatchEvent(new CustomEvent('ada:ready', { detail: window.ADA_USER }));

    } catch (e) {
      console.error('Auth gate error:', e);
      overlay.remove();
      window.dispatchEvent(new CustomEvent('ada:ready', { detail: { error: true } }));
    }
  });
})();
