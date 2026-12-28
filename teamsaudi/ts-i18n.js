/* Team Saudi sign-in / create-account wording, EN | AR (wording only: the page stays left-to-right). Language is the Fencing Hub's own choice
   (localStorage 'hub.lang'), so a language picked here is the one the hub and the coach app open in. Static text: data-i (textContent), data-i-ph (placeholder),
   data-i-aria (aria-label). tsT(key, vars) is also what assets/login-core.js and assets/signup-core.js use for their messages (window.ADA_LOGIN_CFG / ADA_SIGNUP_CFG). */
(function () {
  var KEY = 'hub.lang';
  var D = {
    en: {
      'si.email': 'Email', 'si.password': 'Password', 'si.submit': 'Sign in', 'si.forgot': 'Forgot password?', 'si.new': 'New here?', 'si.create': 'Create account', 'si.showPw': 'Show password',
      'su.back': '\u2039 Sign in', 'su.title': 'Create account', 'su.roleAthlete': 'Athlete', 'su.roleAssistant': 'Assistant coach', 'su.name': 'Name', 'su.email': 'Email', 'su.password': 'Password',
      'su.pwHint': 'At least 6 characters.', 'su.password2': 'Repeat password', 'su.pwMismatch': 'Passwords do not match.', 'su.athCodeLabel': 'Coach invite code', 'su.optional': 'Optional',
      'su.athCodeHint': 'Have a code from your coach? Enter it now to link instantly \u2014 or skip and link later from your app.', 'su.astCodeLabel': 'Assistant invite code',
      'su.astCodeHint': 'Enter the invite code your head coach gave you.', 'su.submit': 'Create account', 'su.have': 'Already have an account?', 'su.signIn': 'Sign in', 'su.welcome': 'Welcome!',
      'su.checking': 'Checking code\u2026', 'su.athVerifyFail': 'Could not verify code. You can still create your account and link later.', 'su.noCoach': 'No coach found with that code.',
      'su.linked': 'Linked to coach: {name}', 'su.astVerifyFail': 'Could not verify code. Please try again.', 'su.noHead': 'No head coach found with that code.',
      'su.codeOtherSport': 'This code belongs to a coach of another sport.', 'su.fillAll': 'Please fill in all fields. Password must be at least 6 characters.',
      'su.needAstCode': 'Please enter your assistant invite code.', 'su.badAstCode': 'That invite code is not valid. Please check it with your head coach and try again.',
      'su.needSport': 'Please select your sport.', 'su.creating': 'Creating account\u2026', 'su.generic': 'Something went wrong creating your account. Please try again.',
      'su.rosterFull': 'This coach\u2019s roster is currently full, or their account isn\u2019t fully set up yet. Please contact your coach, or try again in a few minutes.',
      'su.okAssistant': 'You\u2019re linked as an assistant coach. Redirecting\u2026', 'su.okLinked': 'You\u2019re linked to your coach. Redirecting\u2026',
      'su.okUnlinked': 'Account created. You can link to a coach anytime from your app.', 'su.err.inUse': 'That email is already registered. Try signing in instead.',
      'su.err.badEmail': 'That email address looks invalid.', 'su.err.weak': 'Password is too weak \u2014 use at least 6 characters.',
      'login.loading': 'Signing in\u2026', 'login.opening': 'Opening your app\u2026', 'login.needBoth': 'Enter your email and password.', 'login.noAccount': 'Account not found. Contact your coach.',
      'login.badRole': 'Unknown user role. Contact support.', 'login.err.notFound': 'No user found with this email.', 'login.err.wrongPw': 'Incorrect password.', 'login.err.badCred': 'Incorrect email or password.',
      'login.err.badEmail': 'Invalid email address.', 'login.err.tooMany': 'Too many attempts. Please try again in a few minutes.', 'login.err.generic': 'An error occurred. Please try again.',
      'login.resetNeedEmail': 'Enter your email address to reset your password.', 'login.resetSent': 'Password reset link sent to your email.',
      'foot.powered': 'Powered by', 'common.lang': 'Language'
    },
    ar: {
      'si.email': '\u0627\u0644\u0628\u0631\u064A\u062F \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A', 'si.password': '\u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631', 'si.submit': '\u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062F\u062E\u0648\u0644',
      'si.forgot': '\u0647\u0644 \u0646\u0633\u064A\u062A \u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631\u061F', 'si.new': '\u0647\u0644 \u0623\u0646\u062A \u062C\u062F\u064A\u062F \u0647\u0646\u0627\u061F', 'si.create': '\u0625\u0646\u0634\u0627\u0621 \u062D\u0633\u0627\u0628',
      'si.showPw': '\u0625\u0638\u0647\u0627\u0631 \u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631',
      'su.back': '\u2039 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062F\u062E\u0648\u0644', 'su.title': '\u0625\u0646\u0634\u0627\u0621 \u062D\u0633\u0627\u0628', 'su.roleAthlete': '\u0644\u0627\u0639\u0628', 'su.roleAssistant': '\u0645\u062F\u0631\u0628 \u0645\u0633\u0627\u0639\u062F',
      'su.name': '\u0627\u0644\u0627\u0633\u0645', 'su.email': '\u0627\u0644\u0628\u0631\u064A\u062F \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A', 'su.password': '\u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631',
      'su.pwHint': '6 \u0623\u062D\u0631\u0641 \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644.', 'su.password2': '\u0623\u0639\u062F \u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631', 'su.pwMismatch': '\u0643\u0644\u0645\u062A\u0627 \u0627\u0644\u0645\u0631\u0648\u0631 \u063A\u064A\u0631 \u0645\u062A\u0637\u0627\u0628\u0642\u062A\u064A\u0646.',
      'su.athCodeLabel': '\u0631\u0645\u0632 \u062F\u0639\u0648\u0629 \u0627\u0644\u0645\u062F\u0631\u0628', 'su.optional': '\u0627\u062E\u062A\u064A\u0627\u0631\u064A',
      'su.athCodeHint': '\u0644\u062F\u064A\u0643 \u0631\u0645\u0632 \u0645\u0646 \u0645\u062F\u0631\u0628\u0643\u061F \u0623\u062F\u062E\u0644\u0647 \u0627\u0644\u0622\u0646 \u0644\u0644\u0631\u0628\u0637 \u0641\u0648\u0631\u0627\u064B \u2014 \u0623\u0648 \u062A\u062C\u0627\u0647\u0644\u0647 \u0648\u0627\u0631\u0628\u0637 \u0644\u0627\u062D\u0642\u0627\u064B \u0645\u0646 \u062A\u0637\u0628\u064A\u0642\u0643.',
      'su.astCodeLabel': '\u0631\u0645\u0632 \u062F\u0639\u0648\u0629 \u0627\u0644\u0645\u062F\u0631\u0628 \u0627\u0644\u0645\u0633\u0627\u0639\u062F', 'su.astCodeHint': '\u0623\u062F\u062E\u0644 \u0631\u0645\u0632 \u0627\u0644\u062F\u0639\u0648\u0629 \u0627\u0644\u0630\u064A \u0623\u0639\u0637\u0627\u0643 \u0625\u064A\u0627\u0647 \u0627\u0644\u0645\u062F\u0631\u0628 \u0627\u0644\u0631\u0626\u064A\u0633\u064A.',
      'su.submit': '\u0625\u0646\u0634\u0627\u0621 \u062D\u0633\u0627\u0628', 'su.have': '\u0644\u062F\u064A\u0643 \u062D\u0633\u0627\u0628 \u0628\u0627\u0644\u0641\u0639\u0644\u061F', 'su.signIn': '\u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062F\u062E\u0648\u0644', 'su.welcome': '\u0645\u0631\u062D\u0628\u0627\u064B!',
      'su.checking': '\u062C\u0627\u0631\u064A \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0631\u0645\u0632\u2026', 'su.athVerifyFail': '\u062A\u0639\u0630\u0631 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0631\u0645\u0632. \u064A\u0645\u0643\u0646\u0643 \u0625\u0646\u0634\u0627\u0621 \u062D\u0633\u0627\u0628\u0643 \u0648\u0627\u0644\u0631\u0628\u0637 \u0644\u0627\u062D\u0642\u0627\u064B.',
      'su.noCoach': '\u0644\u0627 \u064A\u0648\u062C\u062F \u0645\u062F\u0631\u0628 \u0628\u0647\u0630\u0627 \u0627\u0644\u0631\u0645\u0632.', 'su.linked': '\u062A\u0645 \u0627\u0644\u0631\u0628\u0637 \u0628\u0627\u0644\u0645\u062F\u0631\u0628: {name}',
      'su.astVerifyFail': '\u062A\u0639\u0630\u0631 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0631\u0645\u0632. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u0631\u0629 \u0623\u062E\u0631\u0649.', 'su.noHead': '\u0644\u0627 \u064A\u0648\u062C\u062F \u0645\u062F\u0631\u0628 \u0631\u0626\u064A\u0633\u064A \u0628\u0647\u0630\u0627 \u0627\u0644\u0631\u0645\u0632.',
      'su.codeOtherSport': '\u0647\u0630\u0627 \u0627\u0644\u0631\u0645\u0632 \u062A\u0627\u0628\u0639 \u0644\u0645\u062F\u0631\u0628 \u0644\u0631\u064A\u0627\u0636\u0629 \u0623\u062E\u0631\u0649.',
      'su.fillAll': '\u064A\u0631\u062C\u0649 \u0645\u0644\u0621 \u062C\u0645\u064A\u0639 \u0627\u0644\u062D\u0642\u0648\u0644. \u064A\u062C\u0628 \u0623\u0646 \u062A\u0643\u0648\u0646 \u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631 6 \u0623\u062D\u0631\u0641 \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644.',
      'su.needAstCode': '\u064A\u0631\u062C\u0649 \u0625\u062F\u062E\u0627\u0644 \u0631\u0645\u0632 \u062F\u0639\u0648\u0629 \u0627\u0644\u0645\u062F\u0631\u0628 \u0627\u0644\u0645\u0633\u0627\u0639\u062F.', 'su.badAstCode': '\u0631\u0645\u0632 \u0627\u0644\u062F\u0639\u0648\u0629 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D. \u062A\u062D\u0642\u0642 \u0645\u0646\u0647 \u0645\u0639 \u0645\u062F\u0631\u0628\u0643 \u0627\u0644\u0631\u0626\u064A\u0633\u064A \u0648\u062D\u0627\u0648\u0644 \u0645\u0631\u0629 \u0623\u062E\u0631\u0649.',
      'su.needSport': '\u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u0631\u064A\u0627\u0636\u062A\u0643.', 'su.creating': '\u062C\u0627\u0631\u064A \u0625\u0646\u0634\u0627\u0621 \u0627\u0644\u062D\u0633\u0627\u0628\u2026', 'su.generic': '\u062D\u062F\u062B \u062E\u0637\u0623 \u0623\u062B\u0646\u0627\u0621 \u0625\u0646\u0634\u0627\u0621 \u062D\u0633\u0627\u0628\u0643. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u0631\u0629 \u0623\u062E\u0631\u0649.',
      'su.rosterFull': '\u0642\u0627\u0626\u0645\u0629 \u0647\u0630\u0627 \u0627\u0644\u0645\u062F\u0631\u0628 \u0645\u0645\u062A\u0644\u0626\u0629 \u062D\u0627\u0644\u064A\u0627\u064B \u0623\u0648 \u0623\u0646 \u062D\u0633\u0627\u0628\u0647 \u063A\u064A\u0631 \u062C\u0627\u0647\u0632 \u0628\u0639\u062F. \u064A\u0631\u062C\u0649 \u0627\u0644\u062A\u0648\u0627\u0635\u0644 \u0645\u0639 \u0645\u062F\u0631\u0628\u0643 \u0623\u0648 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0628\u0639\u062F \u0642\u0644\u064A\u0644.',
      'su.okAssistant': '\u062A\u0645 \u0631\u0628\u0637\u0643 \u0643\u0645\u062F\u0631\u0628 \u0645\u0633\u0627\u0639\u062F. \u062C\u0627\u0631\u064A \u0627\u0644\u062A\u062D\u0648\u064A\u0644\u2026', 'su.okLinked': '\u062A\u0645 \u0631\u0628\u0637\u0643 \u0628\u0645\u062F\u0631\u0628\u0643. \u062C\u0627\u0631\u064A \u0627\u0644\u062A\u062D\u0648\u064A\u0644\u2026',
      'su.okUnlinked': '\u062A\u0645 \u0625\u0646\u0634\u0627\u0621 \u0627\u0644\u062D\u0633\u0627\u0628. \u064A\u0645\u0643\u0646\u0643 \u0627\u0644\u0631\u0628\u0637 \u0628\u0645\u062F\u0631\u0628 \u0641\u064A \u0623\u064A \u0648\u0642\u062A \u0645\u0646 \u062A\u0637\u0628\u064A\u0642\u0643.',
      'su.err.inUse': '\u0647\u0630\u0627 \u0627\u0644\u0628\u0631\u064A\u062F \u0645\u0633\u062C\u0651\u0644 \u0645\u0633\u0628\u0642\u0627\u064B. \u062C\u0631\u0651\u0628 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062F\u062E\u0648\u0644.', 'su.err.badEmail': '\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0628\u0631\u064A\u062F \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A \u063A\u064A\u0631 \u0635\u0627\u0644\u062D.',
      'su.err.weak': '\u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631 \u0636\u0639\u064A\u0641\u0629 \u2014 \u0627\u0633\u062A\u062E\u062F\u0645 6 \u0623\u062D\u0631\u0641 \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644.',
      'login.loading': '\u062C\u0627\u0631\u064A \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062F\u062E\u0648\u0644\u2026', 'login.opening': '\u062C\u0627\u0631\u064A \u0641\u062A\u062D \u062A\u0637\u0628\u064A\u0642\u0643\u2026', 'login.needBoth': '\u0623\u062F\u062E\u0644 \u0628\u0631\u064A\u062F\u0643 \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A \u0648\u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631.',
      'login.noAccount': '\u0627\u0644\u062D\u0633\u0627\u0628 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F. \u062A\u0648\u0627\u0635\u0644 \u0645\u0639 \u0645\u062F\u0631\u0628\u0643.', 'login.badRole': '\u062F\u0648\u0631 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645 \u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641. \u062A\u0648\u0627\u0635\u0644 \u0645\u0639 \u0627\u0644\u062F\u0639\u0645.',
      'login.err.notFound': '\u0644\u0627 \u064A\u0648\u062C\u062F \u0645\u0633\u062A\u062E\u062F\u0645 \u0628\u0647\u0630\u0627 \u0627\u0644\u0628\u0631\u064A\u062F.', 'login.err.wrongPw': '\u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631 \u063A\u064A\u0631 \u0635\u062D\u064A\u062D\u0629.',
      'login.err.badCred': '\u0627\u0644\u0628\u0631\u064A\u062F \u0623\u0648 \u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631 \u063A\u064A\u0631 \u0635\u062D\u064A\u062D\u0629.', 'login.err.badEmail': '\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0628\u0631\u064A\u062F \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A \u063A\u064A\u0631 \u0635\u0627\u0644\u062D.',
      'login.err.tooMany': '\u0645\u062D\u0627\u0648\u0644\u0627\u062A \u0643\u062B\u064A\u0631\u0629. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0628\u0639\u062F \u0628\u0636\u0639 \u062F\u0642\u0627\u0626\u0642.', 'login.err.generic': '\u062D\u062F\u062B \u062E\u0637\u0623. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u0631\u0629 \u0623\u062E\u0631\u0649.',
      'login.resetNeedEmail': '\u0623\u062F\u062E\u0644 \u0628\u0631\u064A\u062F\u0643 \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A \u0644\u0625\u0639\u0627\u062F\u0629 \u062A\u0639\u064A\u064A\u0646 \u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631.', 'login.resetSent': '\u062A\u0645 \u0625\u0631\u0633\u0627\u0644 \u0631\u0627\u0628\u0637 \u0625\u0639\u0627\u062F\u0629 \u062A\u0639\u064A\u064A\u0646 \u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631 \u0625\u0644\u0649 \u0628\u0631\u064A\u062F\u0643.',
      'foot.powered': '\u0628\u062F\u0639\u0645 \u0645\u0646', 'common.lang': '\u0627\u0644\u0644\u063A\u0629'
    }
  };
  function getLang() { try { var v = window.localStorage.getItem(KEY); if (v === 'en' || v === 'ar') return v; } catch (e) {} return 'en'; }
  var lang = getLang();
  function tsT(key, vars) {
    var s = (D[lang] && D[lang][key]) || D.en[key];
    if (s == null) return key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(vars[k]); });
    return s;
  }
  function apply() {
    document.documentElement.lang = lang;   // wording only: dir stays ltr
    [].forEach.call(document.querySelectorAll('[data-i]'), function (el) { el.textContent = tsT(el.getAttribute('data-i')); });
    [].forEach.call(document.querySelectorAll('[data-i-ph]'), function (el) { el.setAttribute('placeholder', tsT(el.getAttribute('data-i-ph'))); });
    [].forEach.call(document.querySelectorAll('[data-i-aria]'), function (el) { el.setAttribute('aria-label', tsT(el.getAttribute('data-i-aria'))); });
    [].forEach.call(document.querySelectorAll('.ts-lang button'), function (b) { b.classList.toggle('on', b.getAttribute('data-lang') === lang); b.setAttribute('aria-pressed', b.getAttribute('data-lang') === lang ? 'true' : 'false'); });
    var sb = document.getElementById('submit-btn'); if (sb && !sb.disabled) sb.textContent = tsT('su.submit');
    window.dispatchEvent(new CustomEvent('ts:lang', { detail: lang }));
  }
  function tsSetLang(l) { if (l !== 'en' && l !== 'ar') return; lang = l; try { window.localStorage.setItem(KEY, l); } catch (e) {} apply(); }
  window.tsT = tsT; window.tsSetLang = tsSetLang; window.tsLang = function () { return lang; };
  document.addEventListener('DOMContentLoaded', function () {
    [].forEach.call(document.querySelectorAll('.ts-lang button'), function (b) { b.addEventListener('click', function () { tsSetLang(b.getAttribute('data-lang')); }); });
    apply();
  });
})();
