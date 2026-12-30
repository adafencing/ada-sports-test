/* Team Saudi Fencing hub — attendance. Shared by the hub Attendance page, the standalone Team Saudi Attendance app (same page) and ADA fencing coach mobile.
   Needs hub-constants.js (HUB_TEAMS) first. Pure functions + ONE save, so every surface writes exactly the same record.
   Attendance does NOT depend on the training plan (no templates, microcycles, recommended weeks or individual days): every day has two fixed sessions.

   Record: attendance/{orgId}/records/{date}_t1 | {date}_t2 (older records keep their ids {date}_{slotKey}: not converted, shown as extra chips, still editable).
     { orgId, date, time, type:'fencing'|'sc' (chosen per session: Fencing | S&C switch; default fencing), title, location, teams:[categories], marks:{uid:{s,note}}, lessons?:{uid:true}, takenBy, sourceRef, updatedBy, updatedAt }
   + the lessonLog mirror lessonLog/{org}/entries/{recordId}_{uid} (one batch with the record). Both programmes share one record per session (marks are keyed by athlete), so a save only
   touches the marks AND lessons of the athletes it lists (the programme's athletes), never the other programme's, so saving one programme can't overwrite the other; the record has no `programme` field (nothing reads it: a record belongs to a programme through the athletes it marks); `teams` always keeps the categories of earlier saves.
   Taking buttons are P (present), I (injured / ill), A (absent), T (travel: travelling to / from, or at, a competition). Legacy L (late) and E (excused) marks in old records are kept as loaded and still shown.
   ATTENDANCE % (the ONE definition, used by every screen): P / (P + A). I, T and legacy E are neither present nor absent: excluded from numerator and denominator. Legacy L counts as P.
   No P and no A mark in the period -> null (screens show a dash, never 0%). A lesson only goes with P (a legacy L lesson already on a record stays readable and is kept when the record is saved). */
var HubAtt = (function () {
  var CODES = ['P', 'I', 'A', 'T'], LEGACY = ['L', 'E'], ALL = ['P', 'L', 'I', 'E', 'A', 'T'];
  /* tallies: { P, L, I, E, A, T } mark counts */
  function newTally() { return { P: 0, L: 0, I: 0, E: 0, A: 0, T: 0 }; }
  function addTally(into, c) { ALL.forEach(function (k) { into[k] += c[k] || 0; }); return into; }
  function attended(c) { return (c.P || 0) + (c.L || 0); }
  function counted(c) { return (c.P || 0) + (c.L || 0) + (c.A || 0); }
  function rate(c) { var d = counted(c); return d > 0 ? attended(c) / d : null; }
  function teamRank(t) { var i = HUB_TEAMS.indexOf(t); return i < 0 ? HUB_TEAMS.length : i; }
  /* the programme's athletes (roster rows {id,name,team,programme}), by category then name */
  function athletesIn(roster, programme) {
    return (roster || []).filter(function (a) { return a.programme === programme; })
      .sort(function (a, b) { return teamRank(a.team) - teamRank(b.team) || String(a.name).localeCompare(String(b.name)); });
  }
  /* ONE grouping for every attendance list (hub Attendance, coach mobile Attendance + Athletes): by category (HUB_TEAMS order), then programme (HUB_PROGRAMMES order), names A-Z inside a group;
     a fencer without a category or programme goes last, under "Other". groups(list) -> [{idx, label, list}] (non-empty groups only); sorted(list) = the same order flat. */
  function groupOf(a) {
    var t = HUB_TEAMS.indexOf(a.team), p = HUB_PROGRAMMES.map(function (x) { return x.id; }).indexOf(a.programme);
    if (t < 0 || p < 0) return { idx: HUB_TEAMS.length * HUB_PROGRAMMES.length, label: hubT('mob.att.other') };
    return { idx: t * HUB_PROGRAMMES.length + p, label: a.team + ' · ' + hubOpt('common.prog', a.programme) };
  }
  function groups(list) {
    var sorted = (list || []).slice().sort(function (a, b) { return groupOf(a).idx - groupOf(b).idx || String(a.name).localeCompare(String(b.name), 'en', { sensitivity: 'base' }); });
    var out = [];
    sorted.forEach(function (a) { var g = groupOf(a); if (!out.length || out[out.length - 1].idx !== g.idx) out.push({ idx: g.idx, label: g.label, list: [] }); out[out.length - 1].list.push(a); });
    return out;
  }
  function sorted(list) { return groups(list).reduce(function (all, g) { return all.concat(g.list); }, []); }
  function categoriesOf(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (a) { if (a.team && HUB_TEAMS.indexOf(a.team) > -1 && !seen[a.team]) { seen[a.team] = true; out.push(a.team); } });
    return out.sort(function (a, b) { return teamRank(a) - teamRank(b); });
  }
  /* TWO FIXED sessions every day, no plan involved: Training 1 = {date}_t1, Training 2 = {date}_t2 (the stored title is the English 'Training n'; screens show hubT('att.training', {n})).
     dayItems(recs, keep) -> [{recordId, rec|null, fixed:1|2|0}]: t1, t2 (rec = the saved record or null), then every OTHER record of the day (old {date}_am_fencing, {date}_day_*, {date}_x_* ... : not converted,
     shown as extra chips with their old title, fixed:0), ordered by time then title then id. keep(rec) optionally hides a record (the hub hides a programme's other-programme-only records). */
  var FIXED = [1, 2];
  function fixedId(date, n) { return date + '_t' + n; }
  function fixedTitle(n) { return 'Training ' + n; }
  function dayItems(date, recs, keep) {
    var byId = {};
    (recs || []).forEach(function (r) { byId[r.recordId] = r; });
    var used = {}, items = FIXED.map(function (n) {
      var id = fixedId(date, n), r = byId[id]; used[id] = true;
      return { recordId: id, rec: r ? r.rec : null, fixed: n };
    });
    (recs || []).filter(function (r) { return !used[r.recordId] && (!keep || keep(r.rec)); }).sort(function (a, b) {
      var ta = a.rec.time || '99:99', tb = b.rec.time || '99:99';
      return (ta < tb ? -1 : ta > tb ? 1 : 0) || String(a.rec.title || '').localeCompare(String(b.rec.title || '')) || (a.recordId < b.recordId ? -1 : 1);
    }).forEach(function (r) { items.push({ recordId: r.recordId, rec: r.rec, fixed: 0 }); });
    return items;
  }

  /* the working copy of one session (rec = the saved record or null) */
  function makeWork(rec, defaults) {
    var d = defaults || {}, marks = {}, orig = {}, lessons = {}, origLessons = {};
    if (rec && rec.lessons) Object.keys(rec.lessons).forEach(function (k) { if (rec.lessons[k] === true) { lessons[k] = true; origLessons[k] = true; } });
    if (rec && rec.marks) Object.keys(rec.marks).forEach(function (k) { var m = rec.marks[k] || {}; marks[k] = { s: m.s, note: m.note || '' }; orig[k] = true; });
    return {
      isNew: !rec, dirty: false,
      type: rec ? (rec.type === 'sc' ? 'sc' : 'fencing') : (d.type === 'sc' ? 'sc' : 'fencing'),
      title: rec ? (rec.title || '') : (d.title || ''),
      time: rec ? (rec.time || '') : '',
      location: rec ? (rec.location || '') : (d.location != null ? d.location : 'Dammam'),
      teams: rec ? (Array.isArray(rec.teams) ? rec.teams.slice() : []) : [],
      marks: marks, origMarks: orig, lessons: lessons, origLessons: origLessons
    };
  }
  /* tap a mark button: the same code again unmarks; a lesson only stays with P (changing to I / A / T or unmarking removes it; the save deletes it and its lessonLog entry) */
  function setMark(work, uid, code) {
    var m = work.marks[uid];
    if (m && m.s === code) delete work.marks[uid]; else work.marks[uid] = { s: code, note: m ? m.note : '' };
    if (!work.marks[uid] || code !== 'P') delete work.lessons[uid];
    work.dirty = true;
  }
  /* Fencing | S&C per session (stored in the record's existing type field). An S&C session has no lessons: the lesson button is hidden / disabled.
     setType(work, type): switching Fencing -> S&C clears the working lessons; the save then deletes them from the record's lessons map AND their lessonLog entries (origLessons -> delete markers, exactly like an un-ticked lesson).
     The caller asks "Remove lessons for this session?" first (hasLessons). */
  function hasLessons(work) { return Object.keys(work.lessons).some(function (k) { return work.lessons[k] === true; }); }
  function setType(work, type) {
    type = type === 'sc' ? 'sc' : 'fencing';
    if (work.type === type) return false;
    work.type = type;
    if (type === 'sc') work.lessons = {};
    work.dirty = true; return true;
  }
  function lessonEnabled(work, uid) { var m = work.marks[uid]; return work.type !== 'sc' && !!m && m.s === 'P'; }
  function toggleLesson(work, uid) {
    if (!lessonEnabled(work, uid)) return false;
    if (work.lessons[uid]) delete work.lessons[uid]; else work.lessons[uid] = true;
    work.dirty = true; return true;
  }
  /* "All present": every listed athlete who has no mark yet becomes P */
  function allPresent(work, list) {
    var n = 0;
    list.forEach(function (a) { if (!work.marks[a.id]) { work.marks[a.id] = { s: 'P', note: '' }; n++; } });
    if (n) work.dirty = true; return n;
  }
  function unmarkedCount(work, list) { return list.filter(function (a) { return !work.marks[a.id]; }).length; }
  function counts(work, list) {
    var c = { P: 0, I: 0, A: 0, T: 0, other: 0, none: 0, lessons: 0 };
    list.forEach(function (a) { var m = work.marks[a.id]; if (!m) c.none++; else if (CODES.indexOf(m.s) > -1) c[m.s]++; else c.other++; if (m && work.lessons[a.id] && (m.s === 'P' || m.s === 'L')) c.lessons++; });
    return c;
  }

  /* The record document + the lesson mirror ops for a save (pure). FV = firebase.firestore.FieldValue.
     teams: the categories already on the record plus the categories of the programme's athletes, ordered by HUB_TEAMS. */
  function buildSave(a, FV) {
    var work = a.work, marks = {}, lessons = {}, anyLesson = false, teams = work.teams.slice(), mine = {};
    (a.programmeAthletes || []).forEach(function (x) { mine[x.id] = true; });   // only these athletes' marks / lessons are written (merge:true keeps everyone else's)
    Object.keys(work.marks).forEach(function (k) { if (mine[k]) marks[k] = { s: work.marks[k].s, note: work.marks[k].note || '' }; });
    Object.keys(work.origMarks).forEach(function (k) { if (mine[k] && !work.marks[k]) marks[k] = FV.delete(); });
    Object.keys(work.lessons).forEach(function (k) { var m = work.marks[k]; if (mine[k] && work.lessons[k] && m && (m.s === 'P' || (m.s === 'L' && work.origLessons[k]))) { lessons[k] = true; anyLesson = true; } });   // new lessons only on P; a legacy L lesson already stored is kept
    Object.keys(work.origLessons).forEach(function (k) { if (mine[k] && !lessons[k]) { lessons[k] = FV.delete(); anyLesson = true; } });
    categoriesOf(a.programmeAthletes).forEach(function (t) { if (teams.indexOf(t) < 0) teams.push(t); });
    teams.sort(function (x, y) { return teamRank(x) - teamRank(y); });
    var data = {
      orgId: a.user.orgId, date: a.date, time: work.time || '', type: work.type, title: String(work.title || '').trim(),
      location: work.location || '', teams: teams, marks: marks,
      updatedBy: a.user.uid, updatedAt: FV.serverTimestamp()
    };
    if (anyLesson) data.lessons = lessons;
    if (work.isNew) { data.takenBy = a.user.uid; data.sourceRef = null; }
    return { data: data, lessons: lessons };
  }
  /* ONE batch: the record (source of truth) + the lessonLog mirror (created for a newly ticked athlete, deleted for an un-ticked one; an unchanged tick is left alone: rules allow create / delete only) */
  function save(db, FV, a) {
    var b = buildSave(a, FV), batch = db.batch(), org = a.user.orgId;
    var logCol = db.collection('lessonLog').doc(org).collection('entries');
    batch.set(db.collection('attendance').doc(org).collection('records').doc(a.recordId), b.data, { merge: true });
    Object.keys(b.lessons).forEach(function (k) {
      var ref = logCol.doc(a.recordId + '_' + k);
      if (b.lessons[k] === true) { if (!a.work.origLessons[k]) batch.set(ref, { athleteUid: k, date: a.date, recordId: a.recordId, enteredBy: a.user.uid, createdAt: FV.serverTimestamp() }); }
      else batch.delete(ref);
    });
    return batch.commit();
  }
  return { CODES: CODES, LEGACY: LEGACY, ALL: ALL, newTally: newTally, addTally: addTally, attended: attended, counted: counted, rate: rate, hasLessons: hasLessons, setType: setType, athletesIn: athletesIn, groupOf: groupOf, groups: groups, sorted: sorted, categoriesOf: categoriesOf, fixedId: fixedId, fixedTitle: fixedTitle, dayItems: dayItems, makeWork: makeWork, setMark: setMark, lessonEnabled: lessonEnabled,
           toggleLesson: toggleLesson, allPresent: allPresent, unmarkedCount: unmarkedCount, counts: counts, buildSave: buildSave, save: save, teamRank: teamRank };
})();
