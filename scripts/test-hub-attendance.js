#!/usr/bin/env node
/* Unit test for fencing-hub/assets/hub-attendance.js (HubAtt): the programme's athletes, the union of planned slots, marks / lessons rules, and the record the save builds (+ programme). No network. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = vm.createContext({ console });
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
check('categoriesOf: in category order, no duplicates', j(A.categoriesOf(R)) === '["Senior","U20","U17"]');
const s = (key, time, label) => ({ key, label: label || key, type: key.slice(3) === 'sc' ? 'sc' : 'fencing', time, kind: 'training' });
const planOf = { a: { status: 'ok', sessions: [s('am_fencing', 'AM'), s('pm_sc', 'PM')] }, b: { status: 'ok', sessions: [s('am_fencing', 'AM')] }, c: { status: 'error', sessions: [] } };
const slots = A.slotsFor(A.athletesIn(R, 'SOTC'), planOf);
check('slotsFor: the union by key (a shared slot once, with both categories and both athletes), AM before PM', j(slots.map((x) => x.key + ':' + x.teams.join('+') + ':' + x.uids.join('+'))) === '["am_fencing:Senior+U20:b+a","pm_sc:U20:a"]', slots);
check('slotsFor: an athlete whose plan failed / has none adds nothing', A.slotsFor(A.athletesIn(R, 'Reserve'), planOf).length === 0);
check('listFor: a slot lists its athletes plus anyone already marked; no slot lists the whole programme', j(A.listFor(A.athletesIn(R, 'SOTC'), slots[1], A.makeWork(null)).map((x) => x.id)) === '["a"]' && j(A.listFor(A.athletesIn(R, 'SOTC'), slots[1], A.makeWork({ marks: { b: { s: 'P' } }, type: 'fencing' })).map((x) => x.id)) === '["b","a"]' && A.listFor(A.athletesIn(R, 'SOTC'), null).length === 2);

const w = A.makeWork({ type: 'sc', title: 'T', marks: { x: { s: 'L', note: 'late' }, y: { s: 'E' } }, lessons: { x: true }, teams: ['Senior'] });
check('legacy L / E marks load as they are', w.marks.x.s === 'L' && w.marks.y.s === 'E' && w.marks.x.note === 'late' && w.lessons.x === true);
check('the lesson is only enabled with P (a legacy L is not enabled but its tick is kept)', !A.lessonEnabled(w, 'x') && !A.toggleLesson(w, 'x') && w.lessons.x === true);
A.setMark(w, 'x', 'P'); check('L -> P: lesson now enabled but the old tick is cleared only when leaving P / L', A.lessonEnabled(w, 'x') && w.lessons.x === true);
A.setMark(w, 'x', 'I'); check('P -> I clears the lesson', !w.lessons.x && !A.lessonEnabled(w, 'x'));
A.setMark(w, 'x', 'I'); check('same code again unmarks', !w.marks.x);
const w2 = A.makeWork(null, { title: 'N' }); const list = [{ id: 'p' }, { id: 'q' }]; w2.marks.p = { s: 'A', note: '' };
check('allPresent: marks only the unmarked', A.allPresent(w2, list) === 1 && w2.marks.p.s === 'A' && w2.marks.q.s === 'P' && A.unmarkedCount(w2, list) === 0);
check('counts', j(A.counts(w2, list)) === '{"P":1,"I":0,"A":1,"other":0,"none":0,"lessons":0}', A.counts(w2, list));

const nw = A.makeWork(null, { title: ' Fencing ', type: 'fencing' }); nw.marks.b = { s: 'P', note: '' }; nw.lessons.b = true;
const b = A.buildSave({ work: nw, user: { orgId: 'o', uid: 'u' }, date: '2026-12-16', programme: 'SOTC', programmeAthletes: A.athletesIn(R, 'SOTC') }, FV);
check('buildSave (new): the existing fields (no programme), takenBy / sourceRef on create, teams = the athletes categories', j(Object.keys(b.data).sort()) === j(['date', 'lessons', 'location', 'marks', 'orgId', 'sourceRef', 'takenBy', 'teams', 'time', 'title', 'type', 'updatedAt', 'updatedBy'].sort()) && !('programme' in b.data) && j(b.data.teams) === '["Senior","U20"]' && b.data.title === 'Fencing' && b.data.takenBy === 'u', b.data);
const old = A.makeWork({ type: 'fencing', title: 'X', teams: ['U17'], marks: { b: { s: 'P' }, c: { s: 'P' } }, lessons: { b: true, c: true } });
old.lessons = {}; delete old.marks.b;
const b2 = A.buildSave({ work: old, user: { orgId: 'o', uid: 'u' }, date: 'd', programme: 'SOTC', programmeAthletes: A.athletesIn(R, 'SOTC') }, FV);
check('buildSave (existing): removed mark / lesson are delete markers, earlier teams kept (U17 stays, then Senior, U20), no takenBy', b2.data.marks.b.__del === 1 && b2.data.lessons.b.__del === 1 && !('c' in b2.data.marks) && !('c' in b2.data.lessons) && j(b2.data.teams) === '["Senior","U20","U17"]' && !('takenBy' in b2.data));
console.log('hub-attendance: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
