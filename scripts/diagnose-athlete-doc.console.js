/* READ-ONLY. Paste into the browser console of any Fencing Hub page while signed in as the HEAD COACH (or assistant).
   Set UID first (the fencer's uid), e.g.  var UID = 'HwLHNWyHGsbERST97zILTBSTVt52';  then paste the rest.
   Prints: every field of users/{UID} with its type, and each condition of the Firestore rules that the hub's athlete-groups save (team / programme / location / templateId)
   depends on, with pass / FAIL. It only does one get() on the athlete's doc and one on yours; it writes nothing.
   Conditions mirror firestore.rules, "Hub (/fencing-hub/athlete-groups)" and "Hub: setting/changing an athlete's team" blocks (users/{uid} update). */
(async function () {
  if (typeof UID === 'undefined' || !UID) { console.error('Set  var UID = "<athlete uid>"  first'); return; }
  var db = window.db, me = window.ADA_USER; if (!db || !me) { console.error('Open a Fencing Hub page signed in first (window.db / ADA_USER missing)'); return; }
  var type = function (v) { return v === null ? 'null' : Array.isArray(v) ? 'array' : v && typeof v.toDate === 'function' ? 'timestamp' : typeof v; };
  var mine = (await db.collection('users').doc(me.uid).get()).data() || {};
  var snap = await db.collection('users').doc(UID).get();
  if (!snap.exists) { console.error('users/' + UID + ' does not exist'); return; }
  var d = snap.data();
  console.log('%cusers/' + UID + ' - all fields', 'font-weight:bold');
  console.table(Object.keys(d).sort().map(function (k) { var v = d[k]; return { field: k, type: type(v), value: v && typeof v.toDate === 'function' ? v.toDate().toISOString() : JSON.stringify(v) }; }));
  var ALLOWED = { team: ['Senior', 'U20', 'U17', 'U14'], programme: ['SOTC', 'Reserve', 'C', 'Academy'], location: ['Dammam', 'Riyadh'] };
  var rows = [];
  var add = function (name, pass, detail) { rows.push({ condition: name, result: pass ? 'pass' : 'FAIL', detail: detail }); };
  add('signed-in role is coach or assistantCoach', mine.role === 'coach' || mine.role === 'assistantCoach', 'your role = ' + JSON.stringify(mine.role));
  add('athlete doc: role == "athlete"', d.role === 'athlete', 'role = ' + JSON.stringify(d.role) + ' (' + type(d.role) + ')');
  add('athlete doc: orgId == YOUR orgId (myOrgId())', d.orgId === mine.orgId, 'athlete orgId = ' + JSON.stringify(d.orgId) + ' | yours = ' + JSON.stringify(mine.orgId) + (d.orgId === d.uid || d.orgId === UID ? '  <- his OWN uid: he never re-pointed to a coach' : ''));
  Object.keys(ALLOWED).forEach(function (k) {
    var v = d[k]; var ok = v === undefined || v === null || (typeof v === 'string' && ALLOWED[k].indexOf(v) >= 0);
    add('stays valid after the write if NOT changed: ' + k + ' absent/null or one of ' + ALLOWED[k].join('/'), ok, k + ' = ' + (v === undefined ? '(absent)' : JSON.stringify(v) + ' (' + type(v) + ')') + (ok ? '' : '  <- the rule validates ALL group fields of the resulting doc, so a write to another field fails too'));
  });
  var t = d.templateId; add('templateId absent/null or a string', t === undefined || t === null || typeof t === 'string', 'templateId = ' + (t === undefined ? '(absent)' : JSON.stringify(t) + ' (' + type(t) + ')'));
  console.log('%cUpdate-rule conditions for the hub groups save', 'font-weight:bold'); console.table(rows);
  var bad = rows.filter(function (r) { return r.result === 'FAIL'; });
  console.log(bad.length ? '%cFailing: ' + bad.map(function (r) { return r.condition; }).join(' | ') : '%cEvery condition on his CURRENT doc passes. If the save is still denied, the project\'s PUBLISHED rules differ from firestore.rules (most likely the "team + templateId" combined block is missing: a team change that also sets templateId is refused, while team changes that leave templateId as it is pass).', 'color:' + (bad.length ? '#c00' : '#080') + ';font-weight:bold');
  return { doc: d, failing: bad };
})();
