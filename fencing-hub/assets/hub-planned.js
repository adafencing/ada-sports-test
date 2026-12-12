/* Team Saudi Fencing hub — planned sessions (used by Attendance in the hub and in the standalone Team Saudi Attendance app).

   HubPlanned.getPlannedSessions(db, orgId, team, dateISO) -> [{key, label, type:'fencing'|'sc', time:'AM'|'PM'|null, kind:'training'|'competition'|'recovery'}]
   HubPlanned.getPlan(db, orgId, team, dateISO)            -> {status, sessions, templateId, week, source}
       status: 'ok' (a plan exists for that date; sessions may be empty = rest day) | 'noTemplate' | 'outside' (date outside the 52 weeks) | 'error'
       source: 'saved' (microcycles/week_N exists) | 'pattern' (recommended pattern + competition overrides)

   READ-ONLY. Reads seasonTemplates/{org}/templates (once per page) and seasonTemplates/{org}/templates/{id}/microcycles/week_N (once per template + week).
   Same logic as the Weekly plan in ADA (fencing/coach-desktop.html): the week anchor is the Sunday on or before startDate; a saved microcycle
   wins, otherwise buildWeekPlan(FENCING_WEEK_PATTERNS['5+1'], phase, weekStart, competitions). The pattern tables and buildWeekPlan below are copies of
   ADA's (the hub cannot import from an ADA page); scripts/test-planned-sessions.js compares them with ADA's own source, so a change in ADA fails the test.
   Session keys are deterministic: <am|pm>_<fencing|sc> (a session without AM/PM is in the AM row: am_*), with _2, _3 added for a second identical slot in one day;
   old records {date}_day_* are an alias of am_* (recordIdFor). Attendance records keep the
   id attendance/{org}/records/{date}_{key}. */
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
    if (!tpl || !isISO(tpl.startDate) || !isISO(dateISO)) return { status: 'noTemplate', sessions: [] };
    var w = weekIndexForDate(tpl.startDate, dateISO);
    if (w < 0 || w >= NUM_WEEKS) return { status: 'outside', sessions: [], week: w };
    var day = dayKeyForDate(tpl.startDate, dateISO), plan, source;
    if (savedPlan && typeof savedPlan === 'object' && Object.keys(savedPlan).length) { plan = savedPlan; source = 'saved'; }
    else {
      plan = recommendedPlan(tpl, w);
      source = 'pattern';
    }
    return { status: 'ok', sessions: sessionsOfDay(plan[day]), week: w, source: source };
  }
  /* The recommended week w of a template (no saved microcycle): ADA's buildWeekPlan on the template's phase + competitions. Sessions have no id. */
  function recommendedPlan(tpl, w) {
    var raw = tpl.weekPhases, ph = raw ? raw[w] : null;
    return buildWeekPlan(PATTERNS_ACTIVE(), PHASE_IDS[ph] ? ph : 'none', weekStartDate(tpl.startDate, w), Array.isArray(tpl.competitions) ? tpl.competitions : [], prioLetter);
  }
  function PATTERNS_ACTIVE() { return FENCING_WEEK_PATTERNS[ACTIVE_WEEK_PATTERN]; }

  /* ───────── Firestore (read-only) with a per-page cache ───────── */
  var cache = { templates: {}, micro: {} };
  function clearCache() { cache = { templates: {}, micro: {} }; }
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
  async function getPlan(db, orgId, team, dateISO) {
    try {
      var tpl = pickTemplate(await loadTemplates(db, orgId), team);
      if (!tpl || !isISO(tpl.startDate)) return { status: 'noTemplate', sessions: [] };
      var w = weekIndexForDate(tpl.startDate, dateISO);
      var saved = (w >= 0 && w < NUM_WEEKS) ? await loadMicro(db, orgId, tpl.id, w) : null;
      var r = resolveDay(tpl, saved, dateISO);
      r.templateId = tpl.id;
      return r;
    } catch (e) {
      return { status: 'error', sessions: [], err: e };
    }
  }
  async function getPlannedSessions(db, orgId, team, dateISO) { return (await getPlan(db, orgId, team, dateISO)).sessions; }

  return {
    NUM_WEEKS: NUM_WEEKS, DAY_KEYS: DAY_KEYS, FENCING_WEEK_PATTERNS: FENCING_WEEK_PATTERNS, ACTIVE_WEEK_PATTERN: ACTIVE_WEEK_PATTERN, COMP_OVERRIDE_SESSIONS: COMP_OVERRIDE_SESSIONS,
    seasonAnchor: seasonAnchor, weekIndexForDate: weekIndexForDate, dayKeyForDate: dayKeyForDate, buildWeekPlan: buildWeekPlan, pickTemplate: pickTemplate,
    sessionsOfDay: sessionsOfDay, legacyKey: legacyKey, recordIdFor: recordIdFor, recommendedPlan: recommendedPlan, resolveDay: resolveDay, getPlan: getPlan, getPlannedSessions: getPlannedSessions, clearCache: clearCache
  };
})();
