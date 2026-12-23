#!/usr/bin/env node
/**
 * Tests for assets/plan-copy.js (Copy plan for new season) - node built-ins only.   node scripts/test-plan-copy.js
 * Runs under TZ=UTC and TZ=Europe/Budapest: the shift maths is plain ISO-date arithmetic in UTC, so both must agree (DST weeks included).
 *   - build(): snap to Sunday, shift = whole weeks, same plan week + weekday, "check date" flags, dropped items (outside weeks 0-51), fresh ids,
 *     targets/results/notes not copied, weekEvents rebuilt (match / camp / both), phases / mesocycles / sessions intact, part switches, isDefault false and no team
 *   - copyPlan(): ONE batch (template + microcycles), the source untouched, 1 + N writes
 */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
if (!process.env.PS_TZ_CHILD) {
  let failed = 0;
  for (const tz of ['UTC', 'Europe/Budapest']) { const r = cp.spawnSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { PS_TZ_CHILD: '1', TZ: tz }), stdio: 'inherit' }); if (r.status) failed++; }
  process.exit(failed ? 1 : 0);
}
const PC = require(path.resolve(__dirname, '..', 'assets', 'plan-copy.js'));
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log('FAIL  ' + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail))); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const dow = iso => new Date(iso + 'T00:00:00Z').getUTCDay();
let n = 0; const ids = () => 'N' + (++n);

// the source plan: starts Sunday 2026-09-06 (a Sunday); winter -> spring crosses a DST change in Budapest
const SRC = { startDate: '2026-09-06', endDate: '2027-09-05', isDefault: true, team: 'Senior',
  weekPhases: Array.from({ length: 52 }, (_, i) => i < 10 ? 'prep' : i < 30 ? 'comp' : 'none'),
  weekEvents: { 3: { type: 'match', label: 'Old', competitionId: 'c1' } },
  competitions: [
    { id: 'c1', title: 'Gulf Open', location: 'Doha', startDate: '2026-10-01', endDate: '2026-10-03', importance: 5, priority: 'A', target: 'Top 8', result: 'Top 4', notes: 'x' },
    { id: 'c2', title: 'Late Cup', location: 'Rome', startDate: '2027-08-31', endDate: '2027-09-02', importance: 3 },          // week 51 in the source
    { id: 'c3', title: 'Early Cup', startDate: '2026-09-06', endDate: '2026-09-06', importance: 2 }],                           // week 0 in the source
  camps: [{ id: 'k1', title: 'Camp One', type: 'national', startDate: '2026-10-02', endDate: '2026-10-08' }],                    // overlaps c1's week -> 'both'
  mesocycles: [{ id: 'm1', startWeek: 0, endWeek: 4, objective: 'Base' }, { id: 'm2', startWeek: 5, endWeek: 9, objective: 'Build' }] };
const MICRO = [
  { id: 'week_0', data: { weekIdx: 0, plan: { Sun: [{ id: 'a', type: 'technical', duration: 60, rpe: 5 }], Mon: [{ id: 'b', type: 'strength', duration: 45, rpe: 7 }], Tue: [] }, updatedAt: 'x', updatedBy: 'u' } },
  { id: 'week_7', data: { weekIdx: 7, plan: { Wed: [{ id: 'c', type: 'tactical', duration: 50, rpe: 6 }] } } },
  { id: 'week_9', data: { weekIdx: 9, plan: { Sun: [], Mon: [] } } },                                                             // empty week: not copied
  { id: 'week_51', data: { weekIdx: 51, plan: { Sat: [{ id: 'd', type: 'recovery', duration: 30, rpe: 2 }] } } },
  { id: 'week_52', data: { weekIdx: 52, plan: { Sun: [{ id: 'e', type: 'technical', duration: 30, rpe: 3 }] } } }];              // not a plan week

function run(o, src, micro) { n = 0; return PC.build(src || SRC, micro || MICRO, Object.assign({ name: 'Senior 27-28', newStart: '2027-09-05', uid: 'u1', newId: ids, now: '2026-12-01T00:00:00.000Z' }, o)); }
const src0 = JSON.stringify(SRC), micro0 = JSON.stringify(MICRO);

// ---- +52 weeks (364 days): Sunday start to Sunday start
let r = run({});
check('start date snapped: a Sunday stays, template starts that day, ends 52 weeks later', r.template.startDate === '2027-09-05' && r.template.endDate === '2028-09-03' && r.summary.shiftDays === 364 && r.summary.snapped === false, r.template);
check('unassigned: isDefault false, no team field, no athlete / adjustment fields', r.template.isDefault === false && !('team' in r.template) && !('id' in r.template) && !Object.keys(r.template).some(k => /athlete|adjust|override/i.test(k)), Object.keys(r.template));
const cs = r.template.competitions, byT = t => cs.filter(c => c.title === t)[0];
check('competition shifted by exactly 364 days: same weekday, same plan week; flagged check date', byT('Gulf Open').startDate === '2027-09-30' && byT('Gulf Open').endDate === '2027-10-02' && dow(byT('Gulf Open').startDate) === dow('2026-10-01') && byT('Gulf Open').checkDate === true, byT('Gulf Open'));
check('plan-week index is unchanged for every copied competition / camp (the shift is whole weeks)', cs.every(c => { const o = SRC.competitions.filter(x => x.title === c.title)[0]; return Math.floor(PC.daysBetween('2027-09-05', c.startDate) / 7) === Math.floor(PC.daysBetween('2026-09-06', o.startDate) / 7); }));
check('target / result / notes are NOT copied (and the other fields are)', !('target' in byT('Gulf Open')) && !('result' in byT('Gulf Open')) && !('notes' in byT('Gulf Open')) && byT('Gulf Open').priority === 'A' && byT('Gulf Open').location === 'Doha' && byT('Gulf Open').importance === 5);
check('fresh ids for competitions and camps (none of the old ones)', cs.every(c => !['c1', 'c2', 'c3'].includes(c.id)) && r.template.camps.every(c => c.id !== 'k1') && new Set(cs.concat(r.template.camps).map(c => c.id)).size === cs.length + r.template.camps.length);
check('camp shifted too, flagged, type kept', r.template.camps[0].startDate === '2027-10-01' && r.template.camps[0].endDate === '2027-10-07' && r.template.camps[0].checkDate === true && r.template.camps[0].type === 'national');
check('phases, mesocycles copied as they are (by week index)', eq(r.template.weekPhases, SRC.weekPhases) && eq(r.template.mesocycles, SRC.mesocycles) && r.summary.mesocycles === 2 && r.summary.phaseWeeks === 30);
check('weekEvents are rebuilt from the copied items: the competition+camp week is "both", the old marker is gone', r.template.weekEvents[3] && r.template.weekEvents[3].type === 'both' && r.template.weekEvents[3].competitionId === byT('Gulf Open').id && r.template.weekEvents[3].campId === r.template.camps[0].id && !Object.values(r.template.weekEvents).some(e => e.competitionId === 'c1'), r.template.weekEvents);
check('weekly sessions: same week index, fresh session ids, count right; empty week and week 52 are skipped', eq(r.micro.map(m => m.id), ['week_0', 'week_7', 'week_51']) && r.summary.sessions === 4 && r.summary.sessionWeeks === 3 && r.micro[0].data.plan.Sun[0].type === 'technical' && r.micro[0].data.plan.Sun[0].id !== 'a' && r.micro[0].data.weekIdx === 0, r.micro.map(m => m.id));
check('source data not mutated by the copy', JSON.stringify(SRC) === src0 && JSON.stringify(MICRO) === micro0);
check('nothing dropped for a +52 week copy with every item inside the plan', r.summary.dropped.length === 0 && r.summary.flagged === 4, r.summary);

// ---- a start on another weekday: snapped to the Sunday on or before; shift is still whole weeks
r = run({ newStart: '2027-09-09' });   // a Thursday
check('Thursday start snaps to Sunday 2027-09-05 (flag snapped)', r.template.startDate === '2027-09-05' && r.summary.snapped === true && dow(r.template.startDate) === 0);
r = run({ newStart: '2027-09-11' });   // a Saturday -> the Sunday before (09-05)
check('Saturday start snaps back, not forward', r.template.startDate === '2027-09-05');
r = run({ newStart: '2027-09-12' });   // a Sunday, one week later
check('a start one week later (a 53-week gap): shift 371 days = whole weeks, every item keeps its plan week (even week 51), nothing dropped', r.summary.shiftDays === 371 && byT0(r, 'Gulf Open').startDate === '2027-10-07' && byT0(r, 'Late Cup').startDate === '2028-09-05' && r.summary.dropped.length === 0, r.summary);
function byT0(res, t) { return res.template.competitions.filter(c => c.title === t)[0]; }
r = run({ newStart: '2027-08-29' });   // a Sunday, one week EARLIER: shift 357, Early Cup (week 0) stays week 0; Late Cup week 51
check('a start one week earlier: shift 357 days, everything still inside weeks 0-51', r.summary.shiftDays === 357 && r.summary.dropped.length === 0 && byT0(r, 'Early Cup').startDate === '2027-08-29');
r = run({ newStart: '2026-09-06' });
check('same start date: nothing shifts, nothing flagged (copy of the plan with fresh ids)', r.summary.shiftDays === 0 && r.summary.flagged === 0 && byT0(r, 'Gulf Open').startDate === '2026-10-01' && !('checkDate' in byT0(r, 'Gulf Open')));
// ---- the plan-week boundary: an item that falls off the grid is dropped, listed (not silently lost)
const EDGE = Object.assign({}, SRC, { competitions: [{ id: 'e1', title: 'Edge', startDate: '2027-09-04', endDate: '2027-09-05' }, { id: 'e2', title: 'Spans', startDate: '2027-09-03', endDate: '2027-09-06' }, { id: 'e3', title: 'Undated', startDate: '' }], camps: [] });   // week 51 ends Sat 2027-09-04
r = run({ newStart: '2026-09-06' }, EDGE);
check('items that reach plan week 52 (Edge ends the day after the last day, Spans runs past it) and an undated one are dropped and listed with their new dates',
  r.template.competitions.length === 0 && r.summary.dropped.map(d => d.title).sort().join() === 'Edge,Spans,Undated' && r.summary.dropped.filter(d => d.title === 'Edge')[0].endDate === '2027-09-05', r.summary.dropped);
const BEFORE = Object.assign({}, SRC, { competitions: [{ id: 'b1', title: 'Before start', startDate: '2026-09-05', endDate: '2026-09-05' }, { id: 'b2', title: 'Last day', startDate: '2027-09-04', endDate: '2027-09-04' }], camps: [] });   // week -1 and the last day of week 51
r = run({ newStart: '2027-09-12' }, BEFORE);
check('an item before the source start (plan week -1) is dropped on any shift; the last day of week 51 is kept', r.summary.dropped.length === 1 && r.summary.dropped[0].title === 'Before start' && r.template.competitions.length === 1 && r.template.competitions[0].startDate === '2028-09-09', r.summary);

// ---- part switches
r = run({ parts: { phases: false, mesocycles: false, sessions: false, camps: false, competitions: false } });
check('every part switched off: an empty plan (52 x none, no competitions / camps / events / mesocycles / sessions)', r.template.weekPhases.every(p => p === 'none') && r.template.weekPhases.length === 52 && r.template.competitions.length === 0 && r.template.camps.length === 0 && eq(r.template.weekEvents, {}) && !('mesocycles' in r.template) && r.micro.length === 0 && r.summary.dropped.length === 0);
r = run({ parts: { competitions: false } });
check('competitions off: camps still copied; weekEvents hold only the camp', r.template.competitions.length === 0 && r.template.camps.length === 1 && Object.values(r.template.weekEvents).every(e => e.type === 'camp'));
r = run({ parts: { sessions: false } });
check('weekly sessions off: no microcycles written', r.micro.length === 0 && r.summary.sessions === 0);
// ---- errors
const thr = f => { try { f(); return false; } catch (e) { return e.message; } };
check('errors: no name / bad start / source without start', /name/.test(thr(() => run({ name: '  ' }))) && /start/.test(thr(() => run({ newStart: '2027-02-30' }))) && /start/.test(thr(() => run({}, Object.assign({}, SRC, { startDate: '' })))));
check('leap-year day maths: 2028-02-29 snaps to the Sunday before (2028-02-27)', PC.sundayOnOrBefore('2028-02-29') === '2028-02-27' && PC.addDays('2028-02-28', 1) === '2028-02-29' && PC.daysBetween('2027-09-05', '2028-09-03') === 364);

// ---- Firestore: one batch
(async () => {
  const docs = { 'seasonTemplates/o1/templates/T1': JSON.parse(JSON.stringify(SRC)) }; MICRO.forEach(m => { docs['seasonTemplates/o1/templates/T1/microcycles/' + m.id] = JSON.parse(JSON.stringify(m.data)); });
  const batches = []; let auto = 0, directWrites = 0;
  const mkdoc = p => ({ id: p.split('/').pop(), path: p, collection: c => mkcol(p + '/' + c), get: async () => ({ exists: !!docs[p], data: () => JSON.parse(JSON.stringify(docs[p])) }), set: async () => { directWrites++; } });
  const mkcol = p => ({ doc: id => mkdoc(p + '/' + (id || 'NEW' + (++auto))), get: async () => ({ docs: Object.keys(docs).filter(k => k.startsWith(p + '/') && k.slice(p.length + 1).indexOf('/') < 0).map(k => ({ id: k.split('/').pop(), data: () => JSON.parse(JSON.stringify(docs[k])) })) }) });
  const db = { collection: c => mkcol(c), batch: () => { const ops = []; const b = { set: (r, d) => { ops.push({ path: r.path, data: d }); }, commit: async () => { batches.push(ops); } }; return b; } };
  const res = await PC.copyPlan(db, 'o1', 'T1', { name: 'Copy', newStart: '2027-09-05', uid: 'u1' });
  check('copyPlan: ONE batch with the template + one doc per saved week (1 + 3 writes), nothing written outside the batch', batches.length === 1 && batches[0].length === 4 && directWrites === 0 && res.writes === 4, batches.map(b => b.map(o => o.path)));
  check('copyPlan: paths are the new template and its week_N docs; the new id is on the doc; the source plan is not touched', batches[0][0].path === 'seasonTemplates/o1/templates/NEW1' && batches[0][0].data.id === res.id && batches[0].slice(1).every(o => /^seasonTemplates\/o1\/templates\/NEW1\/microcycles\/week_(0|7|51)$/.test(o.path)) && JSON.stringify(docs['seasonTemplates/o1/templates/T1']) === src0, batches[0].map(o => o.path));
  check('copyPlan: a missing source is an error (nothing written)', await PC.copyPlan(db, 'o1', 'NOPE', { name: 'X', newStart: '2027-09-05' }).then(() => false, e => /no longer exists/.test(e.message)) && batches.length === 1);
  console.log('test-plan-copy (' + process.env.TZ + '): ' + pass + ' passed' + (fail ? ', ' + fail + ' failed' : ''));
  process.exit(fail ? 1 : 0);
})();
