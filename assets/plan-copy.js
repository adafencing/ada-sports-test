/* PlanCopy - "Copy plan for new season". ONE implementation, loaded by ADA (fencing/coach-desktop.html, template menu) and the Fencing Hub (Category plans).
   build(src, microDocs, opts)  PURE (no Firestore, no DOM, no time zone: dates are plain ISO strings computed in UTC) -> {template, micro, summary}
   copyPlan(db, orgId, srcId, opts)  reads the source template + its microcycles, build()s, writes template + microcycles in ONE batch (1 + at most 52 writes), -> {id, summary}
   openDialog(cfg)  the dialog both pages show (labels from cfg.t, default English).

   What is copied (each part can be switched off): phases (weekPhases), mesocycles, weekly sessions (microcycles/week_N, same week index, fresh session ids), camps, competitions.
   Camps and competitions move by (new start Sunday - old start Sunday) days = a whole number of weeks, so each stays in the SAME plan week and on the same weekday; every moved item
   gets checkDate:true ("check date" chip in ADA until its dates are edited). An item whose new dates fall outside plan weeks 0-51 is dropped and listed in the summary.
   NOT copied: target / result / notes of a competition, athlete adjustments (individual plans), the team, isDefault (the copy is unassigned, isDefault:false).
   weekEvents are rebuilt from the copied competitions / camps with ADA's own marker rules (match / camp / both). Mesocycle blocks are copied as they are (they are keyed by week index). */
var PlanCopy = (function () {
  var NUM_WEEKS = 52, DAY = 86400000;
  var EN = {
    title: 'Copy plan for new season', intro: 'Creates a new plan from an existing one. It is not assigned to any team. Targets, results, notes and individual plans are not copied.',
    source: 'Source plan', name: 'New plan name', namePh: 'e.g. Senior 27-28', start: 'New season start date', snap: 'The plan starts on Sunday {d}',
    include: 'Copy', phases: 'Phases', mesocycles: 'Mesocycles', sessions: 'Weekly sessions', camps: 'Camps', competitions: 'Competitions',
    shift: 'Camps and competitions move by {n} days (same plan week, same weekday) and are flagged "check date".',
    copy: 'Create copy', cancel: 'Cancel', close: 'Close', working: 'Copying…', needSource: 'Pick a source plan.', needName: 'Enter a name for the new plan.', needStart: 'Pick a valid start date.',
    failed: 'Copy failed: {err}', done: 'Created "{name}" - it starts on Sunday {d}. It is not assigned to any team.',
    cPhases: 'Phase weeks: {n}', cMeso: 'Mesocycles: {n}', cSess: 'Weekly sessions: {n} in {w} weeks', cCamps: 'Camps: {n}', cComps: 'Competitions: {n}',
    flagged: '{n} moved item(s) flagged "check date".', dropped: 'Dropped (outside weeks 1-52): {list}', assignHint: 'Assign it to a team in Category plans when you are ready.'
  };

  /* ---------- dates: ISO strings, UTC arithmetic (no time zone, no DST) ---------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function utc(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); if (!m) return NaN; var ms = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(ms); return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? ms : NaN; }
  function isoOf(ms) { var d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function addDays(iso, n) { return isoOf(utc(iso) + n * DAY); }
  function daysBetween(a, b) { return Math.round((utc(b) - utc(a)) / DAY); }
  function sundayOnOrBefore(iso) { var ms = utc(iso); return isNaN(ms) ? null : isoOf(ms - new Date(ms).getUTCDay() * DAY); }
  function weekOf(planSunday, iso) { return Math.floor(daysBetween(planSunday, iso) / 7); }
  function defId() { return Math.random().toString(36).substr(2, 8); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function fmt(s, v) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return v && v[k] != null ? v[k] : ''; }); }

  /* ---------- the pure copy ---------- */
  function build(src, microDocs, o) {
    o = o || {}; src = src || {};
    var parts = Object.assign({ phases: true, mesocycles: true, sessions: true, camps: true, competitions: true }, o.parts || {});
    var newId = o.newId || defId, now = o.now || new Date().toISOString();
    var oldSun = sundayOnOrBefore(src.startDate), newSun = sundayOnOrBefore(o.newStart);
    if (!oldSun) throw new Error('the source plan has no valid start date');
    if (!newSun) throw new Error('the new start date is not valid');
    if (!String(o.name || '').trim()) throw new Error('the new plan needs a name');
    var shift = daysBetween(oldSun, newSun), dropped = [], flagged = 0;

    function moveItems(list, kind) {
      var out = [];
      (Array.isArray(list) ? list : []).forEach(function (c) {
        if (!c || typeof c !== 'object') return;
        var end = c.endDate || c.startDate;
        if (isNaN(utc(c.startDate)) || isNaN(utc(end))) { dropped.push({ kind: kind, title: c.title || '', reason: 'nodate' }); return; }
        var ns = addDays(c.startDate, shift), ne = addDays(end, shift), w0 = weekOf(newSun, ns), w1 = weekOf(newSun, ne);
        if (w0 < 0 || w1 > NUM_WEEKS - 1) { dropped.push({ kind: kind, title: c.title || '', startDate: ns, endDate: ne, reason: 'outside' }); return; }
        var n = clone(c); delete n.target; delete n.result; delete n.notes; delete n.checkDate;
        n.id = newId(); n.startDate = ns; n.endDate = ne;
        if (shift !== 0) { n.checkDate = true; flagged++; }
        out.push(n);
      });
      return out;
    }
    var comps = parts.competitions ? moveItems(src.competitions, 'competition') : [];
    var camps = parts.camps ? moveItems(src.camps, 'camp') : [];

    var phases = [], phaseWeeks = 0;
    for (var i = 0; i < NUM_WEEKS; i++) { var p = parts.phases && src.weekPhases ? src.weekPhases[i] : null; p = typeof p === 'string' && p ? p : 'none'; if (p !== 'none') phaseWeeks++; phases.push(p); }

    // weekEvents: the same markers ADA draws (competition = 'match', camp, both) - rebuilt, never copied
    var ev = {};
    function weeksOf(c) { var r = [], a = Math.max(0, weekOf(newSun, c.startDate)), b = Math.min(NUM_WEEKS - 1, weekOf(newSun, c.endDate)); for (var w = a; w <= b; w++) r.push(w); return r; }
    comps.forEach(function (c) { weeksOf(c).forEach(function (w) { var e = ev[w]; if (!e || e.competitionId) ev[w] = { type: 'match', label: c.title, competitionId: c.id }; else if (e.campId) ev[w] = { type: 'both', label: e.label + ' + ' + c.title, competitionId: c.id, campId: e.campId }; }); });
    camps.forEach(function (c) { weeksOf(c).forEach(function (w) { var e = ev[w]; if (!e || e.campId) ev[w] = { type: 'camp', label: c.title, campId: c.id }; else if (e.competitionId) ev[w] = { type: 'both', label: c.title + ' + ' + e.label, competitionId: e.competitionId, campId: c.id }; }); });

    var meso = parts.mesocycles && Array.isArray(src.mesocycles) ? clone(src.mesocycles) : null;
    var tpl = { name: String(o.name).trim(), isDefault: false, startDate: newSun, endDate: addDays(newSun, 7 * NUM_WEEKS), weekPhases: phases, weekEvents: ev, competitions: comps, camps: camps,
      createdAt: now, updatedAt: now, updatedBy: o.uid || '' };
    if (meso) tpl.mesocycles = meso;

    var micro = [], sessCount = 0;
    if (parts.sessions) (Array.isArray(microDocs) ? microDocs : []).forEach(function (m) {
      var mm = /^week_(\d{1,2})$/.exec(m && m.id), d = m && m.data; if (!mm || !d || !d.plan || typeof d.plan !== 'object') return;
      var w = +mm[1]; if (w < 0 || w > NUM_WEEKS - 1) return;
      var plan = clone(d.plan), any = false;
      Object.keys(plan).forEach(function (day) { if (Array.isArray(plan[day])) plan[day].forEach(function (s) { if (s && typeof s === 'object') { any = true; if (s.type !== 'rest') { s.id = newId(); sessCount++; } } }); /* a rest placeholder keeps its id (ADA addresses it as 'rest') and is not counted */ });
      if (!any) return;      // an empty week is not a saved week
      micro.push({ id: 'week_' + w, data: { weekIdx: w, plan: plan, updatedAt: now, updatedBy: o.uid || '' } });
    });
    micro.sort(function (a, b) { return a.data.weekIdx - b.data.weekIdx; });
    return { template: tpl, micro: micro, summary: { name: tpl.name, startDate: newSun, snapped: newSun !== o.newStart, shiftDays: shift, phaseWeeks: phaseWeeks, mesocycles: meso ? meso.length : 0,
      sessions: sessCount, sessionWeeks: micro.length, camps: camps.length, competitions: comps.length, flagged: flagged, dropped: dropped } };
  }

  /* ---------- Firestore: one batch ---------- */
  async function copyPlan(db, orgId, srcId, opts) {
    var col = db.collection('seasonTemplates').doc(orgId).collection('templates'), sref = col.doc(srcId);
    var got = await Promise.all([sref.get(), sref.collection('microcycles').get()]);
    if (!got[0].exists) throw new Error('the source plan no longer exists');
    var res = build(got[0].data() || {}, got[1].docs.map(function (d) { return { id: d.id, data: d.data() }; }), opts);
    var nref = col.doc();
    res.template.id = nref.id;
    var batch = db.batch();
    batch.set(nref, res.template);
    res.micro.forEach(function (m) { batch.set(nref.collection('microcycles').doc(m.id), m.data); });
    await batch.commit();
    return { id: nref.id, summary: res.summary, writes: 1 + res.micro.length };
  }

  /* ---------- the dialog (the same on both pages) ---------- */
  function openDialog(cfg) {
    var T = function (k, v) { var s = cfg.t ? cfg.t(k, v) : null; return s != null && s !== '' ? s : fmt(EN[k] || k, v); };
    var old = document.getElementById('plancopy-overlay'); if (old) old.remove();
    function el(tag, css, text, id) { var n = document.createElement(tag); if (css) n.style.cssText = css; if (text != null) n.textContent = text; if (id) n.id = id; return n; }
    var ov = el('div', 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:100000;display:flex;align-items:center;justify-content:center;padding:12px;', null, 'plancopy-overlay');
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    var box = el('div', 'background:#fff;color:#1a1a1a;border-radius:12px;max-width:460px;width:100%;max-height:92vh;overflow:auto;padding:18px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.3);');
    ov.appendChild(box);
    box.appendChild(el('div', 'font-weight:700;font-size:1.05rem;margin-bottom:6px', T('title')));
    box.appendChild(el('div', 'font-size:.8rem;color:#555;margin-bottom:12px', T('intro')));
    var inS = 'width:100%;min-height:40px;padding:6px 9px;border:1px solid #bbb;border-radius:8px;font:inherit;box-sizing:border-box;margin:3px 0 10px';
    function label(txt) { return el('label', 'display:block;font-size:.75rem;font-weight:700;color:#444;text-transform:uppercase;letter-spacing:.03em', txt); }
    box.appendChild(label(T('source')));
    var sel = el('select', inS, null, 'pc-source'); (cfg.templates || []).forEach(function (t) { var o = document.createElement('option'); o.value = t.id; o.textContent = t.name; sel.appendChild(o); });
    if (cfg.defaultSourceId) sel.value = cfg.defaultSourceId; box.appendChild(sel);
    box.appendChild(label(T('name')));
    var name = el('input', inS, null, 'pc-name'); name.type = 'text'; name.placeholder = T('namePh'); name.maxLength = 80; box.appendChild(name);
    box.appendChild(label(T('start')));
    var start = el('input', inS, null, 'pc-start'); start.type = 'date'; box.appendChild(start);
    var snap = el('div', 'font-size:.78rem;color:#444;margin:-6px 0 4px', '', 'pc-snap'); box.appendChild(snap);
    var shiftEl = el('div', 'font-size:.78rem;color:#444;margin:0 0 10px', '', 'pc-shift'); box.appendChild(shiftEl);
    box.appendChild(label(T('include')));
    var chk = {};
    ['phases', 'mesocycles', 'sessions', 'camps', 'competitions'].forEach(function (k) {
      var row = el('label', 'display:flex;align-items:center;gap:8px;min-height:32px;font-size:.9rem'); var c = el('input', 'width:18px;height:18px', null, 'pc-p-' + k); c.type = 'checkbox'; c.checked = true; chk[k] = c; row.appendChild(c); row.appendChild(document.createTextNode(T(k))); box.appendChild(row);
    });
    var msg = el('div', 'margin-top:10px;font-size:.85rem;font-weight:600;color:#b91c1c', '', 'pc-msg'); box.appendChild(msg);
    var res = el('div', 'margin-top:10px;font-size:.85rem', '', 'pc-result'); box.appendChild(res);
    var btns = el('div', 'display:flex;gap:8px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap');
    var cancel = el('button', 'min-height:40px;padding:0 14px;border:1px solid #bbb;background:#fff;border-radius:8px;cursor:pointer;font:inherit;font-weight:600', T('cancel'), 'pc-cancel'); cancel.type = 'button';
    var go = el('button', 'min-height:40px;padding:0 14px;border:0;background:#1b6b3a;color:#fff;border-radius:8px;cursor:pointer;font:inherit;font-weight:700', T('copy'), 'pc-go'); go.type = 'button';
    btns.appendChild(cancel); btns.appendChild(go); box.appendChild(btns);
    var touched = { start: false }, srcStart = null;
    function close() { ov.remove(); }
    cancel.addEventListener('click', close);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    function refresh() {
      var sun = sundayOnOrBefore(start.value);
      snap.textContent = sun ? T('snap', { d: sun }) : '';
      var oldSun = srcStart ? sundayOnOrBefore(srcStart) : null;
      shiftEl.textContent = sun && oldSun ? T('shift', { n: daysBetween(oldSun, sun) }) : '';
    }
    async function loadSource() {
      srcStart = null; refresh();
      try { var d = await cfg.db.collection('seasonTemplates').doc(cfg.orgId).collection('templates').doc(sel.value).get(); srcStart = d.exists ? (d.data() || {}).startDate : null; } catch (e) { srcStart = null; }
      var os = srcStart ? sundayOnOrBefore(srcStart) : null;
      if (os && !touched.start) start.value = addDays(os, 7 * NUM_WEEKS);
      refresh();
    }
    start.addEventListener('input', function () { touched.start = true; refresh(); });
    sel.addEventListener('change', loadSource);
    go.addEventListener('click', async function () {
      msg.textContent = '';
      if (!sel.value) { msg.textContent = T('needSource'); return; }
      if (!name.value.trim()) { msg.textContent = T('needName'); return; }
      if (!sundayOnOrBefore(start.value)) { msg.textContent = T('needStart'); return; }
      var parts = {}; Object.keys(chk).forEach(function (k) { parts[k] = chk[k].checked; });
      go.disabled = true; cancel.disabled = true; go.textContent = T('working');
      try {
        var r = await PlanCopy.copyPlan(cfg.db, cfg.orgId, sel.value, { name: name.value, newStart: start.value, parts: parts, uid: cfg.uid });
        var s = r.summary; res.textContent = '';
        res.appendChild(el('div', 'font-weight:700;color:#1b6b3a;margin-bottom:6px', T('done', { name: s.name, d: s.startDate }), 'pc-done'));
        var lines = [];
        if (parts.phases) lines.push(T('cPhases', { n: s.phaseWeeks })); if (parts.mesocycles) lines.push(T('cMeso', { n: s.mesocycles })); if (parts.sessions) lines.push(T('cSess', { n: s.sessions, w: s.sessionWeeks }));
        if (parts.camps) lines.push(T('cCamps', { n: s.camps })); if (parts.competitions) lines.push(T('cComps', { n: s.competitions }));
        lines.forEach(function (l) { res.appendChild(el('div', null, l)); });
        if (s.flagged) res.appendChild(el('div', 'color:#b45309;font-weight:600', T('flagged', { n: s.flagged })));
        if (s.dropped.length) res.appendChild(el('div', 'color:#b91c1c', T('dropped', { list: s.dropped.map(function (x) { return (x.title || '?') + (x.startDate ? ' (' + x.startDate + ')' : ''); }).join(', ') }), 'pc-dropped'));
        res.appendChild(el('div', 'color:#555;margin-top:6px', T('assignHint')));
        go.style.display = 'none'; cancel.disabled = false; cancel.textContent = T('close');
        if (cfg.onDone) { try { await cfg.onDone(r); } catch (e) { console.warn('[plan-copy] onDone failed', e); } }
      } catch (e) {
        console.error('[plan-copy] failed', e); msg.textContent = T('failed', { err: (e && (e.message || e.code)) || 'error' });
        go.disabled = false; cancel.disabled = false; go.textContent = T('copy');
      }
    });
    document.body.appendChild(ov);
    loadSource(); name.focus();
    return ov;
  }
  return { build: build, copyPlan: copyPlan, openDialog: openDialog, sundayOnOrBefore: sundayOnOrBefore, addDays: addDays, daysBetween: daysBetween, EN: EN };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = PlanCopy;
