/* Team Saudi Fencing hub — attendance by PROGRAMME (SOTC | Reserve). Shared by the hub Attendance page, the standalone Team Saudi Attendance app (same page) and ADA fencing coach mobile.
   Needs hub-constants.js (HUB_TEAMS) first. Pure functions + ONE save, so every surface writes exactly the same record.

   Record: attendance/{orgId}/records/{date}_{slotKey}  (id scheme unchanged; HubPlanned.recordIdFor resolves the legacy {date}_day_* alias).
     { orgId, date, time, type:'fencing'|'sc', title, location, teams:[categories], marks:{uid:{s,note}}, lessons?:{uid:true}, takenBy, sourceRef, updatedBy, updatedAt }
   + the lessonLog mirror lessonLog/{org}/entries/{recordId}_{uid} (one batch with the record). Both programmes share one record per slot (marks are keyed by athlete), so a save only
   touches the marks AND lessons of the athletes it lists (the programme's athletes), never the other programme's, so saving one programme can't overwrite the other; the record has no `programme` field (nothing reads it: a record belongs to a programme through the athletes it marks); `teams` always keeps the categories of earlier saves.
   Taking buttons are P (present), I (injured / ill), A (absent). Legacy L (late) and E (excused) marks in old records are kept as loaded, still shown, still counted by Reports. */
var HubAtt = (function () {
  var CODES = ['P', 'I', 'A'], LEGACY = ['L', 'E'];
  function teamRank(t) { var i = HUB_TEAMS.indexOf(t); return i < 0 ? HUB_TEAMS.length : i; }
  function slotRank(s) { return s.time === 'AM' ? 0 : s.time === 'PM' ? 2 : 1; }

  /* the programme's athletes (roster rows {id,name,team,programme}), by category then name */
  function athletesIn(roster, programme) {
    return (roster || []).filter(function (a) { return a.programme === programme; })
      .sort(function (a, b) { return teamRank(a.team) - teamRank(b.team) || String(a.name).localeCompare(String(b.name)); });
  }
  function categoriesOf(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (a) { if (a.team && HUB_TEAMS.indexOf(a.team) > -1 && !seen[a.team]) { seen[a.team] = true; out.push(a.team); } });
    return out.sort(function (a, b) { return teamRank(a) - teamRank(b); });
  }
  /* The session slots of a programme on a day = the de-duplicated union (by slot key) of the planned slots of its athletes: each athlete's plan is their category's team plan,
     or their own individual day when they have one (HubPlanned.getAthletePlan). planOf = {uid: {status, sessions:[{key,label,type,time,kind}]}}.
     -> [{key,label,type,time,kind, teams:[categories], uids:[athletes whose plan has it]}], AM, then no time, then PM. */
  function slotsFor(list, planOf) {
    var by = {}, out = [];
    (list || []).forEach(function (a) {
      var p = planOf && planOf[a.id];
      if (!p || p.status !== 'ok') return;
      (p.sessions || []).forEach(function (s) {
        var g = by[s.key];
        if (!g) { g = by[s.key] = { key: s.key, label: s.label, type: s.type, time: s.time, kind: s.kind, teams: [], uids: [] }; out.push(g); }
        if (a.team && g.teams.indexOf(a.team) < 0) g.teams.push(a.team);
        g.uids.push(a.id);
      });
    });
    out.forEach(function (g) { g.teams.sort(function (a, b) { return teamRank(a) - teamRank(b); }); });
    return out.sort(function (a, b) { return slotRank(a) - slotRank(b) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0); });
  }
  /* who is listed for a slot: a planned slot lists the athletes whose plan has it plus anyone already marked in the record; an ad-hoc / unplanned session lists the whole programme */
  function listFor(athletes, slot, work) {
    if (!slot) return athletes.slice();
    var set = {}; slot.uids.forEach(function (u) { set[u] = true; });
    return athletes.filter(function (a) { return set[a.id] || (work && work.marks[a.id]); });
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
  /* tap a mark button: the same code again unmarks; a lesson only stays with P (or a legacy L mark) */
  function setMark(work, uid, code) {
    var m = work.marks[uid];
    if (m && m.s === code) delete work.marks[uid]; else work.marks[uid] = { s: code, note: m ? m.note : '' };
    if (!work.marks[uid] || (code !== 'P' && code !== 'L')) delete work.lessons[uid];
    work.dirty = true;
  }
  function lessonEnabled(work, uid) { var m = work.marks[uid]; return !!m && m.s === 'P'; }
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
    var c = { P: 0, I: 0, A: 0, other: 0, none: 0, lessons: 0 };
    list.forEach(function (a) { var m = work.marks[a.id]; if (!m) c.none++; else if (m.s === 'P' || m.s === 'I' || m.s === 'A') c[m.s]++; else c.other++; if (m && work.lessons[a.id] && (m.s === 'P' || m.s === 'L')) c.lessons++; });
    return c;
  }

  /* The record document + the lesson mirror ops for a save (pure). FV = firebase.firestore.FieldValue.
     teams: the categories already on the record plus the categories of the programme's athletes, ordered by HUB_TEAMS. */
  function buildSave(a, FV) {
    var work = a.work, marks = {}, lessons = {}, anyLesson = false, teams = work.teams.slice(), mine = {};
    (a.programmeAthletes || []).forEach(function (x) { mine[x.id] = true; });   // only these athletes' marks / lessons are written (merge:true keeps everyone else's)
    Object.keys(work.marks).forEach(function (k) { if (mine[k]) marks[k] = { s: work.marks[k].s, note: work.marks[k].note || '' }; });
    Object.keys(work.origMarks).forEach(function (k) { if (mine[k] && !work.marks[k]) marks[k] = FV.delete(); });
    Object.keys(work.lessons).forEach(function (k) { var m = work.marks[k]; if (mine[k] && work.lessons[k] && m && (m.s === 'P' || m.s === 'L')) { lessons[k] = true; anyLesson = true; } });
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
  return { CODES: CODES, LEGACY: LEGACY, athletesIn: athletesIn, categoriesOf: categoriesOf, slotsFor: slotsFor, listFor: listFor, makeWork: makeWork, setMark: setMark, lessonEnabled: lessonEnabled,
           toggleLesson: toggleLesson, allPresent: allPresent, unmarkedCount: unmarkedCount, counts: counts, buildSave: buildSave, save: save, teamRank: teamRank };
})();
