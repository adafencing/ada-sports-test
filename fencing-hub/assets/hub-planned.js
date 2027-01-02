/* Team Saudi Fencing hub — planned sessions (used by Attendance in the hub and in the standalone Team Saudi Attendance app).

   HubPlanned.getPlannedSessions(db, orgId, team, dateISO) -> [{key, label, type:'fencing'|'sc', time:'AM'|'PM'|null, kind:'training'|'competition'|'recovery'}]
   HubPlanned.getPlan(db, orgId, team, dateISO)            -> {status, sessions, templateId, week, source}
       status: 'ok' (a plan exists for that date; sessions may be empty = rest day) | 'noTemplate' | 'outside' (date outside the 52 weeks) | 'error'
       source: 'saved' (microcycles/week_N exists) | 'pattern' (recommended pattern + competition overrides)

   READ-ONLY. Reads seasonTemplates/{org}/templates (once per page) and seasonTemplates/{org}/templates/{id}/microcycles/week_N (once per template + week).
   Same logic as the Weekly plan in ADA (fencing/coach-desktop.html): the week anchor is the Sunday on or before startDate; a saved microcycle
   wins, otherwise buildWeekPlan(FENCING_WEEK_PATTERNS['5+1'], phase, weekStart, competitions). The pattern tables and buildWeekPlan below are copies of
   ADA's (the hub cannot import from an ADA page); scripts/test-planned-sessions.js compares them with ADA's own source, so a change in ADA fails the test.
   INDIVIDUAL ADJUSTMENTS (athleteAdjustments/{org}/athletes/{uid}[/days/{date}], head coach writes): HubPlanned.getAthletePlan(db, org, uid, team, date) = the team day (getPlan) unless a day
   document exists for that athlete, then its sessions, flagged individual:true. The pure part (effectiveCompetitions, competition-day suggestions) is AdjCore (above).
   Session keys are deterministic: <am|pm>_<fencing|sc> (a session without AM/PM is in the AM row: am_*), with _2, _3 added for a second identical slot in one day;
   old records {date}_day_* are an alias of am_* (recordIdFor). Attendance records keep the
   id attendance/{org}/records/{date}_{key}. */
/* ADJ-CORE-BEGIN  (individual adjustments on top of the team plan: pure functions, NO Firestore, NO DOM.
   The text between ADJ-CORE-BEGIN and ADJ-CORE-END is IDENTICAL in fencing-hub/assets/hub-planned.js, fencing/coach-desktop.html, fencing/coach-mobile.html and
   fencing/athlete.html; scripts/test-adjustments.js fails when one copy differs. Data: athleteAdjustments/{org}/athletes/{uid} (addCompetitions, skipCompetitionIds, competitionPriority)
   and .../days/{YYYY-MM-DD} (sessions = the day REPLACES the team day for that athlete; [] = an individual rest day), plus phaseOverrides {'<weekIdx>': phaseKey} (only the weeks whose phase differs from the team's)
   and competitionResults {competitionKey: {target, result, notes, + placement, reachedDE, priority, compName, compDate, boutsComplete, boutsCompleteBy, boutsCompleteAt}} (the athlete's own target / result / notes per competition; an entry replaces the team's trio for that athlete; the SOTC fields are edited in the hub only)
   and resultsOnly: true (a document created by the first saved result of a fencer WITHOUT an individual plan; hasIndividualPlan(doc) = exists and not resultsOnly)). */
var AdjCore = (function () {
  var SESSION_TYPES = ['technical', 'tactical', 'strength', 'conditioning', 'match', 'competition', 'recovery'];
  var MAX_SPAN_DAYS = 14;
  var PHASE_KEYS = ['none', 'off', 'prep', 'phys', 'precomp', 'comp', 'trans'], NUM_WEEKS = 52, MAX_NOTES = 1000, MAX_RESULT_TEXT = 100;
  function pad(n) { return String(n).padStart(2, '0'); }
  function coreISO(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function isISO(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && coreISO(parseISO(s)) === s; }
  function isoPlus(iso, n) { var d = parseISO(iso); return coreISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); }
  function spanDays(a, b) { var x = parseISO(a), y = parseISO(b); return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / 86400000); }
  function newId() { return Math.random().toString(36).substr(2, 6); }
  function isPrio(p) { return p === 'A' || p === 'B' || p === 'C'; }
  function prioOf(c) {                                  // no priority -> from importance 5-4 A, 3-2 B, else C (same rule as the hub's effPrio)
    if (c && isPrio(c.priority)) return c.priority;
    var n = parseInt(c && c.importance, 10);
    return n >= 4 ? 'A' : n >= 2 ? 'B' : 'C';
  }
  function compKey(c) { return c && c.id ? String(c.id) : String(c && c.title) + '|' + String(c && c.startDate); }
  /* an individually added competition ({id,name,date,endDate?,priority,location?}) in the team competition shape */
  function addedAsTeam(a) {
    var o = { id: a.id, title: a.name, startDate: a.date, endDate: a.endDate || a.date, priority: a.priority, location: a.location || '', individual: true };
    if (typeof a.fromTeamId === 'string' && a.fromTeamId) { o.fromTeamId = a.fromTeamId; o.fromTeamName = typeof a.fromTeamName === 'string' ? a.fromTeamName : ''; }   // an own copy of a team competition ("Individual (was <team name>)")
    return o;
  }
  /* the athlete's own priority label per team competition: adj.competitionPriority = {competitionKey: 'A'|'B'|'C'} (a LABEL only - it changes no plan) */
  function prioMapOf(adj) { var m = adj && adj.competitionPriority; return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; }
  /* the athlete's own target / result / notes per competition: adj.competitionResults = {competitionKey: {target, result, notes}}. The target falls back to the team's (teamTarget); result and notes are only ever the athlete's own. */
  function resultsMapOf(adj) { var m = adj && adj.competitionResults; return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; }
  /* ── SOTC ranking data inside a result entry (fencing; edited in the hub only, ADA and the mobile app only PRESERVE it):
        placement (integer 1-999), reachedDE (boolean: false = eliminated in pools), priority 'A'|'B'|'C' + compName + compDate (copied from the competition when the placement is first saved),
        boutsComplete (true) + boutsCompleteBy + boutsCompleteAt ("All bouts analysed"). An entry with a placement or boutsComplete is a KEPT entry: never pruned, never dropped. ── */
  var MAX_RESULTS = 90;                               // the rules' limit of entries in competitionResults
  function isPlacement(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && n >= 1 && n <= 999; }
  function isEntry(r) { return !!r && typeof r === 'object' && !Array.isArray(r); }
  function keptEntry(r) { return isEntry(r) && (isPlacement(r.placement) || r.boutsComplete === true); }
  function extrasOf(r) {                              // the valid SOTC fields of an entry (nothing when it is not a kept one)
    var o = {}; if (!keptEntry(r)) return o;
    if (isPlacement(r.placement)) { o.placement = r.placement; if (typeof r.reachedDE === 'boolean') o.reachedDE = r.reachedDE; if (isPrio(r.priority)) o.priority = r.priority; }
    if (typeof r.compName === 'string' && r.compName) o.compName = r.compName.slice(0, 120);
    if (isISO(r.compDate)) o.compDate = r.compDate;
    if (r.boutsComplete === true) { o.boutsComplete = true; if (typeof r.boutsCompleteBy === 'string' && r.boutsCompleteBy) o.boutsCompleteBy = r.boutsCompleteBy.slice(0, 100); if (r.boutsCompleteAt != null && typeof r.boutsCompleteAt === 'object') o.boutsCompleteAt = r.boutsCompleteAt; }
    return o;
  }
  /* a clean entry: the three texts (as before) + the SOTC fields. An entry without them has exactly the old shape {target, result, notes}. */
  function cleanEntry(r) {
    var o = { target: String(r && r.target != null ? r.target : ''), result: String(r && r.result != null ? r.result : ''), notes: String(r && r.notes != null ? r.notes : '') };
    var x = extrasOf(r); Object.keys(x).forEach(function (k) { o[k] = x[k]; }); return o;
  }
  function hasText(r) { return isEntry(r) && !!(r.target || r.result || r.notes); }
  /* "has an individual plan" = the athleteAdjustments document exists AND it is not a results-only one (created by the first saved result of a fencer without a plan) */
  function hasIndividualPlan(doc) { return !!doc && typeof doc === 'object' && doc.resultsOnly !== true; }
  /* the priority that is STORED on a competition (never derived from importance); null = none */
  function strictPrio(c) { return c && isPrio(c.priority) ? c.priority : null; }
  /* the priority a saved placement copies: a team competition -> the TEAM's stored priority (never the athlete's label); the athlete's own competition -> the priority given to it;
     an own copy of a team competition (fromTeamId) -> the team competition's stored priority, or the copy's own when the team competition no longer exists. eff = the competition as listed for the athlete */
  function resultPriority(eff, teamComps) {
    var list = Array.isArray(teamComps) ? teamComps : [], key = eff && eff.individual && eff.fromTeamId ? String(eff.fromTeamId) : (eff && !eff.individual ? compKey(eff) : null), tc = null;
    if (key) list.forEach(function (c) { if (c && c.startDate && compKey(c) === key) tc = c; });
    if (tc) return strictPrio(tc);
    return eff && eff.individual ? (isPrio(eff.priority) ? eff.priority : null) : null;
  }
  /* -> {ok:true, data: entry | null (nothing left: remove the key)} | {ok:false, reason}. prev = the current entry (from the CURRENT document), edit = any of {target, result, notes, placement (number | null), eliminated (bool), boutsComplete (bool)},
     ctx = {title, startDate, priority (resultPriority(), null = none), uid, at (a server timestamp value), verifiedBouts (count)}. The copied competition fields are written once, when they are missing;
     a later plan change never rewrites them. The one exception: a missing priority is filled by the next save once the competition has one. */
  function applyResultEdit(prev, edit, ctx) {
    var p = isEntry(prev) ? prev : {}, e = edit || {}, c = ctx || {}, has = function (k) { return Object.prototype.hasOwnProperty.call(e, k); };
    var b = buildResult(has('target') ? e.target : p.target, has('result') ? e.result : p.result, has('notes') ? e.notes : p.notes);
    if (!b.ok) return b;
    var o = b.data, x = extrasOf(p);
    if (has('placement')) {
      if (e.placement == null || e.placement === '') { delete x.placement; delete x.reachedDE; delete x.priority; if (x.boutsComplete !== true) { delete x.compName; delete x.compDate; } }
      else { if (!isPlacement(e.placement)) return { ok: false, reason: 'placement' }; x.placement = e.placement; if (!has('eliminated') && typeof x.reachedDE !== 'boolean') x.reachedDE = true; }
    }
    if (has('eliminated')) { if (!isPlacement(x.placement)) return { ok: false, reason: 'noPlacement' }; x.reachedDE = e.eliminated === true ? false : true; }
    if (has('boutsComplete')) {
      if (e.boutsComplete === true) { if (!(c.verifiedBouts > 0)) return { ok: false, reason: 'noBouts' }; if (x.boutsComplete !== true) { x.boutsComplete = true; x.boutsCompleteBy = String(c.uid || ''); if (c.at != null) x.boutsCompleteAt = c.at; } }
      else { delete x.boutsComplete; delete x.boutsCompleteBy; delete x.boutsCompleteAt; }
    }
    if (isPlacement(x.placement) || x.boutsComplete === true) {
      if (!x.compName && c.title) x.compName = String(c.title).slice(0, 120);
      if (!x.compDate && isISO(c.startDate)) x.compDate = c.startDate;
      if (isPlacement(x.placement) && !isPrio(x.priority) && isPrio(c.priority)) x.priority = c.priority;
    }
    Object.keys(x).forEach(function (k) { o[k] = x[k]; });
    var out = cleanEntry(o);
    return { ok: true, data: (out.target || out.result || out.notes || keptEntry(out)) ? out : null };
  }
  /* The results of a save made by a screen that does NOT edit the SOTC fields (ADA desktop, coach mobile): the texts come from the screen (mem = {key: {target, result, notes}}),
     EVERYTHING ELSE from the CURRENT document (cur, read inside the save's transaction), so an old tab can neither erase nor restore a placement.
     info = {present: {key: true} (the competitions the screen lists), forks: {ownCopyId: teamKey}}.
     - a fork (own copy of a team competition) MOVES the complete entry of the team key to the copy's key, "Back to team version" moves it back; the old key is removed (one result, one key);
     - a kept entry (placement / boutsComplete) whose competition is gone, not attended or of another template is carried over untouched; entries with neither are pruned as before.
     -> {map, count, limit: count > 90} (the caller stops the save when limit is true: nothing is dropped silently) */
  function mergeResults(cur, mem, info) {
    var rm = resultsMapOf(cur), present = (info && info.present) || {}, forks = (info && info.forks) || {}, consumed = {}, out = {}, keys = {};
    Object.keys(mem || {}).forEach(function (k) { keys[k] = true; }); Object.keys(present).forEach(function (k) { keys[k] = true; });
    var copies = (cur && Array.isArray(cur.addCompetitions)) ? cur.addCompetitions : [];
    Object.keys(keys).forEach(function (k) {
      var old = rm[k];
      if (!keptEntry(old) && forks[k] && keptEntry(rm[forks[k]])) { old = rm[forks[k]]; consumed[forks[k]] = true; }                          // fork: team key -> the copy
      if (!keptEntry(old) && !forks[k]) copies.forEach(function (a) { if (a && a.fromTeamId === k && !present[String(a.id)] && keptEntry(rm[String(a.id)]) && !keptEntry(old)) { old = rm[String(a.id)]; consumed[String(a.id)] = true; } });   // back to the team version
      var t = mem && isEntry(mem[k]) ? mem[k] : null, ex = extrasOf(old), o = { target: t ? String(t.target || '') : '', result: t ? String(t.result || '') : '', notes: t ? String(t.notes || '') : '' };
      Object.keys(ex).forEach(function (q) { o[q] = ex[q]; });
      if (o.target || o.result || o.notes || keptEntry(o)) out[k] = cleanEntry(o);
    });
    Object.keys(rm).forEach(function (k) { if (!keys[k] && !consumed[k] && keptEntry(rm[k])) out[k] = cleanEntry(rm[k]); });                    // a kept result never disappears with its competition
    Object.keys(consumed).forEach(function (k) { if (!keys[k]) delete out[k]; });
    var n = Object.keys(out).length; return { map: out, count: n, limit: n > MAX_RESULTS };
  }
  function withResult(c, key, rm, own) {
    var r = rm[key]; if (!r || typeof r !== 'object' || Array.isArray(r)) r = null;
    var tt = own || typeof c.target !== 'string' ? '' : c.target;                 // the team's target (grey fallback)
    var ot = r && typeof r.target === 'string' ? r.target : '', rs = r && typeof r.result === 'string' ? r.result : '', nt = r && typeof r.notes === 'string' ? r.notes : '';
    // target = the athlete's own, else the team's; result and notes are ALWAYS the athlete's own (never inherited from the team)
    var ex = extrasOf(r), o = Object.assign({}, c, { teamTarget: tt, ownTarget: ot, target: ot || tt, result: rs, notes: nt, resultChanged: !own && !!(ot || rs || nt) });
    if (Object.keys(ex).length) o.resultExtra = ex;      // placement / reachedDE / priority / compName / compDate / boutsComplete*: read by the hub, preserved by every writer
    return o;
  }
  /* -> a clean {target, result, notes} (trimmed strings) or {ok:false, reason} */
  function buildResult(target, result, notes) {
    var t = String(target == null ? '' : target).trim(), r = String(result == null ? '' : result).trim(), n = String(notes == null ? '' : notes).trim();
    if (t.length > MAX_RESULT_TEXT || r.length > MAX_RESULT_TEXT) return { ok: false, reason: 'resultLong' };
    if (n.length > MAX_NOTES) return { ok: false, reason: 'notesLong' };
    return { ok: true, data: { target: t, result: r, notes: n } };
  }
  /* phases: the team's weekPhases (array or {idx: key}) -> 52 valid keys; the athlete's phaseOverrides {'<weekIdx>': key} replace single weeks */
  function normPhases(w) { var out = []; for (var i = 0; i < NUM_WEEKS; i++) { var p = w ? w[i] : null; out.push(PHASE_KEYS.indexOf(p) > -1 ? p : 'none'); } return out; }
  function phaseOverridesOf(adj) {
    var m = adj && adj.phaseOverrides, out = {};
    if (m && typeof m === 'object' && !Array.isArray(m)) Object.keys(m).forEach(function (k) { if (k !== '_start' && /^\d{1,2}$/.test(k) && +k < NUM_WEEKS && PHASE_KEYS.indexOf(m[k]) > -1) out[String(+k)] = m[k]; });
    return out;
  }
  /* the team's start date the overrides were made against ('_start' inside phaseOverrides; the rules allow any content in the map) - a different start date now = the week numbers may have shifted */
  function phaseBaseStartOf(adj) { var m = adj && adj.phaseOverrides; return m && typeof m === 'object' && !Array.isArray(m) && isISO(m._start) ? m._start : null; }
  function effectivePhases(teamPhases, adj) { var t = normPhases(teamPhases), o = phaseOverridesOf(adj); Object.keys(o).forEach(function (k) { t[+k] = o[k]; }); return t; }
  /* the overrides that make `phases` (what the grid shows) from the team's: only the weeks that differ */
  function phaseOverridesFor(teamPhases, phases) { var t = normPhases(teamPhases), p = normPhases(phases), out = {}; for (var i = 0; i < NUM_WEEKS; i++) if (p[i] !== t[i]) out[String(i)] = p[i]; return out; }
  /* team competitions - the skipped ones, with the athlete's own priority label where set (priority = the label shown, teamPriority = the team's, priorityChanged), + the added ones,
     sorted by start date. adj = the athlete document (or null). */
  function effectiveCompetitions(teamComps, adj) {
    var skip = {}; ((adj && Array.isArray(adj.skipCompetitionIds)) ? adj.skipCompetitionIds : []).forEach(function (k) { skip[String(k)] = true; });
    var pm = prioMapOf(adj), rm = resultsMapOf(adj);
    var out = (Array.isArray(teamComps) ? teamComps : []).filter(function (c) { return c && c.startDate && !skip[compKey(c)]; }).map(function (c) {
      var tp = prioOf(c), own = pm[compKey(c)], has = isPrio(own);
      var o = Object.assign({}, c, { individual: false, teamPriority: tp, priority: has ? own : c.priority, priorityChanged: has && own !== tp });
      return withResult(o, compKey(c), rm, false);
    });
    ((adj && Array.isArray(adj.addCompetitions)) ? adj.addCompetitions : []).forEach(function (a) { if (a && a.date) out.push(withResult(addedAsTeam(a), String(a.id), rm, true)); });
    return out.sort(function (a, b) { return String(a.startDate).localeCompare(String(b.startDate)) || String(a.title).localeCompare(String(b.title)); });
  }
  /* counts for the list chips: own competitions, skipped team competitions (that still exist), priority labels that differ from the team's */
  function summary(teamComps, adj) {
    var t = Array.isArray(teamComps) ? teamComps.filter(function (c) { return c && c.startDate; }) : [], skip = {};
    ((adj && Array.isArray(adj.skipCompetitionIds)) ? adj.skipCompetitionIds : []).forEach(function (k) { skip[String(k)] = true; });
    var pm = prioMapOf(adj), sk = 0, ch = 0;
    t.forEach(function (c) { var k = compKey(c); if (skip[k]) sk++; else if (isPrio(pm[k]) && pm[k] !== prioOf(c)) ch++; });
    return { own: adj && Array.isArray(adj.addCompetitions) ? adj.addCompetitions.filter(function (a) { return a && a.date; }).length : 0, skipped: sk, changed: ch };
  }
  /* the sessions an adjustment day puts on the plan (rest placeholders dropped) */
  function dayEntries(adjDay) { return (adjDay && Array.isArray(adjDay.sessions) ? adjDay.sessions : []).filter(function (x) { return x && x.type !== 'rest'; }); }
  /* the day shown for an athlete: the adjusted sessions (flagged individual) when a day document exists, else the team entries */
  function effectiveDay(teamEntries, adjDay) {
    if (adjDay && Array.isArray(adjDay.sessions)) return { entries: dayEntries(adjDay), individual: true, reason: typeof adjDay.reason === 'string' ? adjDay.reason : '' };
    return { entries: Array.isArray(teamEntries) ? teamEntries : [], individual: false, reason: '' };
  }
  function sessionSig(arr) {                            // what makes two days "the same": type, label, duration, rpe of the real sessions
    return JSON.stringify((Array.isArray(arr) ? arr : []).filter(function (x) { return x && x.type !== 'rest'; }).map(function (x) { return [x.type, x.label || '', x.duration || 0, x.rpe || 0]; }));
  }
  function validateSession(s) {
    if (!s || typeof s !== 'object') return false;
    if (SESSION_TYPES.indexOf(s.type) < 0) return false;
    if (typeof s.duration !== 'number' || !(s.duration >= 0) || s.duration > 600) return false;
    if (typeof s.rpe !== 'number' || !(s.rpe >= 0) || s.rpe > 10) return false;
    if (s.label != null && (typeof s.label !== 'string' || s.label.length > 300)) return false;
    return true;
  }
  /* -> {ok, data:{sessions, reason}} | {ok:false, reason:'sessions'|'tooMany'|'reasonLong'} */
  function buildDay(sessions, reason) {
    var list = (Array.isArray(sessions) ? sessions : []).filter(function (x) { return x && x.type !== 'rest'; });
    var r = String(reason == null ? '' : reason).replace(/\s+/g, ' ').trim();
    if (list.length > 8) return { ok: false, reason: 'tooMany' };
    if (r.length > 120) return { ok: false, reason: 'reasonLong' };
    for (var i = 0; i < list.length; i++) if (!validateSession(list[i])) return { ok: false, reason: 'sessions' };
    return { ok: true, data: { sessions: JSON.parse(JSON.stringify(list)), reason: r } };
  }
  /* -> {ok} | {ok:false, reason: 'id'|'name'|'date'|'end'|'span'|'priority'|'location'} */
  function validateAdded(c) {
    if (!c || typeof c.id !== 'string' || !c.id || c.id.length > 40) return { ok: false, reason: 'id' };
    if (typeof c.name !== 'string' || !c.name.trim() || c.name.length > 80) return { ok: false, reason: 'name' };
    if (!isISO(c.date)) return { ok: false, reason: 'date' };
    if (c.endDate != null && (!isISO(c.endDate) || c.endDate < c.date)) return { ok: false, reason: 'end' };
    if (c.endDate != null && spanDays(c.date, c.endDate) + 1 > MAX_SPAN_DAYS) return { ok: false, reason: 'span' };
    if (!isPrio(c.priority)) return { ok: false, reason: 'priority' };
    if (c.location != null && (typeof c.location !== 'string' || c.location.length > 80)) return { ok: false, reason: 'location' };
    if (c.fromTeamId != null && (typeof c.fromTeamId !== 'string' || !c.fromTeamId || c.fromTeamId.length > 100)) return { ok: false, reason: 'fromTeamId' };
    if (c.fromTeamName != null && (typeof c.fromTeamName !== 'string' || c.fromTeamName.length > 80)) return { ok: false, reason: 'fromTeamName' };
    return { ok: true };
  }
  /* the document written to athleteAdjustments/{org}/athletes/{uid} (without updatedBy / updatedAt): clean copies, no undefined. prio = {competitionKey: 'A'|'B'|'C'} (only valid labels are kept) */
  function buildAthleteDoc(athleteUid, addCompetitions, skipIds, prio, ext) {
    var add = (addCompetitions || []).map(function (c) { var o = { id: c.id, name: String(c.name).trim(), date: c.date, priority: c.priority }; if (c.endDate && c.endDate !== c.date) o.endDate = c.endDate; if (c.location) o.location = String(c.location).trim(); if (typeof c.fromTeamId === 'string' && c.fromTeamId) { o.fromTeamId = c.fromTeamId; if (c.fromTeamName) o.fromTeamName = String(c.fromTeamName).slice(0, 80); } return o; });
    var cp = {}; Object.keys(prio || {}).forEach(function (k) { if (isPrio(prio[k]) && k.length <= 100) cp[k] = prio[k]; });
    var doc = { athleteUid: athleteUid, addCompetitions: add, skipCompetitionIds: (skipIds || []).map(String), competitionPriority: cp };
    // ext = {phaseOverrides, competitionResults} (or the athlete document it comes from): carried over, so a competition edit never wipes them. An empty map is left out.
    var po = phaseOverridesOf(ext), cr = {}, rm = resultsMapOf(ext);
    Object.keys(rm).forEach(function (k) { var r = rm[k]; if (isEntry(r) && k.length <= 100) cr[k] = cleanEntry(r); });
    if (Object.keys(po).length) { var bs = phaseBaseStartOf(ext); if (bs) po._start = bs; doc.phaseOverrides = po; }
    if (Object.keys(cr).length) doc.competitionResults = cr;
    if (ext && ext.resultsOnly === true) doc.resultsOnly = true;      // a results-only document (no individual plan yet) stays one until "Create individual plan" removes the marker
    var cp2 = buildCampParts(addCampsOf(ext), skipCampIdsOf(ext), campOverridesOf(ext)); Object.keys(cp2).forEach(function (k) { doc[k] = cp2[k]; });   // camp edits (addCamps / skipCampIds / campOverrides) are carried over too
    return doc;
  }
  /* drop what points at a competition that no longer exists: skip ids, priority labels and results whose key is neither a current team competition nor one of the athlete's own.
     Orphans are ignored on read (effectiveCompetitions never looks at them) and removed here on the next save. -> {skip, prio, results} (copies) */
  function pruneOrphans(teamComps, adj) {
    var live = {}; (Array.isArray(teamComps) ? teamComps : []).forEach(function (c) { if (c && c.startDate) live[compKey(c)] = true; });
    var own = {}; ((adj && Array.isArray(adj.addCompetitions)) ? adj.addCompetitions : []).forEach(function (a) { if (a && a.date) own[String(a.id)] = true; });
    var skip = ((adj && Array.isArray(adj.skipCompetitionIds)) ? adj.skipCompetitionIds : []).map(String).filter(function (k) { return live[k]; });
    var prio = {}, pm = prioMapOf(adj); Object.keys(pm).forEach(function (k) { if (live[k]) prio[k] = pm[k]; });
    var res = {}, rm = resultsMapOf(adj); Object.keys(rm).forEach(function (k) { if (live[k] || own[k] || keptEntry(rm[k])) res[k] = rm[k]; });   // a placement / bouts-analysed entry is never pruned
    return { skip: skip, prio: prio, results: res, add: ((adj && Array.isArray(adj.addCompetitions)) ? adj.addCompetitions : []).slice() };   // add = the own competitions, untouched (fromTeamId / fromTeamName stay)
  }
  /* the athlete edits the name / place / dates of a TEAM competition -> their OWN copy (new id, fromTeamId = the team key, fromTeamName). eff = the competition as the list shows it,
     tc = the team competition. Priority label, target (own, else the team's - the copy no longer follows the team), result and notes move to the copy. The caller replaces eff by the copy;
     the team key then drops out of the list, which saves it as skipped. */
  function forkTeamCompetition(eff, tc) {
    var tgt = (eff && eff.target) || (eff && eff.teamTarget) || (tc && tc.target) || '';
    var pr = isPrio(eff && eff.priority) ? eff.priority : prioOf(tc);
    return { id: 'i' + newId() + newId(), title: eff.title || (tc && tc.title) || '', startDate: eff.startDate, endDate: eff.endDate || eff.startDate, location: eff.location || '', priority: pr,
      individual: true, fromTeamId: compKey(tc), fromTeamName: String((tc && tc.title) || eff.title || '').slice(0, 80), teamTarget: '', ownTarget: tgt, target: tgt, result: eff.result || '', notes: eff.notes || '' };
  }
  /* "Back to team version": the team competition again, with the copy's label / target / result / notes moved back (a target equal to the team's is not kept as an own one) */
  function unforkCompetition(copy, tc) {
    var tt = typeof tc.target === 'string' ? tc.target : '', own = copy.target && copy.target !== tt ? copy.target : '';
    return Object.assign({}, tc, { individual: false, priority: isPrio(copy.priority) ? copy.priority : prioOf(tc), teamTarget: tt, ownTarget: own, target: own, result: copy.result || '', notes: copy.notes || '' });
  }
  /* ── camps for ONE athlete: adj.addCamps [{id,title,location,startDate,endDate}] (own camps), adj.skipCampIds [team camp ids] (removed for this athlete),
        adj.campOverrides {teamCampId: {title,location,startDate,endDate}} (a team camp edited for this athlete). Effective camps = team camps - skipped, overrides applied, + own camps. ── */
  function campFieldsOf(c) { var s = c && c.startDate; return { title: String(c && c.title != null ? c.title : '').trim(), location: String(c && c.location != null ? c.location : '').trim(), startDate: s, endDate: (c && c.endDate) || s }; }
  function skipCampIdsOf(adj) { return (adj && Array.isArray(adj.skipCampIds) ? adj.skipCampIds : []).map(String); }
  function addCampsOf(adj) { return adj && Array.isArray(adj.addCamps) ? adj.addCamps.filter(function (a) { return a && isISO(a.startDate); }) : []; }
  function campOverridesOf(adj) { var m = adj && adj.campOverrides; return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; }
  function sameCampFields(a, b) { var x = campFieldsOf(a), y = campFieldsOf(b); return x.title === y.title && x.location === y.location && x.startDate === y.startDate && x.endDate === y.endDate; }
  /* the camps this athlete sees (team camp objects keep their other fields). individual = the athlete's own camp; edited = a team camp with this athlete's override (teamCamp = the team's version) */
  function effectiveCamps(teamCamps, adj) {
    var skip = {}; skipCampIdsOf(adj).forEach(function (k) { skip[k] = true; }); var ov = campOverridesOf(adj);
    var out = (Array.isArray(teamCamps) ? teamCamps : []).filter(function (c) { return c && c.startDate && !skip[compKey(c)]; }).map(function (c) {
      var o = Object.assign({}, c, { individual: false, edited: false }), x = ov[compKey(c)];
      if (x && typeof x === 'object' && !Array.isArray(x) && isISO(x.startDate)) { var f = campFieldsOf(x); o.title = f.title || c.title; o.location = f.location; o.startDate = f.startDate; o.endDate = isISO(f.endDate) && f.endDate >= f.startDate ? f.endDate : f.startDate; o.edited = true; o.teamCamp = { title: c.title, location: c.location || '', startDate: c.startDate, endDate: c.endDate || c.startDate }; }
      return o;
    });
    addCampsOf(adj).forEach(function (a) { out.push({ id: String(a.id), title: a.title || '', location: a.location || '', startDate: a.startDate, endDate: isISO(a.endDate) && a.endDate >= a.startDate ? a.endDate : a.startDate, individual: true, edited: false }); });
    return out.sort(function (a, b) { return String(a.startDate).localeCompare(String(b.startDate)) || String(a.title).localeCompare(String(b.title)); });
  }
  /* -> {ok} | {ok:false, reason: 'id'|'title'|'location'|'date'|'end'} */
  function validateCamp(c) {
    if (!c || typeof c.id !== 'string' || !c.id || c.id.length > 100) return { ok: false, reason: 'id' };
    if (typeof c.title !== 'string' || !c.title.trim() || c.title.length > 80) return { ok: false, reason: 'title' };
    if (c.location != null && (typeof c.location !== 'string' || c.location.length > 80)) return { ok: false, reason: 'location' };
    if (!isISO(c.startDate)) return { ok: false, reason: 'date' };
    if (!isISO(c.endDate) || c.endDate < c.startDate) return { ok: false, reason: 'end' };
    return { ok: true };
  }
  /* drop what points at a team camp that no longer exists (skip ids, overrides); the athlete's own camps stay. -> {skip, overrides, add} (copies) */
  function pruneCampOrphans(teamCamps, adj) {
    var live = {}; (Array.isArray(teamCamps) ? teamCamps : []).forEach(function (c) { if (c && c.startDate) live[compKey(c)] = true; });
    var ov = {}, om = campOverridesOf(adj); Object.keys(om).forEach(function (k) { if (live[k]) ov[k] = om[k]; });
    return { skip: skipCampIdsOf(adj).filter(function (k) { return live[k]; }), overrides: ov, add: addCampsOf(adj).slice() };
  }
  /* the three camp fields of the athlete document, clean copies; an empty list / map is left out (-> {addCamps?, skipCampIds?, campOverrides?}) */
  function buildCampParts(add, skip, overrides) {
    var out = {}, a = (add || []).map(function (c) { var f = campFieldsOf(c); return { id: String(c.id), title: f.title, location: f.location, startDate: f.startDate, endDate: f.endDate }; });
    var s = (skip || []).map(String), o = {};
    Object.keys(overrides || {}).forEach(function (k) { var x = overrides[k]; if (k.length <= 100 && x && typeof x === 'object' && isISO(x.startDate)) o[k] = campFieldsOf(x); });
    if (a.length) out.addCamps = a; if (s.length) out.skipCampIds = s; if (Object.keys(o).length) out.campOverrides = o;
    return out;
  }
  return { SESSION_TYPES: SESSION_TYPES, MAX_SPAN_DAYS: MAX_SPAN_DAYS, pruneOrphans: pruneOrphans, forkTeamCompetition: forkTeamCompetition, unforkCompetition: unforkCompetition, isISO: isISO, isoPlus: isoPlus, prioOf: prioOf, compKey: compKey, addedAsTeam: addedAsTeam,
    effectiveCamps: effectiveCamps, validateCamp: validateCamp, pruneCampOrphans: pruneCampOrphans, buildCampParts: buildCampParts, campFieldsOf: campFieldsOf, sameCampFields: sameCampFields, skipCampIdsOf: skipCampIdsOf, addCampsOf: addCampsOf, campOverridesOf: campOverridesOf,
    effectiveCompetitions: effectiveCompetitions, summary: summary, prioMapOf: prioMapOf, dayEntries: dayEntries, effectiveDay: effectiveDay,
    sessionSig: sessionSig, validateSession: validateSession, buildDay: buildDay, validateAdded: validateAdded, buildAthleteDoc: buildAthleteDoc, newId: newId,
    MAX_RESULTS: MAX_RESULTS, isPlacement: isPlacement, keptEntry: keptEntry, extrasOf: extrasOf, cleanEntry: cleanEntry, hasText: hasText, hasIndividualPlan: hasIndividualPlan, strictPrio: strictPrio, resultPriority: resultPriority, applyResultEdit: applyResultEdit, mergeResults: mergeResults,
    PHASE_KEYS: PHASE_KEYS, resultsMapOf: resultsMapOf, buildResult: buildResult, normPhases: normPhases, phaseOverridesOf: phaseOverridesOf, phaseBaseStartOf: phaseBaseStartOf, effectivePhases: effectivePhases, phaseOverridesFor: phaseOverridesFor };
})();
/* ADJ-CORE-END */

var HubPlanned = (function () {
  var NUM_WEEKS = 52;
  var WEEK_START = 0;   // getDay() value of the first day of the week: 0 = Sunday (fencing)
  var DAY_KEYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var PHASE_IDS = { off: 1, prep: 1, phys: 1, precomp: 1, comp: 1, trans: 1 };

  /* ───────── copied from ADA (fencing/coach-desktop.html): weekly rhythm + competition overrides ───────── */
  var REST_DAY = [{type:'rest', label:'', duration:0, rpe:0}];
  var SAT_RECOVERY = [{type:'recovery', label:'Recovery', duration:40, rpe:2}];
  var FENCING_WEEK_PATTERNS = {
    '5+1': {
      // General preparation: high volume, moderate intensity; Mon + Thu are the heavy days
      prep: {
        Sun:[{type:'technical',label:'AM Speed',duration:40,rpe:7},{type:'technical',label:'PM Technical',duration:60,rpe:5}],
        Mon:[{type:'strength',label:'AM Strength',duration:60,rpe:7},{type:'technical',label:'PM Technical',duration:90,rpe:6}],
        Tue:[{type:'technical',label:'Technical',duration:60,rpe:4}],
        Wed:[{type:'conditioning',label:'AM Conditioning',duration:45,rpe:6},{type:'technical',label:'PM Technical',duration:60,rpe:5}],
        Thu:[{type:'strength',label:'AM Strength',duration:60,rpe:7},{type:'tactical',label:'PM Tactical',duration:90,rpe:6}],
        Fri:REST_DAY, Sat:SAT_RECOVERY },
      // Specific preparation: sport-specific conditioning + bouting; high intensity
      phys: {
        Sun:[{type:'technical',label:'AM Speed',duration:40,rpe:8},{type:'technical',label:'PM Technical',duration:45,rpe:6}],
        Mon:[{type:'strength',label:'AM Strength',duration:50,rpe:8},{type:'tactical',label:'PM Tactical',duration:60,rpe:7}],
        Tue:[{type:'technical',label:'Technical',duration:40,rpe:5}],
        Wed:[{type:'conditioning',label:'AM Conditioning',duration:40,rpe:7},{type:'technical',label:'PM Technical',duration:45,rpe:6}],
        Thu:[{type:'strength',label:'AM Strength',duration:50,rpe:8},{type:'tactical',label:'PM Tactical / bouting',duration:75,rpe:7}],
        Fri:REST_DAY, Sat:SAT_RECOVERY },
      // Pre-competitive (taper): volume down, intensity kept
      precomp: {
        Sun:[{type:'technical',label:'Technical / speed',duration:45,rpe:7}],
        Mon:[{type:'technical',label:'AM Speed / power',duration:30,rpe:8},{type:'tactical',label:'PM Tactical',duration:60,rpe:8}],
        Tue:[{type:'technical',label:'Technical',duration:45,rpe:5}],
        Wed:[{type:'tactical',label:'Tactical',duration:45,rpe:6}],
        Thu:[{type:'tactical',label:'Tactical / bouting',duration:60,rpe:8}],
        Fri:REST_DAY, Sat:SAT_RECOVERY },
      // Competitive, quiet week (competition days come from the competition overrides, never from this table)
      comp: {
        Sun:[{type:'technical',label:'Technical / speed',duration:45,rpe:6}],
        Mon:[{type:'tactical',label:'Tactical',duration:60,rpe:7}],
        Tue:[{type:'technical',label:'Technical',duration:45,rpe:5}],
        Wed:[{type:'tactical',label:'Tactical',duration:45,rpe:6}],
        Thu:[{type:'match',label:'Bouting',duration:45,rpe:7}],
        Fri:REST_DAY, Sat:SAT_RECOVERY },
      // Transition: active recovery, no high-intensity tactical work
      trans: {
        Sun:[{type:'technical',label:'Technical',duration:50,rpe:4}],
        Mon:[{type:'conditioning',label:'Conditioning',duration:45,rpe:5}],
        Tue:[{type:'recovery',label:'Recovery',duration:40,rpe:2}],
        Wed:[{type:'conditioning',label:'Conditioning',duration:35,rpe:4}],
        Thu:[{type:'technical',label:'Technical / games',duration:45,rpe:5}],
        Fri:REST_DAY, Sat:SAT_RECOVERY },
      // Off-season: fully passive
      off: { Sun:REST_DAY, Mon:REST_DAY, Tue:REST_DAY, Wed:REST_DAY, Thu:REST_DAY, Fri:REST_DAY, Sat:REST_DAY }
    }
  };
  var ACTIVE_WEEK_PATTERN = '5+1';
  var COMP_OVERRIDE_SESSIONS = {
    competition: {type:'competition', duration:120, rpe:10},                       // label = "<title> (A/B/C)"
    activation:  {type:'technical', label:'Activation', duration:30, rpe:5},       // the day before the first competition day
    recovery:    {type:'recovery',  label:'Recovery',   duration:40, rpe:2}        // the day after the last competition day
  };

  /* ───────── dates (copies of the Weekly plan page helpers; local dates only, DST-safe) ───────── */
  function pad(n) { return String(n).padStart(2, '0'); }
  function toISO(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function isISO(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function daysBetween(a, b) {
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  }
  /* THE season start, one rule for every reader (desktop Weekly Plan, coach mobile Training, Attendance): the template's startDate, else the latest 1 June on or before today (1 Jan 2027 -> 1 June 2026; 1 June 2027 -> 1 June 2027). `now` is for tests only. */
  function defaultSeasonStart(now) { var n = now || new Date(), y = n.getFullYear(); if (n.getMonth() < 5) y--; return toISO(new Date(y, 5, 1)); }
  function seasonStartOf(startISO) { return isISO(startISO) ? startISO : defaultSeasonStart(); }
  function seasonAnchor(startISO) {            // the Sunday (WEEK_START) on or before the season start
    var d = parseISO(startISO);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() - WEEK_START + 7) % 7));
  }
  function weekStartDate(startISO, w) { var a = seasonAnchor(startISO); return new Date(a.getFullYear(), a.getMonth(), a.getDate() + w * 7); }
  function weekIndexForDate(startISO, iso) {   // unclamped: < 0 before the season, > 51 after it
    return Math.floor(daysBetween(seasonAnchor(startISO), parseISO(iso)) / 7);
  }
  function dayKeyForDate(startISO, iso) { return DAY_KEYS[((daysBetween(seasonAnchor(startISO), parseISO(iso)) % 7) + 7) % 7]; }

  /* ───────── ADA's buildWeekPlan (same rules; the random id is dropped, it is never used here) ───────── */
  function isoAdd(weekStart, n) { return toISO(new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + n)); }
  function isoPlus(iso, n) { var d = parseISO(iso); return isoAdd(d, n); }
  function buildWeekPlan(pattern, phase, weekStart, competitions, prioOf) {
    var base = (phase && phase !== 'none' && pattern[phase]) ? pattern[phase] : null;
    function mk(t, recommended) { return { type: t.type, duration: t.duration || 0, rpe: t.rpe || 0, label: t.label || '', recommended: recommended }; }
    var evs = (competitions || []).filter(function (c) { return c && c.startDate; }).map(function (c) { return { c: c, s: c.startDate, e: (c.endDate && c.endDate >= c.startDate) ? c.endDate : c.startDate }; });
    var plan = {};
    DAY_KEYS.forEach(function (d, i) {
      var iso = isoAdd(weekStart, i);
      var on = evs.filter(function (x) { return iso >= x.s && iso <= x.e; });
      if (on.length) {
        var lbl = on.map(function (x) { var p = prioOf ? prioOf(x.c) : x.c.priority; return (x.c.title || 'Competition') + (p ? ' (' + p + ')' : ''); }).join(' + ');
        plan[d] = [mk(Object.assign({}, COMP_OVERRIDE_SESSIONS.competition, { label: lbl }), true)];
      } else if (evs.some(function (x) { return isoPlus(iso, 1) === x.s; })) {
        plan[d] = [mk(COMP_OVERRIDE_SESSIONS.activation, true)];
      } else if (evs.some(function (x) { return isoPlus(iso, -1) === x.e; })) {
        plan[d] = [mk(COMP_OVERRIDE_SESSIONS.recovery, true)];
      } else if (base) {
        plan[d] = (base[d] || REST_DAY).map(function (t) { return mk(t, true); });
      } else {
        plan[d] = [{ type: 'rest', duration: 0, rpe: 0, label: '', recommended: false }];
      }
    });
    return plan;
  }
  function prioLetter(c) {                     // same rule as the hub's effPrio(): no priority -> from importance 5-4 A, 3-2 B, else C
    if (c && (c.priority === 'A' || c.priority === 'B' || c.priority === 'C')) return c.priority;
    var n = parseInt(c && c.importance, 10);
    return n >= 4 ? 'A' : n >= 2 ? 'B' : 'C';
  }

  /* ───────── template choice ───────── */
  /* The team's default template, else the only template of that team, else the first of that team by name. null = none (a template without a
     team is never used for a team). templates: [{id, name, isDefault, team, ...}] */
  function pickTemplate(templates, team) {
    var mine = (templates || []).filter(function (t) { return t && t.team === team; });
    if (!mine.length) return null;
    var def = mine.filter(function (t) { return t.isDefault; })[0];
    if (def) return def;
    if (mine.length === 1) return mine[0];
    return mine.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); })[0];
  }

  /* THE plan an athlete is on, for every reader that must agree with the athlete app and the desktop: users.templateId when that template exists, else the org default
     (followedPlanId); null = neither. templateId === undefined = "not given" -> the older team rule (pickTemplate), kept only for callers that have no athlete document. */
  function tplFor(templates, team, templateId) {
    if (templateId === undefined) return pickTemplate(templates, team);
    var id = followedPlanId(templates, templateId), list = templates || [];
    return id ? (list.filter(function (t) { return t && t.id === id; })[0] || null) : null;
  }

  /* The plan a bout (or any single-athlete reader without a template of its own) belongs to: users.templateId when that template exists -> the template attached to the athlete's
     category (pickTemplate: template.team === athlete.team; desktop never sets it, so this rarely matches) -> the org default -> the first template by name; null = no templates at all.
     athlete = {templateId, team} (a users doc or a roster row). */
  function templateForAthlete(templates, athlete) {
    var list = (templates || []).filter(function (t) { return t && t.id; }), a = athlete || {}, hit = null;
    if (a.templateId) hit = list.filter(function (t) { return t.id === a.templateId; })[0] || null;
    if (!hit && a.team) hit = pickTemplate(list, a.team);
    if (!hit) hit = list.filter(function (t) { return t.isDefault; })[0] || null;
    if (!hit && list.length) hit = list.slice().sort(function (x, y) { return String(x.name || '').localeCompare(String(y.name || '')); })[0];
    return hit;
  }

  /* ───────── attaching an athlete to the plan of their team (PURE; Groups, Category plans and scripts/sync-athlete-plans.js use it) ───────── */
  /* the plan an athlete follows today: users.templateId when that template exists, else the org default; null when neither */
  function followedPlanId(templates, templateId) {
    var list = templates || [], def = null, hit = null;
    list.forEach(function (t) { if (t && t.id === templateId && templateId) hit = t; if (t && t.isDefault && !def) def = t; });
    return hit ? hit.id : (def ? def.id : null);
  }
  /* Setting an athlete's team = attaching them to that team's plan (pickTemplate): {templateId: id | null (no plan: the field is deleted), noPlan, from, to, changes}.
     from / to = the plan followed before / after (a team without a plan -> the org default); changes = from !== to. */
  function attachToTeam(templates, athlete, team) {
    var tp = team ? pickTemplate(templates, team) : null, tid = tp ? tp.id : null, from = followedPlanId(templates, athlete && athlete.templateId);
    var to = tid || followedPlanId(templates, null);
    return { templateId: tid, noPlan: !tp, from: from, to: to, changes: from !== to };
  }

  /* ───────── one day of a microcycle plan -> attendance slots ───────── */
  function sessionsOfDay(entries) {
    var out = [], used = {};
    (Array.isArray(entries) ? entries : []).forEach(function (e) {
      if (!e || e.type === 'rest') return;
      var m = /^\s*(AM|PM)\b/i.exec(e.label || '');
      var time = m ? m[1].toUpperCase() : null;
      var type = (e.type === 'strength' || e.type === 'conditioning' || e.type === 'recovery') ? 'sc' : 'fencing';
      var kind = e.type === 'competition' ? 'competition' : e.type === 'recovery' ? 'recovery' : 'training';
      var base = (time ? time.toLowerCase() : 'am') + '_' + type, key = base, n = 1;   // a session without AM/PM belongs to the AM row (same as the Weekly plan board)
      while (used[key]) { n++; key = base + '_' + n; }
      used[key] = true;
      out.push({ key: key, label: e.label || '', type: type, time: time, kind: kind });
    });
    return out;
  }

  /* Attendance records saved before single-slot sessions moved into the AM row are {date}_day_<type>[_n]: day_X is an ALIAS of am_X.
     recordIdFor(has, date, key) -> the id of the record that belongs to the slot: {date}_{key} when it exists, else the legacy {date}_day_... one, else {date}_{key}. has(id) -> boolean. */
  function legacyKey(key) { return /^am_/.test(key || '') ? 'day_' + key.slice(3) : null; }
  function recordIdFor(has, date, key) {
    var id = date + '_' + key, lk = legacyKey(key);
    if (has(id) || !lk) return id;
    return has(date + '_' + lk) ? date + '_' + lk : id;
  }

  /* PURE: the plan of one date. tpl = {startDate, weekPhases, competitions}; savedPlan = the plan object of microcycles/week_N or null.
     Returns {status, sessions, week, source}. */
  function resolveDay(tpl, savedPlan, dateISO) {
    if (!tpl || !isISO(dateISO)) return { status: 'noTemplate', sessions: [] };
    var start = seasonStartOf(tpl.startDate), w = weekIndexForDate(start, dateISO);
    if (w < 0 || w >= NUM_WEEKS) return { status: 'outside', sessions: [], week: w };
    var ew = effectiveWeek(tpl, savedPlan, w);
    return { status: 'ok', sessions: sessionsOfDay(ew.plan[dayKeyForDate(start, dateISO)]), week: w, source: ew.source };
  }
  /* THE effective week, the one function the desktop Weekly Plan's rule, coach mobile Training and Attendance all go through: the saved microcycle when the week has one (a plan with at least one day; an EMPTY plan
     object counts as not saved, as in the athlete app), else the recommended week of the template's phase + competition overrides. tpl = {startDate, weekPhases, competitions}. -> {plan, source: 'saved'|'pattern'} */
  function effectiveWeek(tpl, savedPlan, w) {
    if (savedPlan && typeof savedPlan === 'object' && Object.keys(savedPlan).length) return { plan: savedPlan, source: 'saved' };
    return { plan: recommendedPlan(tpl, w), source: 'pattern' };
  }
  /* The recommended week w of a template (no saved microcycle): ADA's buildWeekPlan on the template's phase + competitions. Sessions have no id. */
  function recommendedPlan(tpl, w) {
    var raw = tpl.weekPhases, ph = raw ? raw[w] : null;
    return buildWeekPlan(PATTERNS_ACTIVE(), PHASE_IDS[ph] ? ph : 'none', weekStartDate(seasonStartOf(tpl.startDate), w), Array.isArray(tpl.competitions) ? tpl.competitions : [], prioLetter);
  }
  function PATTERNS_ACTIVE() { return FENCING_WEEK_PATTERNS[ACTIVE_WEEK_PATTERN]; }

  /* ───────── Firestore (read-only) with a per-page cache ───────── */
  var cache = { templates: {}, micro: {}, adj: {}, days: {} };
  function clearAdjCache() { cache.adj = {}; cache.days = {}; }
  function clearCache() { cache = { templates: {}, micro: {}, adj: {}, days: {} }; }
  function loadTemplates(db, orgId) {
    if (!cache.templates[orgId]) {
      var p = db.collection('seasonTemplates').doc(orgId).collection('templates').get().then(function (snap) {
        return snap.docs.map(function (d) {
          var x = d.data() || {};
          return { id: d.id, name: x.name || '(untitled)', isDefault: !!x.isDefault, team: x.team || null, startDate: x.startDate || null, weekPhases: x.weekPhases || null, competitions: x.competitions || [] };
        });
      });
      cache.templates[orgId] = p;
      p.catch(function () { if (cache.templates[orgId] === p) delete cache.templates[orgId]; });   // a failed read is retried next time
    }
    return cache.templates[orgId];
  }
  function loadMicro(db, orgId, tplId, w) {
    var k = orgId + '|' + tplId + '|' + w;
    if (!cache.micro[k]) {
      var p = db.collection('seasonTemplates').doc(orgId).collection('templates').doc(tplId).collection('microcycles').doc('week_' + w).get().then(function (s) {
        return s.exists && s.data() && s.data().plan ? s.data().plan : null;
      });
      cache.micro[k] = p;
      p.catch(function () { if (cache.micro[k] === p) delete cache.micro[k]; });
    }
    return cache.micro[k];
  }
  async function getPlan(db, orgId, team, dateISO, templateId) {
    try {
      var tpl = tplFor(await loadTemplates(db, orgId), team, templateId);
      if (!tpl) return { status: 'noTemplate', sessions: [] };
      var w = weekIndexForDate(seasonStartOf(tpl.startDate), dateISO);
      var saved = (w >= 0 && w < NUM_WEEKS) ? await loadMicro(db, orgId, tpl.id, w) : null;
      var r = resolveDay(tpl, saved, dateISO);
      r.templateId = tpl.id;
      return r;
    } catch (e) {
      return { status: 'error', sessions: [], err: e };
    }
  }
  /* ───────── individual adjustments (read-only here; the Weekly plan / Individual plans pages and ADA write them) ───────── */
  function adjCol(db, orgId, uid) { return db.collection('athleteAdjustments').doc(orgId).collection('athletes').doc(uid); }
  function loadAthleteDoc(db, orgId, uid) {         // null = no document (nothing individual)
    var k = orgId + '|' + uid;
    if (!cache.adj[k]) {
      var p = adjCol(db, orgId, uid).get().then(function (s) { return s.exists ? (s.data() || {}) : null; });
      cache.adj[k] = p; p.catch(function () { if (cache.adj[k] === p) delete cache.adj[k]; });
    }
    return cache.adj[k];
  }
  /* the day documents of one athlete between two dates (inclusive) -> {date: doc}; one single-field range query, cached per athlete + range */
  function loadAthleteDays(db, orgId, uid, fromISO, toISO_) {
    var k = orgId + '|' + uid + '|' + fromISO + '|' + toISO_;
    if (!cache.days[k]) {
      var p = adjCol(db, orgId, uid).collection('days').where('date', '>=', fromISO).where('date', '<=', toISO_).get().then(function (snap) {
        var out = {}; snap.docs.forEach(function (d) { var x = d.data() || {}; out[x.date || d.id] = x; }); return out;
      });
      cache.days[k] = p; p.catch(function () { if (cache.days[k] === p) delete cache.days[k]; });
    }
    return cache.days[k];
  }
  /* the plan of one date for ONE athlete: the team day (getPlan) unless this athlete has a day document for that date -> its sessions, individual:true */
  async function getAthletePlan(db, orgId, athleteUid, team, dateISO, templateId) {
    var base = await getPlan(db, orgId, team, dateISO, templateId);
    if (base.status !== 'ok') return base;
    try {
      /* the athlete's own phase for a week that has no saved team plan: the recommended pattern of THEIR phase (phaseOverrides), same as ADA's individual season */
      if (base.source === 'pattern') {
        var adjP = await loadAthleteDoc(db, orgId, athleteUid), ovr = AdjCore.phaseOverridesOf(adjP);
        if (ovr[String(base.week)] !== undefined) {
          var tplP = tplFor(await loadTemplates(db, orgId), team, templateId);
          var rp = resolveDay(Object.assign({}, tplP, { weekPhases: AdjCore.effectivePhases(tplP.weekPhases, adjP) }), null, dateISO);
          rp.templateId = tplP.id; base = rp;
        }
      }
      var days = await loadAthleteDays(db, orgId, athleteUid, dateISO, dateISO), adj = days[dateISO];
      if (adj && Array.isArray(adj.sessions)) {
        var d = AdjCore.effectiveDay(null, adj);
        return { status: 'ok', sessions: sessionsOfDay(d.entries), week: base.week, source: 'individual', templateId: base.templateId, individual: true, reason: d.reason };
      }
    } catch (e) { return { status: 'error', sessions: [], err: e }; }
    return base;
  }
  async function getPlannedSessions(db, orgId, team, dateISO) { return (await getPlan(db, orgId, team, dateISO)).sessions; }
  /* The planned entries (type, label, duration, rpe, ...) of ONE athlete for every date from fromISO to toISO (inclusive): {date: entries[]}, rest days left out. Same sources as
     getAthletePlan (the team week as saved, else the recommended week of the athlete's own phase; then the athlete's own day document), but with the entries instead of the slots,
     so a load chart can add up duration x rpe. A date outside the season, or a team without a template, is simply absent (nothing is made up). Rejects when a read fails. */
  async function getAthleteRange(db, orgId, athleteUid, team, fromISO, toISO_, templateId) {
    var out = {}, tpl = tplFor(await loadTemplates(db, orgId), team, templateId);
    if (!tpl || !isISO(fromISO) || !isISO(toISO_)) return out;
    var start = seasonStartOf(tpl.startDate);
    var adjP = await loadAthleteDoc(db, orgId, athleteUid), days = await loadAthleteDays(db, orgId, athleteUid, fromISO, toISO_);
    var ovr = AdjCore.phaseOverridesOf(adjP), own = Object.assign({}, tpl, { weekPhases: AdjCore.effectivePhases(tpl.weekPhases, adjP) });
    var weeks = {};
    for (var d = fromISO; d <= toISO_; d = isoPlus(d, 1)) {
      var w = weekIndexForDate(start, d);
      if (w < 0 || w >= NUM_WEEKS) continue;
      if (!weeks[w]) weeks[w] = effectiveWeek(ovr[String(w)] !== undefined ? own : tpl, await loadMicro(db, orgId, tpl.id, w), w).plan;
      var entries = weeks[w][dayKeyForDate(start, d)];
      var adj = days[d];
      if (adj && Array.isArray(adj.sessions)) entries = AdjCore.effectiveDay(null, adj).entries;
      out[d] = (Array.isArray(entries) ? entries : []).filter(function (e) { return e && e.type !== 'rest'; });
    }
    return out;
  }

  /* ───────── which report belongs to which planned session of ONE day (athlete app + coach mobile Session RPE; the ONE implementation) ─────────
     planned = the day's planned entries (rest left out, in plan order); logged = the day's reports (checkins/{uid}/sessions/{date}.sessions[], athlete order).
     A report started from a planned session carries plannedId (the planned entry's id, when it has one) and plannedIdx + plannedType (fallback: recommended-week entries have no stable id).
     Order of matching: 1. plannedId = the planned entry's id  2. plannedIdx + plannedType (plannedType missing = index alone)  3. a report with NONE of the three fields (saved before the link existed)
     goes by position: logged[i] <-> planned[i]. A report that carries a link its plan can no longer satisfy stays unmatched (an extra session, no planned line).
     -> { byPlanned: [index into logged, or -1, per planned entry], extras: [indexes into logged that match no planned entry, in order] } */
  function matchReports(planned, logged) {
    var pl = Array.isArray(planned) ? planned : [], lg = Array.isArray(logged) ? logged : [], by = [], used = {}, i;
    for (i = 0; i < pl.length; i++) by.push(-1);
    function has(v) { return v != null && v !== ''; }
    function take(li, pi) { by[pi] = li; used[li] = true; }
    lg.forEach(function (l, li) {
      if (!l || !has(l.plannedId)) return;
      for (var pi = 0; pi < pl.length; pi++) if (by[pi] < 0 && pl[pi] && has(pl[pi].id) && pl[pi].id === l.plannedId) { take(li, pi); return; }
    });
    lg.forEach(function (l, li) {
      if (used[li] || !l || typeof l.plannedIdx !== 'number') return;
      var pi = l.plannedIdx;
      if (pi >= 0 && pi < pl.length && by[pi] < 0 && pl[pi] && (!has(l.plannedType) || pl[pi].type === l.plannedType)) take(li, pi);
    });
    lg.forEach(function (l, li) {
      if (used[li] || !l || has(l.plannedId) || typeof l.plannedIdx === 'number') return;
      if (li < pl.length && by[li] < 0) take(li, li);
    });
    var extras = []; lg.forEach(function (l, li) { if (l && !used[li]) extras.push(li); });
    return { byPlanned: by, extras: extras };
  }

  /* ───────── Copy a week to other plans (desktop Weekly Plan + coach mobile Training) ─────────
     The target week is the target plan's week that holds the SAME calendar dates (Sunday-Saturday), found with the target's OWN season start - never the same week number.
     The write is one transaction per target that refuses when the target week changed since it was read (the same guard as runGuardedUpdate); nothing else is touched. */
  function copyWeekMap(sourceWeekStartISO, tpl) {
    var start = seasonStartOf(tpl && tpl.startDate), w = weekIndexForDate(start, sourceWeekStartISO), ws = weekStartDate(start, w);
    return { w: w, inSeason: w >= 0 && w < NUM_WEEKS, from: toISO(ws), to: isoAdd(ws, 6) };
  }
  /* the source week as a plan to SAVE: all seven day keys, new session ids, every other field kept (type, label, duration, rpe, note, exercises ...), no "recommended" flag; a day without a session = the rest placeholder */
  function cloneWeekPlan(plan, mkId) {
    var out = {}, n = 0;
    DAY_KEYS.forEach(function (dk) {
      var list = (plan && Array.isArray(plan[dk]) ? plan[dk] : []).filter(function (x) { return x && x.type !== 'rest' && x.id !== 'rest'; });
      if (!list.length) { out[dk] = [{ id: 'rest', type: 'rest', duration: 0, rpe: 0, label: '', recommended: false }]; return; }
      out[dk] = list.map(function (x) { var c = JSON.parse(JSON.stringify(x)); n++; c.id = mkId ? mkId(c, n) : (String(c.type || 'session') + '_' + Date.now() + '_' + n + '_' + Math.random().toString(36).slice(2, 6)); c.recommended = false; return c; });
    });
    return out;
  }
  /* opts: {sourceWeekStart: ISO of the source week's first day, plan: the source week's effective plan, targets: [template ids], uid, confirm(info) -> boolean|Promise (called only for a target week that is already saved)}
     -> {copied: [{id, name, w, from, to}], skipped: [{id, name, reason: 'outside' | 'cancelled' | 'conflict' | 'missing' | 'error', w?}]} */
  async function copyWeekToPlans(db, orgId, opts) {
    var res = { copied: [], skipped: [] }, col = db.collection('seasonTemplates').doc(orgId).collection('templates');
    for (var k = 0; k < opts.targets.length; k++) {
      var id = opts.targets[k], name = id;
      try {
        var tref = col.doc(id), ts = await tref.get();
        if (!ts.exists) { res.skipped.push({ id: id, name: name, reason: 'missing' }); continue; }
        var t = ts.data() || {}; name = t.name || '(untitled)';
        var m = copyWeekMap(opts.sourceWeekStart, t);
        if (!m.inSeason) { res.skipped.push({ id: id, name: name, reason: 'outside', w: m.w }); continue; }
        var mref = tref.collection('microcycles').doc('week_' + m.w), ms = await mref.get(), md = ms.exists ? (ms.data() || {}) : {};
        var saved = !!(md.plan && typeof md.plan === 'object' && Object.keys(md.plan).length), base = ms.exists ? (md.updatedAt || null) : null;
        var info = { id: id, name: name, w: m.w, weekNo: m.w + 1, from: m.from, to: m.to };
        if (saved && !(await opts.confirm(info))) { res.skipped.push({ id: id, name: name, reason: 'cancelled', w: m.w }); continue; }
        var doc = { weekIdx: m.w, plan: cloneWeekPlan(opts.plan), updatedAt: new Date().toISOString(), updatedBy: opts.uid || null };
        var wrote = await db.runTransaction(function (tx) {
          return tx.get(mref).then(function (sn) {
            var cur = sn.exists ? ((sn.data() || {}).updatedAt || null) : null;
            if (cur !== base) return false;
            tx.set(mref, doc, { merge: true });
            return true;
          });
        });
        if (wrote) res.copied.push({ id: id, name: name, w: m.w, from: m.from, to: m.to }); else res.skipped.push({ id: id, name: name, reason: 'conflict', w: m.w });
      } catch (e) { console.warn('[ADA] copy week failed for', id, e); res.skipped.push({ id: id, name: name, reason: 'error' }); }
    }
    clearCache();
    return res;
  }

  // THE RPE colour rule (coach mobile + coach desktop): 1-4 green, 5-7 amber, 8-10 red
  function rpeBand(v) { v = Math.round(+v); return v >= 8 ? 'red' : v >= 5 ? 'amber' : 'green'; }

  /* a failed save that only means "no connection" (transactions do not queue offline): the screens show "Not saved, no connection" and keep the edits on screen */
  function isOfflineError(e) {
    var c = e && e.code, m = String((e && e.message) || '');
    if (c === 'unavailable' || c === 'deadline-exceeded' || c === 'firestore/unavailable') return true;
    if (/offline|network|unavailable|failed to fetch/i.test(m)) return true;
    return !c && typeof navigator !== 'undefined' && navigator.onLine === false;
  }
  return {
    isOfflineError: isOfflineError, NUM_WEEKS: NUM_WEEKS, DAY_KEYS: DAY_KEYS, FENCING_WEEK_PATTERNS: FENCING_WEEK_PATTERNS, ACTIVE_WEEK_PATTERN: ACTIVE_WEEK_PATTERN, COMP_OVERRIDE_SESSIONS: COMP_OVERRIDE_SESSIONS,
    seasonAnchor: seasonAnchor, weekIndexForDate: weekIndexForDate, dayKeyForDate: dayKeyForDate, buildWeekPlan: buildWeekPlan, pickTemplate: pickTemplate, tplFor: tplFor, templateForAthlete: templateForAthlete, seasonStartOf: seasonStartOf, defaultSeasonStart: defaultSeasonStart, effectiveWeek: effectiveWeek,
    followedPlanId: followedPlanId, attachToTeam: attachToTeam, sessionsOfDay: sessionsOfDay, legacyKey: legacyKey, recordIdFor: recordIdFor, recommendedPlan: recommendedPlan, resolveDay: resolveDay, getPlan: getPlan, getPlannedSessions: getPlannedSessions, getAthleteRange: getAthleteRange, matchReports: matchReports, rpeBand: rpeBand, copyWeekMap: copyWeekMap, cloneWeekPlan: cloneWeekPlan, copyWeekToPlans: copyWeekToPlans, loadTemplates: loadTemplates, loadAthleteDoc: loadAthleteDoc, loadAthleteDays: loadAthleteDays, getAthletePlan: getAthletePlan, clearAdjCache: clearAdjCache, clearCache: clearCache
  };
})();
