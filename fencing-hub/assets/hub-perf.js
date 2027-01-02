/* Team Saudi Fencing hub — Performance Analysis: shared logic (plain script, no Firestore; the DOM is touched only by HubPerf.bf, the bout form UI at the end). Épée only.
   Used by /fencing-hub/performance/, the Athlete Profile "Performance" card and (step 2) the ADA athlete page. Tested by scripts/test-perf-metrics.js
   under TZ=UTC and TZ=Europe/Budapest.

   A bout (performance/{orgId}/bouts/{boutId}) keeps COUNTS only; every metric below is computed on read, so a formula fix never needs a data migration.
   Counts per action family: {att, pts} = attempts and points (touches scored). Families: attack, parry (parry-riposte), counter, second (second intention).
   Dates are local YYYY-MM-DD strings, never toISOString().

   Corrections against the old stand-alone app (audit 2026-12-17):  every efficiency is clamped to 0..1 (CES, per-bout CES and TSE alike);  TSE lives here;
   dates are local;  SE is a ROLLING 365-day value (Szepesi load + success, Milisic efficiency) with per-team targets (HUB_PERF_TARGETS in hub-constants.js);  P > A is rejected by validateBout.
   "No data" is null (zero attempts, zero bouts), never a made-up 0. */
var HubPerf = (function () {
  var FAMILIES = ['attack', 'parry', 'counter', 'second'];
  var SEGMENTS = ['early', 'mid', 'late'];
  var KINDS = ['training', 'competition'];
  var PRIORITIES = ['A', 'B', 'C'];
  var LIMITS = { att: 200, score: 45, opponent: 80, notes: 500 };
  var NUM_WEEKS = 52, WEEK_START = 0;   // a season is 52 weeks from the Sunday on or before its start date (same as the Weekly plan, HubPlanned)

  /* ───────── dates (local, DST-safe) ───────── */
  function pad(n) { return String(n).padStart(2, '0'); }
  function toISO(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function isISO(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(parseISO(s)) === s; }
  function daysBetween(a, b) { return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000); }
  function anchorOf(startISO) { var d = parseISO(startISO); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() - WEEK_START + 7) % 7)); }

  /* seasonKey 'YYYY-YY' of a season template start date (the hub's athlete plans use the same key): 2026-09-01 -> '2026-27'. */
  function seasonKeyFor(startISO) { if (!isISO(startISO)) return null; var y = +startISO.slice(0, 4); return y + '-' + pad((y + 1) % 100); }
  /* seasonKey(date, starts): the key of the season (template start date, or an array of them) whose 52 weeks contain the date; null when no season covers it. */
  function seasonKey(dateISO, starts) {
    if (!isISO(dateISO)) return null;
    var list = Array.isArray(starts) ? starts : [starts], found = null;
    list.forEach(function (s) {
      if (!isISO(s)) return;
      var w = Math.floor(daysBetween(anchorOf(s), parseISO(dateISO)) / 7);
      if (w >= 0 && w < NUM_WEEKS && (found === null || s > found)) found = s;     // two seasons overlapping: the later start wins
    });
    return found === null ? null : seasonKeyFor(found);
  }
  function isSeasonKey(k) { return typeof k === 'string' && /^\d{4}-\d{2}$/.test(k) && (+k.slice(0, 4) + 1) % 100 === +k.slice(5); }

  /* ───────── primitives ───────── */
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function round0(x) { return Math.round(x + 1e-9); }                                   // half up, immune to 28.499999999999996
  function pctOf(n, d) { return d > 0 ? Math.floor((200 * n + d) / (2 * d)) : null; }  // round(100 * n / d), integer arithmetic, null when d = 0
  function isInt(v, lo, hi) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v && v >= lo && v <= hi; }
  function fam(x) { return { att: x && isInt(x.att, 0, 1e9) ? x.att : 0, pts: x && isInt(x.pts, 0, 1e9) ? x.pts : 0 }; }
  function empty() { var o = {}; FAMILIES.forEach(function (f) { o[f] = { att: 0, pts: 0 }; }); return o; }

  /* Sum the four families over bouts' actions (or over one segment: pass seg = 'early'|'mid'|'late' to sum that segment of the bouts that have segments). */
  function sumFamilies(bouts, seg) {
    var t = empty();
    (bouts || []).forEach(function (b) {
      var src = seg ? (b && b.segments && b.segments[seg]) : (b && b.actions);
      if (!src) return;
      FAMILIES.forEach(function (f) { var x = fam(src[f]); t[f].att += x.att; t[f].pts += x.pts; });
    });
    return t;
  }
  function totalOf(families) { var a = 0, p = 0; FAMILIES.forEach(function (f) { a += families[f].att; p += families[f].pts; }); return { att: a, pts: p }; }

  /* ───────── the metrics ───────── */
  /* CES (Composite Efficiency Score) = round(clamp01(points / attempts over the four families) * 100); null when there are no attempts. */
  function ces(families) { var t = totalOf(families); return t.att > 0 ? round0(clamp01(t.pts / t.att) * 100) : null; }
  /* Per-bout CES: the same formula on the one bout (clamped, unlike the old app's stored value). */
  function boutCes(b) { return ces(sumFamilies([b])); }
  /* Win rate = round(wins / bouts * 100) over the bouts given; null when there are none. */
  function winRate(bouts) { var r = record(bouts); return pctOf(r.w, r.w + r.l); }
  function record(bouts) { var w = 0, l = 0; (bouts || []).forEach(function (b) { if (b && b.result === 'W') w++; else if (b && b.result === 'L') l++; }); return { w: w, l: l }; }
  /* Touches made = all points scored over the four families. */
  function touches(bouts) { return totalOf(sumFamilies(bouts)).pts; }
  /* Workload factor = 0.6 + 0.6 * clamp01(count / target): 0.6 with no workload, 1.2 at (or past) the target. */
  function workloadFactor(count, target) { return 0.6 + 0.6 * clamp01(target > 0 ? count / target : 0); }
  /* ───────── SE: rolling 365 days ───────── */
  /* SE(D) = round(min(1, winRate * workload) * 100) over the bouts dated D-364 .. D (365 days, both ends in; D defaults to today, local).
     winRate = W / (W + L) over ALL bouts (training + competition), not rounded.  workload = 0.4 * f(bouts) + 0.3 * f(lessons) + 0.3 * f(touches), f = workloadFactor
     (0.6 .. 1.2), same weights, factor range and min(1, ...) cap as the old app so values stay comparable.  bouts = W + L in the window; touches = points scored in the window;
     lessons = attendance records in the window ticked 'Lesson' for the athlete (lessonDates = one ISO date per ticked record).
     target = HUB_PERF_TARGETS[team] = {bouts, lessons, touches}; null when there are no bouts in the window or no usable target. */
  var WINDOW_DAYS = 365;
  function addDaysISO(iso, n) { var d = parseISO(iso); return toISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); }
  function todayISO() { return toISO(new Date()); }
  function windowFrom(D) { return addDaysISO(D, -(WINDOW_DAYS - 1)); }
  function inWindow(date, D) { return isISO(date) && date >= windowFrom(D) && date <= D; }
  function lessonCount(lessonDates, D) { var n = 0; (lessonDates || []).forEach(function (d) { if (inWindow(d, D)) n++; }); return n; }
  function targetOk(t) { return !!t && t.bouts > 0 && t.lessons > 0 && t.touches > 0; }
  /* the formula alone, from window counts: w wins, n bouts, lessons, touches */
  function seFrom(w, n, lessons, touchesN, target) {
    if (!(n > 0) || !targetOk(target)) return null;
    var workload = 0.4 * workloadFactor(n, target.bouts) + 0.3 * workloadFactor(lessons, target.lessons) + 0.3 * workloadFactor(touchesN, target.touches);
    return round0(Math.min(1, (w / n) * workload) * 100);
  }
  /* everything the SE tile shows, for the window ending on D */
  function rolling(bouts, lessonDates, target, D) {
    D = D || todayISO();
    var inw = (bouts || []).filter(function (b) { return b && inWindow(b.date, D); });
    var r = record(inw), n = r.w + r.l, rc = record(inw.filter(function (b) { return b.kind === 'competition'; })), les = lessonCount(lessonDates, D), tch = touches(inw);
    return { from: windowFrom(D), to: D, bouts: n, w: r.w, l: r.l, touches: tch, lessons: les, winRate: pctOf(r.w, n), compBouts: rc.w + rc.l, compWinRate: pctOf(rc.w, rc.w + rc.l),
             se: seFrom(r.w, n, les, tch, target) };
  }
  function se(bouts, lessonDates, target, D) { return rolling(bouts, lessonDates, target, D).se; }
  /* The 52 Saturdays of a season (the Weekly plan's Sunday-Saturday weeks): the last day of each week. */
  function seasonSaturdays(startISO) { var a = anchorOf(startISO), out = []; for (var i = 0; i < NUM_WEEKS; i++) out.push(toISO(new Date(a.getFullYear(), a.getMonth(), a.getDate() + 7 * i + 6))); return out; }
  /* SE trend: the rolling value at each given date (Saturdays), dates after today and dates without an SE (no bouts in that window) left out. */
  function seTrend(bouts, lessonDates, target, dates, today) {
    today = today || todayISO(); var out = [];
    (dates || []).forEach(function (d) { if (d > today) return; var v = se(bouts, lessonDates, target, d); if (v !== null) out.push({ date: d, se: v }); });
    return out;
  }
  /* TSE (Time-segment Efficiency) over competition bouts that have segments (DE and older stage-less ones; Pool bouts have none and count only in totals, CES and win rate): the mean of the clamped points / attempts of the early, mid and late segments,
     skipping a segment with no attempts (it has no efficiency; the old app counted it as 0), * 100 rounded; null when no segment has attempts. */
  function tse(bouts) {
    var effs = [];
    SEGMENTS.forEach(function (s) { var t = totalOf(sumFamilies((bouts || []).filter(function (b) { return b && b.kind === 'competition' && b.segments; }), s)); if (t.att > 0) effs.push(clamp01(t.pts / t.att)); });
    if (!effs.length) return null;
    var sum = 0; effs.forEach(function (e) { sum += e; });
    return round0(sum / effs.length * 100);
  }
  /* Action points share per family = round(family points / all points * 100) (attempts are ignored); every family null when no points were scored. */
  function actionShare(families) {
    var t = totalOf(families), o = {};
    FAMILIES.forEach(function (f) { o[f] = pctOf(families[f].pts, t.pts); });
    return o;
  }
  /* Efficiency per action family = round(clamp01(points / attempts) * 100); null for a family with no attempts (never a made-up 0). Feeds the radar chart. */
  function familyEfficiency(bouts) {
    var t = sumFamilies(bouts), o = {};
    FAMILIES.forEach(function (f) { o[f] = t[f].att > 0 ? round0(clamp01(t[f].pts / t[f].att) * 100) : null; });
    return o;
  }
  /* Efficiency per time segment over the competition bouts that have segments: {n: bouts used, early, mid, late} (each 0..100 or null when the segment has no attempts). */
  function segmentSeries(bouts) {
    var comp = (bouts || []).filter(function (b) { return b && b.kind === 'competition' && b.segments; }), o = { n: comp.length };
    SEGMENTS.forEach(function (s) { var t = totalOf(sumFamilies(comp, s)); o[s] = t.att > 0 ? round0(clamp01(t.pts / t.att) * 100) : null; });
    return o;
  }
  /* "Late drop": N (whole percent) when the late segment is at least 20% BELOW the early one (relative) over at least 3 competition bouts with segments; otherwise null. */
  function lateDrop(series) {
    if (!series || !(series.n >= 3) || series.early == null || series.late == null || !(series.early > 0)) return null;
    return series.late <= series.early * 0.8 + 1e-9 ? round0((series.early - series.late) / series.early * 100) : null;
  }
  /* Competition results by priority: {A:{w,l}, B:{w,l}, C:{w,l}} over competition bouts that carry a priority snapshot. */
  function byPriority(bouts) {
    var o = { A: { w: 0, l: 0 }, B: { w: 0, l: 0 }, C: { w: 0, l: 0 } };
    (bouts || []).forEach(function (b) { if (b && b.kind === 'competition' && o[b.priority]) { if (b.result === 'W') o[b.priority].w++; else if (b.result === 'L') o[b.priority].l++; } });
    return o;
  }
  /* Efficiency trend: one point per bout (date order, then id) with its clamped CES; bouts without attempts are left out. */
  function trend(bouts) {
    return (bouts || []).map(function (b) { return { date: b.date, id: b.id || '', ces: boutCes(b) }; }).filter(function (p) { return p.ces !== null; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
  }
  /* Everything one athlete's summary shows, from that athlete's bouts of ONE season. */
  function summary(bouts) {
    var fams = sumFamilies(bouts), r = record(bouts), comp = (bouts || []).filter(function (b) { return b.kind === 'competition'; });
    return { bouts: r.w + r.l, w: r.w, l: r.l, winRate: winRate(bouts), ces: ces(fams), tse: tse(bouts), touches: touches(bouts), families: fams,
             share: actionShare(fams), byPriority: byPriority(bouts), competitionBouts: comp.length, unverified: (bouts || []).filter(function (b) { return b.verified !== true; }).length };
  }

  /* The format of a TRAINING bout: '5 touches' (to5) or 'DE 15' (de15). Saved value first; an older bout without one: DE 15 when either score is above 5, else 5 touches.
     A competition bout has no format (null). Separate from stage (Pool | DE) and from the Early / Middle / Late segments: a training bout never shows them. It changes no metric (CES, TSE, win rate, SE). */
  var FORMATS = ['to5', 'de15'];
  function boutFormat(b) {
    if (!b || typeof b !== 'object') return 'to5';
    if (b.kind === 'competition') return null;
    if (FORMATS.indexOf(b.format) > -1) return b.format;
    return (typeof b.scoreFor === 'number' && b.scoreFor > 5) || (typeof b.scoreAgainst === 'number' && b.scoreAgainst > 5) ? 'de15' : 'to5';
  }
  /* ───────── bout validation ───────── */
  /* validateBout(b, {today: 'YYYY-MM-DD'}) -> list of error codes ([] = valid); the page shows hubT('perf.err.' + code). Mirrors the proposed Firestore rules. */
  function validateBout(b, opts) {
    var e = [], today = opts && opts.today;
    if (!b || typeof b !== 'object') return ['bout'];
    if (!isISO(b.date)) e.push('date'); else if (today && b.date > today) e.push('dateFuture');
    if (!isSeasonKey(b.seasonKey)) e.push('season');
    if (KINDS.indexOf(b.kind) < 0) e.push('kind');
    if (b.stage != null && !(b.kind === 'competition' && (b.stage === 'pool' || b.stage === 'de'))) e.push('stage');   // optional, competition only; none = DE (an older competition bout)
    if (b.format != null && !(b.kind === 'training' && FORMATS.indexOf(b.format) > -1)) e.push('format');      // optional, training only: 'to5' | 'de15' (separate from stage; changes no metric)
    if (b.kind !== 'competition' && b.competitionId) e.push('competitionOnly');
    if (b.competitionId != null && (typeof b.competitionId !== 'string' || b.competitionId.length < 1 || b.competitionId.length > 100)) e.push('competition');
    if (b.priority != null && PRIORITIES.indexOf(b.priority) < 0) e.push('priority');
    if (typeof b.opponent !== 'string' || b.opponent.length > LIMITS.opponent) e.push('opponent');
    if (b.result !== 'W' && b.result !== 'L') e.push('result');
    if (!isInt(b.scoreFor, 0, LIMITS.score)) e.push('scoreFor');
    if (!isInt(b.scoreAgainst, 0, LIMITS.score)) e.push('scoreAgainst');
    if ((b.result === 'W' && b.scoreFor < b.scoreAgainst) || (b.result === 'L' && b.scoreFor > b.scoreAgainst)) e.push('scoreResult');   // a tie is allowed: priority decides an épée bout
    if (typeof b.notes !== 'string' || b.notes.length > LIMITS.notes) e.push('notes');
    function famErrors(src) {                                   // returns codes for one {attack, parry, counter, second}
      var out = [];
      if (!src || typeof src !== 'object') return ['actions'];
      FAMILIES.forEach(function (f) {
        var x = src[f];
        if (!x || !isInt(x.att, 0, LIMITS.att) || !isInt(x.pts, 0, LIMITS.att)) out.push('actions');
        else if (x.pts > x.att) out.push('pointsOverAttempts');
      });
      return out;
    }
    famErrors(b.actions).forEach(function (c) { if (e.indexOf(c) < 0) e.push(c); });
    if (b.kind === 'competition' && b.stage !== 'pool') {       // a DE (or older, stage-less) competition bout is entered per segment (early / mid / late); its totals are their sum. A pool bout has no segments
      if (!b.segments || typeof b.segments !== 'object') e.push('segments');
      else {
        var sum = empty(), bad = false;
        SEGMENTS.forEach(function (s) {
          var seg = b.segments[s]; famErrors(seg).forEach(function (c) { if (e.indexOf(c) < 0) e.push(c); });
          if (seg) FAMILIES.forEach(function (f) { var x = fam(seg[f]); sum[f].att += x.att; sum[f].pts += x.pts; });
        });
        FAMILIES.forEach(function (f) { if (!b.actions || !b.actions[f] || b.actions[f].att !== sum[f].att || b.actions[f].pts !== sum[f].pts) bad = true; });
        if (bad) e.push('segmentsSum');                         // the stored totals are the sum of the three segments
      }
    } else if (b.segments != null) e.push('segmentsOnly');
    return e;
  }
  /* The totals of a competition bout = the sum of its three segments (the form calls this on every change). */
  function actionsFromSegments(segments) {
    var t = empty();
    SEGMENTS.forEach(function (s) { FAMILIES.forEach(function (f) { var x = fam(segments && segments[s] && segments[s][f]); t[f].att += x.att; t[f].pts += x.pts; }); });
    return t;
  }
  /* A template competition's priority letter: its priority, else from importance 5-4 A, 3-2 B, else C (the hub's rule everywhere). */
  function prioLetter(c) {
    if (c && PRIORITIES.indexOf(c.priority) > -1) return c.priority;
    var n = parseInt(c && c.importance, 10);
    return n >= 4 ? 'A' : n >= 2 ? 'B' : 'C';
  }
  function emptyActions() { return empty(); }
  function emptySegments() { var o = {}; SEGMENTS.forEach(function (s) { o[s] = empty(); }); return o; }

  /* ───────── bout form UI (shared by the coach mobile Performance tab and the athlete app Performance tab) ─────────
     Visual only: the same fields, keys and validation as before. DOM is touched only when these are called (the file still loads under node).
     bf.resultCard(o) -> {node, sf, sa, getResult(), sync()}   Me : Opponent score, big - / +, and a Win / Loss badge set from the score.
         A tie shows no badge and a small Win | Loss choice instead (an epee tie is decided by priority, and the stored `result` must be W or L).
     bf.actions(host, prefix, src, o)                          four coloured cards (ATT, P-R, ATTp, 2IN): Attempted LEFT, Scored RIGHT; fills o.steppers['att-'+prefix+f] / ['pts-...'].
     o = { t: translate fn, onChange: fn, steppers: {} (actions) }. Colours: --bf-* in hub.css. Layout is forced LTR (dir="ltr") in both languages. */
  var BF_GROUPS = { attack: 'att', parry: 'pr', counter: 'attp', second: 'in2' };
  function bfEl(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function bfStepper(id, val, max, onChange, t) {
    var w = bfEl('div', 'bf-stp'), m = bfEl('button', 'bf-b', '−'), p = bfEl('button', 'bf-b', '+'), inp = bfEl('input', 'bf-n');
    m.type = p.type = 'button'; m.id = id + '-m'; p.id = id + '-p';
    m.setAttribute('aria-label', t('perf.less')); p.setAttribute('aria-label', t('perf.more'));
    inp.type = 'number'; inp.id = id; inp.min = '0'; inp.max = String(max); inp.inputMode = 'numeric'; inp.dir = 'ltr'; inp.value = String(val || 0);
    function cur() { var n = parseInt(inp.value, 10); return isNaN(n) ? 0 : n; }
    m.addEventListener('click', function () { inp.value = String(Math.max(0, cur() - 1)); onChange(); });
    p.addEventListener('click', function () { inp.value = String(Math.min(max, cur() + 1)); onChange(); });
    inp.addEventListener('input', onChange); inp.addEventListener('change', onChange);
    w.appendChild(m); w.appendChild(inp); w.appendChild(p);
    return { node: w, input: inp, minus: m, plus: p, get: function () { var s = inp.value.trim(); return s === '' ? 0 : (/^\d+$/.test(s) ? Number(s) : NaN); } };
  }
  function bfResultCard(o) {
    var t = o.t, result = o.result === 'L' ? 'L' : 'W', api;
    var card = bfEl('div', 'bf-result'); card.id = 'pf-m-resultcard'; card.setAttribute('dir', 'ltr');
    var head = bfEl('div', 'bf-rhead'); head.appendChild(bfEl('span', 'bf-rlabel', t('perf.fResult')));
    var badge = bfEl('span', 'bf-badge'); badge.id = 'pf-m-badge'; badge.setAttribute('role', 'status'); head.appendChild(badge); card.appendChild(head);
    var onC = function () { api.sync(); o.onChange(); };
    var sf = bfStepper('pf-m-sf', o.scoreFor, o.max, onC, t), sa = bfStepper('pf-m-sa', o.scoreAgainst, o.max, onC, t);
    var grid = bfEl('div', 'bf-rgrid');
    [['perf.scoreFor', sf], ['perf.scoreAgainst', sa]].forEach(function (x, i) {
      var col = bfEl('div', 'bf-rcol'); col.appendChild(bfEl('span', 'bf-cap', t(x[0]))); col.appendChild(x[1].node); grid.appendChild(col);
      if (i === 0) grid.appendChild(bfEl('span', 'bf-colon', ':'));
    });
    card.appendChild(grid);
    var tie = bfEl('div', 'bf-tie'); tie.id = 'pf-m-tie'; tie.setAttribute('role', 'group');
    ['W', 'L'].forEach(function (r) {
      var b = bfEl('button', null, t(r === 'W' ? 'perf.win' : 'perf.loss')); b.type = 'button'; b.id = 'pf-m-res-' + r; b.dataset.v = r;
      b.addEventListener('click', function () { result = r; api.sync(); o.onChange(); }); tie.appendChild(b);
    });
    card.appendChild(tie);
    api = {
      node: card, sf: sf, sa: sa, getResult: function () { return result; },
      sync: function () {
        var a = sf.get(), b = sa.get(), valid = !isNaN(a) && !isNaN(b);
        if (valid && a > b) result = 'W'; else if (valid && a < b) result = 'L';
        var tied = valid && a === b, show = valid && !tied;
        badge.hidden = !show; badge.textContent = show ? t(result === 'W' ? 'perf.win' : 'perf.loss') : ''; badge.dataset.result = show ? result : '';
        tie.hidden = !tied;
        Array.prototype.forEach.call(tie.children, function (x) { var on = x.dataset.v === result; x.className = on ? 'on' : ''; x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      }
    };
    api.sync();
    return api;
  }
  function bfActions(host, prefix, src, o) {
    var t = o.t;
    FAMILIES.forEach(function (f) {
      var card = bfEl('div', 'bf-act bf-' + BF_GROUPS[f]); card.dataset.fam = f; card.setAttribute('dir', 'ltr');
      var h = bfEl('div', 'bf-ahead'); h.appendChild(bfEl('span', 'bf-code', t('perf.abbr.' + f))); h.appendChild(bfEl('span', 'bf-aname', t('perf.fam.' + f))); card.appendChild(h);
      var g = bfEl('div', 'bf-agrid');
      ['att', 'pts'].forEach(function (k) {
        var key = k + '-' + (prefix ? prefix + '-' : ''), s = bfStepper('pf-m-' + key + f, src[f][k], LIMITS.att, o.onChange, t);
        o.steppers[key + f] = s;
        var col = bfEl('div', 'bf-acol'); col.dataset.k = k; col.appendChild(bfEl('span', 'bf-cap', t(k === 'att' ? 'perf.attempts' : 'perf.points'))); col.appendChild(s.node); g.appendChild(col);
      });
      card.appendChild(g); host.appendChild(card);
    });
  }

  /* bf.panel(st, o) -> {stageNode, body, steppers, render(), collect()}   The competition stage + the action cards, on ONE shared state object st
     ({kind, stage: 'pool' | 'de', seg: 'early' | 'mid' | 'late', actions, segments}; the page owns st and its other fields).
       training            -> the four cards on st.actions (no stage, no segments)
       competition + pool  -> the same four cards on st.actions; saved stage 'pool', NO segments
       competition + de    -> an Early | Middle | Late picker (each tab shows scored/attempted entered in it) and the cards of the selected segment only;
                              saved stage 'de', segments as before, actions = the sum of the three segments (HubPerf.actionsFromSegments)
     DE -> Pool with segment data asks o.confirm(t('perf.stageMerge')) (default window.confirm): OK keeps the totals and drops the segments, Cancel stays on DE.
     Values live in st (every stepper change is copied there), so a hidden segment keeps its numbers. collect() -> {stage, segments, actions}. o = {t, onChange, confirm}. */
  function bfPick(id, items, onPick) {
    var node = bfEl('div', 'bf-pick'); node.id = id; node.setAttribute('role', 'group'); node.setAttribute('dir', 'ltr'); var btn = {};
    items.forEach(function (x) { var b = bfEl('button'); b.type = 'button'; b.id = id + '-' + x[0]; b.dataset.v = x[0]; b.appendChild(bfEl('span', 'bf-pl', x[1])); b.addEventListener('click', function () { onPick(x[0]); }); node.appendChild(b); btn[x[0]] = b; });
    return { node: node, btn: btn, set: function (v) { Object.keys(btn).forEach(function (k) { var on = k === v; btn[k].className = on ? 'on' : ''; btn[k].setAttribute('aria-pressed', on ? 'true' : 'false'); }); } };
  }
  function bfNum(x) { return typeof x === 'number' && isFinite(x) ? x : 0; }
  function bfPanel(st, o) {
    var t = o.t, steppers = {}, conf = o.confirm || function (m) { return window.confirm(m); };
    if (st.stage !== 'pool') st.stage = 'de'; if (SEGMENTS.indexOf(st.seg) < 0) st.seg = 'early'; if (FORMATS.indexOf(st.format) < 0) st.format = 'to5';
    var body = bfEl('div'); body.id = 'pf-m-actions';
    var stagePick = bfPick('pf-m-stage', [['pool', t('perf.stage.pool')], ['de', t('perf.stage.de')]], setStage);
    var formatPick = bfPick('pf-m-format', FORMATS.map(function (x) { return [x, t('perf.format.' + x)]; }), function (v) { st.format = v; formatPick.set(v); o.onChange(); });
    var segPick = bfPick('pf-m-seg', SEGMENTS.map(function (s) { return [s, t('perf.seg.' + s)]; }), function (s) { st.seg = s; render(); });
    SEGMENTS.forEach(function (s) { var c = bfEl('span', 'bf-segcount'); c.dataset.seg = s; segPick.btn[s].appendChild(c); });
    function isDe() { return st.kind === 'competition' && st.stage === 'de'; }
    function cur() { return isDe() ? { prefix: st.seg + '-', dst: st.segments[st.seg] } : { prefix: '', dst: st.actions }; }
    function sync() {
      var c = cur(); FAMILIES.forEach(function (f) { var a = steppers['att-' + c.prefix + f], p = steppers['pts-' + c.prefix + f]; if (a && p) c.dst[f] = { att: a.get(), pts: p.get() }; });
    }
    function counts() {
      SEGMENTS.forEach(function (s) {
        var a = 0, p = 0, bad = false; FAMILIES.forEach(function (f) { var x = st.segments[s][f] || {}; a += bfNum(x.att); p += bfNum(x.pts); if (bfNum(x.pts) > bfNum(x.att)) bad = true; });
        var c = segPick.btn[s].querySelector('.bf-segcount'); c.textContent = p + '/' + a; c.classList.toggle('bad', bad);
      });
    }
    function hasSegData() { return SEGMENTS.some(function (s) { return FAMILIES.some(function (f) { var x = st.segments[s][f] || {}; return bfNum(x.att) > 0 || bfNum(x.pts) > 0; }); }); }
    function setStage(s) {
      if (s === st.stage) return;
      if (s === 'pool' && hasSegData()) {
        if (!conf(t('perf.stageMerge'))) return;                                   // Cancel: stay on DE
        st.actions = actionsFromSegments(st.segments); st.segments = emptySegments(); st.seg = 'early';
      }
      st.stage = s; render(); o.onChange();
    }
    function onStep() { sync(); counts(); o.onChange(); }
    function render() {
      body.textContent = ''; Object.keys(steppers).forEach(function (k) { delete steppers[k]; });
      stagePick.set(st.stage); segPick.set(st.seg); formatPick.set(st.format);
      var c = cur(); if (isDe()) { body.appendChild(segPick.node); counts(); }
      bfActions(body, isDe() ? st.seg : '', c.dst, { t: t, onChange: onStep, steppers: steppers });
    }
    function collect() {
      sync();
      function copy(x) { return JSON.parse(JSON.stringify(x, function (k, v) { return typeof v === 'number' && !isFinite(v) ? 'NaN' : v; }), function (k, v) { return v === 'NaN' ? NaN : v; }); }
      if (st.kind !== 'competition') return { stage: null, segments: null, format: st.format, actions: copy(st.actions) };      // training: the format; never a stage or segments
      if (st.stage === 'pool') return { stage: 'pool', segments: null, format: null, actions: copy(st.actions) };
      var segs = copy(st.segments); return { stage: 'de', segments: segs, format: null, actions: actionsFromSegments(segs) };
    }
    return { stageNode: stagePick.node, formatNode: formatPick.node, body: body, steppers: steppers, render: render, collect: collect };
  }

  return {
    FAMILIES: FAMILIES, SEGMENTS: SEGMENTS, KINDS: KINDS, PRIORITIES: PRIORITIES, LIMITS: LIMITS, NUM_WEEKS: NUM_WEEKS,
    isISO: isISO, toISO: toISO, parseISO: parseISO, seasonKeyFor: seasonKeyFor, seasonKey: seasonKey, isSeasonKey: isSeasonKey,
    sumFamilies: sumFamilies, ces: ces, boutCes: boutCes, record: record, winRate: winRate, touches: touches, workloadFactor: workloadFactor, se: se, seFrom: seFrom, rolling: rolling, seTrend: seTrend, seasonSaturdays: seasonSaturdays, windowFrom: windowFrom, inWindow: inWindow, lessonCount: lessonCount, addDaysISO: addDaysISO, WINDOW_DAYS: WINDOW_DAYS, tse: tse,
    familyEfficiency: familyEfficiency, segmentSeries: segmentSeries, lateDrop: lateDrop,
    actionShare: actionShare, byPriority: byPriority, trend: trend, summary: summary, validateBout: validateBout, actionsFromSegments: actionsFromSegments, FORMATS: FORMATS, boutFormat: boutFormat,
    prioLetter: prioLetter, emptyActions: emptyActions, emptySegments: emptySegments,
    bf: { resultCard: bfResultCard, panel: bfPanel }
  };
})();
