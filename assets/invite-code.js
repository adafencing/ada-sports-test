/* ONE definition of the invite / link code for every page that asks for or creates one (signup.html athlete + assistant code fields, the athlete app's "Link to coach").
   LENGTH is the length of a NEWLY GENERATED code. Typed / pasted codes are normalised (trim, upper case, anything that is not A-Z / 0-9 removed, so "abcd 2345" and "ABCD-2345"
   both work) and cut to at most LENGTH characters but never padded or rejected for being shorter: codes created before the length was raised (6 characters) still exist in data
   and must keep working, and the lookup (server side) decides whether a code exists. Functions' generateAssistantInviteCode uses the same length in functions/index.js (ASSISTANT_CODE_LENGTH). */
(function (root) {
  var LENGTH = 8;
  var CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/O/1/I: read aloud or retyped from a photo
  function clean(raw) { return String(raw == null ? '' : raw).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function normalize(raw) { return clean(raw).slice(0, LENGTH); }
  function generate(rand) {
    var out = '', r = rand || Math.random;
    for (var i = 0; i < LENGTH; i++) out += CHARS.charAt(Math.floor(r() * CHARS.length));
    return out;
  }
  /* A native maxlength would cut a pasted "ABCD 2345" before the handler could strip the space, so the field gets a roomy limit and the 'input' handler does the real work. */
  function bind(input, after) {
    if (!input) return;
    input.removeAttribute('maxlength'); input.maxLength = 32;
    input.setAttribute('autocapitalize', 'characters'); input.setAttribute('autocomplete', 'off'); input.setAttribute('spellcheck', 'false');
    input.addEventListener('input', function () { var v = normalize(input.value); if (input.value !== v) input.value = v; if (after) after(v); });
  }
  var api = { LENGTH: LENGTH, CHARS: CHARS, clean: clean, normalize: normalize, generate: generate, bind: bind };
  root.ADA_INVITE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
