#!/usr/bin/env node
/* Unit test for fencing-hub/assets/hub-attendance.js (HubAtt): the programme's athletes, the union of planned slots, marks / lessons rules, and the record the save builds (+ programme). No network. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = vm.createContext({ console, hubT: (k) => (k === 'mob.att.other' ? 'Other' : k), hubOpt: (p, v) => v });
['hub-constants.js', 'hub-attendance.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'fencing-hub', 'assets', f), 'utf8'), ctx));
const A = vm.runInContext('HubAtt', ctx), C = (e) => vm.runInContext(e, ctx);
let pass = 0, fail = 0;
function check(n, ok, extra) { if (ok) pass++; else { fail++; console.log('FAIL  ' + n + (extra !== undefined ? '\n   ' + JSON.stringify(extra) : '')); } }
const j = (x) => JSON.stringify(x);
const FV = { delete: () => ({ __del: 1 }), serverTimestamp: () => ({ __ts: 1 }) };

check('HUB_PROGRAMMES is SOTC + Reserve only', j(C('HUB_PROGRAMMES.map(function(p){return p.id})')) === '["SOTC","Reserve"]');
check('hubProgramme: C and Academy are read as Reserve, SOTC / Reserve stay, anything else is none', j(C("['C','Academy','Reserve','SOTC','x',null].map(hubProgramme)")) === '["Reserve","Reserve","Reserve","SOTC",null,null]');
const R = [{ id: 'a', name: 'Zed', team: 'U20', programme: 'SOTC' }, { id: 'b', name: 'Amr', team: 'Senior', programme: 'SOTC' }, { id: 'c', name: 'Cal', team: 'U17', programme: 'Reserve' }, { id: 'd', name: 'Dan', team: 'Senior', programme: null }];
check('athletesIn: only that programme, by category then name', j(A.athletesIn(R, 'SOTC').map((x) => x.id)) === '["b","a"]' && j(A.athletesIn(R, 'Reserve').map((x) => x.id)) === '["c"]');
check('groups: the ONE grouping (hub + mobile): category order, then programme, names A-Z; a fencer without category or programme under Other, last', (() => { const g = A.groups(R.concat([{ id: 'e', name: 'Eve', team: 'Senior', programme: 'Reserve' }, { id: 'f', name: 'Abe', team: 'Senior', programme: 'SOTC' }])); return j(g.map((x) => x.list.map((y) => y.id).join('+'))) === '["f+b","e","a","c","d"]' && g[g.length - 1].label === 'Other' && A.sorted(R).map((x) => x.id).join('') === 'bacd'; })());
check('categoriesOf: in category order, no duplicates', j(A.categoriesOf(R)) === '["Senior","U20","U17"]');
const rc = (id, o) => ({ recordId: id, rec: Object.assign({ type: 'fencing', title: id.slice(11), marks: {} }, o || {}) });
check('dayItems: with NO records every day has exactly Training 1 and Training 2 (ids {date}_t1, {date}_t2), empty, nothing else', j(A.dayItems('2026-12-16', [], null).map((x) => [x.recordId, x.fixed, x.rec])) === '[["2026-12-16_t1",1,null],["2026-12-16_t2",2,null]]');
check('dayItems: a saved t1 shows on Training 1 only; t2 stays empty', (() => { const it = A.dayItems('2026-12-16', [rc('2026-12-16_t1')], null); return it.length === 2 && it[0].rec && it[0].fixed === 1 && it[1].rec === null; })());
const oldRecs = [rc('2026-12-16_pm_sc', { time: '17:00', title: 'Zeta' }), rc('2026-12-16_am_fencing', { time: '09:00', title: 'Technical' }), rc('2026-12-16_x_abc', { title: 'Extra' }), rc('2026-12-16_day_fencing', { time: '' , title: 'Old day' })];
const di = A.dayItems('2026-12-16', oldRecs.concat([rc('2026-12-16_t2')]), null);
check('dayItems: older records (other ids) are NOT converted: after t1, t2 come as extra chips (fixed 0, old title kept), ordered by time then title', j(di.map((x) => x.recordId + ':' + x.fixed)) === '["2026-12-16_t1:1","2026-12-16_t2:2","2026-12-16_am_fencing:0","2026-12-16_pm_sc:0","2026-12-16_x_abc:0","2026-12-16_day_fencing:0"]' && di[0].rec === null && di[1].rec && di[2].rec.title === 'Technical', di.map((x) => x.recordId));
check('dayItems: keep(rec) hides a record (the hub hides records of the other programme only)', A.dayItems('2026-12-16', oldRecs, (r) => r.title === 'Extra').length === 3);
check('fixedId / fixedTitle', A.fixedId('2026-12-16', 2) === '2026-12-16_t2' && A.fixedTitle(1) === 'Training 1' && A.fixedTitle(2) === 'Training 2');
check('no plan code is left in HubAtt (slotsFor / listFor are gone)', !('slotsFor' in A) && !('listFor' in A));

const w = A.makeWork({ type: 'fencing', title: 'T', marks: { x: { s: 'L', note: 'late' }, y: { s: 'E' } }, lessons: { x: true }, teams: ['Senior'] });
check('legacy L / E marks load as they are', w.marks.x.s === 'L' && w.marks.y.s === 'E' && w.marks.x.note === 'late' && w.lessons.x === true);
check('the lesson is only enabled with P (a legacy L is not enabled but its tick is kept)', !A.lessonEnabled(w, 'x') && !A.toggleLesson(w, 'x') && w.lessons.x === true);
A.setMark(w, 'x', 'P'); check('L -> P: lesson now enabled but the old tick is cleared only when leaving P / L', A.lessonEnabled(w, 'x') && w.lessons.x === true);
A.setMark(w, 'x', 'I'); check('P -> I clears the lesson', !w.lessons.x && !A.lessonEnabled(w, 'x'));
A.setMark(w, 'x', 'I'); check('same code again unmarks', !w.marks.x);
const w2 = A.makeWork(null, { title: 'N' }); const list = [{ id: 'p' }, { id: 'q' }]; w2.marks.p = { s: 'A', note: '' };
check('allPresent: marks only the unmarked', A.allPresent(w2, list) === 1 && w2.marks.p.s === 'A' && w2.marks.q.s === 'P' && A.unmarkedCount(w2, list) === 0);
check('counts', j(A.counts(w2, list)) === '{"P":1,"I":0,"A":1,"T":0,"other":0,"none":0,"lessons":0}', A.counts(w2, list));

/* T (Travel) + the ONE rate */
check('selectable codes are P, I, A, T (L / E are legacy only)', j(A.CODES) === '["P","I","A","T"]' && j(A.LEGACY) === '["L","E"]');
const tw = A.makeWork({ type: 'fencing', title: 'T', marks: { x: { s: 'P', note: '' }, y: { s: 'P', note: '' }, z: { s: 'L', note: '' } }, lessons: { x: true, z: true } });
A.setMark(tw, 'y', 'T'); check('T is a normal mark and no lesson can be ticked on it', tw.marks.y.s === 'T' && !A.lessonEnabled(tw, 'y') && A.toggleLesson(tw, 'y') === false && !tw.lessons.y);
A.setMark(tw, 'x', 'T');
const tb = A.buildSave({ work: tw, user: { orgId: 'o', uid: 'u' }, date: 'd', programmeAthletes: [{ id: 'x' }, { id: 'y' }, { id: 'z' }] }, FV);
check('P -> T: the mark is T, the lesson becomes a delete marker (record) in the same save; a legacy L lesson already stored is kept', tb.data.marks.x.s === 'T' && tb.data.lessons.x.__del === 1 && tb.data.lessons.z === true && tb.data.marks.z.s === 'L');
const twr = [];
const tdb = { batch: () => { const ops = []; return { set: (r, d) => ops.push(['set', r.path, d]), delete: (r) => ops.push(['del', r.path]), commit: () => { twr.push(ops); return Promise.resolve(); } }; }, collection: (c) => ({ doc: (d) => { const mk = (p) => ({ path: p, collection: (x) => ({ doc: (y) => mk(p + '/' + x + '/' + y) }) }); return mk(c + '/' + d); } }) };
A.save(tdb, FV, { user: { orgId: 'o', uid: 'u' }, date: 'd', recordId: 'd_t1', programmeAthletes: [{ id: 'x' }, { id: 'y' }, { id: 'z' }], work: tw }).then(() => check('P -> T save: ONE batch = the record + the delete of lessonLog/o/entries/d_t1_x (the legacy L entry z is not touched)', twr.length === 1 && twr[0].length === 2 && twr[0][1][0] === 'del' && twr[0][1][1] === 'lessonLog/o/entries/d_t1_x', twr));
check('counts: T has its own count', A.counts(tw, [{ id: 'x' }, { id: 'y' }]).T === 2);
check('rate = P / (P + A); I, T and a legacy E are excluded; a legacy L counts as P; no P / A -> null', A.rate({ P: 3, A: 1, I: 4, T: 2, E: 1 }) === 0.75 && A.rate({ P: 1, L: 1, A: 2 }) === 0.5 && A.rate({ I: 3, T: 1 }) === null && A.rate({ E: 2 }) === null && A.rate({}) === null && A.rate({ A: 2 }) === 0 && A.rate({ P: 1, T: 5 }) === 1);
check('newTally / addTally / attended / counted', (() => { const t = A.addTally(A.newTally(), { P: 2, L: 1, A: 1, T: 3 }); return t.T === 3 && A.attended(t) === 3 && A.counted(t) === 4; })());

/* Fencing | S&C per session */
check('makeWork: a new session defaults to Fencing; a record keeps its stored type (sc / fencing); an unknown or missing type reads as Fencing', A.makeWork(null).type === 'fencing' && A.makeWork({ type: 'sc' }).type === 'sc' && A.makeWork({ type: 'fencing' }).type === 'fencing' && A.makeWork({}).type === 'fencing' && A.makeWork({ type: 'x' }).type === 'fencing');
const ts = A.makeWork({ type: 'fencing', title: 'T', marks: { x: { s: 'P', note: '' }, y: { s: 'P', note: '' } }, lessons: { x: true } });
check('hasLessons / setType: switching to the same type changes nothing; Fencing -> S&C clears the working lessons and the lesson is no longer enabled', A.hasLessons(ts) === true && A.setType(ts, 'fencing') === false && ts.dirty === false && A.setType(ts, 'sc') === true && ts.type === 'sc' && A.hasLessons(ts) === false && !A.lessonEnabled(ts, 'y') && A.toggleLesson(ts, 'y') === false && ts.dirty === true);
const sb = A.buildSave({ work: ts, user: { orgId: 'o', uid: 'u' }, date: 'd', programmeAthletes: [{ id: 'x' }, { id: 'y' }] }, FV);
check('buildSave after Fencing -> S&C: type "sc", the old lesson becomes a delete marker in the lessons map (so the lessonLog entry is deleted too)', sb.data.type === 'sc' && sb.data.lessons.x.__del === 1 && !('y' in sb.data.lessons));
const swr = []; const sdb = { batch: () => { const ops = []; return { set: (r, d) => ops.push(['set', r.path, d]), delete: (r) => ops.push(['del', r.path]), commit: () => { swr.push(ops); return Promise.resolve(); } }; }, collection: (c) => ({ doc: (d) => { const mk = (p) => ({ path: p, collection: (x) => ({ doc: (y) => mk(p + '/' + x + '/' + y) }) }); return mk(c + '/' + d); } }) };
A.setType(ts, 'fencing'); check('S&C -> Fencing brings the lesson button back (nothing to ask), the removed lessons stay removed', A.lessonEnabled(ts, 'y') && !A.hasLessons(ts) && ts.type === 'fencing');
A.setType(ts, 'sc');
A.save(sdb, FV, { user: { orgId: 'o', uid: 'u' }, date: 'd', recordId: 'd_x_1', programmeAthletes: [{ id: 'x' }, { id: 'y' }], work: ts }).then(() => check('save after Fencing -> S&C: ONE batch = the record (type sc, lesson delete marker) + the delete of lessonLog/o/entries/d_x_1_x', swr.length === 1 && swr[0].length === 2 && swr[0][0][2].type === 'sc' && swr[0][1][0] === 'del' && swr[0][1][1] === 'lessonLog/o/entries/d_x_1_x', swr));
const nw = A.makeWork(null, { title: A.fixedTitle(1) }); nw.marks.b = { s: 'P', note: '' }; nw.lessons.b = true;
const b = A.buildSave({ work: nw, user: { orgId: 'o', uid: 'u' }, date: '2026-12-16', programme: 'SOTC', programmeAthletes: A.athletesIn(R, 'SOTC') }, FV);
check('buildSave (new): the existing fields (no programme), takenBy / sourceRef on create, teams = the athletes categories', j(Object.keys(b.data).sort()) === j(['date', 'lessons', 'location', 'marks', 'orgId', 'sourceRef', 'takenBy', 'teams', 'time', 'title', 'type', 'updatedAt', 'updatedBy'].sort()) && !('programme' in b.data) && j(b.data.teams) === '["Senior","U20"]' && b.data.title === 'Training 1' && b.data.type === 'fencing' && b.data.time === '' && b.data.takenBy === 'u', b.data);
const old = A.makeWork({ type: 'fencing', title: 'X', teams: ['U17'], marks: { b: { s: 'P' }, c: { s: 'P' } }, lessons: { b: true, c: true } });
old.lessons = {}; delete old.marks.b;
const b2 = A.buildSave({ work: old, user: { orgId: 'o', uid: 'u' }, date: 'd', programme: 'SOTC', programmeAthletes: A.athletesIn(R, 'SOTC') }, FV);
check('buildSave (existing): removed mark / lesson are delete markers, earlier teams kept (U17 stays, then Senior, U20), no takenBy', b2.data.marks.b.__del === 1 && b2.data.lessons.b.__del === 1 && !('c' in b2.data.marks) && !('c' in b2.data.lessons) && j(b2.data.teams) === '["Senior","U20","U17"]' && !('takenBy' in b2.data));
const t1 = A.makeWork(null, { title: A.fixedTitle(1) }); t1.marks.b = { s: 'P', note: '' }; const t2 = A.makeWork(null, { title: A.fixedTitle(2) }); t2.marks.b = { s: 'A', note: '' };
const writes = []; const fakeDb = { batch: () => { const ops = []; return { set: (ref, d) => ops.push(['set', ref.path, d]), delete: (ref) => ops.push(['del', ref.path]), commit: () => { writes.push(ops); return Promise.resolve(); } }; }, collection: (c) => ({ doc: (d) => { const mk = (path) => ({ path, collection: (x) => ({ doc: (y) => mk(path + '/' + x + '/' + y) }) }); return mk(c + '/' + d); } }) };
A.save(fakeDb, FV, { user: { orgId: 'o', uid: 'u' }, date: '2026-12-16', recordId: A.fixedId('2026-12-16', 1), programmeAthletes: A.athletesIn(R, 'SOTC'), work: t1 }).then(() => {
  check('saving Training 1 writes ONLY attendance/o/records/2026-12-16_t1 (nothing for Training 2)', writes.length === 1 && writes[0].filter((o) => o[1].indexOf('attendance/') === 0).length === 1 && writes[0].every((o) => o[1].indexOf('_t2') < 0) && writes[0][0][1] === 'attendance/o/records/2026-12-16_t1', writes);
  console.log('hub-attendance: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
});
