/* Sign-up logic shared by signup.html and teamsaudi/signup.html (same element ids; the host page loads firebase, firebase-config*, invite-code.js and calls initializeApp first).
   Optional window.ADA_SIGNUP_CFG: { t(key) -> text or undefined (translations), discipline: 'fencing' (fixes the sport: a code from a coach of another sport is not accepted),
   defaultRole: 'athlete' | 'assistantCoach' | 'coach' }. Without it this is exactly the ADA page. */
var SIGNUP_CFG = window.ADA_SIGNUP_CFG || {};
function ST(key, en, vars) {
  var v = typeof SIGNUP_CFG.t === 'function' ? SIGNUP_CFG.t(key, vars) : undefined;
  return v == null || v === key ? en : v;
}
function togglePw(id, btn){
  var input = document.getElementById(id);
  if(!input) return;
  var show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.innerHTML = show
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
    : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
}

(function(){
  var auth = firebase.auth();
  var db   = firebase.firestore();
  try {
    db.enablePersistence({ synchronizeTabs: true }).catch(function (err) {
      if (err.code !== 'failed-precondition' && err.code !== 'unimplemented') {
        console.warn('[ada] Firestore persistence not enabled:', err.code);
      }
    });
  } catch (e) {}

  var role = 'coach'; // 'coach' | 'athlete' | 'assistantCoach'
  var FIXED_DISC = SIGNUP_CFG.discipline || null;   // Team Saudi: always fencing
  window._selectedDiscipline = FIXED_DISC;
  var tabCoach   = document.getElementById('tab-coach');
  var tabAthlete = document.getElementById('tab-athlete');
  var tabAssistant = document.getElementById('tab-assistant');   // only the Team Saudi page has this tab
  var codeField  = document.getElementById('code-field');
  var codeInput  = document.getElementById('f-code');
  var codeStatus = document.getElementById('code-status');
  var formError  = document.getElementById('form-error');
  var submitBtn  = document.getElementById('submit-btn');
  var form       = document.getElementById('signup-form');

  var assistantLink      = document.getElementById('assistant-toggle-link');
  var assistantCodeField = document.getElementById('assistant-code-field');
  var assistantCodeInput = document.getElementById('f-assistant-code');
  var assistantCodeStatus = document.getElementById('assistant-code-status');

  var resolvedCoach = null; // {uid, orgId, discipline} once a valid code is confirmed
  var resolvedAssistantCoach = null; // {uid, orgId, name, discipline} once a valid assistant invite code is confirmed

  // Invite-code lookups go through a Cloud Function, not a direct Firestore
  // query — the visitor isn't signed in yet at this point in the flow, and
  // Firestore rules correctly require auth for list queries on `users`.
  // Region must match where lookupCoachByInviteCode is deployed.
  var lookupCoachFn = firebase.app().functions('asia-southeast1')
    .httpsCallable('lookupCoachByInviteCode');
  var checkCodesFn = firebase.app().functions('asia-southeast1')
    .httpsCallable('checkInviteCodesAvailable');
  // Same pre-auth-callable pattern as lookupCoachFn — resolves an assistant's
  // invite code to the head coach's {uid, orgId, name, discipline} before the
  // assistant has a Firebase Auth account yet.
  var lookupAssistantCoachFn = firebase.app().functions('asia-southeast1')
    .httpsCallable('lookupAssistantCoachByInviteCode');

  async function lookupCoach(code){
    try {
      var res = await lookupCoachFn({ code: code });
      return res.data; // { found: true, uid, orgId, name, discipline } or { found: false }
    } catch(e){
      console.error('lookupCoach failed:', e);
      return { found: false, error: true };
    }
  }

  async function lookupAssistantCoach(code){
    try {
      var res = await lookupAssistantCoachFn({ code: code });
      return res.data; // { found: true, uid, orgId, name, discipline } or { found: false }
    } catch(e){
      console.error('lookupAssistantCoach failed:', e);
      return { found: false, error: true };
    }
  }

  function buildDest(role, discipline) {
    if (role === 'admin')      return '/admin/';
    if (role === 'superadmin') return '/superadmin/';
    if (role === 'athlete')    return '/' + (discipline||'individual-general') + '/athlete.html';
    if (role === 'coach' || role === 'assistantCoach') {
      if (discipline === 'fencing' && role === 'assistantCoach') return '/fencing/coach-mobile.html';   // same landing rule as login.html: a fencing assistant uses the mobile coach app
      if (discipline === 'fencing') return '/fencing-hub/';   // same landing rule as login.html: the fencing head coach starts in the Fencing Hub
      var app = window.innerWidth <= 768 ? 'coach-mobile.html' : 'coach-desktop.html';
      return '/' + (discipline||'individual-general') + '/' + app;
    }
    return '/login.html';
  }

  function resetDisciplineUI() {
    window._selectedDiscipline = FIXED_DISC;
    resolvedCoach = null;
    resolvedAssistantCoach = null;
    var sel = document.getElementById('sport-select');
    sel.value = '';
    sel.disabled = false;
    document.getElementById('sport-inherited').style.display = 'none';
  }

  function setRole(r){
    role = r;
    if (tabCoach) tabCoach.classList.toggle('active', r === 'coach');
    tabAthlete.classList.toggle('active', r === 'athlete');
    if (tabAssistant) tabAssistant.classList.toggle('active', r === 'assistantCoach');
    codeField.style.display = (r === 'athlete') ? 'block' : 'none';
    assistantCodeField.style.display = (r === 'assistantCoach') ? 'block' : 'none';
    resetDisciplineUI();
    hideError();
  }
  if (tabCoach) tabCoach.addEventListener('click', function(){ setRole('coach'); });
  if (tabAssistant) tabAssistant.addEventListener('click', function(){ setRole('assistantCoach'); });
  tabAthlete.addEventListener('click', function(){ setRole('athlete'); });
  if (assistantLink) assistantLink.addEventListener('click', function(e){ e.preventDefault(); setRole('assistantCoach'); });

  // Canonical query-param for a head coach's shared assistant invite link:
  // `?role=assistant` — deliberately NOT `assistantCoach` (shorter, URL-
  // friendly, and visually distinct from the `assistantCoach` value stored
  // in users/{uid}.role, so the two are never confused when read side by
  // side). Lands the visitor directly in the assistant flow with no extra
  // click needed.
  var urlParams = new URLSearchParams(window.location.search);
  var urlRole = urlParams.get('role');
  // Shared sign-up links (the hub's Invite codes panel): ?role=athlete&code=XXXXXX opens the Athlete tab, ?role=assistant&code=XXXXXX opens Coach -> Assistant
  // Coach, with the code prefilled (the user can still edit it; the lookup below runs exactly as if it had been typed). A code with no valid role, a role
  // other than athlete|assistant, or a code that is not 6-8 letters / digits (after trimming spaces and dashes) changes nothing. Applied in a timeout so the input listeners further down exist.
  var urlRaw = (urlParams.get('code') || '').trim(), urlCode = /^[A-Za-z0-9 -]+$/.test(urlRaw) ? ADA_INVITE.clean(urlRaw) : '';
  if (urlCode.length < 6 || urlCode.length > ADA_INVITE.LENGTH) urlCode = '';       // a shared link carries a full code: new 8 characters, older 6 (or 7)
  function prefillCode(input) {
    if (!urlCode) return;
    setTimeout(function () { input.value = urlCode; input.dispatchEvent(new Event('input', { bubbles: true })); }, 0);
  }
  if (urlRole === 'assistant') {
    setRole('assistantCoach');
    prefillCode(assistantCodeInput);
  } else if (urlRole === 'athlete') {
    setRole('athlete');
    prefillCode(codeInput);
  } else if (SIGNUP_CFG.defaultRole) {
    setRole(SIGNUP_CFG.defaultRole);
  }

  function showError(msg){ formError.textContent = msg; formError.style.display = 'block'; }
  function hideError(){ formError.style.display = 'none'; }

  function genCode(){
    return ADA_INVITE.generate();
  }

  async function uniqueInviteCode(){
    var candidates = [];
    for (var i=0; i<6; i++) candidates.push(genCode());

    try {
      var res = await checkCodesFn({ codes: candidates });
      var taken = {};
      ((res.data && res.data.taken) || []).forEach(function(c){ taken[c] = true; });
      for (var j=0; j<candidates.length; j++){
        if (!taken[candidates[j]]) return candidates[j];
      }
    } catch(e){
      console.error('checkInviteCodesAvailable failed:', e);
    }
    // Extremely unlikely fallback: timestamp-suffixed
    return genCode();   // the availability check could not run (function not deployed / offline): 8 random characters, collision odds ~1 in 10^12
  }

  var codeCheckTimer = null;
  codeInput.addEventListener('input', function(){
    codeInput.value = ADA_INVITE.normalize(codeInput.value);
    resolvedCoach = null;
    codeStatus.className = 'code-status';
    codeStatus.style.display = 'none';
    clearTimeout(codeCheckTimer);

    var val = codeInput.value.trim();
    if (!val) {
      // Code cleared — restore discipline selector
      window._selectedDiscipline = FIXED_DISC;
      var sel = document.getElementById('sport-select');
      sel.value = '';
      sel.disabled = false;
      document.getElementById('sport-inherited').style.display = 'none';
      return;
    }

    codeStatus.className = 'code-status checking';
    codeStatus.textContent = ST('su.checking', 'Checking code…');
    codeStatus.style.display = 'block';

    codeCheckTimer = setTimeout(async function(){
      var result = await lookupCoach(val);

      if (result.error){
        codeStatus.className = 'code-status err';
        codeStatus.textContent = ST('su.athVerifyFail', 'Could not verify code. You can still create your account and link later.');
        return;
      }
      if (!result.found){
        codeStatus.className = 'code-status err';
        codeStatus.textContent = ST('su.noCoach', 'No coach found with that code.');
        return;
      }

      if (FIXED_DISC && result.discipline !== FIXED_DISC) {
        codeStatus.className = 'code-status err';
        codeStatus.textContent = ST('su.codeOtherSport', 'This code belongs to a coach of another sport.');
        return;
      }

      resolvedCoach = { uid: result.uid, orgId: result.orgId, name: result.name || '', discipline: result.discipline || '' };
      codeStatus.className = 'code-status ok';
      codeStatus.textContent = ST('su.linked', 'Linked to coach: ' + (result.name || result.uid), { name: result.name || result.uid });
      // Auto-select discipline from coach
      if (result.discipline) {
        window._selectedDiscipline = result.discipline;
        var sel = document.getElementById('sport-select');
        sel.value = result.discipline;
        sel.disabled = true;
        var inherited = document.getElementById('sport-inherited');
        inherited.textContent = '✓ Sport: ' + result.discipline.replace('-',' ') + ' (from coach)';
        inherited.style.display = 'block';
      }
    }, 500);
  });

  var assistantCodeCheckTimer = null;
  assistantCodeInput.addEventListener('input', function(){
    assistantCodeInput.value = ADA_INVITE.normalize(assistantCodeInput.value);
    resolvedAssistantCoach = null;
    assistantCodeStatus.className = 'code-status';
    assistantCodeStatus.style.display = 'none';
    clearTimeout(assistantCodeCheckTimer);

    var val = assistantCodeInput.value.trim();
    if (!val) {
      // Code cleared — restore discipline selector
      window._selectedDiscipline = FIXED_DISC;
      var sel = document.getElementById('sport-select');
      sel.value = '';
      sel.disabled = false;
      document.getElementById('sport-inherited').style.display = 'none';
      return;
    }

    assistantCodeStatus.className = 'code-status checking';
    assistantCodeStatus.textContent = ST('su.checking', 'Checking code…');
    assistantCodeStatus.style.display = 'block';

    assistantCodeCheckTimer = setTimeout(async function(){
      var result = await lookupAssistantCoach(val);

      if (result.error){
        assistantCodeStatus.className = 'code-status err';
        assistantCodeStatus.textContent = ST('su.astVerifyFail', 'Could not verify code. Please try again.');
        return;
      }
      if (!result.found){
        assistantCodeStatus.className = 'code-status err';
        assistantCodeStatus.textContent = ST('su.noHead', 'No head coach found with that code.');
        return;
      }

      if (FIXED_DISC && result.discipline !== FIXED_DISC) {
        assistantCodeStatus.className = 'code-status err';
        assistantCodeStatus.textContent = ST('su.codeOtherSport', 'This code belongs to a coach of another sport.');
        return;
      }

      resolvedAssistantCoach = { uid: result.uid, orgId: result.orgId, name: result.name || '', discipline: result.discipline || '' };
      assistantCodeStatus.className = 'code-status ok';
      assistantCodeStatus.textContent = ST('su.linked', 'Linked to coach: ' + (result.name || result.uid), { name: result.name || result.uid });
      // Auto-select discipline from coach — unlike the athlete path, there is
      // no self-org fallback here, so this is the ONLY way discipline gets set.
      if (result.discipline) {
        window._selectedDiscipline = result.discipline;
        var sel2 = document.getElementById('sport-select');
        sel2.value = result.discipline;
        sel2.disabled = true;
        var inherited2 = document.getElementById('sport-inherited');
        inherited2.textContent = '✓ Sport: ' + result.discipline.replace('-',' ') + ' (from coach)';
        inherited2.style.display = 'block';
      }
    }, 500);
  });



  // Hide match error on retype
  document.getElementById('f-password2').addEventListener('input', function(){
    document.getElementById('pw-match-error').style.display = 'none';
  });

  form.addEventListener('submit', async function(e){
    e.preventDefault();
    hideError();

    var name     = document.getElementById('f-name').value.trim();
    var email    = document.getElementById('f-email').value.trim();
    var password = document.getElementById('f-password').value;

    var password2 = document.getElementById('f-password2').value;
    if (!name || !email || password.length < 6){
      showError(ST('su.fillAll', 'Please fill in all fields. Password must be at least 6 characters.'));
      return;
    }
    if (password !== password2){
      var matchErr = document.getElementById('pw-match-error');
      if(matchErr) matchErr.style.display = 'block';
      return;
    }
    document.getElementById('pw-match-error').style.display = 'none';

    var assistantCodeVal = '';
    // Assistant coach: invite code is REQUIRED — unlike the athlete path,
    // there is no self-org fallback, since assistantSignupAllowed() demands
    // a real resolved head coach. Must resolve before the generic discipline
    // check below, since a successful lookup is also what supplies it.
    if (role === 'assistantCoach') {
      assistantCodeVal = assistantCodeInput.value.trim();
      if (!assistantCodeVal) {
        showError(ST('su.needAstCode', 'Please enter your assistant invite code.'));
        return;
      }
      if (!resolvedAssistantCoach) {
        // Debounce may not have resolved yet (e.g. submitted fast) — try once more.
        var aResult = await lookupAssistantCoach(assistantCodeVal);
        if (aResult.found && (!FIXED_DISC || aResult.discipline === FIXED_DISC)) {
          resolvedAssistantCoach = { uid: aResult.uid, orgId: aResult.orgId, name: aResult.name || '', discipline: aResult.discipline || '' };
          if (aResult.discipline) window._selectedDiscipline = aResult.discipline;
        }
      }
      if (!resolvedAssistantCoach) {
        showError(ST('su.badAstCode', 'That invite code is not valid. Please check it with your head coach and try again.'));
        return;
      }
    }

    if (!window._selectedDiscipline) {
      showError(ST('su.needSport', 'Please select your sport.'));
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = ST('su.creating', 'Creating account…');

    var cred;
    try {
      cred = await auth.createUserWithEmailAndPassword(email, password);
    } catch(err){
      submitBtn.disabled = false;
      submitBtn.textContent = ST('su.submit', 'Create Account');
      showError(friendlyAuthError(err));
      return;
    }

    var uid = cred.user.uid;

    try {
      if (role === 'coach'){
        var inviteCode = await uniqueInviteCode();
        await db.collection('users').doc(uid).set({
          role: 'coach',
          uid: uid,
          name: name,
          email: email,
          orgId: uid,
          orgName: name,
          discipline: window._selectedDiscipline,
          inviteCode: inviteCode,
          assignedAthletes: [],
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        showSuccess('coach', inviteCode, false, window._selectedDiscipline);
      } else if (role === 'assistantCoach') {
        await db.collection('users').doc(uid).set({
          role: 'assistantCoach',
          uid: uid,
          name: name,
          email: email,
          orgId: resolvedAssistantCoach.orgId,
          coachId: resolvedAssistantCoach.uid,
          discipline: resolvedAssistantCoach.discipline || window._selectedDiscipline,
          inviteCode: assistantCodeVal,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        showSuccess('assistantCoach', null, true, resolvedAssistantCoach.discipline || window._selectedDiscipline);
      } else {
        var codeVal = codeInput.value.trim();
        var coachLink = resolvedCoach;

        // If they typed a code but it wasn't resolved yet (e.g. submitted fast), try once more.
        if (codeVal && !coachLink){
          var result = await lookupCoach(codeVal);
          if (result.found && (!FIXED_DISC || result.discipline === FIXED_DISC)){
            coachLink = { uid: result.uid, orgId: result.orgId, name: result.name || '', discipline: result.discipline || '' };
          }
        }

        var athleteDisc = coachLink ? (coachLink.discipline || window._selectedDiscipline) : window._selectedDiscipline;
        var athleteDoc = {
          role: 'athlete',
          uid: uid,
          name: name,
          email: email,
          orgId: coachLink ? coachLink.orgId : uid,
          coachId: coachLink ? coachLink.uid : null,
          discipline: athleteDisc,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        };
        if (coachLink) {
          athleteDoc.inviteCode = codeVal;
        }

        await db.collection('users').doc(uid).set(athleteDoc);

        if (coachLink){
          await db.collection('users').doc(coachLink.uid).update({
            assignedAthletes: firebase.firestore.FieldValue.arrayUnion(uid)
          });
        }

        showSuccess('athlete', null, !!coachLink, athleteDisc);
      }
    } catch(err){
      console.error('Profile write failed:', err);
      var isCapError = err && err.code === 'permission-denied';

      // The Auth account was created above, but has no Firestore profile —
      // it's not a usable account. Roll it back so retrying with the same
      // email works normally, instead of a confusing "email already in use".
      try { await cred.user.delete(); } catch(delErr){ console.error('Rollback delete failed:', delErr); }

      submitBtn.disabled = false;
      submitBtn.textContent = ST('su.submit', 'Create Account');

      if (isCapError && role === 'athlete') {
        showError(ST('su.rosterFull', 'This coach\u2019s roster is currently full, or their account isn\u2019t fully set up yet. Please contact your coach, or try again in a few minutes.'));
      } else {
        showError(ST('su.generic', 'Something went wrong creating your account. Please try again.'));
      }
      return;
    }
  });

  function showSuccess(r, inviteCode, linked, discipline){
    document.getElementById('form-card').style.display = 'none';
    var card = document.getElementById('success-card');
    card.style.display = 'block';

    if (r === 'coach'){
      document.getElementById('success-title').textContent = 'Welcome, coach!';
      document.getElementById('success-sub').textContent = 'Share this code with your athletes so they can link to you.';
      var inv = document.getElementById('success-invite');
      inv.textContent = inviteCode;
      inv.style.display = 'block';
      setTimeout(function(){ window.location.href = buildDest('coach', discipline); }, 3500);
    } else if (r === 'assistantCoach') {
      document.getElementById('success-title').textContent = ST('su.welcome', 'Welcome!');
      document.getElementById('success-sub').textContent = ST('su.okAssistant', 'You\'re linked as an assistant coach. Redirecting…');
      setTimeout(function(){ window.location.href = buildDest('assistantCoach', discipline); }, 1800);
    } else {
      document.getElementById('success-title').textContent = ST('su.welcome', 'Welcome!');
      document.getElementById('success-sub').textContent = linked
        ? ST('su.okLinked', 'You\'re linked to your coach. Redirecting…')
        : ST('su.okUnlinked', 'Account created. You can link to a coach anytime from your app.');
      setTimeout(function(){ window.location.href = buildDest('athlete', discipline); }, 1800);
    }
  }

  function friendlyAuthError(err){
    var code = err && err.code;
    if (code === 'auth/email-already-in-use') return ST('su.err.inUse', 'That email is already registered. Try logging in instead.');
    if (code === 'auth/invalid-email') return ST('su.err.badEmail', 'That email address looks invalid.');
    if (code === 'auth/weak-password') return ST('su.err.weak', 'Password is too weak — use at least 6 characters.');
    return ST('su.generic', 'Something went wrong creating your account. Please try again.');
  }
})();
