/* READ-ONLY diagnostic. Paste into the browser console of fencing/coach-mobile.html (signed in as the head coach); it reads, it never writes.
 *   diagnoseAttendancePlan()                       -> today + 20-26 Dec 2026 for every Senior fencer
 *   diagnoseAttendancePlan(['2026-12-22'], 'U20')  -> other dates / another category
 * For each fencer and date it prints what ATTENDANCE uses (users.templateId or the fallback, template name, season start, week index, phase, saved-or-recommended, titles)
 * next to what TRAINING shows for the plan selected in the plan bar. The "verdict" column names the mismatch. Also reads the live page state (never changes it).
 * The cache columns compare HubPlanned's per-page cache (what the Attendance tab shows) with a fresh read. */
async function diagnoseAttendancePlan(dates, team) {
  team = team || 'Senior';
  dates = dates || [today(), '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'];
  var db = window.db, org = coach.orgId;
  var snap = await db.collection('seasonTemplates').doc(org).collection('templates').get();
  var tpls = snap.docs.map(function (d) { var x = d.data() || {}; return { id: d.id, name: x.name || '(untitled)', isDefault: !!x.isDefault, team: x.team || null, startDate: x.startDate || null }; });
  var byId = {}; tpls.forEach(function (t) { byId[t.id] = t; });
  var def = tpls.filter(function (t) { return t.isDefault; })[0] || null;
  var tr = currentSeasonTarget && currentSeasonTarget.templateId ? byId[currentSeasonTarget.templateId] : null;
  console.log('TEMPLATES', tpls.map(function (t) { return t.name + ' [' + t.id + ']' + (t.isDefault ? ' (org default)' : '') + ' team=' + t.team + ' startDate=' + t.startDate; }));
  console.log('TRAINING plan = ' + (tr ? tr.name + ' [' + tr.id + ']' : '(none)') + ' · seasonStart used = ' + toISO(seasonStartDate) + ' (doc startDate: ' + (tr && tr.startDate) + ')');
  var rows = [], list = athletes.filter(function (a) { return a.team === team; }), staleOf = {};
  for (var si = 0; si < list.length; si++) for (var sj = 0; sj < dates.length; sj++)       // first: what the Attendance tab would show NOW (HubPlanned's per-page cache as it is)
    staleOf[list[si].id + '|' + dates[sj]] = await HubPlanned.getAthletePlan(db, org, list[si].id, list[si].team, dates[sj], list[si].templateId || null);
  HubPlanned.clearCache();                                                                    // then: fresh reads only
  for (var i = 0; i < list.length; i++) {
    var a = list[i], how, rt;
    if (a.templateId && byId[a.templateId]) { rt = byId[a.templateId]; how = 'own templateId'; }
    else if (a.templateId) { rt = def; how = 'templateId ' + a.templateId + ' DOES NOT EXIST -> org default'; }
    else { rt = def; how = 'no templateId -> org default'; }
    for (var j = 0; j < dates.length; j++) {
      var date = dates[j], rawStart = rt && rt.startDate, used = rt ? (HubPlanned.seasonStartOf ? HubPlanned.seasonStartOf(rawStart) : rawStart) : null;
      var w = used ? HubPlanned.weekIndexForDate(used, date) : null;
      var stale = staleOf[a.id + '|' + date];
      var fresh = await HubPlanned.getAthletePlan(db, org, a.id, a.team, date, a.templateId || null);
      var att = fresh.sessions.map(function (s) { return s.label; });
      var tw = getWeekIdxForDate(date), trn = (sessions[date] || []).map(function (s) { return s.name; });
      var v = [];
      if (!rt) v.push('NO PLAN for this fencer (no templateId and no org default)');
      else if (!tr || rt.id !== tr.id) v.push('fencer is attached to "' + rt.name + '", Training shows "' + (tr ? tr.name : '-') + '"');
      if (rt && !rawStart) v.push('template has NO startDate: ' + (HubPlanned.seasonStartOf ? 'default season start used' : 'Attendance shows no plan, Training uses the default'));
      if (w != null && w !== tw) v.push('week index differs: Attendance ' + w + ' vs Training ' + tw);
      if (JSON.stringify(stale.sessions.map(function (s) { return s.label; })) !== JSON.stringify(att)) v.push('STALE CACHE: the tab showed ' + JSON.stringify(stale.sessions.map(function (s) { return s.label; })));
      if (!v.length && JSON.stringify(att) !== JSON.stringify(trn) && !fresh.individual) v.push('same plan, different sessions: check phase / competitions / saved week');
      rows.push({ fencer: a.name, date: date, 'users.templateId': a.templateId || '(none)', 'attached via': how, 'template': rt ? rt.name : '-', 'tpl startDate': rawStart || '(none)', 'start used': used || '-', 'W (att)': w == null ? '-' : w + 1, 'W (train)': tw + 1,
        'phase': rt ? (weekPhases && weekPhases[tw]) : '-', 'att source': fresh.source || fresh.status, 'ATT titles': att.join(' | '), 'TRAIN titles': trn.join(' | '), verdict: v.join('; ') || 'match' });
    }
  }
  console.table(rows);
  var bad = rows.filter(function (r) { return r.verdict !== 'match'; });
  console.log(bad.length + ' of ' + rows.length + ' rows differ. Fencers not on the Training plan: ', Array.from(new Set(list.filter(function (a) { return !tr || (a.templateId || (def && def.id)) !== tr.id; }).map(function (a) { return a.name + ' (templateId ' + (a.templateId || 'none') + ')'; }))));
  return rows;
}
