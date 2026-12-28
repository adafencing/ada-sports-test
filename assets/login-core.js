/* Sign-in logic shared by login.html and teamsaudi/index.html (the host page calls firebase.initializeApp first and has the same element ids).
   Optional window.ADA_LOGIN_CFG: { t(key) -> text or undefined (translations), resetContinueUrl }. Without it everything is exactly the English ADA page. */
var LOGIN_CFG = window.ADA_LOGIN_CFG || {};
function LT(key, en) { var v = typeof LOGIN_CFG.t === 'function' ? LOGIN_CFG.t(key) : undefined; return v == null || v === key ? en : v; }
const auth = firebase.auth();
const db   = firebase.firestore();
try {
  db.enablePersistence({ synchronizeTabs: true }).catch(function (err) {
    if (err.code !== 'failed-precondition' && err.code !== 'unimplemented') {
      console.warn('[ada] Firestore persistence not enabled:', err.code);
    }
  });
} catch (e) {}

function buildDest(role, discipline) {
  if (role === 'admin')      return '/admin/';
  if (role === 'superadmin') return '/superadmin/';
  if (role === 'athlete')    return '/' + (discipline||'individual-general') + '/athlete.html';
  if (role === 'hpd')        return '/fencing-hub/';   // High Performance Director: the Fencing Hub only
  if (role === 'coach' || role === 'assistantCoach') {
    if (discipline === 'fencing' && role === 'assistantCoach') return '/fencing/coach-mobile.html';   // fencing assistant: the mobile coach app on any device (never the Hub or the desktop app)
    if (discipline === 'fencing') return '/fencing-hub/';   // fencing head coach: the Fencing Hub first (ADA is one click away on its Home); every other sport keeps its coach app
    var app = window.innerWidth <= 768 ? 'coach-mobile.html' : 'coach-desktop.html';
    return '/' + (discipline||'individual-general') + '/' + app;
  }
  return null;
}

// ?next= (set by the gate when a signed-out visitor opened a fencing page): honoured only for a same-origin path this user is allowed on
// (the same role / sport-folder rule as assets/auth-gate.js allowedOnThisPage), otherwise the default landing page applies.
function nextAllowed(role, discipline, path) {
  if (role === 'superadmin') return path.indexOf('/superadmin/') === 0;
  if (role === 'admin')      return path.indexOf('/admin/') === 0;
  if (role === 'hpd')        return path === '/fencing-hub' || path.indexOf('/fencing-hub/') === 0;
  var folder = '/' + (discipline || 'other') + '/';
  if (role === 'assistantCoach' && discipline === 'fencing') return path.indexOf('/fencing/') === 0 && !/^\/fencing\/coach-desktop/.test(path);   // no Hub, no desktop app
  if (role === 'athlete' && /^\/fencing\/coach-(desktop|mobile)/.test(path)) return false;
  if (role === 'coach' || role === 'assistantCoach') { var hub = '/' + (discipline || 'other') + '-hub'; return path.indexOf(folder) === 0 || path === hub || path.indexOf(hub + '/') === 0; }
  if (role === 'athlete') return path.indexOf(folder) === 0;
  return false;
}
function landing(role, discipline) {
  var def = buildDest(role, discipline);
  if (!def) return def;
  try {
    var raw = new URLSearchParams(window.location.search).get('next');
    if (!raw || raw.charAt(0) !== '/' || raw.charAt(1) === '/' || raw.charAt(1) === '\\') return def;
    var u = new URL(raw, window.location.origin);
    if (u.origin !== window.location.origin || !nextAllowed(role, discipline, u.pathname)) return def;
    return u.pathname + u.search + u.hash;
  } catch (e) { return def; }
}

let redirecting = false;

// Retry helper — same pattern as auth gates
async function getWithRetry(ref, retries = 3, delayMs = 900) {
  for (let i = 0; i < retries; i++) {
    const doc = await ref.get();
    if (doc.exists) return doc;
    if (i < retries - 1) await new Promise(r => setTimeout(r, delayMs));
  }
  return null;
}

// If already logged in, redirect to correct app
auth.onAuthStateChanged(async user => {
  if (!user || redirecting) return;
  try {
    const doc = await getWithRetry(db.collection('users').doc(user.uid));
    if (doc && doc.exists) {
      const d = doc.data();
      const dest = landing(d.role, d.discipline);
      if (dest) { redirecting = true; window.location.href = dest; return; }
    }
  } catch(e) { console.error(e); }
});

const btn = document.getElementById('login-btn');

function showError(msg) { const el=document.getElementById('error-box'); el.textContent=msg; el.style.display='block'; }
function clearError()   { document.getElementById('error-box').style.display='none'; }
function showLoading(msg) {
  document.getElementById('login-form').style.display = 'none';
  document.getElementById('loading-text').textContent = msg || LT('login.loading', 'Logging in...');
  document.getElementById('loading-wrap').style.display = '';
}
function hideLoading() {
  document.getElementById('login-form').style.display = '';
  document.getElementById('loading-wrap').style.display = 'none';
}

function togglePw(){
  var input = document.getElementById('l-pass');
  var btn = document.querySelector('.pw-toggle');
  if(!input) return;
  var show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.innerHTML = show
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
    : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
}

async function doLogin() {
  if (btn.disabled) return;
  clearError();
  const email = document.getElementById('l-email').value.trim();
  const pass  = document.getElementById('l-pass').value;
  if (!email || !pass) { showError(LT('login.needBoth', 'Enter your email and password.')); return; }

  btn.disabled = true;
  redirecting  = true;
  showLoading(LT('login.loading', 'Logging in...'));

  try {
    const cred = await auth.signInWithEmailAndPassword(email, pass);
    const doc  = await getWithRetry(db.collection('users').doc(cred.user.uid));

    if (!doc || !doc.exists) {
      await auth.signOut();
      redirecting = false;
      btn.disabled = false;
      hideLoading();
      showError(LT('login.noAccount', 'Account not found. Contact your admin.'));
      return;
    }

    const d = doc.data();
    const role = d.role;
    const dest = landing(role, d.discipline);

    if (!dest) {
      await auth.signOut();
      redirecting = false;
      btn.disabled = false;
      hideLoading();
      showError(LT('login.badRole', 'Unknown user role. Contact support.'));
      return;
    }

    const sportLabel = d.discipline ? ' · ' + d.discipline.replace('-',' ') : '';
    const roleMsg = { admin:'Admin panel', coach:'Coach app', assistantCoach:'Coach app', hpd:'Fencing Hub', athlete:'Athlete app', superadmin:'Super Admin' };
    showLoading(LT('login.opening', `Loading ${roleMsg[role]||''}${sportLabel}…`));
    window.location.href = dest;

  } catch(e) {
    redirecting  = false;
    btn.disabled = false;
    hideLoading();
    const m = {
      'auth/user-not-found':    LT('login.err.notFound', 'No user found with this email.'),
      'auth/wrong-password':    LT('login.err.wrongPw', 'Incorrect password.'),
      'auth/invalid-credential':LT('login.err.badCred', 'Incorrect email or password.'),
      'auth/invalid-email':     LT('login.err.badEmail', 'Invalid email address.'),
      'auth/too-many-requests': LT('login.err.tooMany', 'Too many attempts. Please try again in a few minutes.'),
    };
    showError(m[e.code] || LT('login.err.generic', 'An error occurred. Please try again.'));
  }
}

async function doReset() {
  const email = document.getElementById('l-email').value.trim();
  if (!email) { showError(LT('login.resetNeedEmail', 'Enter your email address to reset your password.')); return; }
  try {
    // Team Saudi passes a continue URL (its own sign-in page). A domain that is not yet in the project's Authorized domains is refused
    // (auth/unauthorized-continue-uri): then the reset mail is sent without it rather than not at all.
    if (LOGIN_CFG.resetContinueUrl) {
      try { await auth.sendPasswordResetEmail(email, { url: LOGIN_CFG.resetContinueUrl }); }
      catch (ce) { if (ce && (ce.code === 'auth/unauthorized-continue-uri' || ce.code === 'auth/invalid-continue-uri' || ce.code === 'auth/missing-continue-uri')) await auth.sendPasswordResetEmail(email); else throw ce; }
    } else {
      await auth.sendPasswordResetEmail(email);
    }
    showError('');
    document.getElementById('error-box').style.display = 'none';
    // Reuse error box as success — swap color inline
    const el = document.getElementById('error-box');
    el.textContent = LT('login.resetSent', 'Password reset link sent to your email.');
    el.style.background = 'rgba(22,101,52,0.07)';
    el.style.borderColor = 'rgba(22,101,52,0.25)';
    el.style.color = 'var(--teal)';
    el.style.display = 'block';
  } catch(e) {
    const m = {
      'auth/user-not-found': LT('login.err.notFound', 'No user found with this email.'),
      'auth/invalid-email':  LT('login.err.badEmail', 'Invalid email address.'),
    };
    showError(m[e.code] || LT('login.err.generic', 'An error occurred. Please try again.'));
  }
}

document.addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
