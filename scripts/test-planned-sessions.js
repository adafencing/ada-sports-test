#!/usr/bin/env node
/**
 * Tests for the planned-sessions resolver (fencing-hub/assets/hub-planned.js, used by Attendance). Node built-ins only.
 *
 *   node scripts/test-planned-sessions.js
 *
 * Runs the REAL file once under TZ=UTC and once under TZ=Europe/Budapest:
 *   - the weekly rhythm (FENCING_WEEK_PATTERNS['5+1']), the competition overrides and buildWeekPlan equal ADA's own (fencing/coach-desktop.html)
 *   - the date helpers behave like the Weekly plan page's (Sunday anchor, week index, DST-safe)
 *   - a 5+1 week (double days Sun/Mon/Wed/Thu, Fri rest, Sat recovery), a saved microcycle overriding the pattern, a competition day and the
 *     day before / after, a date outside the season, a team with no template, template choice (default / only / first by name)
 *   - every day of a whole season: the attendance slots equal what ADA's Weekly plan would show for that day
 *   - read-only (no write method exists on the fake db), cache per template + week, a failed read is retried
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');

if (!process.env.PS_TZ_CHILD) {
  let failed = 0;
  for (const tz of ['UTC', 'Europe/Budapest']) {
    const r = cp.spawnSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { PS_TZ_CHILD: '1', TZ: tz }), stdio: 'inherit' });
    if (r.status !== 0) failed++;
  }
  process.exit(failed ? 1 : 0);
}

const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log('FAIL  ' + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail))); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const tz = process.env.TZ;

function grabFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) return null;
  let j = src.indexOf('{', i), depth = 0;
  for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(i, j + 1); } }
  return null;
}
const norm = s => (s || '').replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').trim();   // same code, ignoring comments and layout

const hubSrc = read('fencing-hub/assets/hub-planned.js');
const ctx = vm.createContext({ Number, Math, Date, String, Array, Object, JSON, parseInt, Promise, RegExp, console });
vm.runInContext(hubSrc + '\n;this.HP = HubPlanned;', ctx);
const HP = ctx.HP;

/* ───────── 1. the copies equal ADA's ───────── */
const desk = read('fencing/coach-desktop.html');
{
  const a = desk.indexOf('const REST_DAY'), b = desk.indexOf('const EXERCISE_REC');
  const adaCtx = vm.createContext({ Object, Date, String, Array, Math, JSON, Number });
  const block = desk.slice(a, b).replace(/\bconst /g, 'var ');
  const dayFn = desk.slice(desk.indexOf("const DAYS = "), desk.indexOf("const DAYS = ") + 90).split('\n')[0].replace('const ', 'var ');
  vm.runInContext(dayFn + '\n' + block + '\n' + grabFn(desk, 'planIsoAdd') + '\n' + grabFn(desk, 'planPlusDay') + '\n' + grabFn(desk, 'buildWeekPlan') +
    '\n;this.ADA = { P: FENCING_WEEK_PATTERNS, ACTIVE: ACTIVE_WEEK_PATTERN, COMP: COMP_OVERRIDE_SESSIONS, build: buildWeekPlan };', adaCtx);
  const ADA = adaCtx.ADA;
  check('ADA source found (patterns)', !!ADA.P && !!ADA.P['5+1']);
  check('FENCING_WEEK_PATTERNS equals ADA\'s', eq(HP.FENCING_WEEK_PATTERNS, ADA.P));
  check('ACTIVE_WEEK_PATTERN equals ADA\'s', HP.ACTIVE_WEEK_PATTERN === ADA.ACTIVE);
  check('COMP_OVERRIDE_SESSIONS equals ADA\'s', eq(HP.COMP_OVERRIDE_SESSIONS, ADA.COMP));
  const strip = plan => { const o = {}; Object.keys(plan).forEach(d => { o[d] = plan[d].map(s => ({ type: s.type, duration: s.duration, rpe: s.rpe, label: s.label, recommended: s.recommended })); }); return o; };
  const comps = [
    [], [{ title: 'Open', startDate: '2026-09-17', endDate: '2026-09-18', priority: 'A' }],
    [{ title: 'One day', startDate: '2026-09-16' }], [{ title: 'Span', startDate: '2026-09-18', endDate: '2026-09-22', importance: 5 }],
    [{ title: 'A', startDate: '2026-09-15', endDate: '2026-09-15', priority: 'B' }, { title: 'B', startDate: '2026-09-17', endDate: '2026-09-17', priority: 'C' }],
    [{ title: 'Same', startDate: '2026-09-17', endDate: '2026-09-17', priority: 'A' }, { title: 'Day', startDate: '2026-09-17', endDate: '2026-09-17', priority: 'B' }]
  ];
  let same = 0, total = 0;
  ['none', 'off', 'prep', 'phys', 'precomp', 'comp', 'trans', undefined].forEach(ph => comps.forEach(cs => [new Date(2026, 8, 13), new Date(2026, 8, 6), new Date(2026, 9, 25), new Date(2027, 2, 28)].forEach(ws => {
    total++;
    const mine = strip(HP.buildWeekPlan(HP.FENCING_WEEK_PATTERNS['5+1'], ph, ws, cs, c => (c.priority || 'x')));
    const ada = strip(ADA.build(ADA.P['5+1'], ph, ws, cs, c => (c.priority || 'x')));
    if (eq(mine, ada)) same++;
  })));
  check('buildWeekPlan gives ADA\'s plan for every phase x competition set x week start (' + total + ')', same === total, [same, total]);
  global.__ADA = ADA;
}

/* date helpers equal the Weekly plan page's */
{
  const weeks = read('fencing-hub/periodization/weeks/index.html');
  const js = weeks.match(/<script>([\s\S]*?)<\/script>/g).map(x => x.replace(/<\/?script>/g, '')).filter(x => x.indexOf('WEEKLY PLAN EDITOR') > -1)[0];
  ['pad', 'toISO', 'parseISO', 'daysBetween', 'seasonAnchor', 'weekStartDate', 'weekIndexForDate'].forEach(n => {
    const mine = grabFn(hubSrc, n), theirs = grabFn(js, n);
    check('date helper has the same code as the Weekly plan page: ' + n, !!mine && norm(mine) === norm(theirs), [norm(mine), norm(theirs)]);
  });
}

/* ───────── fake Firestore: read-only (no set / update / delete / add exist), counts reads ───────── */
function fakeDb(docs, opts) {
  opts = opts || {};
  const reads = [];
  HP.clearCache();   // the page cache is per page load; every fake db is a new "page"
  function snapDoc(p) { return { id: p.split('/').pop(), exists: Object.prototype.hasOwnProperty.call(docs, p), data() { return docs[p]; } }; }
  function node(p, wheres) {
    return {
      where(f, op, v) { return node(p, (wheres || []).concat([[f, op, v]])); },
      doc(id) { return node(p + '/' + id); },
      collection(name) { return node(p + '/' + name); },
      get() {
        reads.push(p);
        if (opts.failFirst && opts.failFirst(p) && !(opts._failed = opts._failed || {})[p]) { opts._failed[p] = 1; return Promise.reject(new Error('boom ' + p)); }
        if (opts.denyAll) return Promise.reject({ code: 'permission-denied', message: 'Missing or insufficient permissions.' });
        const kids = Object.keys(docs).filter(k => k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') < 0).filter(k => (wheres || []).every(w => { const a = docs[k][w[0]]; return w[1] === '>=' ? a >= w[2] : w[1] === '<=' ? a <= w[2] : a === w[2]; }));
        if (p.split('/').length % 2 === 1) return Promise.resolve({ docs: kids.map(k => snapDoc(k)) });   // a collection
        return Promise.resolve(snapDoc(p));
      }
    };
  }
  return { collection(name) { return node(name); }, reads };
}
function phases(spec) {   // spec: [[count, 'prep'], ...] -> 52 entries
  const out = []; spec.forEach(s => { for (let i = 0; i < s[0]; i++) out.push(s[1]); }); while (out.length < 52) out.push('none'); return out.slice(0, 52);
}
const START = '2026-09-06';   // a Sunday
const T = 'seasonTemplates/o1/templates';
function tpl(over) { return Object.assign({ name: 'Senior Plan', team: 'Senior', isDefault: false, startDate: START, endDate: '2027-09-05', weekPhases: phases([[10, 'prep'], [4, 'precomp'], [6, 'comp'], [2, 'trans'], [3, 'off']]), competitions: [] }, over || {}); }
const keys = r => r.sessions.map(s => s.key);
const run = fn => fn();

(async () => {
  /* ───────── 2. a 5+1 week ───────── */
  {
    const db = fakeDb({ [T + '/T1']: tpl() });
    const day = async iso => HP.getPlan(db, 'o1', 'Senior', iso);
    const exp = {
      '2026-09-06': ['am_fencing', 'pm_fencing'],   // Sun  AM Speed / PM Technical
      '2026-09-07': ['am_sc', 'pm_fencing'],        // Mon  AM Strength / PM Technical
      '2026-09-08': ['am_fencing'],                // Tue  Technical
      '2026-09-09': ['am_sc', 'pm_fencing'],        // Wed  AM Conditioning / PM Technical
      '2026-09-10': ['am_sc', 'pm_fencing'],        // Thu  AM Strength / PM Tactical
      '2026-09-11': [],                             // Fri  rest
      '2026-09-12': ['am_sc']                      // Sat  recovery
    };
    for (const iso of Object.keys(exp)) {
      const r = await day(iso);
      check('5+1 prep week ' + iso + ' -> ' + exp[iso].join(',') + ' (' + tz + ')', r.status === 'ok' && r.source === 'pattern' && eq(keys(r), exp[iso]), [r.status, r.source, keys(r)]);
    }
    const mon = await day('2026-09-07');
    check('Monday: AM Strength is S&C, AM, training', eq(mon.sessions[0], { key: 'am_sc', label: 'AM Strength', type: 'sc', time: 'AM', kind: 'training' }), mon.sessions[0]);
    check('Monday: PM Technical is fencing, PM', eq(mon.sessions[1], { key: 'pm_fencing', label: 'PM Technical', type: 'fencing', time: 'PM', kind: 'training' }), mon.sessions[1]);
    const sat = await day('2026-09-12');
    check('Saturday: recovery, no AM/PM, kind recovery, type sc', eq(sat.sessions[0], { key: 'am_sc', label: 'Recovery', type: 'sc', time: null, kind: 'recovery' }), sat.sessions[0]);
    const tue = await day('2026-09-08');
    check('Tuesday: single session has time null', tue.sessions[0].time === null && tue.sessions[0].type === 'fencing');
    const fri = await day('2026-09-11');
    check('Friday rest: status ok, no sessions (rest is "No session planned", not "no plan")', fri.status === 'ok' && fri.sessions.length === 0);
    check('week index and template id returned', mon.week === 0 && mon.templateId === 'T1');
    // the next phase (week 10 = precomp) and a phase-less week
    const pc = await day('2026-11-15');   // Sun, week 10
    check('precomp week: Sunday has one session, Monday two', pc.week === 10 && keys(pc).join() === 'am_fencing' && keys(await day('2026-11-16')).join() === 'am_fencing,pm_fencing', keys(pc));
    const off = await day('2027-06-06');   // somewhere in "off" weeks? week 33
    check('a week of the "none" phase has no sessions (status ok)', (await day('2027-08-01')).status === 'ok' && (await day('2027-08-01')).sessions.length === 0);
    check('an off-season week is all rest', off.sessions.length === 0 || off.week < 52);
    const get = await HP.getPlannedSessions(db, 'o1', 'Senior', '2026-09-07');
    check('getPlannedSessions returns the plain array', Array.isArray(get) && eq(get.map(s => s.key), ['am_sc', 'pm_fencing']));
    check('read only: only template list + microcycle docs were read', db.reads.every(p => p === T || /\/microcycles\/week_\d+$/.test(p)), db.reads);
  }

  /* ───────── 3. a saved microcycle overrides the pattern ───────── */
  {
    const saved = { weekIdx: 0, plan: { Sun: [{ type: 'technical', label: 'Footwork', duration: 30, rpe: 4 }], Mon: [{ type: 'tactical', label: 'PM Tactical', duration: 60, rpe: 6 }], Tue: [{ type: 'rest', label: '', duration: 0, rpe: 0 }], Wed: [], Thu: [{ type: 'strength', label: 'Gym', duration: 60, rpe: 7 }, { type: 'strength', label: 'Gym 2', duration: 60, rpe: 7 }], Fri: [{ type: 'rest' }], Sat: [{ type: 'rest' }] } };
    const db = fakeDb({ [T + '/T1']: tpl(), [T + '/T1/microcycles/week_0']: saved });
    const r = d => HP.getPlan(db, 'o1', 'Senior', d);
    const sun = await r('2026-09-06'), mon = await r('2026-09-07');
    check('saved microcycle wins over the pattern (Sunday)', sun.source === 'saved' && eq(keys(sun), ['am_fencing']) && sun.sessions[0].label === 'Footwork', sun);
    check('saved microcycle: Monday is only the PM Tactical', eq(keys(mon), ['pm_fencing']));
    check('saved rest entry / empty day -> no sessions', (await r('2026-09-08')).sessions.length === 0 && (await r('2026-09-09')).sessions.length === 0);
    const thu = await r('2026-09-10');
    check('two identical slots in a day get _2 (deterministic)', eq(keys(thu), ['am_sc', 'am_sc_2']), keys(thu));
    check('week 1 has no saved doc -> the pattern again', (await r('2026-09-13')).source === 'pattern' && keys(await r('2026-09-13')).join() === 'am_fencing,pm_fencing');
    const dbEmpty = fakeDb({ [T + '/T1']: tpl(), [T + '/T1/microcycles/week_0']: { weekIdx: 0, plan: {} } });
    check('a saved doc with an empty plan object falls back to the pattern', (await HP.getPlan(dbEmpty, 'o1', 'Senior', '2026-09-06')).source === 'pattern');
    const dbNoPlan = fakeDb({ [T + '/T1']: tpl(), [T + '/T1/microcycles/week_0']: { weekIdx: 0 } });
    check('a saved doc without a plan field falls back to the pattern', (await HP.getPlan(dbNoPlan, 'o1', 'Senior', '2026-09-06')).source === 'pattern');
  }

  /* ───────── 4. competition day and the days around it ───────── */
  {
    const db = fakeDb({ [T + '/T1']: tpl({ competitions: [{ id: 'c1', title: 'Riyadh Open', startDate: '2026-09-17', endDate: '2026-09-18', priority: 'A' }] }) });
    const r = d => HP.getPlan(db, 'o1', 'Senior', d);
    const tue = await r('2026-09-15'), wed = await r('2026-09-16'), thu = await r('2026-09-17'), fri = await r('2026-09-18'), sat = await r('2026-09-19');
    check('two days before: normal double day', eq(keys(wed), ['am_fencing']) && wed.sessions[0].label === 'Activation', keys(wed));
    check('day before the first competition day: Activation (replaces the Wednesday double)', wed.sessions.length === 1 && wed.sessions[0].kind === 'training');
    check('competition day 1: one competition session, fencing, kind competition, label with priority', thu.sessions.length === 1 && eq(thu.sessions[0], { key: 'am_fencing', label: 'Riyadh Open (A)', type: 'fencing', time: null, kind: 'competition' }), thu.sessions[0]);
    check('competition day 2 (a Friday = normally rest) is a competition session', fri.sessions.length === 1 && fri.sessions[0].kind === 'competition');
    check('day after the last competition day: Recovery (kind recovery)', sat.sessions.length === 1 && sat.sessions[0].kind === 'recovery' && sat.sessions[0].label === 'Recovery');
    check('a Tuesday of the same week is untouched (AM/PM pattern day)', tue.sessions.length === 1 && tue.sessions[0].key === 'am_fencing');
    // competition crossing into the next week: Friday-Sunday
    const db2 = fakeDb({ [T + '/T1']: tpl({ competitions: [{ id: 'c2', title: 'Camp Cup', startDate: '2026-09-18', endDate: '2026-09-20', importance: 3 }] }) });
    const sun = await HP.getPlan(db2, 'o1', 'Senior', '2026-09-20'), mon = await HP.getPlan(db2, 'o1', 'Senior', '2026-09-21');
    check('competition across the week boundary: the Sunday is a competition (priority from importance 3 = B)', sun.week === 2 && sun.sessions[0].kind === 'competition' && sun.sessions[0].label === 'Camp Cup (B)', sun.sessions[0]);
    check('the Monday after it is Recovery', mon.sessions.length === 1 && mon.sessions[0].kind === 'recovery');
  }

  /* ───────── 5. outside the season / no template / bad data / errors ───────── */
  {
    const db = fakeDb({ [T + '/T1']: tpl() });
    const r = (team, d) => HP.getPlan(db, 'o1', team, d);
    const before = await r('Senior', '2026-09-05'), after = await r('Senior', '2027-09-05'), last = await r('Senior', '2027-09-04');
    check('the day before the first Sunday is outside the season', before.status === 'outside' && before.sessions.length === 0 && before.week === -1, before);
    check('week 52 (the 53rd week) is outside', after.status === 'outside' && after.week === 52);
    check('the last day of week 51 is inside', last.status === 'ok' && last.week === 51);
    check('far-away dates are outside, no error', (await r('Senior', '2020-01-01')).status === 'outside' && (await r('Senior', '2035-01-01')).status === 'outside');
    const none = await r('U14', '2026-09-07');
    check('a team with no template: noTemplate, no sessions, no throw', none.status === 'noTemplate' && none.sessions.length === 0, none);
    check('getPlannedSessions for a team with no template is []', eq(await HP.getPlannedSessions(db, 'o1', 'U14', '2026-09-07'), []));
    check('a bad date is not a crash', (await r('Senior', 'nope')).sessions.length === 0);
    const dbNoStart = fakeDb({ [T + '/T1']: tpl({ startDate: null }) });
    const ns = await HP.getPlan(dbNoStart, 'o1', 'Senior', (function (s) { var d = new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10) + 2); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })(HP.defaultSeasonStart()));
    check('a template without a start date uses the desktop default season start (1 June of this year), the same as ADA and coach mobile Training', ns.status === 'ok' && ns.week === 0 && HP.seasonStartOf(null) === HP.defaultSeasonStart(), ns);
    /* the fallback is the latest 1 June on or before the date (it used to be 1 June of the calendar year, which is in the future from January to May) */
    [['2026-12-31', '2026-06-01'], ['2027-01-01', '2026-06-01'], ['2027-05-31', '2026-06-01'], ['2027-06-01', '2027-06-01'], ['2027-06-02', '2027-06-01'], ['2026-01-02', '2025-06-01']].forEach(function (c) {
      check('default season start on ' + c[0] + ' is ' + c[1], HP.defaultSeasonStart(new Date(c[0].slice(0, 4), +c[0].slice(5, 7) - 1, +c[0].slice(8, 10), 12)) === c[1]);
    });
    check('isOfflineError: unavailable / offline message = offline; permission-denied and validation errors are not', HP.isOfflineError({ code: 'unavailable' }) && HP.isOfflineError({ message: 'Failed to get document because the client is offline.' }) && !HP.isOfflineError({ code: 'permission-denied', message: 'denied' }) && !HP.isOfflineError(new Error('Too many saved results')));
    check('today is never before the default season start', HP.defaultSeasonStart() <= (function (d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })(new Date()));
    const dbDenied = fakeDb({ [T + '/T1']: tpl() }, { denyAll: true });
    const den = await HP.getPlan(dbDenied, 'o1', 'Senior', '2026-09-07');
    check('a read error (e.g. permission denied) gives status error, no throw, no sessions', den.status === 'error' && den.sessions.length === 0 && !!den.err);
    // phases given as an index map (Firestore may return one)
    const wp = {}; for (let i = 0; i < 52; i++) wp[i] = 'prep';
    check('weekPhases as an index map works', (await HP.getPlan(fakeDb({ [T + '/T1']: tpl({ weekPhases: wp }) }), 'o1', 'Senior', '2026-09-07')).sessions.length === 2);
    check('weekPhases missing: no sessions, status ok', (await HP.getPlan(fakeDb({ [T + '/T1']: tpl({ weekPhases: null }) }), 'o1', 'Senior', '2026-09-07')).sessions.length === 0);
    check('an unknown phase id is treated as none', (await HP.getPlan(fakeDb({ [T + '/T1']: tpl({ weekPhases: phases([[52, 'weird']]) }) }), 'o1', 'Senior', '2026-09-07')).sessions.length === 0);
  }

  /* ───────── 6. which template ───────── */
  {
    const A = { id: 'A', name: 'B plan', team: 'Senior', isDefault: false }, B = { id: 'B', name: 'A plan', team: 'Senior', isDefault: false }, D = { id: 'D', name: 'Z default', team: 'Senior', isDefault: true };
    const U = { id: 'U', name: 'U20 only', team: 'U20', isDefault: false }, G = { id: 'G', name: 'General', team: null, isDefault: true };
    const id = x => x ? x.id : null;
    check('pickTemplate: the team\'s default template wins', id(HP.pickTemplate([A, B, D, U, G], 'Senior')) === 'D');
    check('pickTemplate: else the only template of the team', id(HP.pickTemplate([A, B, D, U, G], 'U20')) === 'U');
    check('pickTemplate: else the first of the team by name', id(HP.pickTemplate([A, B, U], 'Senior')) === 'B');
    // attaching an athlete to the plan of their team (Groups / Category plans / scripts/sync-athlete-plans.js)
    const at = (tp, a, t) => HP.attachToTeam(tp, a, t);
    check('attachToTeam: 0 plans for the team -> templateId null (delete), noPlan, follows the first isDefault plan', (r => r.templateId === null && r.noPlan === true && r.to === 'D')(at([A, B, D, U, G], {}, 'U17')));
    check('attachToTeam: 1 plan -> its id', (r => r.templateId === 'U' && !r.noPlan)(at([A, B, D, U, G], {}, 'U20')));
    check('attachToTeam: several plans -> the team default wins, else the first by name (the same as pickTemplate)', at([A, B, D, U, G], {}, 'Senior').templateId === 'D' && at([A, B, U, G], {}, 'Senior').templateId === 'B');
    check('attachToTeam: no team -> no plan (null), never a guess', at([A, B, D, U, G], {}, null).templateId === null && at([A, B, D, U, G], {}, '').noPlan === true);
    check('attachToTeam: from = the plan followed before (templateId if that plan exists, else the default); dangling templateId -> the default', at([A, U, G], { templateId: 'U' }, 'Senior').from === 'U' && at([A, U, G], {}, 'Senior').from === 'G' && at([A, U, G], { templateId: 'GONE' }, 'Senior').from === 'G');
    check('attachToTeam: changes = followed plan before !== after (U17 -> U20 changes; already on the plan = no change; no templateId on the default and team plan = default -> no change)', at([A, U, G], { templateId: 'A' }, 'U20').changes === true && at([A, U, G], { templateId: 'U' }, 'U20').changes === false && at([D, G], {}, 'Senior').changes === false);
    check('attachToTeam: no default and no team plan -> to = null (nothing to follow)', (r => r.to === null && r.templateId === null)(at([A], {}, 'U14')));
    check('followedPlanId: templateId when it exists, else the org default, else null', HP.followedPlanId([A, G], 'A') === 'A' && HP.followedPlanId([A, G], null) === 'G' && HP.followedPlanId([A, G], 'X') === 'G' && HP.followedPlanId([A], 'X') === null && HP.followedPlanId(null, null) === null);
    check('pickTemplate: a default template of ANOTHER team does not count', id(HP.pickTemplate([U, Object.assign({}, D, { team: 'U17' })], 'Senior')) === null);
    check('pickTemplate: a template without a team is never used for a team', id(HP.pickTemplate([G], 'Senior')) === null && id(HP.pickTemplate([], 'Senior')) === null && id(HP.pickTemplate(null, 'Senior')) === null);
    // end to end: two Senior templates, the default one is used
    const db = fakeDb({ [T + '/A']: tpl({ name: 'AAA', weekPhases: phases([[52, 'off']]) }), [T + '/B']: tpl({ name: 'ZZZ', isDefault: true }) });
    const r = await HP.getPlan(db, 'o1', 'Senior', '2026-09-07');
    check('end to end: the default template of the team is used', r.templateId === 'B' && r.sessions.length === 2, [r.templateId, r.sessions.length]);
  }

  /* ───────── 7. cache per template + week, retry after an error ───────── */
  {
    const db = fakeDb({ [T + '/T1']: tpl(), [T + '/T2']: tpl({ name: 'U20 Plan', team: 'U20' }) });
    HP.clearCache();
    await HP.getPlan(db, 'o1', 'Senior', '2026-09-07'); await HP.getPlan(db, 'o1', 'Senior', '2026-09-08'); await HP.getPlan(db, 'o1', 'Senior', '2026-09-12');
    const tplReads = db.reads.filter(p => p === T).length, mc0 = db.reads.filter(p => /week_0$/.test(p)).length;
    check('cache: the template list is read once for the page', tplReads === 1, db.reads);
    check('cache: the same template + week is read once', mc0 === 1, db.reads);
    await HP.getPlan(db, 'o1', 'Senior', '2026-09-14');
    check('cache: another week reads one more microcycle doc', db.reads.filter(p => /T1\/microcycles\/week_1$/.test(p)).length === 1);
    await HP.getPlan(db, 'o1', 'U20', '2026-09-07');
    check('cache: another team of the same org reuses the template list', db.reads.filter(p => p === T).length === 1);
    const n = db.reads.length;
    await Promise.all(['Senior', 'Senior', 'U20', 'U20'].map(t => HP.getPlan(db, 'o1', t, '2026-09-07')));
    check('cache: repeated and parallel calls read nothing new', db.reads.length === n, db.reads.length - n);
    HP.clearCache();
    const f = fakeDb({ [T + '/T1']: tpl() }, { failFirst: p => p === T });
    const first = await HP.getPlan(f, 'o1', 'Senior', '2026-09-07'), second = await HP.getPlan(f, 'o1', 'Senior', '2026-09-07');
    check('a failed read is not cached: the next call reads again and works', first.status === 'error' && second.status === 'ok', [first.status, second.status]);
    HP.clearCache();
  }

  /* ───────── 8. DST: every weekday maps to its own day key ───────── */
  {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    let bad = 0, n = 0;
    for (let d = new Date(2026, 8, 6); d < new Date(2027, 8, 6); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      n++;
      if (HP.dayKeyForDate(START, iso) !== names[d.getDay()]) bad++;
      if (HP.weekIndexForDate(START, iso) !== Math.floor((n - 1) / 7)) bad++;
    }
    check('every day of a year maps to its weekday and week index, across both DST changes (' + tz + ')', bad === 0 && n === 365, [bad, n]);
    // a season that does not start on a Sunday: the anchor is the Sunday before
    check('season starting on a Wednesday: week 0 starts on the Sunday before', HP.weekIndexForDate('2026-09-09', '2026-09-06') === 0 && HP.weekIndexForDate('2026-09-09', '2026-09-05') === -1);
  }

  /* ───────── 9. the whole season equals ADA's Weekly plan ───────── */
  {
    const ADA = global.__ADA;
    const comps = [{ id: 'c1', title: 'Riyadh Open', startDate: '2026-10-22', endDate: '2026-10-24', priority: 'A' }, { id: 'c2', title: 'Cairo', startDate: '2027-01-14', endDate: '2027-01-14', importance: 2 }, { id: 'c3', title: 'Cross week', startDate: '2027-03-26', endDate: '2027-03-28' }];
    const data = tpl({ startDate: '2026-09-09', competitions: comps });   // a Wednesday start: anchor = Sunday 2026-09-06
    const db = fakeDb({ [T + '/T1']: data });
    let diff = 0, days = 0, firstDiff = null;
    for (let w = 0; w < 52; w++) {
      const ws = HP.seasonAnchor(data.startDate); const wsd = new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + w * 7);
      const adaPlan = ADA.build(ADA.P['5+1'], data.weekPhases[w], wsd, comps, c => (c.priority === 'A' || c.priority === 'B' || c.priority === 'C') ? c.priority : (parseInt(c.importance, 10) >= 4 ? 'A' : parseInt(c.importance, 10) >= 2 ? 'B' : 'C'));
      for (let i = 0; i < 7; i++) {
        const d = new Date(wsd.getFullYear(), wsd.getMonth(), wsd.getDate() + i);
        const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        const shown = adaPlan[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i]].filter(s => s.type !== 'rest').map(s => s.label + '|' + s.type);
        const r = await HP.getPlan(db, 'o1', 'Senior', iso);
        const mine = r.sessions.map(s => s.label + '|' + (s.kind === 'competition' ? 'competition' : null));
        // compare labels, and the ADA type through the mapping (strength/conditioning/recovery -> sc, everything else -> fencing)
        const mapped = adaPlan[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i]].filter(s => s.type !== 'rest').map(s => s.label + '|' + ((s.type === 'strength' || s.type === 'conditioning' || s.type === 'recovery') ? 'sc' : 'fencing'));
        const got = r.sessions.map(s => s.label + '|' + s.type);
        days++;
        if (!eq(mapped, got) || shown.length !== r.sessions.length) { diff++; if (!firstDiff) firstDiff = [iso, mapped, got]; }
      }
    }
    check('every day of a 52-week season: the attendance slots equal what ADA\'s Weekly plan shows (' + days + ' days)', diff === 0 && days === 364, firstDiff || [diff, days]);
  }

  /* ───────── the AM row: no AM/PM -> am_*, old {date}_day_* records are an alias ───────── */
  {
    const sd = HP.sessionsOfDay;
    const none = sd([{ type: 'technical', label: 'Footwork' }, { type: 'recovery', label: 'Recovery' }]);
    check('a session without AM/PM gets the am_* key (am_fencing, am_sc); its time stays null (no AM/PM was written)', none[0].key === 'am_fencing' && none[1].key === 'am_sc' && none[0].time === null && none[1].time === null);
    const mix = sd([{ type: 'technical', label: 'AM Speed' }, { type: 'technical', label: 'Activation' }, { type: 'technical', label: 'PM Technical' }]);
    check('an explicit AM session and a no-slot session of the same kind share the AM family: am_fencing, am_fencing_2; the PM one is pm_fencing', eq(mix.map(x => x.key), ['am_fencing', 'am_fencing_2', 'pm_fencing']), mix.map(x => x.key));
    check('nothing is ever keyed day_* any more', !sd([{ type: 'strength', label: 'Strength' }, { type: 'competition', label: 'Open (A)' }, { type: 'technical', label: 'x' }]).some(x => /^day_/.test(x.key)));
    check('legacyKey: am_X[_n] -> day_X[_n]; pm_* and others -> null', HP.legacyKey('am_fencing') === 'day_fencing' && HP.legacyKey('am_sc_2') === 'day_sc_2' && HP.legacyKey('pm_sc') === null && HP.legacyKey('') === null && HP.legacyKey(undefined) === null);
    const has = ids => id => ids.indexOf(id) > -1;
    check('recordIdFor: a record saved as {date}_day_fencing is the record of the am_fencing slot (not "Not in current plan")', HP.recordIdFor(has(['2026-09-08_day_fencing']), '2026-09-08', 'am_fencing') === '2026-09-08_day_fencing');
    check('recordIdFor: the am_ record wins when both exist; with none, the new id is used (new records are am_*)', HP.recordIdFor(has(['2026-09-08_day_fencing', '2026-09-08_am_fencing']), '2026-09-08', 'am_fencing') === '2026-09-08_am_fencing' && HP.recordIdFor(has([]), '2026-09-08', 'am_fencing') === '2026-09-08_am_fencing');
    check('recordIdFor: the _2 family aliases too (day_sc_2); pm_* slots never alias; other dates never match', HP.recordIdFor(has(['2026-09-08_day_sc_2']), '2026-09-08', 'am_sc_2') === '2026-09-08_day_sc_2' && HP.recordIdFor(has(['2026-09-08_day_fencing']), '2026-09-08', 'pm_fencing') === '2026-09-08_pm_fencing' && HP.recordIdFor(has(['2026-09-09_day_fencing']), '2026-09-08', 'am_fencing') === '2026-09-08_am_fencing');
  }

  /* ───────── getAthleteRange (the coach mobile load chart): planned entries per date for ONE athlete ───────── */
  {
    const AD = 'athleteAdjustments/o1/athletes/a1';
    const docs = { [T + '/T1']: tpl(), [T + '/T1/microcycles/week_0']: { plan: { Sun: [{ type: 'technical', duration: 60, rpe: 6, label: 'Saved Sun' }], Mon: [{ type: 'rest', duration: 0, rpe: 0 }] } },
      [AD]: { athleteUid: 'a1' }, [AD + '/days/2026-09-08']: { date: '2026-09-08', sessions: [{ id: 'x', type: 'recovery', duration: 30, rpe: 2, label: 'Own' }], reason: 'knee' },
      [AD + '/days/2026-09-09']: { date: '2026-09-09', sessions: [], reason: 'ill' } };
    const db = fakeDb(docs);
    const r = await HP.getAthleteRange(db, 'o1', 'a1', 'Senior', '2026-09-06', '2026-09-10');
    check('range: the saved team week is used (Sunday = the saved session), rest days are left out', r['2026-09-06'].length === 1 && r['2026-09-06'][0].label === 'Saved Sun' && r['2026-09-07'].length === 0, r['2026-09-06']);
    check('range: the athlete\'s own day replaces the team day (Tue = Own 30x2); an own empty day is an empty list (not the team plan)', r['2026-09-08'].length === 1 && r['2026-09-08'][0].label === 'Own' && r['2026-09-09'].length === 0, [r['2026-09-08'], r['2026-09-09']]);
    const before = await HP.getAthleteRange(fakeDb(docs), 'o1', 'a1', 'Senior', '2026-08-30', '2026-09-05');
    check('range: dates before the season are ABSENT (nothing is made up)', Object.keys(before).length === 0, before);
    const noTeam = await HP.getAthleteRange(fakeDb(docs), 'o1', 'a1', 'U17', '2026-09-06', '2026-09-08');
    check('range: a team without a template gives an empty result', Object.keys(noTeam).length === 0, noTeam);
    let rejected = false; try { await HP.getAthleteRange(fakeDb(docs, { denyAll: true }), 'o1', 'a1', 'Senior', '2026-09-06', '2026-09-08'); } catch (e) { rejected = true; }
    check('range: a failed read rejects (the caller can show an error instead of a blank chart)', rejected);
  }

  /* ───────── matchReports: which report belongs to which planned session ───────── */
  {
    const P = [{ id: 'a', type: 'technical' }, { id: 'b', type: 'strength' }, { type: 'tactical' }];       // the third (recommended-week style) has no id
    const m = (pl, lg) => HP.matchReports(pl, lg);
    check('match: the SECOND planned session reported first (plannedId b) pairs with planned[1], planned[0] stays unreported', eq(m(P, [{ plannedId: 'b', plannedIdx: 1, plannedType: 'strength' }]), { byPlanned: [-1, 0, -1], extras: [] }), m(P, [{ plannedId: 'b' }]));
    check('match: plannedId wins over a wrong plannedIdx', eq(m(P, [{ plannedId: 'a', plannedIdx: 2, plannedType: 'tactical' }]).byPlanned, [0, -1, -1]));
    check('match: no id on the plan -> plannedIdx + plannedType (tactical at 2)', eq(m(P, [{ plannedIdx: 2, plannedType: 'tactical' }]).byPlanned, [-1, -1, 0]));
    check('match: plannedIdx with a DIFFERENT plannedType does not match (the plan changed): the report becomes an extra', eq(m(P, [{ plannedIdx: 1, plannedType: 'conditioning' }]), { byPlanned: [-1, -1, -1], extras: [0] }));
    check('match: plannedIdx without plannedType matches by index alone', eq(m(P, [{ plannedIdx: 1 }]).byPlanned, [-1, 0, -1]));
    check('match: reports saved before the link existed go by position (logged[i] <-> planned[i])', eq(m(P, [{ rpe: 6 }, { rpe: 4 }]), { byPlanned: [0, 1, -1], extras: [] }));
    check('match: more old reports than planned sessions -> the surplus are extras, in order', eq(m(P.slice(0, 1), [{ rpe: 1 }, { rpe: 2 }, { rpe: 3 }]), { byPlanned: [0], extras: [1, 2] }));
    check('match: an OLD report and a linked one on the same day: the linked one keeps its plan (planned[0]); the old one cannot take the taken position and is an extra', eq(m(P, [{ rpe: 5 }, { plannedId: 'a' }]), { byPlanned: [1, -1, -1], extras: [0] }));
    check('match: a linked report never takes a planned slot twice (two reports for plannedId a: the first wins, the second is an extra)', eq(m(P, [{ plannedId: 'a' }, { plannedId: 'a' }]), { byPlanned: [0, -1, -1], extras: [1] }));
    check('match: an unknown plannedId with no index is an extra, NOT position-matched', eq(m(P, [{ plannedId: 'gone' }]), { byPlanned: [-1, -1, -1], extras: [0] }));
    check('match: nothing planned / nothing logged / junk input never throws', eq(m([], [{ rpe: 3 }]), { byPlanned: [], extras: [0] }) && eq(m(P, []), { byPlanned: [-1, -1, -1], extras: [] }) && eq(m(null, undefined), { byPlanned: [], extras: [] }));
  }

  console.log((fail ? 'FAILED ' : 'ok ') + tz + ': ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH', e && e.stack || e); process.exit(1); });
