/* REFERENCE ONLY (not used by any page): the row builder the table version of the Weekly plan page used (commit before the editor rebuild).
   scripts/test-individual-plans.js checks that the Individual plan print page builds the same rows. */
function buildRows(v) {
  var codes = mesoCodes(v.saved, v.phases), rows = [];
  var cw = v.start ? weekIndexForDate(v.start, v.today) : -1;
  for (var w = 0; w < NUM_WEEKS; w++) {
    var s = toISO(weekStartDate(v.start, w)), e = toISO(weekEndDate(v.start, w)), ev = [];
    (v.competitions || []).forEach(function (c) { if (c.startDate && weeksForRange(v.start, c.startDate, c.endDate || c.startDate).indexOf(w) > -1) ev.push({ kind: 'comp', c: c, p: effPrio(c).p }); });
    (v.camps || []).forEach(function (c) { if (c.startDate && weeksForRange(v.start, c.startDate, c.endDate || c.startDate).indexOf(w) > -1) ev.push({ kind: 'camp', c: c }); });
    var past = s <= v.today;                                   // only past and the current week have executed numbers
    var planned = v.micro[w] || null, exec = past && v.execFor ? v.execFor(w) : null;
    var ratio = ratioOf(exec ? exec.au : null, planned ? planned.load : null);
    rows.push({ w: w, start: s, end: e, phase: v.phases[w], meso: codes[w], events: ev, planned: planned, exec: exec, ratio: ratio, flag: pctFlag(ratio), current: w === cw, future: !past });
  }
  return rows;
}

function athletePlanSource(hasFork, templateId, templates) {
  if (hasFork) return { kind: 'fork', id: null };
  var byId = null, def = null;
  (templates || []).forEach(function (t) { if (templateId && t.id === templateId) byId = t; if (t.isDefault && !def) def = t; });
  if (byId) return { kind: 'template', id: byId.id };
  if (!templateId && def) return { kind: 'default', id: def.id };
  return null;
}
