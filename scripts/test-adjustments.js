#!/usr/bin/env node
/**
 * Tests for the individual adjustments on top of the team plan. Node built-ins only.   node scripts/test-adjustments.js
 * Runs the REAL code once under TZ=UTC and once under TZ=Europe/Budapest (DST days included):
 *   - AdjCore (the pure part): effective competitions (team - skipped + added), competition-day suggestions, skip suggestions, day / competition validation
 *   - HubPlanned.getAthletePlan: the team day, an adjusted day (replaces the team day), an empty adjusted day = an individual rest day, a later team edit still
 *     reaching the non-adjusted days, Sunday weeks, outside the season, no template, a denied read
 *   - parity: the AdjCore block is byte-identical (comments aside) in the hub and the three ADA fencing pages, and gives the same answers
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');
if (!process.env.PS_TZ_CHILD) {
  let failed = 0;
  for (const tz of ['UTC', 'Europe/Budapest']) { const r = cp.spawnSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { PS_TZ_CHILD: '1', TZ: tz }), stdio: 'inherit' }); if (r.status !== 0) failed++; }
  process.exit(failed ? 1 : 0);
}
const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log('FAIL  ' + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail))); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const tz = process.env.TZ;
const noIds = v => JSON.parse(JSON.stringify(v, function (k, x) { return k === 'id' && this && typeof this.type === 'string' ? undefined : x; }));   // session ids are random; competition ids are data

const FILES = ['fencing-hub/assets/hub-planned.js', 'fencing/coach-desktop.html', 'fencing/coach-mobile.html', 'fencing/athlete.html'];
function coreOf(src) { const a = src.indexOf('/* ADJ-CORE-BEGIN'), b = src.indexOf('/* ADJ-CORE-END */'); return a < 0 || b < 0 ? null : src.slice(a, b + '/* ADJ-CORE-END */'.length); }
const norm = s => (s || '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').trim();
function load(src) { const ctx = vm.createContext({ Number, Math, Date, String, Array, Object, JSON, parseInt, Promise, RegExp, console }); vm.runInContext(coreOf(src) + '\n;this.A = AdjCore;', ctx); return ctx.A; }
const hubSrc = read(FILES[0]);
const ctx = vm.createContext({ Number, Math, Date, String, Array, Object, JSON, parseInt, Promise, RegExp, console });
vm.runInContext(hubSrc + '\n;this.HP = HubPlanned; this.A = AdjCore;', ctx);
const HP = ctx.HP, A = ctx.A;

/* ───────── parity ───────── */
{
  const cores = FILES.map(f => coreOf(read(f)));
  FILES.forEach((f, i) => check('the AdjCore block exists in ' + f, !!cores[i] && /var AdjCore = \(function/.test(cores[i])));
  FILES.slice(1).forEach((f, i) => check('AdjCore in ' + f + ' is identical to the hub\'s', !!cores[0] && !!cores[i + 1] && norm(cores[0]) === norm(cores[i + 1])));
  const libs = FILES.map(f => coreOf(read(f)) ? load(read(f)) : null);
  const T = [{ id: 'c1', title: 'Riyadh Open', startDate: '2026-10-22', endDate: '2026-10-25', priority: 'A' }, { id: 'c2', title: 'Cup', startDate: '2026-11-05', importance: 3 }];
  const adj = { addCompetitions: [{ id: 'x1', name: 'Open', date: '2026-12-03', endDate: '2026-12-04', priority: 'B', location: 'Doha' }], skipCompetitionIds: ['c2'] };
  const rec = (iso, comps) => [{ type: 'technical', label: 'AM Technical ' + iso + ' ' + comps.length, duration: 60, rpe: 5 }];
  const answers = libs.map(L => !L ? null : noIds({ e: L.effectiveCompetitions(T, adj), s: L.suggestCompetitionDays(adj.addCompetitions[0]), k: L.suggestSkipDays(T[0], L.effectiveCompetitions(T, adj), rec),
    d: L.buildDay([{ id: 'a', type: 'technical', label: 'x', duration: 30, rpe: 4 }], '  because  '), v: L.validateAdded(adj.addCompetitions[0]), doc: L.buildAthleteDoc('u1', adj.addCompetitions, ['c2']), sig: L.sessionSig(rec('2026-01-01', [])) }));
  answers.slice(1).forEach((a, i) => check('same answers as the hub: ' + FILES[i + 1], eq(a, answers[0]), [a && Object.keys(a)]));
}

/* ───────── AdjCore ───────── */
const TEAM = [
  { id: 'comp_1', title: 'Riyadh Open', startDate: '2026-10-22', endDate: '2026-10-25', priority: 'A' },
  { id: 'comp_2', title: 'Cairo Cup', startDate: '2026-11-12', endDate: '2026-11-12', priority: 'B' },
  { title: 'Old no-id', startDate: '2026-09-01', endDate: '2026-09-02', importance: 5 }
];
{
  check('no athlete document: every team competition, none individual', eq(A.effectiveCompetitions(TEAM, null).map(c => [A.compKey(c), c.individual]), [['Old no-id|2026-09-01', false], ['comp_1', false], ['comp_2', false]]));
  const ef = A.effectiveCompetitions(TEAM, { skipCompetitionIds: ['comp_2'], addCompetitions: [{ id: 'x1', name: 'Doha Open', date: '2026-11-20', endDate: '2026-11-21', priority: 'C', location: 'Doha' }] });
  check('team - skipped + added, sorted by start date', eq(ef.map(c => c.title), ['Old no-id', 'Riyadh Open', 'Doha Open']), ef.map(c => c.title));
  const dd = ef.filter(c => c.individual)[0];
  check('an added competition has the team shape (title / startDate / endDate / priority / location) and individual:true', eq([dd.title, dd.startDate, dd.endDate, dd.priority, dd.location, dd.individual], ['Doha Open', '2026-11-20', '2026-11-21', 'C', 'Doha', true]), dd);
  check('a one-day added competition ends on its start date', A.effectiveCompetitions([], { addCompetitions: [{ id: 'y', name: 'N', date: '2026-12-01', priority: 'A' }] })[0].endDate === '2026-12-01');
  check('a competition skipped by its key without an id (title|start)', A.effectiveCompetitions(TEAM, { skipCompetitionIds: ['Old no-id|2026-09-01'] }).length === 2);
  check('an unknown skip id changes nothing', A.effectiveCompetitions(TEAM, { skipCompetitionIds: ['nope'] }).length === 3);
  check('garbage in the doc is ignored (not arrays)', A.effectiveCompetitions(TEAM, { skipCompetitionIds: 'x', addCompetitions: 5 }).length === 3);
  check('the team array is not modified', TEAM.length === 3 && !('individual' in TEAM[0]));
  check('priority letter: given, else from importance', A.prioOf({ priority: 'B' }) === 'B' && A.prioOf({ importance: 5 }) === 'A' && A.prioOf({ importance: 2 }) === 'B' && A.prioOf({}) === 'C');

  // competition-day suggestions
  const one = A.suggestCompetitionDays({ id: 'x', name: 'Doha Open', date: '2026-12-03', priority: 'B' });
  check('one-day competition: activation the day before, competition day, recovery the day after', eq(one.map(x => [x.date, x.kind]), [['2026-12-02', 'activation'], ['2026-12-03', 'competition'], ['2026-12-04', 'recovery']]), one.map(x => [x.date, x.kind]));
  check('competition 120 min RPE 10 labelled "<name> (<priority>)"', eq(noIds(one[1].sessions[0]), { type: 'competition', label: 'Doha Open (B)', duration: 120, rpe: 10, recommended: false }), one[1].sessions);
  check('activation 30 / 5 and recovery 40 / 2 (the team overrides)', one[0].sessions[0].duration === 30 && one[0].sessions[0].rpe === 5 && one[0].sessions[0].label === 'Activation' && one[2].sessions[0].duration === 40 && one[2].sessions[0].rpe === 2 && one[2].sessions[0].type === 'recovery');
  const multi = A.suggestCompetitionDays({ id: 'x', name: 'Doha Open', date: '2026-10-23', endDate: '2026-10-26', priority: 'A' });
  check('a 4-day competition over the DST fall-back (' + tz + '): one competition day per date, no gap or duplicate', eq(multi.map(x => x.date), ['2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27']), multi.map(x => x.date));
  const spring = A.suggestCompetitionDays({ id: 'x', name: 'S', date: '2026-03-29', priority: 'C' });
  check('spring-forward day (' + tz + ')', eq(spring.map(x => x.date), ['2026-03-28', '2026-03-29', '2026-03-30']), spring.map(x => x.date));
  check('year end rolls over', eq(A.suggestCompetitionDays({ id: 'x', name: 'N', date: '2026-12-31', priority: 'A' }).map(x => x.date), ['2026-12-30', '2026-12-31', '2027-01-01']));
  check('each suggested day has its own session ids', new Set(multi.map(x => x.sessions[0].id)).size === multi.length);

  // skip suggestions
  const rec = (iso, comps) => (iso === '2026-10-21' ? [{ type: 'technical', label: 'AM Technical', duration: 60, rpe: 5 }] : iso === '2026-10-26' ? null : comps.length ? [{ type: 'tactical', label: 'Tactical (other comp)', duration: 45, rpe: 6 }] : [{ type: 'rest', duration: 0, rpe: 0, label: '' }]);
  const sk = A.suggestSkipDays(TEAM[0], A.effectiveCompetitions(TEAM, null), rec);
  check('skip: the days start-1 .. end+1, a date outside the season (null) is left out', eq(sk.map(x => [x.date, x.kind]), [['2026-10-21', 'activation'], ['2026-10-22', 'competition'], ['2026-10-23', 'competition'], ['2026-10-24', 'competition'], ['2026-10-25', 'competition']]), sk.map(x => [x.date, x.kind]));
  check('skip: the recommended sessions replace the day (the other competitions still count: the old no-id one + comp_2 are passed as "others")', sk[1].sessions.length === 1 && sk[1].sessions[0].label === 'Tactical (other comp)');
  const sk2 = A.suggestSkipDays(TEAM[1], [TEAM[1]], (iso, comps) => [{ type: 'rest' }]);
  check('skip with no other competition: a rest recommendation = an individual rest day (sessions [])', sk2.length === 3 && sk2.every(x => Array.isArray(x.sessions) && x.sessions.length === 0));
  check('the skipped competition itself is never in "others"', A.suggestSkipDays(TEAM[1], [TEAM[1]], (iso, comps) => { check('others excludes the skipped competition', comps.length === 0); return []; }).length === 3);

  // validation
  const okDay = A.buildDay([{ id: 'a', type: 'technical', label: 'AM Technical', duration: 60, rpe: 5, recommended: false, exercises: [{ n: 1 }] }, { type: 'rest' }], '  Injury   knee ');
  check('buildDay keeps extra session fields, drops rest placeholders, trims + collapses the reason', okDay.ok && okDay.data.sessions.length === 1 && okDay.data.sessions[0].exercises[0].n === 1 && okDay.data.reason === 'Injury knee', okDay);
  check('buildDay: [] = an individual rest day', eq(A.buildDay([], ''), { ok: true, data: { sessions: [], reason: '' } }));
  check('buildDay: a rest-only list = an individual rest day', A.buildDay([{ type: 'rest' }], 'x').data.sessions.length === 0);
  check('buildDay: reason over 120 refused', A.buildDay([], 'x'.repeat(121)).reason === 'reasonLong' && A.buildDay([], 'x'.repeat(120)).ok);
  check('buildDay: more than 8 sessions refused', A.buildDay(new Array(9).fill({ type: 'technical', duration: 30, rpe: 4 }), '').reason === 'tooMany');
  check('buildDay: bad session refused (type, duration, rpe, label)', ['x', 'rest2'].every(t => A.buildDay([{ type: t, duration: 30, rpe: 4 }], '').reason === 'sessions') && A.buildDay([{ type: 'technical', duration: -1, rpe: 4 }], '').reason === 'sessions' && A.buildDay([{ type: 'technical', duration: 30, rpe: 11 }], '').reason === 'sessions' && A.buildDay([{ type: 'technical', duration: '30', rpe: 4 }], '').reason === 'sessions' && A.buildDay([{ type: 'technical', duration: 30, rpe: 4, label: 'x'.repeat(301) }], '').reason === 'sessions');
  const good = { id: 'c-1', name: 'Doha Open', date: '2026-12-03', endDate: '2026-12-05', priority: 'B', location: 'Doha' };
  check('validateAdded: a good competition', A.validateAdded(good).ok);
  const bad = (o, r) => check('validateAdded: ' + r, A.validateAdded(Object.assign({}, good, o)).reason === r, A.validateAdded(Object.assign({}, good, o)));
  bad({ id: '' }, 'id'); bad({ name: '  ' }, 'name'); bad({ name: 'x'.repeat(81) }, 'name'); bad({ date: '2026-13-01' }, 'date'); bad({ date: '2026-02-30' }, 'date'); bad({ endDate: '2026-12-02' }, 'end'); bad({ endDate: '2027-01-30' }, 'span'); bad({ priority: 'D' }, 'priority'); bad({ location: 'x'.repeat(81) }, 'location');
  check('validateAdded: no endDate / no location is fine', A.validateAdded({ id: 'a', name: 'N', date: '2026-12-03', priority: 'A' }).ok);
  const doc = A.buildAthleteDoc('u1', [{ id: 'a', name: ' N ', date: '2026-12-03', endDate: '2026-12-03', priority: 'A', location: '' }], ['c1', 5]);
  check('buildAthleteDoc: clean copies (no endDate equal to the date, no empty location, ids as strings)', eq(doc, { athleteUid: 'u1', addCompetitions: [{ id: 'a', name: 'N', date: '2026-12-03', priority: 'A' }], skipCompetitionIds: ['c1', '5'] }), doc);
  check('sessionSig ignores ids, rest placeholders and extra fields', A.sessionSig([{ id: 'a', type: 'technical', label: 'x', duration: 60, rpe: 5, extra: 1 }, { type: 'rest' }]) === A.sessionSig([{ id: 'zz', type: 'technical', label: 'x', duration: 60, rpe: 5 }]));
  check('effectiveDay: a day document replaces the team entries; none = the team entries', A.effectiveDay([{ type: 'technical' }], { sessions: [], reason: 'Rest' }).individual === true && A.effectiveDay([{ type: 'technical' }], { sessions: [], reason: 'Rest' }).entries.length === 0 && A.effectiveDay([{ type: 'technical' }], null).individual === false && A.effectiveDay([{ type: 'technical' }], null).entries.length === 1);
}

/* ───────── the resolver (fake Firestore, read-only) ───────── */
function fakeDb(docs, opts) {
  opts = opts || {}; HP.clearCache();
  const snapDoc = p => ({ id: p.split('/').pop(), exists: Object.prototype.hasOwnProperty.call(docs, p), data() { return docs[p]; } });
  function node(p, filters) {
    return {
      doc(id) { return node(p + '/' + id); }, collection(n) { return node(p + '/' + n); },
      where(f, op, v) { return node(p, (filters || []).concat([[f, op, v]])); },
      get() {
        if (opts.denyAll || (opts.deny && opts.deny(p))) return Promise.reject({ code: 'permission-denied' });
        if (p.split('/').length % 2 === 1) {
          let kids = Object.keys(docs).filter(k => k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') < 0);
          (filters || []).forEach(f => { kids = kids.filter(k => { const x = docs[k][f[0]]; return f[1] === '>=' ? x >= f[2] : f[1] === '<=' ? x <= f[2] : x === f[2]; }); });
          return Promise.resolve({ docs: kids.map(snapDoc) });
        }
        return Promise.resolve(snapDoc(p));
      }
    };
  }
  return { collection: n => node(n) };
}
const T = 'seasonTemplates/o1/templates';
const START = '2026-09-06';   // a Sunday
const tpl = o => Object.assign({ name: 'Senior', team: 'Senior', isDefault: true, startDate: START, endDate: '2027-09-05', weekPhases: new Array(52).fill('prep'), competitions: [] }, o || {});
const ADJ = 'athleteAdjustments/o1/athletes/';
const dayDoc = (uid, date, sessions, reason) => ({ [ADJ + uid + '/days/' + date]: { athleteUid: uid, date, sessions, reason: reason || '', updatedBy: 'o1' } });
const labels = r => r.sessions.map(s => s.label);
const S1 = [{ id: 's1', type: 'tactical', label: 'PM Tactical (individual)', duration: 45, rpe: 6 }];
(async () => {
  {
    const docs = Object.assign({ [T + '/T1']: tpl() }, dayDoc('a1', '2026-09-08', S1, 'Injury'), dayDoc('a1', '2026-09-09', [], 'Rest'), dayDoc('a2', '2026-09-07', S1, 'x'));
    const db = fakeDb(docs);
    const team = await HP.getPlan(db, 'o1', 'Senior', '2026-09-07');
    const same = await HP.getAthletePlan(db, 'o1', 'a1', 'Senior', '2026-09-07');
    check('no adjustment: the athlete gets the team day exactly (' + tz + ')', eq(noIds(same), noIds(team)) && !same.individual, same);
    const adj = await HP.getAthletePlan(db, 'o1', 'a1', 'Senior', '2026-09-08');
    check('an adjusted day REPLACES the team day (Tuesday: team = Technical)', adj.status === 'ok' && eq(labels(adj), ['PM Tactical (individual)']) && adj.individual === true && adj.reason === 'Injury' && adj.source === 'individual' && adj.templateId === 'T1', adj);
    check('the adjusted session maps to an attendance slot (PM, fencing)', adj.sessions[0].key === 'pm_fencing' && adj.sessions[0].time === 'PM' && adj.sessions[0].type === 'fencing');
    const rest = await HP.getAthletePlan(db, 'o1', 'a1', 'Senior', '2026-09-09');
    check('an empty sessions array = an individual rest day (status ok, no sessions, individual)', rest.status === 'ok' && rest.sessions.length === 0 && rest.individual === true && rest.reason === 'Rest', rest);
    const teamWed = await HP.getPlan(db, 'o1', 'Senior', '2026-09-09');
    check('...while the team has sessions that day', teamWed.sessions.length > 0);
    const other = await HP.getAthletePlan(db, 'o1', 'a3', 'Senior', '2026-09-08');
    check('another athlete (no adjustment) still follows the team plan', !other.individual && labels(other).join() === labels(await HP.getPlan(db, 'o1', 'Senior', '2026-09-08')).join());
    const a2 = await HP.getAthletePlan(db, 'o1', 'a2', 'Senior', '2026-09-08');
    check('an adjustment of a2 on another date does not touch a2\'s other days', !a2.individual);
  }
  {   // a later team edit reaches the non-adjusted days only
    const docs = Object.assign({ [T + '/T1']: tpl() }, dayDoc('a1', '2026-09-08', S1, 'Injury'));
    let db = fakeDb(docs);
    const before = { tue: await HP.getAthletePlan(db, 'o1', 'a1', 'Senior', '2026-09-08'), mon: await HP.getAthletePlan(db, 'o1', 'a1', 'Senior', '2026-09-07') };
    docs[T + '/T1/microcycles/week_0'] = { weekIdx: 0, plan: { Sun: [], Mon: [{ id: 'm', type: 'technical', label: 'AM Edited by the team', duration: 50, rpe: 5 }], Tue: [{ id: 't', type: 'technical', label: 'AM Team Tuesday edit', duration: 50, rpe: 5 }], Wed: [], Thu: [], Fri: [], Sat: [] } };
    db = fakeDb(docs);
    const after = { tue: await HP.getAthletePlan(db, 'o1', 'a1', 'Senior', '2026-09-08'), mon: await HP.getAthletePlan(db, 'o1', 'a1', 'Senior', '2026-09-07') };
    check('before the team edit Monday was the pattern day', labels(before.mon).join() !== 'AM Edited by the team');
    check('a later team edit reaches the non-adjusted Monday', eq(labels(after.mon), ['AM Edited by the team']), labels(after.mon));
    check('...but not the adjusted Tuesday (still the individual day)', eq(labels(after.tue), ['PM Tactical (individual)']) && after.tue.individual, labels(after.tue));
  }
  {   // Sunday weeks, boundaries
    const docs = Object.assign({ [T + '/T1']: tpl() }, dayDoc('a1', '2026-09-12', S1), dayDoc('a1', '2026-09-13', S1));
    const db = fakeDb(docs);
    const sat = await HP.getAthletePlan(db, 'o1', 'a1', 'Senior', '2026-09-12'), sun = await HP.getAthletePlan(db, 'o1', 'a1', 'Senior', '2026-09-13');
    check('Saturday is the last day of week 0 and Sunday the first of week 1; both adjusted', sat.week === 0 && sun.week === 1 && sat.individual && sun.individual, [sat.week, sun.week]);
    const dst = await HP.getAthletePlan(fakeDb(Object.assign({ [T + '/T1']: tpl() }, dayDoc('a1', '2026-10-25', S1))), 'o1', 'a1', 'Senior', '2026-10-25');
    check('the DST fall-back day (2026-10-25, ' + tz + ') resolves to week 7, adjusted', dst.week === 7 && dst.individual, dst.week);
    const spring = await HP.getAthletePlan(fakeDb(Object.assign({ [T + '/T1']: tpl({ startDate: '2026-03-22' }) }, dayDoc('a1', '2026-03-29', S1))), 'o1', 'a1', 'Senior', '2026-03-29');
    check('the spring-forward day (2026-03-29, ' + tz + ') resolves to week 1, adjusted', spring.week === 1 && spring.individual, spring.week);
  }
  {   // edge states pass through
    const docs = Object.assign({ [T + '/T1']: tpl() }, dayDoc('a1', '2025-01-01', S1));
    const db = fakeDb(docs);
    check('a date outside the season: status outside, an adjustment there is not applied', (await HP.getAthletePlan(db, 'o1', 'a1', 'Senior', '2025-01-01')).status === 'outside');
    check('a team without a template: noTemplate', (await HP.getAthletePlan(db, 'o1', 'a1', 'Foil', '2026-09-08')).status === 'noTemplate');
    const denied = await HP.getAthletePlan(fakeDb({ [T + '/T1']: tpl() }, { deny: p => /athleteAdjustments/.test(p) }), 'o1', 'a1', 'Senior', '2026-09-08');
    check('a denied read of the adjustments: status error (never a silent team plan)', denied.status === 'error', denied.status);
    const docs2 = Object.assign({ [T + '/T1']: tpl() }, dayDoc('a1', '2026-09-08', S1));
    const db2 = fakeDb(docs2);
    await HP.getAthletePlan(db2, 'o1', 'a1', 'Senior', '2026-09-08');
    docs2[ADJ + 'a1/days/2026-09-08'] = Object.assign({}, docs2[ADJ + 'a1/days/2026-09-08'], { sessions: [] });
    check('cached within a page', (await HP.getAthletePlan(db2, 'o1', 'a1', 'Senior', '2026-09-08')).sessions.length === 1);
    HP.clearAdjCache();
    check('clearAdjCache() makes the next read see the change', (await HP.getAthletePlan(db2, 'o1', 'a1', 'Senior', '2026-09-08')).sessions.length === 0);
    const rng = await HP.loadAthleteDays(fakeDb(Object.assign({ [T + '/T1']: tpl() }, dayDoc('a1', '2026-09-08', S1), dayDoc('a1', '2026-09-20', S1))), 'o1', 'a1', '2026-09-06', '2026-09-12');
    check('loadAthleteDays returns only the days of the range, keyed by date', eq(Object.keys(rng), ['2026-09-08']), Object.keys(rng));
  }
  console.log('test-adjustments (' + tz + '): ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

/* ───────── AdjPanel (ADA coach desktop + mobile): identical copies, syntax, and the data it writes ───────── */
{
  const panelOf = src => { const a = src.indexOf('/* ADJ-PANEL-BEGIN'), b = src.indexOf('/* ADJ-PANEL-END */'); return a < 0 || b < 0 ? null : src.slice(a, b + '/* ADJ-PANEL-END */'.length); };
  const d = panelOf(read('fencing/coach-desktop.html')), m = panelOf(read('fencing/coach-mobile.html'));
  check('AdjPanel exists in coach-desktop and coach-mobile', !!d && !!m && /var AdjPanel = \(function/.test(d));
  check('AdjPanel in coach-mobile is identical to coach-desktop', !!d && !!m && norm(d) === norm(m));
  check('AdjPanel is not in athlete.html or any other vertical', !panelOf(read('fencing/athlete.html')) && ['squash', 'handball', 'individual-general', 'team-sport', 'table-tennis'].every(v => ['athlete', 'coach-desktop', 'coach-mobile'].every(f => !/AdjPanel|athleteAdjustments/.test(read(v + '/' + f + '.html')))));
  let syn = true; try { new Function(AdjCoreOf() + d); } catch (e) { syn = false; }
  check('AdjPanel parses', syn);
  const ADA = ['openSessEditor', 'saveSessEditor', 'autoSaveMicro', 'saveSessionToFirestore'];
  check('AdjPanel never calls the session editor / autosave / check-in save', !!d && ADA.every(n => d.indexOf(n) < 0));
  check('AdjPanel writes only athleteAdjustments (no season / microcycle write)', !!d && !/seasonTemplates'\)[^;]*\.(set|update|delete)\(|microcycles[^;]*\.(set|update|delete)\(/.test(d) && /collection\('athleteAdjustments'\)/.test(d));
  function AdjCoreOf() { return coreOf(read('fencing/coach-desktop.html')) + '\n'; }
}
