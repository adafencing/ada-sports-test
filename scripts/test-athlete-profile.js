#!/usr/bin/env node
/**
 * Tests for the Athlete Profiles pages (fencing-hub/athlete-profiles/ roster + athlete/ profile). Node built-ins only.
 *
 *   node scripts/test-athlete-profile.js
 *
 * Runs the REAL pure functions extracted from both pages under TZ=UTC and TZ=Europe/Budapest, against:
 *   - the Attendance Reports page's own rateOf / computeReport / periodRange (attendance rules and the "last 30 days" range are REUSED, not re-invented)
 *   - the Individual plans page (plan resolution fork -> templateId -> default, seasonKey, status)
 * and checks the age calculation, the field validation (limits of the published rules), that an update() writes ONLY the changed allowed fields
 * (empty -> null, numbers as numbers), and that the two pages can write nothing else.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');

if (!process.env.AP_TZ_CHILD) {
  let failed = 0;
  for (const tz of ['UTC', 'Europe/Budapest']) {
    const r = cp.spawnSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { AP_TZ_CHILD: '1', TZ: tz }), stdio: 'inherit' });
    if (r.status !== 0) failed++;
  }
  process.exit(failed ? 1 : 0);
}

const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
const scriptOf = (html, marker) => html.match(/<script>([\s\S]*?)<\/script>/g).map(x => x.replace(/<\/?script>/g, '')).filter(x => x.indexOf(marker) > -1)[0];
function pureFrom(html, marker, startMarker) {
  const js = scriptOf(html, marker), a = js.indexOf(startMarker), b = js.indexOf('/* ───────── state');
  if (a < 0 || b < 0) throw new Error('pure section not found for ' + marker);
  const ctx = vm.createContext({ Number, Math, Date, String, Array, Object, parseInt, Promise });
  vm.runInContext(read('fencing-hub/assets/hub-attendance.js') + ';this.HubAtt = HubAtt;', ctx);   // the pages load it: the ONE attendance rate
  vm.runInContext(js.slice(a, b), ctx); return ctx;
}
const rosterHtml = read('fencing-hub/athlete-profiles/index.html'), profileHtml = read('fencing-hub/athlete-profiles/athlete/index.html');
const R = pureFrom(rosterHtml, 'ATHLETE ROSTER', 'var CODES');
const P = pureFrom(profileHtml, 'ATHLETE PROFILE', 'var CODES');
const I = pureFrom(read('fencing-hub/periodization/individual/index.html'), 'INDIVIDUAL PLANS', 'var NUM_WEEKS');

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log('FAIL  ' + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail))); } };
const j = x => JSON.stringify(x);
const tz = process.env.TZ;

/* ───────── the Attendance Reports page, extracted ───────── */
const repSrc = read('fencing-hub/attendance/reports/index.html');
function grabFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('function not found: ' + name);
  let k = src.indexOf('{', i), depth = 0;
  for (; k < src.length; k++) { if (src[k] === '{') depth++; else if (src[k] === '}' && --depth === 0) break; }
  return src.slice(i, k + 1);
}
const line = (src, re) => { const m = src.match(re); if (!m) throw new Error('line not found: ' + re); return m[0]; };
function reportsCtx() {
  const c = { Number, Math, String, Array, Object, parseInt, __now: 0 };
  vm.createContext(c); vm.runInContext(read('fencing-hub/assets/hub-attendance.js') + ';this.HubAtt = HubAtt;', c);
  c.Date = class extends Date { constructor(...a) { if (a.length === 0) super(c.__now); else super(...a); } static now() { return c.__now; } };
  vm.runInContext([line(repSrc, /var CODES = [^\n]*/), line(repSrc, /var THRESHOLD = [^\n]*/),
    "var GROUPS = [['Senior', 'Senior', null], ['U20', 'U20', null], ['U17 Dammam', 'U17', 'Dammam'], ['U17 Riyadh', 'U17', 'Riyadh'], ['U14 Dammam', 'U14', 'Dammam'], ['U14 Riyadh', 'U14', 'Riyadh']];",
    line(repSrc, /function pad\(n\) \{[^\n]*\}/), line(repSrc, /function toISO\(d\) \{[^\n]*\}/), grabFn(repSrc, 'groupOf'), grabFn(repSrc, 'isSc'), grabFn(repSrc, 'sessRank'), grabFn(repSrc, 'computeReport'), grabFn(repSrc, 'periodRange')].join('\n'), c);
  return c;
}
const REP = reportsCtx();
check('the Attendance Reports functions were extracted', typeof REP.computeReport === 'function' && typeof REP.periodRange === 'function' && typeof REP.HubAtt.rate === 'function');

/* sample records: old-style ({date}_am_fencing / sc, type fencing | sc) and new-style ({date}_t1 / _t2) records over 40 days, marks of 5 athletes, unmarked cases; EVERY record counts, whatever its type or id */
function sampleRecords() {
  const recs = [], codes = ['P', 'L', 'I', 'E', 'A', 'T'], ath = ['a1', 'a2', 'a3', 'a4', 'a5'];
  for (let d = 0; d < 40; d++) for (let s = 0; s < 2; s++) {
    const date = new Date(2026, 4, 1 + d), iso = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    const marks = {};
    ath.forEach((u, i) => { const k = (d * 3 + s * 5 + i * 7) % 7; if (k < 5) marks[u] = { s: codes[(d + s + i) % 6], note: k === 0 ? 'n' : '' }; else if (k === 5) marks[u] = { s: 'Z' }; });
    recs.push(d % 2 ? { id: iso + '_t' + (s + 1), date: iso, time: '', type: 'fencing', title: 'Training ' + (s + 1), marks } : { id: iso + (s ? '_pm_sc' : '_am_fencing'), date: iso, time: s ? '17:00' : '09:00', type: s ? 'sc' : 'fencing', title: 'T' + d + s, marks });
  }
  recs.push({ id: 'x1', date: '2026-05-10', type: 'other', marks: { a1: { s: 'P' } } });
  return recs;
}
const RECS = sampleRecords(), ROSTER = ['a1', 'a2', 'a3', 'a4', 'a5'].map(id => ({ id, name: id }));

/* ───────── attendance rules are the Reports' ───────── */
check('HubAtt.rate = P / (P + A): I, T and a legacy E are left out, a legacy L counts as P, no P and no A -> null', [[{ P: 3, A: 1 }, 0.75], [{ P: 3, A: 1, I: 5, T: 4, E: 2 }, 0.75], [{ P: 1, L: 1, A: 2 }, 0.5], [{ I: 2, T: 3 }, null], [{ E: 1 }, null], [{}, null], [{ P: 2, T: 9 }, 1], [{ A: 2, I: 1 }, 0]].every(x => REP.HubAtt.rate(x[0]) === x[1]));
const ITREC = [{ id: '2026-05-01_t1', date: '2026-05-01', type: 'fencing', marks: { a1: { s: 'I' }, a2: { s: 'T' }, a3: { s: 'P' } } }, { id: '2026-05-02_t1', date: '2026-05-02', type: 'sc', marks: { a1: { s: 'T' }, a2: { s: 'I' }, a3: { s: 'T' } } }];
check('only I / T marks in the period -> a dash (null) on the roster and the profile, Reports; with a P it is 100%', R.attendanceRates(ITREC, ROSTER).a1 === null && R.attendanceRates(ITREC, ROSTER).a2 === null && R.attendanceRates(ITREC, ROSTER).a3 === 1 && P.athleteAttendance(ITREC, { id: 'a1' }).rateT === null && REP.computeReport(ITREC, ROSTER, {}).rows[0].rateT === null && REP.computeReport(ITREC, ROSTER, {}).overall === 1 && REP.computeReport(ITREC.slice(1), ROSTER.slice(0, 2), {}).overall === null);
let eq = true;
[false, true].forEach(fa => {
  const rr = REP.computeReport(RECS, ROSTER, { excl: false, filtersActive: fa }), pr = P.computeReport(RECS, ROSTER, { excl: false, filtersActive: fa }), rs = R.computeReport(RECS, ROSTER, { excl: false, filtersActive: fa });
  [pr, rs].forEach(x => { if (j(x.recs.map(r => r.id)) !== j(rr.recs.map(r => r.id))) eq = false; x.rows.forEach((row, i) => { const o = rr.rows[i]; if (j([row.n, row.t, row.rateT]) !== j([o.n, o.t, o.rateT])) eq = false; }); });
  pr.rows.forEach((row, i) => { if (j([row.f, row.s]) !== j([rr.rows[i].f, rr.rows[i].s])) eq = false; });   // the profile page carries the Fencing / S&C split exactly as the Reports page does
  rs.rows.forEach(row => { if ('f' in row || 's' in row) eq = false; });   // the roster only needs the Total rate
});
check('computeReport on the roster and profile pages gives exactly the Reports page\'s sessions and rows (all filters, old and new records)', eq);
const allCount = ROSTER.map(a => RECS.filter(r => r.marks && r.marks[a.id] && ['P', 'L', 'I', 'E', 'A', 'T'].indexOf(r.marks[a.id].s) > -1).length);
const sumT = t => t.P + t.L + t.I + t.E + t.A + t.T;
check('totals count ALL records, old ({date}_am_fencing / _pm_sc) and new ({date}_t1 / _t2) alike, every marked record of the period is tallied by code (Fencing + S&C together)', j(REP.computeReport(RECS, ROSTER, { excl: false }).rows.map(r => sumT(r.t))) === j(allCount) && REP.computeReport(RECS, ROSTER, { excl: false }).rows.every(r => r.rateT === REP.HubAtt.rate(r.n) && (r.n.I + r.n.T + r.n.E > 0)) && RECS.some(r => /_t1$/.test(r.id)) && RECS.some(r => /_am_fencing$/.test(r.id)));
const rep = REP.computeReport(RECS, ROSTER, { excl: false });
const rates = R.attendanceRates(RECS, ROSTER);
check('roster: attendance % of every athlete = the Reports total rate (P / (P + A); "Z" marks ignored)', rep.rows.every(r => rates[r.a.id] === r.rateT) && Object.keys(rates).length === 5 && rep.rows.some(r => r.rateT != null));
check('roster: an athlete with no counted marks gets null (shown as a dash)', R.attendanceRates([], ROSTER).a1 === null && R.attendanceRates([{ id: 'q', date: '2026-05-01', type: 'fencing', marks: { a1: { s: 'Z' } } }], ROSTER).a1 === null);
const one = P.athleteAttendance(RECS, { id: 'a3' }), repA3 = REP.computeReport(RECS, [{ id: 'a3', name: 'a3' }], { excl: false, filtersActive: true });
check('profile: Total % equals the Reports page with that athlete selected, and Fencing / S&C attended / counted are the Reports\' split', one.rateT === repA3.rows[0].rateT && j(one.counts) === j(repA3.rows[0].n) && j(one.fencing) === j({ att: REP.HubAtt.attended(repA3.rows[0].f), cnt: REP.HubAtt.counted(repA3.rows[0].f) }) && j(one.sc) === j({ att: REP.HubAtt.attended(repA3.rows[0].s), cnt: REP.HubAtt.counted(repA3.rows[0].s) }) && one.fencing.cnt + one.sc.cnt === REP.HubAtt.counted(repA3.rows[0].t));
check('profile: the last 24 sessions where the athlete is marked, oldest to newest, each with the mark code (same list and order as the Reports register columns)', one.cells.length === 24 && j(one.cells.map(c => c.date + c.id)) === j(repA3.recs.slice(-24).map(r => r.date + r.id)) && one.cells.every(c => ['P', 'L', 'I', 'E', 'A', 'T'].indexOf(c.code) > -1) && one.sessions === repA3.recs.length);
check('profile: fewer than 24 sessions -> all of them; none -> empty and null rates', P.athleteAttendance(RECS.slice(0, 6), { id: 'a1' }).cells.length <= 6 && P.athleteAttendance([], { id: 'a1' }).cells.length === 0 && P.athleteAttendance([], { id: 'a1' }).rateT === null);
let rangeOk = true;
for (let k = 0; k < 400; k++) { const t = new Date(2025, 0, 1 + k, k % 2 ? 0 : 23, 30); REP.__now = t.getTime(); const exp = REP.periodRange('30'), iso = R.toISO(new Date(t.getFullYear(), t.getMonth(), t.getDate())); if (j(R.last30(iso)) !== j(exp) || j(P.last30(iso)) !== j(exp)) rangeOk = false; }
check('"last 30 days" is the Reports\' range [today - 29, today] on every day of 400 (DST days included, TZ=' + tz + ')', rangeOk);

/* ───────── plan resolution, season key, status = the Individual plans page's ───────── */
const TPLS = [{ id: 'T1', isDefault: false }, { id: 'T2', isDefault: true }, { id: 'T3', isDefault: false }];
let sameRes = true; [null, 'T1', 'T3', 'GONE'].forEach(t => [TPLS, [], [{ id: 'T1', isDefault: false }]].forEach(tp => { const e = j(I.athletePlanSource(t, tp)); if (j(R.athletePlanSource(t, tp)) !== e || j(P.athletePlanSource(t, tp)) !== e) sameRes = false; }));
check('plan resolution (templateId -> default; no fork) is the Individual plans page\'s, on both pages', sameRes);
check('seasonKey, status and timestamps are the Individual plans page\'s on both pages', ['2026-09-01', '2026-03-04', '2099-06-01', '', null, '2026-02-30'].every(d => R.seasonKeyFor(d) === I.seasonKeyFor(d) && P.seasonKeyFor(d) === I.seasonKeyFor(d)) &&
  [null, {}, { status: 'approved' }, { status: 'draft' }].every(d => R.statusOf(d) === I.statusOf(d) && P.statusOf(d) === I.statusOf(d)) && [null, '2026-05-01T10:00:00Z', { seconds: 1767225600 }, { toDate: () => new Date(2026, 0, 1) }].every(v => R.tsToISO(v) === I.tsToISO(v) && P.tsToISO(v) === I.tsToISO(v)) &&
  [0, 1, 4, 5, 3, 2, null].every(n => P.effPrio({ importance: n }).p === I.effPrio({ importance: n }).p) && P.effPrio({ priority: 'B', importance: 5 }).p === 'B');

/* ───────── age ───────── */
check('age: before / on / after the birthday', P.ageOf('2000-06-15', '2026-06-14') === 25 && P.ageOf('2000-06-15', '2026-06-15') === 26 && P.ageOf('2000-06-15', '2026-06-16') === 26 && P.ageOf('2000-12-31', '2026-01-01') === 25 && P.ageOf('2000-01-01', '2026-12-31') === 26);
check('age: a leap-day birthday (29 Feb) turns a year older on 1 March in non-leap years; born today = 0; future / invalid / missing = null', P.ageOf('2000-02-29', '2026-02-28') === 25 && P.ageOf('2000-02-29', '2026-03-01') === 26 && P.ageOf('2000-02-29', '2028-02-29') === 28 && P.ageOf('2026-06-15', '2026-06-15') === 0 && P.ageOf('2027-01-01', '2026-06-15') === null && P.ageOf('2000-02-30', '2026-06-15') === null && P.ageOf('', '2026-06-15') === null && P.ageOf(null, '2026-06-15') === null);

/* ───────── field validation (limits of the published rules) ───────── */
const TODAY = '2026-06-15';
const ok0 = { dob: null, hand: null, fieLicence: null, club: null, nationality: null, rankWorld: null, rankNational: null, heightCm: null, reachCm: null };
const val = patch => P.validateInfo(Object.assign({}, ok0, patch), TODAY).map(e => e.field + ':' + e.k).join();
check('an empty form is valid (every field optional)', val({}) === '');
check('dob: a valid past date ok; today ok; a future date, an impossible date and a date before 1900 are refused', val({ dob: '2005-03-04' }) === '' && val({ dob: TODAY }) === '' && val({ dob: '2026-06-16' }) === 'dob:badDate' && val({ dob: '2005-02-30' }) === 'dob:badDate' && val({ dob: '1899-12-31' }) === 'dob:badDate' && val({ dob: 'x' }) === 'dob:badDate');
check('hand: only R or L', val({ hand: 'R' }) === '' && val({ hand: 'L' }) === '' && val({ hand: 'X' }) === 'hand:badHand' && val({ hand: 'r' }) === 'hand:badHand');
check('rankings: whole numbers 1..9999 (0, 10000, 1.5 and NaN refused)', val({ rankWorld: 1 }) === '' && val({ rankWorld: 9999 }) === '' && val({ rankWorld: 0 }) === 'rankWorld:range' && val({ rankWorld: 10000 }) === 'rankWorld:range' && val({ rankNational: 1.5 }) === 'rankNational:range' && val({ rankNational: NaN }) === 'rankNational:range' && val({ rankNational: 5000 }) === '');
check('height 100..250 cm and reach 100..260 cm', val({ heightCm: 100 }) === '' && val({ heightCm: 250 }) === '' && val({ heightCm: 99 }) === 'heightCm:range' && val({ heightCm: 251 }) === 'heightCm:range' && val({ reachCm: 100 }) === '' && val({ reachCm: 260 }) === '' && val({ reachCm: 99 }) === 'reachCm:range' && val({ reachCm: 261 }) === 'reachCm:range' && val({ heightCm: 251, reachCm: 261 }) === 'heightCm:range,reachCm:range');
check('text lengths: FIE licence 30, club 100, nationality 60 (one more is refused)', val({ fieLicence: 'x'.repeat(30), club: 'x'.repeat(100), nationality: 'x'.repeat(60) }) === '' && val({ fieLicence: 'x'.repeat(31) }) === 'fieLicence:tooLong' && val({ club: 'x'.repeat(101) }) === 'club:tooLong' && val({ nationality: 'x'.repeat(61) }) === 'nationality:tooLong');
const pi = P.parseInfo({ dob: ' 2005-03-04 ', hand: 'R', fieLicence: '  ', club: ' Riyadh FC ', nationality: '', rankWorld: '12', rankNational: '', heightCm: '181', reachCm: '1.5' });
check('parseInfo: numbers become numbers, empty / blank -> null, text trimmed, non-integers become NaN (refused by validation)', pi.rankWorld === 12 && typeof pi.rankWorld === 'number' && pi.heightCm === 181 && pi.rankNational === null && pi.fieLicence === null && pi.nationality === null && pi.club === 'Riyadh FC' && pi.dob === '2005-03-04' && Number.isNaN(pi.reachCm) && P.validateInfo(pi, TODAY).map(e => e.field).join() === 'reachCm');

/* ───────── update writes only the changed allowed fields ───────── */
const USER = { name: 'Ali', role: 'athlete', orgId: 'o1', team: 'Senior', programme: 'SOTC', location: 'Riyadh', dob: '2005-03-04', hand: 'R', club: 'Old club', rankWorld: 50, heightCm: 180, fieLicence: '' };
const baseForm = () => P.formOf(USER);
function fakeDb(failWith) {
  const calls = [];
  const node = p => ({ collection: n => node(p + '/' + n), doc: n => node(p + '/' + n), update: d => { calls.push({ op: 'update', path: p, data: d }); return failWith ? Promise.reject(failWith) : Promise.resolve(); },
    set: () => { calls.push({ op: 'set', path: p }); return Promise.resolve(); }, delete: () => { calls.push({ op: 'delete', path: p }); return Promise.resolve(); }, add: () => { calls.push({ op: 'add', path: p }); return Promise.resolve(); } });
  return { db: { collection: n => node(n), batch: () => { calls.push({ op: 'batch' }); return {}; } }, calls };
}
(async () => {
  check('formOf: the stored values as the form\'s strings (null / blank -> empty)', j(baseForm()) === j({ dob: '2005-03-04', hand: 'R', fieLicence: '', club: 'Old club', nationality: '', rankWorld: '50', rankNational: '', heightCm: '180', reachCm: '' }));
  let f = fakeDb(), form = baseForm(); form.club = 'New club'; form.reachCm = '190';
  let r = await P.saveInfo(f.db, 'a1', USER, form, TODAY);
  check('save: ONE update() on users/a1 with ONLY the changed fields (club, reachCm as a number)', r.ok && f.calls.length === 1 && f.calls[0].op === 'update' && f.calls[0].path === 'users/a1' && j(f.calls[0].data) === j({ club: 'New club', reachCm: 190 }) && typeof f.calls[0].data.reachCm === 'number', f.calls);
  f = fakeDb(); r = await P.saveInfo(f.db, 'a1', USER, baseForm(), TODAY);
  check('save with nothing changed: no write at all', r.ok && r.none === true && f.calls.length === 0);
  f = fakeDb(); form = baseForm(); form.club = ''; form.rankWorld = ''; form.hand = ''; r = await P.saveInfo(f.db, 'a1', USER, form, TODAY);
  check('clearing fields writes null (never an empty string / 0): club, rankWorld, hand', r.ok && j(f.calls[0].data) === j({ hand: null, club: null, rankWorld: null }) && Object.keys(f.calls[0].data).every(k => f.calls[0].data[k] === null));
  f = fakeDb(); form = baseForm(); form.fieLicence = '   '; form.nationality = ''; r = await P.saveInfo(f.db, 'a1', USER, form, TODAY);
  check('blank text over an empty stored value is not a change', r.ok && r.none === true && f.calls.length === 0);
  f = fakeDb(); form = baseForm(); form.dob = '2004-01-02'; form.hand = 'L'; form.fieLicence = 'FIE-123'; form.nationality = 'KSA'; form.rankNational = '3'; form.heightCm = '185'; r = await P.saveInfo(f.db, 'a1', USER, form, TODAY);
  const allowed = ['dob', 'hand', 'fieLicence', 'club', 'nationality', 'rankWorld', 'rankNational', 'heightCm', 'reachCm'];
  check('every allowed field can be written (dob, hand, fieLicence, nationality, rankNational, heightCm) and nothing outside the list ever is', r.ok && Object.keys(f.calls[0].data).length === 6 && Object.keys(f.calls[0].data).every(k => allowed.indexOf(k) > -1) && f.calls[0].data.hand === 'L' && f.calls[0].data.rankNational === 3 && f.calls[0].data.heightCm === 185);
  check('infoPatch can never contain team / programme / location / name / role (even if the user object has them)', Object.keys(P.infoPatch(P.infoOf(USER), P.parseInfo(Object.assign({}, baseForm(), { club: 'x' })))).every(k => allowed.indexOf(k) > -1) && allowed.length === 9 && P.INFO_FIELDS.join() === allowed.join());
  f = fakeDb(); form = baseForm(); form.heightCm = '99'; form.hand = 'X'; r = await P.saveInfo(f.db, 'a1', USER, form, TODAY);
  check('an invalid form is refused with its errors and nothing is written', !r.ok && r.reason === 'invalid' && r.errors.map(e => e.field).sort().join() === 'hand,heightCm' && f.calls.length === 0);
  f = fakeDb(new Error('permission-denied')); form = baseForm(); form.club = 'Z'; r = await P.saveInfo(f.db, 'a1', USER, form, TODAY);
  check('a failing write returns { ok:false, reason:"error", err }', !r.ok && r.reason === 'error' && /permission-denied/.test(String(r.err)));

  /* ───────── roster filters ───────── */
  const L = [{ name: 'Ali Senior', team: 'Senior', programme: 'SOTC', location: 'Riyadh' }, { name: 'Bader U20', team: 'U20', programme: 'C', location: 'Dammam' }, { name: 'Cesar Senior', team: 'Senior', programme: null, location: 'Dammam' }, { name: 'dina', team: null, programme: 'Academy', location: null }];
  const names = fl => R.filterRoster(L, fl).map(a => a.name).join();
  check('roster filters: team, programme, location, "not set" and name search (case-insensitive, trimmed) combine with AND', names({}) === 'Ali Senior,Bader U20,Cesar Senior,dina' && names({ team: 'Senior' }) === 'Ali Senior,Cesar Senior' && names({ prog: 'SOTC' }) === 'Ali Senior' && names({ loc: 'Dammam' }) === 'Bader U20,Cesar Senior' && names({ team: '__none__' }) === 'dina' && names({ prog: '__none__' }) === 'Cesar Senior' && names({ loc: '__none__' }) === 'dina' &&
    names({ q: ' SENIOR ' }) === 'Ali Senior,Cesar Senior' && names({ team: 'Senior', loc: 'Dammam' }) === 'Cesar Senior' && names({ q: 'zzz' }) === '' && names({ team: 'U17' }) === '');
  check('programme counts: per programme id and "none" for athletes without one', j(R.programmeCounts(L, ['SOTC', 'C', 'Academy'])) === j({ none: 1, SOTC: 1, C: 1, Academy: 1 }) && j(R.programmeCounts([], ['SOTC'])) === j({ none: 0, SOTC: 0 }));
  check('initials: two letters, "?" for an empty name', R.initialsOf('Ali Senior') === 'AS' && R.initialsOf('  mohammed al saud ') === 'MA' && R.initialsOf('') === '?' && P.initialsOf('Cesar') === 'C');

  /* ───────── the two pages can write nothing else ───────── */
  const noComments = t => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');   // the header comments mention update() in prose
  const rcode = noComments(scriptOf(rosterHtml, 'ATHLETE ROSTER')), pcode = noComments(scriptOf(profileHtml, 'ATHLETE PROFILE'));
  check('roster page source: read only - no set / update / delete / add / batch / transaction', !/(?<!classList)\.(set|update|delete|add|commit)\s*\(/.test(rcode) && !/\.batch\s*\(|runTransaction/.test(rcode), rcode.match(/(?<!classList)\.(set|update|delete|add|commit)\s*\(/g));
  const w = pcode.match(/(?<!classList)\.(set|update|delete|add|commit)\s*\(/g) || [];
  check('profile page source: exactly two write calls - users/{uid}.update(patch) in saveInfo, and the head coach\'s "Create plan" set() (inside one transaction that reads the current document, so a results-only one keeps its results) of the athleteAdjustments/{org}/athletes/{uid} document (inside the canCreate() block); no delete / add / batch', w.length === 2 && w.filter(x => x.startsWith('.update')).length === 1 && w.filter(x => x.startsWith('.set')).length === 1 && /db\.collection\('users'\)\.doc\(uid\)\.update\(patch\)/.test(pcode) && /if \(canCreate\(\)\) \{\s*var act0[\s\S]*?collection\('athleteAdjustments'\)\.doc\(user\.orgId\)\.collection\('athletes'\)\.doc\(a\.id\)[\s\S]*?tx\.set\(aref, data\)/.test(pcode) && !/\.batch\s*\(/.test(pcode) && (pcode.match(/runTransaction/g) || []).length === 1, w);
  check('profile page: "Create plan" only for the head coach; the Reports link for the head coach and the HPD (view-only role) only; the HPD has no Edit button', /function canCreate\(\) \{ return !!\(user && user\.role === 'coach'\); \}/.test(pcode) && /if \(canCreate\(\)\) \{\s*var act0/.test(pcode) && /if \(hubIsHead\(user\) \|\| hubIsHpd\(user\)\) \{ var act = el\('div', 'ap-actions'\), l = el\('a', 'ap-btn', hubT\('athl\.profile\.viewReports'\)\)/.test(pcode) && /else if \(!hubIsHpd\(user\)\) \{/.test(pcode));
  console.log('test-athlete-profile [' + tz + ']: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
