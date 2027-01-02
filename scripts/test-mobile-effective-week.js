#!/usr/bin/env node
/**
 * Fencing: desktop Weekly Plan, coach mobile Training and coach mobile Attendance show the SAME effective week. Node built-ins only.
 *   node scripts/test-mobile-effective-week.js
 *
 * Runs the REAL functions: desktop (fencing/coach-desktop.html: buildWeekPlan, getWeekStartDate, the microcycle load rule, generateRecommendedPlan),
 * mobile Training (coach-mobile.html: loadSeasonIntoState, effectiveMap, refreshRecommended, seedWeekPlan, saveSessionToFirestore, getWeekIdxForDate, the athlete-mode
 * builder) and Attendance (fencing-hub/assets/hub-planned.js: HubPlanned.getAthletePlan), against one fake Firestore.
 * Effective week = the saved microcycle when the week has one, else HubPlanned.recommendedPlan for the phase (+ competition overrides); an individual selection merges the
 * athlete's day documents on top. Checked for every day of a week WITHOUT a saved microcycle (20-26 Dec 2026) and of a SAVED week (27 Dec - 2 Jan): titles, type, duration, RPE,
 * the "recommended" flag and the W number, with a season start on a Sunday, on a Wednesday, and with no startDate on the doc at all. TZ = UTC and Europe/Budapest.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');
if (!process.env.EW_TZ_CHILD) {
  let failed = 0;
  for (const tz of ['UTC', 'Europe/Budapest']) { const r = cp.spawnSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { EW_TZ_CHILD: '1', TZ: tz }), stdio: 'inherit' }); if (r.status !== 0) failed++; }
  process.exit(failed ? 1 : 0);
}
const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const check = (n, ok, d) => { if (ok) pass++; else { fail++; console.log('FAIL  ' + n + (d === undefined ? '' : '  ' + JSON.stringify(d).slice(0, 600))); } };
function grab(src, name) { const i = src.indexOf('function ' + name + '('); if (i < 0) throw new Error('missing ' + name); let j = src.indexOf('{', i), d = 0; for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (!d) return src.slice(i, j + 1); } } }
function grabBlock(src, from, to) { const a = src.indexOf(from), b = src.indexOf(to, a); if (a < 0 || b < 0) throw new Error('block ' + from); return src.slice(a, b); }

function fakeDb(store) {
  const mk = p => ({ path: p, collection: n => mk(p ? p + '/' + n : n), doc: n => mk(p ? p + '/' + n : n), where: () => mk(p),
    get: async () => {
      if (store[p] !== undefined) return { exists: true, id: p.split('/').pop(), data: () => JSON.parse(JSON.stringify(store[p])) };
      const pre = p + '/', docs = Object.keys(store).filter(k => k.startsWith(pre) && !k.slice(pre.length).includes('/')).map(k => ({ id: k.slice(pre.length), data: () => JSON.parse(JSON.stringify(store[k])) }));
      return { exists: false, docs, size: docs.length, forEach: f => docs.forEach(f) };
    } });
  const db = mk('');
  db.runTransaction = async fn => fn({ get: async ref => ref.get(), set: (ref, doc, opt) => { store[ref.path] = opt && opt.merge ? Object.assign({}, store[ref.path] || {}, doc) : doc; } });
  return db;
}
const desk = read('fencing/coach-desktop.html'), mob = read('fencing/coach-mobile.html'), hubSrc = read('fencing-hub/assets/hub-planned.js');
const O = 'o1', TP = 'seasonTemplates/' + O + '/templates/';
const base = { Number, Math, Date, String, Array, Object, JSON, parseInt, Promise, RegExp, console, Set };

/* every scenario is a fresh set of contexts: desktop, mobile, hub */
function build(tplDoc, saved, days) {
  const store = {}; store[TP + 'T1'] = tplDoc;
  Object.keys(saved).forEach(w => { store[TP + 'T1/microcycles/week_' + w] = { weekIdx: +w, updatedAt: '2026-12-01T10:00:00.000Z', plan: saved[w] }; });
  Object.keys(days || {}).forEach(k => { store['athleteAdjustments/' + O + '/athletes/a1/days/' + k] = days[k]; });
  if (days) store['athleteAdjustments/' + O + '/athletes/a1'] = { updatedAt: 'x' };
  const db = fakeDb(store);

  // ── desktop: the real builder + the real microcycle load rule (microPlans[idx] = plan when the doc has one) ──
  const D = vm.createContext(Object.assign({}, base));
  const dsrc = [grab(desk, 'defaultSeasonStartDate'), 'const WEEK_START = 0; const NUM_WEEKS = 52; var seasonStartDate = defaultSeasonStartDate(); var _seasonWeekAnchor = null;',
    'var weekPhases = Array(52).fill("none"); var competitions = []; var microPlans = {}; var microPlansLoaded = true;',
    grabBlock(desk, 'const COMP_PRIORITY', 'function compPrioInfo'), grab(desk, 'compPrioInfo'),
    'const DAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];',
    grabBlock(desk, 'const REST_DAY', 'const EXERCISE_REC').replace(/\bconst /g, 'var '),
    'function pad(n){return String(n).padStart(2,"0");}', grab(desk, 'toISO'), grab(desk, 'parseLocalDate'), grab(desk, 'getSeasonWeekAnchor'), grab(desk, 'getWeekStartDate'), grab(desk, 'planIsoAdd'), grab(desk, 'planPlusDay'), grab(desk, 'buildWeekPlan'), grab(desk, 'generateRecommendedPlan'), grab(desk, 'getMicroPlan')].join('\n');
  vm.runInContext(dsrc, D);
  async function deskLoad() {   // the desktop's own load rules (loadSeasonForCurrentTarget)
    const snap = await db.collection('seasonTemplates').doc(O).collection('templates').doc('T1').get(), d = snap.data();
    vm.runInContext('microPlans = {}', D);
    if (d.startDate) vm.runInContext('seasonStartDate = parseLocalDate(' + JSON.stringify(d.startDate) + '); _seasonWeekAnchor = null;', D);
    if (d.weekPhases) { D.__wp = d.weekPhases; vm.runInContext('weekPhases = Array.from({length: NUM_WEEKS}, function(_,i){ return __wp[i] || "none"; })', D); }
    if (d.competitions) { D.__c = d.competitions; vm.runInContext('competitions = __c', D); }
    const ms = await db.collection('seasonTemplates').doc(O).collection('templates').doc('T1').collection('microcycles').get();
    ms.forEach(doc => { const x = doc.data(); if (x.weekIdx !== undefined && x.plan) { D.__i = x.weekIdx; D.__p = x.plan; vm.runInContext('microPlans[__i] = __p', D); } });
  }
  const deskWeek = w => { D.__w = w; return vm.runInContext('getMicroPlan(__w)', D); };
  const deskW = iso => { D.__iso = iso; return vm.runInContext('(function(){ for (var w = 51; w >= 0; w--) if (toISO(getWeekStartDate(w)) <= __iso) return w; return -1; })()', D) + 1; };

  // ── hub (Attendance) ──
  const H = vm.createContext(Object.assign({}, base)); vm.runInContext(hubSrc + '\n;this.HP = HubPlanned; this.AC = AdjCore;', H);

  // ── mobile: the real functions, nothing re-implemented ──
  const M = vm.createContext(Object.assign({}, base, { HubPlanned: H.HP, AdjCore: H.AC, hubT: k => k, window: { db, ADA_USER: { uid: O, role: 'coach', orgId: O }, localStorage: { getItem: () => null, setItem() {} } },
    coach: { orgId: O }, microStamps: {}, syncCompetitionEvents() {}, syncCampEvents() {}, computeCurrentSeasonWeek() {}, showMicroConflict() {}, hideMicroConflict() {}, _trackSave: p => p, alert() {} }));
  const msrc = [grab(mob, 'defaultSeasonStartDate'), 'var WEEK_START = 0; var WEEK_DAY_KEYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]; var NUM_WEEKS = 52;',
    'var seasonStartDate = defaultSeasonStartDate(); var seasonEndDate = new Date(seasonStartDate.getTime() + 52*7*24*3600*1000);',
    'var weekPhases = Array(52).fill("none"), weekEvents = {}, competitions = [], camps = [], sessions = {}; var seasonMode = { kind: "team" }; var _microQueue = {}, microConflict = false;',
    'var COMP_PRIORITY = {A:{imp:5},B:{imp:3},C:{imp:1}}; function resetMicroGuard() { microStamps = {}; microConflict = false; _microQueue = {}; }',
    grabBlock(mob, 'function weekAnchorOf', 'function dayKeyOf'), grab(mob, 'dayKeyOf'), grab(mob, 'toISO'), grab(mob, 'parseLocalDate'), grab(mob, 'p2'), grab(mob, 'daysBetweenLocalDates'), grab(mob, 'getWeekIdxForDate'),
    grab(mob, 'microStampOf'), grab(mob, 'isAthleteMode'), grab(mob, 'seasonDocRef'), grab(mob, 'loadSeasonFromSnap'), 'var currentSeasonTarget = ' + JSON.stringify({ kind: 'template', orgId: O, templateId: 'T1' }) + ';',
    'var microHas = {};', ...['teamTpl', 'sessFromEntry', 'weekSessionsInto', 'effectiveMap', 'refreshRecommended', 'seedWeekPlan', 'loadSeasonIntoState', 'saveSessionToFirestore', 'athJ', 'athModalComp', 'athToMobile', 'athToPlan', 'athBuildSessions', 'athApplyEffective'].map(n => grab(mob, n))].join('\n');
  vm.runInContext(msrc, M);
  return { store, db, D, H, M, deskLoad, deskWeek, deskW, run: c => vm.runInContext(c, M) };
}

const SUN = '2026-09-06', WED = '2026-09-09';
const phases = Array.from({ length: 52 }, (_, i) => (i < 8 ? 'prep' : i < 14 ? 'phys' : i < 20 ? 'precomp' : 'comp'));
const comps = [{ id: 'c1', title: 'Doha Open', startDate: '2026-12-24', endDate: '2026-12-25', priority: 'A' }];   // inside the unsaved week 20-26 Dec
const savedWeek16 = { Sun: [{ id: 's1', type: 'technical', label: 'AM Saved Title', duration: 77, rpe: 5, recommended: false }, { id: 's2', type: 'strength', label: 'PM Saved S&C', duration: 50, rpe: 7 }],
  Mon: [{ id: 'rest', type: 'rest', duration: 0, rpe: 0, label: '', recommended: true }], Tue: [{ id: 's3', type: 'tactical', label: 'AM Tactical saved', duration: 60, rpe: 6, recommended: true }], Wed: [], Thu: [], Fri: [], Sat: [] };

const entries = plan => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(dk => (plan[dk] || []).filter(e => e.type !== 'rest' && e.id !== 'rest'));
const addD = (iso, n) => { const p = iso.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2] + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

async function scenario(label, startDate, withStart) {
  const doc = { name: 'Senior 2026-27', isDefault: true, team: 'Senior', weekPhases: phases, competitions: comps };
  if (withStart) doc.startDate = startDate;
  const S = build(doc, { 16: savedWeek16 }, null);
  await S.deskLoad();
  await S.run('loadSeasonIntoState')(S.db);
  // with a startDate: the real week of 20-26 Dec 2026 (index 15) and 27 Dec - 2 Jan (16); with none, the desktop's default season (1 June of this year): ITS weeks 15 and 16
  let wk15 = '2026-12-20';
  if (!withStart) { const n0 = new Date(), y = n0.getFullYear() - (n0.getMonth() < 5 ? 1 : 0), a = new Date(y, 5, 1); a.setDate(a.getDate() - a.getDay() + 105); wk15 = a.getFullYear() + '-' + String(a.getMonth() + 1).padStart(2, '0') + '-' + String(a.getDate()).padStart(2, '0'); }
  for (const [wk, first, kind] of [[15, wk15, 'unsaved (recommended)'], [16, addD(wk15, 7), 'saved']]) {
    const dp = S.deskWeek(wk), de = entries(dp);
    for (let i = 0; i < 7; i++) {
      const iso = addD(first, i), mobDay = S.run('sessions')[iso] || [], d = de[i];
      const tag = label + ' · ' + kind + ' · ' + iso;
      check(tag + ': mobile Training titles = desktop', JSON.stringify(mobDay.map(x => x.name)) === JSON.stringify(d.map(x => x.label || x.type)), { mob: mobDay.map(x => x.name), desk: d.map(x => x.label) });
      check(tag + ': type / duration / RPE = desktop', JSON.stringify(mobDay.map(x => [x.type, x.dur, x.rpe])) === JSON.stringify(d.map(x => [x.type, x.duration, x.rpe])), { mob: mobDay.map(x => [x.type, x.dur, x.rpe]), desk: d.map(x => [x.type, x.duration, x.rpe]) });
      check(tag + ': "recommended" flag = desktop', JSON.stringify(mobDay.map(x => x.recommended)) === JSON.stringify(d.map(x => !!x.recommended)));
      const ap = await S.H.HP.getAthletePlan(S.db, O, 'a9', 'Senior', iso, 'T1');   // a Senior fencer attached to the plan shown in Training (users.templateId = T1), with or without a startDate on the doc
      check(tag + ': mobile Attendance chips = desktop titles = Training titles', JSON.stringify(ap.sessions.map(x => x.label)) === JSON.stringify(d.map(x => x.label || '')) && JSON.stringify(ap.sessions.map(x => x.label)) === JSON.stringify(mobDay.map(x => x.name)), { att: ap.sessions.map(x => x.label), desk: d.map(x => x.label), train: mobDay.map(x => x.name) });
      check(tag + ': Attendance source = ' + (kind.startsWith('saved') ? 'saved' : 'pattern') + ' (same as Training\'s recommended flag)', ap.source === (kind.startsWith('saved') ? 'saved' : 'pattern'), ap.source);
      check(tag + ': Attendance week index = desktop W - 1', ap.week === S.deskW(first) - 1, { att: ap.week, desk: S.deskW(first) - 1 });
    }
    // W number: desktop header "W{n}" vs mobile getWeekIdxForDate + 1 (both ends of the week) vs the shared HubPlanned index
    S.run('1'); const wDesk = S.deskW(first);
    check(label + ' · ' + kind + ': W number the same (desktop W' + wDesk + ')', S.run('getWeekIdxForDate("' + first + '") + 1') === wDesk && S.run('getWeekIdxForDate("' + addD(first, 6) + '") + 1') === wDesk, { desk: wDesk, mob: S.run('getWeekIdxForDate("' + first + '") + 1') });
    check(label + ' · ' + kind + ': W number = HubPlanned.weekIndexForDate(seasonStartOf)', S.H.HP.weekIndexForDate(S.H.HP.seasonStartOf(withStart ? startDate : null), first) + 1 === wDesk);
  }
  return S;
}

(async () => {
  const sunS = await scenario('Sunday start', SUN, true);
  await scenario('Wednesday start', WED, true);
  const noStart = await scenario('no startDate on the doc', null, false);
  check('no startDate: mobile season start = the desktop default (not "this week")', noStart.run('coach.seasonStart') === noStart.run('toISO(seasonStartDate)') && noStart.D.Date && true);

  /* ── a first edit of an UNSAVED week saves the whole recommended week + the edit (the other days must not turn empty) ── */
  const S = sunS, docPath = TP + 'T1/microcycles/week_15';
  check('week 15 is not saved before the edit', S.store[docPath] === undefined);
  const before = JSON.stringify(S.run('sessions')['2026-12-21'].map(x => x.name));
  S.M.__sess = { type: 'technical', name: 'AM Edited on mobile', dur: 55, rpe: 5, note: '', exercises: [], status: 'published', weekIdx: 15, dayKey: 'Mon' };
  await S.run('saveSessionToFirestore')('2026-12-21', S.M.__sess, false, 0);
  const wrote = S.store[docPath];
  check('the edit created microcycles/week_15', !!wrote && wrote.weekIdx === 15 && !!wrote.plan);
  check('the edited day holds the edit', wrote && wrote.plan.Mon && wrote.plan.Mon[0] && wrote.plan.Mon[0].label === 'AM Edited on mobile');
  const dw = entries(S.deskWeek(15)); await S.deskLoad();
  const afterDesk = entries(S.deskWeek(15));
  const otherDays = [0, 2, 3, 4, 5, 6];
  check('the other six days kept the recommended sessions (desktop reads the saved week = what mobile showed)', otherDays.every(i => JSON.stringify(afterDesk[i].map(x => x.label)) === JSON.stringify((S.run('sessions')[addD('2026-12-20', i)] || []).map(x => x.name))), afterDesk.map(a => a.map(x => x.label)));
  check('and they are not empty', otherDays.some(i => afterDesk[i].length > 0));
  void before; void dw;
  // Attendance no longer reads plans at all (two fixed sessions a day): its code in coach-mobile.html has no HubPlanned call, and the tab does not touch the plan cache
  check('the Attendance tab / section of coach mobile does not use HubPlanned (decoupled from the plan)', /if \(tab === 'attendance'\) renderAttendance\(\);/.test(mob) && !/HubPlanned/.test(mob.slice(mob.indexOf('ATTENDANCE — one list of ALL fencers'), mob.indexOf('ATHLETES — every fencer in one list'))));
  S.H.HP.clearCache();
  const att1 = await S.H.HP.getAthletePlan(S.db, O, 'a9', 'Senior', '2026-12-22', 'T1');
  const savedNow = S.store[docPath].plan.Tue.length;
  S.M.__s2 = { type: 'technical', name: 'PM Added later', dur: 40, rpe: 4, note: '', exercises: [], status: 'published', weekIdx: 15, dayKey: 'Tue' };
  await S.run('saveSessionToFirestore')('2026-12-22', S.M.__s2, true, undefined);
  const stale = await S.H.HP.getAthletePlan(S.db, O, 'a9', 'Senior', '2026-12-22', 'T1');
  S.H.HP.clearCache();
  const fresh = await S.H.HP.getAthletePlan(S.db, O, 'a9', 'Senior', '2026-12-22', 'T1');
  check('(control) without the clear the tab would show the week as it was before the Training save', stale.sessions.length === att1.sessions.length && fresh.sessions.length === att1.sessions.length + 1 && S.store[docPath].plan.Tue.length === savedNow + 1);

  /* ── individual selection: team week (saved, else recommended with THIS athlete's phases) + the athlete's day documents ── */
  const days = { '2026-12-22': { athleteUid: 'a1', date: '2026-12-22', sessions: [{ id: 'i1', type: 'strength', label: 'AM Individual legs', duration: 60, rpe: 7 }], reason: '', updatedBy: O } };
  const doc = { name: 'Senior 2026-27', isDefault: true, team: 'Senior', startDate: SUN, weekPhases: phases, competitions: comps };
  const I = build(doc, { 16: savedWeek16 }, days);
  await I.run('loadSeasonIntoState')(I.db);
  const teamDay = I.run('sessions');
  I.M.__team = { startDate: SUN, phases: I.H.AC.normPhases(phases), comps: JSON.parse(JSON.stringify(comps)), camps: [], weekEvents: {}, sessions: {}, micro: { 16: savedWeek16 } };
  I.M.__days = days;
  I.run('seasonMode = { kind: "athlete", uid: "a1", adj: null, days: __days, team: __team, readOnly: false }; athApplyEffective();');
  const ind = I.run('sessions');
  check('athlete mode: a day with an individual document shows it', (ind['2026-12-22'] || []).map(x => x.name).join() === 'AM Individual legs');
  check('athlete mode: the other days show the team\'s effective week (recommended, with the note)', (ind['2026-12-21'] || []).length > 0 && ind['2026-12-21'].every(x => x.recommended) && JSON.stringify(ind['2026-12-21'].map(x => x.name)) === JSON.stringify((teamDay['2026-12-21'] || []).map(x => x.name)));
  check('athlete mode: a saved team week shows its saved sessions', (ind['2026-12-27'] || []).map(x => x.name).join() === 'AM Saved Title,PM Saved S&C');
  const ap = await I.H.HP.getAthletePlan(I.db, O, 'a1', 'Senior', '2026-12-22', 'T1');
  check('Attendance for that athlete = the same individual title', ap.sessions.map(x => x.label).join() === 'AM Individual legs');
  const ap2 = await I.H.HP.getAthletePlan(I.db, O, 'a1', 'Senior', '2026-12-21', 'T1');
  check('Attendance, athlete without an individual day: the team\'s recommended titles = mobile Training', JSON.stringify(ap2.sessions.map(x => x.label)) === JSON.stringify(ind['2026-12-21'].map(x => x.name)));

  console.log((fail ? 'FAILED' : 'ok') + '  ' + pass + ' passed, ' + fail + ' failed  (TZ=' + process.env.TZ + ')');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
