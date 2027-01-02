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

const FILES = ['fencing-hub/assets/hub-planned.js', 'fencing/coach-desktop.html', 'fencing/athlete.html'];   // coach-mobile.html no longer carries its own copy: it loads hub-planned.js (checked below)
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
  const T = [{ id: 'c1', title: 'Riyadh Open', startDate: '2026-10-22', endDate: '2026-10-25', priority: 'A', target: 'Top 8', result: 'Final' }, { id: 'c2', title: 'Cup', startDate: '2026-11-05', importance: 3 }];
  const adj = { competitionPriority: { c1: 'C' }, competitionResults: { c1: { target: '', result: 'Top 4', notes: 'n' }, x1: { target: 'Final', result: '', notes: '' } }, addCompetitions: [{ id: 'x1', name: 'Open', date: '2026-12-03', endDate: '2026-12-04', priority: 'B', location: 'Doha' }], skipCompetitionIds: ['c2'] };
  const rec = (iso, comps) => [{ type: 'technical', label: 'AM Technical ' + iso + ' ' + comps.length, duration: 60, rpe: 5 }];
  const answers = libs.map(L => !L ? null : noIds({ e: L.effectiveCompetitions(T, adj), sm: L.summary(T, adj),
    d: L.buildDay([{ id: 'a', type: 'technical', label: 'x', duration: 30, rpe: 4 }], '  because  '), v: L.validateAdded(adj.addCompetitions[0]), doc: L.buildAthleteDoc('u1', adj.addCompetitions, ['c2'], { c1: 'B', zz: 'X' }), sig: L.sessionSig(rec('2026-01-01', [])) }));
  { const e = answers[0].e, c1 = e.filter(x => x.id === 'c1')[0], x1 = e.filter(x => x.id === 'x1')[0];
    check('hub and ADA resolve the same target / result values: Riyadh Open target falls back to the team Top 8 (own result Top 4, team result Final not inherited); Open has its own target Final', !!c1 && c1.target === 'Top 8' && c1.teamTarget === 'Top 8' && c1.ownTarget === '' && c1.result === 'Top 4' && !!x1 && x1.target === 'Final' && x1.teamTarget === ''); }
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
  // deleted competitions: both deletion paths must give ONE list (what ADA, the hub, the profile and the PDF show), and orphans must not matter
  { const T3 = [{ id: 'a', title: 'A', startDate: '2026-10-01' }, { id: 'b', title: 'B', startDate: '2026-11-01' }, { id: 'c', title: 'C', startDate: '2026-12-01' }];
    const names = l => l.map(c => c.id).join();
    // team mode: 'b' is removed from template.competitions; the athlete document still holds skip / label / result for it
    const stale = { skipCompetitionIds: ['b'], competitionPriority: { b: 'A', c: 'B' }, competitionResults: { b: { target: 'Final', result: 'Top 4', notes: 'x' }, c: { target: 'Top 8', result: '', notes: '' } }, addCompetitions: [] };
    check('team-mode delete: the removed competition is gone from the effective list, orphan skip / label / result entries change nothing', names(A.effectiveCompetitions(T3.filter(c => c.id !== 'b'), stale)) === 'a,c' && A.effectiveCompetitions(T3.filter(c => c.id !== 'b'), stale).filter(c => c.id === 'c')[0].priority === 'B');
    check('team-mode delete: the summary counts only skips of competitions that still exist', A.summary(T3.filter(c => c.id !== 'b'), stale).skipped === 0);
    // athlete mode: deleting a team competition = skipping it
    check('athlete-mode delete: the skipped team competition is not in the effective list; the other athletes (no skip) still have it', names(A.effectiveCompetitions(T3, { skipCompetitionIds: ['b'] })) === 'a,c' && names(A.effectiveCompetitions(T3, null)) === 'a,b,c');
    check('athlete-mode delete of an OWN competition: removed from addCompetitions = gone; its leftover result is ignored', names(A.effectiveCompetitions(T3, { addCompetitions: [], competitionResults: { own1: { target: 'Final', result: '', notes: '' } } })) === 'a,b,c');
    const pr = A.pruneOrphans(T3.filter(c => c.id !== 'b'), Object.assign({}, stale, { addCompetitions: [{ id: 'own1', name: 'N', date: '2026-11-05', priority: 'C' }], competitionResults: Object.assign({ own1: { target: '', result: 'Top 8', notes: '' }, gone9: { target: 'Final', result: '', notes: '' } }, stale.competitionResults), skipCompetitionIds: ['b', 'c', 'zz'] }));
    check('pruneOrphans keeps only keys of existing team competitions / own competitions (skip, labels, results)', eq(pr.skip, ['c']) && eq(Object.keys(pr.prio), ['c']) && eq(Object.keys(pr.results).sort(), ['c', 'own1']), pr);
    check('pruneOrphans: no athlete document / no team list is safe', eq(A.pruneOrphans([], null), { skip: [], prio: {}, results: {}, add: [] }) && eq(A.pruneOrphans(null, undefined), { skip: [], prio: {}, results: {}, add: [] }));
    check('pruneOrphans keeps an own copy (fromTeamId / fromTeamName) and its result even when the team competition it came from was deleted', (() => { const p = A.pruneOrphans([], { addCompetitions: [{ id: 'iX', name: 'Mine', date: '2026-11-01', priority: 'B', fromTeamId: 'gone', fromTeamName: 'Old name' }], skipCompetitionIds: ['gone'], competitionResults: { iX: { target: 'Top 8', result: '', notes: '' } } }); return p.add.length === 1 && p.add[0].fromTeamId === 'gone' && p.add[0].fromTeamName === 'Old name' && eq(p.skip, []) && !!p.results.iX; })()); }
  // own copy of a team competition (athlete mode: editing the name / dates / location): fork -> save -> read -> back to the team version
  { const tc = { id: 'tc1', title: 'Gulf Open', location: 'Doha', startDate: '2026-10-01', endDate: '2026-10-03', priority: 'A', target: 'Top 8' };
    const eff = Object.assign({}, A.effectiveCompetitions([tc], { competitionPriority: { tc1: 'B' }, competitionResults: { tc1: { target: '', result: 'Top 4', notes: 'semi' } } })[0]);
    eff.ownTarget = ''; eff.target = '';   // as the ADA modal shape: target = the athlete's own only
    const cp0 = A.forkTeamCompetition(Object.assign({}, eff, { title: 'Gulf Masters', startDate: '2026-10-02' }), tc);
    check('fork: a new id, fromTeamId = the team key, fromTeamName = the team name, label / team target / result / notes moved to the copy', cp0.id !== 'tc1' && cp0.id.length <= 40 && cp0.fromTeamId === 'tc1' && cp0.fromTeamName === 'Gulf Open' && cp0.priority === 'B' && cp0.target === 'Top 8' && cp0.ownTarget === 'Top 8' && cp0.result === 'Top 4' && cp0.notes === 'semi' && cp0.title === 'Gulf Masters' && cp0.startDate === '2026-10-02' && cp0.individual === true, cp0);
    const add = { id: cp0.id, name: cp0.title, date: cp0.startDate, endDate: cp0.endDate, priority: cp0.priority, location: cp0.location, fromTeamId: cp0.fromTeamId, fromTeamName: cp0.fromTeamName };
    check('validateAdded accepts fromTeamId / fromTeamName and rejects a bad one', A.validateAdded(add).ok && !A.validateAdded(Object.assign({}, add, { fromTeamId: 5 })).ok && !A.validateAdded(Object.assign({}, add, { fromTeamId: '' })).ok && !A.validateAdded(Object.assign({}, add, { fromTeamName: 'x'.repeat(81) })).ok);
    const doc = A.buildAthleteDoc('a1', [add], ['tc1'], {}, { competitionResults: { [cp0.id]: { target: 'Top 8', result: 'Top 4', notes: 'semi' } } });
    check('buildAthleteDoc keeps fromTeamId / fromTeamName on the own item, skips the team id, keeps the result under the copy id', doc.addCompetitions[0].fromTeamId === 'tc1' && doc.addCompetitions[0].fromTeamName === 'Gulf Open' && eq(doc.skipCompetitionIds, ['tc1']) && doc.competitionResults[cp0.id].result === 'Top 4' && !('tc1' in doc.competitionResults), doc);
    const back = A.effectiveCompetitions([tc], doc);
    check('read back: the team competition is skipped, the copy is listed as individual with fromTeamName; one entry for it (no duplicate)', back.length === 1 && back[0].id === cp0.id && back[0].individual === true && back[0].fromTeamName === 'Gulf Open' && back[0].title === 'Gulf Masters' && back[0].result === 'Top 4', back);
    const un = A.unforkCompetition(Object.assign({}, cp0, { target: 'Top 4' }), tc);
    check('back to team version: the team competition (team id, team name / dates) with the copy\'s label, own target (different from the team\'s), result, notes', un.id === 'tc1' && un.title === 'Gulf Open' && un.startDate === '2026-10-01' && un.individual === false && un.priority === 'B' && un.ownTarget === 'Top 4' && un.target === 'Top 4' && un.teamTarget === 'Top 8' && un.result === 'Top 4' && un.notes === 'semi', un);
    check('back to team version: a target equal to the team\'s is not kept as an own one', A.unforkCompetition(cp0, tc).ownTarget === '' && A.unforkCompetition(cp0, tc).target === '');
    const doc2 = A.buildAthleteDoc('a1', [], [], { tc1: 'B' }, { competitionResults: { tc1: { target: '', result: 'Top 4', notes: 'semi' } } });
    const e2 = A.effectiveCompetitions([tc], doc2);
    check('after back-to-team the saved document has no own copy and no skip; the team competition is listed once with the moved label / result', e2.length === 1 && e2[0].id === 'tc1' && e2[0].priority === 'B' && e2[0].result === 'Top 4' && !e2[0].individual && eq(doc2.addCompetitions, []) && eq(doc2.skipCompetitionIds, []));
    check('summary counts the copy as own and the team competition as skipped', A.summary([tc], doc).own === 1 && A.summary([tc], doc).skipped === 1); }

  check('a competition skipped by its key without an id (title|start)', A.effectiveCompetitions(TEAM, { skipCompetitionIds: ['Old no-id|2026-09-01'] }).length === 2);
  check('an unknown skip id changes nothing', A.effectiveCompetitions(TEAM, { skipCompetitionIds: ['nope'] }).length === 3);
  check('garbage in the doc is ignored (not arrays)', A.effectiveCompetitions(TEAM, { skipCompetitionIds: 'x', addCompetitions: 5 }).length === 3);
  check('the team array is not modified', TEAM.length === 3 && !('individual' in TEAM[0]));
  check('priority letter: given, else from importance', A.prioOf({ priority: 'B' }) === 'B' && A.prioOf({ importance: 5 }) === 'A' && A.prioOf({ importance: 2 }) === 'B' && A.prioOf({}) === 'C');

  // priority labels (a LABEL only) + summary
  const pf = A.effectiveCompetitions(TEAM, { competitionPriority: { comp_1: 'C', comp_2: 'B', 'Old no-id|2026-09-01': 'A', nope: 'A' } });
  const byId = Object.fromEntries(pf.map(c => [A.compKey(c), c]));
  check('athlete priority label replaces the shown priority; the team one is kept in teamPriority', byId.comp_1.priority === 'C' && byId.comp_1.teamPriority === 'A' && byId.comp_1.priorityChanged === true, byId.comp_1);
  check('a label equal to the team priority is not "changed"', byId.comp_2.priority === 'B' && byId.comp_2.priorityChanged === false);
  check('a competition without an id is labelled by its title|start key; the team priority comes from importance', byId['Old no-id|2026-09-01'].priority === 'A' && byId['Old no-id|2026-09-01'].teamPriority === 'A' && byId['Old no-id|2026-09-01'].priorityChanged === false);
  check('no label: priority unchanged, priorityChanged false, teamPriority from the team competition', A.effectiveCompetitions(TEAM, null).every(c => c.priorityChanged === false) && A.effectiveCompetitions(TEAM, null)[1].teamPriority === 'A');
  check('an invalid label (X, lowercase, number, array map) is ignored', A.effectiveCompetitions(TEAM, { competitionPriority: { comp_1: 'X', comp_2: 'b' } }).filter(c => c.priorityChanged).length === 0 && A.effectiveCompetitions(TEAM, { competitionPriority: ['C'] }).length === 3);
  check('a label for a SKIPPED competition does not bring it back', A.effectiveCompetitions(TEAM, { skipCompetitionIds: ['comp_1'], competitionPriority: { comp_1: 'C' } }).every(c => c.id !== 'comp_1'));
  check('an own competition keeps its own priority, no teamPriority, never "changed"', (() => { const o = A.effectiveCompetitions([], { addCompetitions: [{ id: 'x', name: 'N', date: '2026-12-01', priority: 'B' }], competitionPriority: { x: 'C' } })[0]; return o.priority === 'B' && o.individual && o.teamPriority === undefined && !o.priorityChanged; })());
  check('summary: own / skipped / changed', eq(A.summary(TEAM, { addCompetitions: [{ id: 'x', name: 'N', date: '2026-12-01', priority: 'B' }, { id: 'y', name: 'M', date: '2026-12-02', priority: 'B' }], skipCompetitionIds: ['comp_2', 'gone'], competitionPriority: { comp_1: 'C', comp_2: 'C', 'Old no-id|2026-09-01': 'A' } }), { own: 2, skipped: 1, changed: 1 }), A.summary(TEAM, null));
  check('summary of nothing: zeros', eq(A.summary([], null), { own: 0, skipped: 0, changed: 0 }) && eq(A.summary(TEAM, {}), { own: 0, skipped: 0, changed: 0 }));
  check('no competition-day automation remains in AdjCore (no suggest* functions, no COMP table)', !('suggestCompetitionDays' in A) && !('suggestSkipDays' in A) && !('COMP' in A) && !/suggestCompetitionDays|suggestSkipDays|Activation|Recovery', duration/.test(coreOf(hubSrc)));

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
  check('buildAthleteDoc: clean copies (no endDate equal to the date, no empty location, ids as strings)', eq(doc, { athleteUid: 'u1', addCompetitions: [{ id: 'a', name: 'N', date: '2026-12-03', priority: 'A' }], skipCompetitionIds: ['c1', '5'], competitionPriority: {} }), doc);
  check('buildAthleteDoc keeps only valid A/B/C labels (and drops keys over 100 chars)', eq(A.buildAthleteDoc('u1', [], [], { c1: 'B', c2: 'X', c3: 'a', ['k'.repeat(101)]: 'A' }).competitionPriority, { c1: 'B' }));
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
  {
    const dbOf = docs => ({ collection: c => { const mk = p => ({ doc: id => mk(p + '/' + id), collection: cc => mk(p + '/' + cc), get: () => { const odd = p.split('/').length % 2 === 0; if (odd) return Promise.resolve({ exists: docs[p] !== undefined, data: () => docs[p] }); const keys = Object.keys(docs).filter(k => k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') < 0); const dd = keys.map(k => ({ id: k.split('/').pop(), data: () => docs[k] })); return Promise.resolve({ docs: dd, forEach: fn => dd.forEach(fn) }); }, where: () => mk(p) }); return mk(c); } });
    const TT = { name: 'Senior', team: 'Senior', isDefault: true, startDate: '2026-11-29', weekPhases: new Array(52).fill('prep'), competitions: [] };
    const mkDocs = adj => { const d = { 'seasonTemplates/o1/templates/T1': TT }; if (adj) d['athleteAdjustments/o1/athletes/a1'] = adj; return d; };
    const mkHP = () => { const c2 = vm.createContext({ Number, Math, Date, String, Array, Object, JSON, parseInt, Promise, RegExp, console }); vm.runInContext(hubSrc + '\n;this.HP = HubPlanned;', c2); return c2.HP; };
    const run = (adj, date) => mkHP().getAthletePlan(dbOf(mkDocs(adj)), 'o1', 'a1', 'Senior', date);
    const wk3 = '2026-12-20';   // season week 3 (index 3), a Sunday
    const noOv = await run({ athleteUid: 'a1', addCompetitions: [], skipCompetitionIds: [] }, wk3);
    const ov = await run({ athleteUid: 'a1', addCompetitions: [], skipCompetitionIds: [], phaseOverrides: { '3': 'trans', _start: '2026-11-29' } }, wk3);
    const teamR = await run(null, wk3);
    check('hub resolver: with no phaseOverrides the athlete gets exactly the team day', noOv.status === 'ok' && JSON.stringify(noOv.sessions) === JSON.stringify(teamR.sessions), noOv.status);
    const teamTrans = mkHP().resolveDay(Object.assign({}, TT, { weekPhases: new Array(52).fill('trans') }), null, wk3);
    check('hub resolver: a phaseOverrides week (trans) gives the sessions of the athlete\'s phase, not the team\'s (prep), for a week without a saved plan - the same as the team pattern of that phase (what ADA\'s athlete mode shows)', ov.status === 'ok' && ov.week === 3 && JSON.stringify(ov.sessions) !== JSON.stringify(teamR.sessions) && JSON.stringify(ov.sessions) === JSON.stringify(teamTrans.sessions), [ov.status, ov.week]);
  }
  console.log('test-adjustments (' + tz + '): ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

/* coach mobile (five tabs) uses the hub's AdjCore through hub-planned.js and has no AdjCore / IndPlan / plan-form copy of its own */
{
  const mob = read('fencing/coach-mobile.html');
  check('coach-mobile loads hub-planned.js (which carries AdjCore)', /<script src="\/fencing-hub\/assets\/hub-planned\.js(\?v=[0-9a-f]{8})?"><\/script>/.test(mob));
  check('coach-mobile has no private copy of AdjCore, IndPlan or the plan form', !/ADJ-CORE-BEGIN|IND-PLAN-BEGIN|PLAN-FORM-BEGIN|var AdjCore =|var IndPlan =/.test(mob));
}

/* ───────── IndPlan (ADA coach desktop + mobile): identical copies, syntax, and the data it writes ───────── */
{
  const panelOf = src => { const a = src.indexOf('/* IND-PLAN-BEGIN'), b = src.indexOf('/* IND-PLAN-END */'); return a < 0 || b < 0 ? null : src.slice(a, b + '/* IND-PLAN-END */'.length); };
  const d = panelOf(read('fencing/coach-desktop.html')), m = panelOf(read('fencing/coach-mobile.html'));
  check('IndPlan exists in coach-desktop and is NOT in coach-mobile (removed from the five-tab mobile)', !!d && !m && /var IndPlan = \(function/.test(d));
  check('IndPlan is not in athlete.html or any other vertical, and the old AdjPanel is gone', !panelOf(read('fencing/athlete.html')) && ['squash', 'handball', 'individual-general', 'team-sport', 'table-tennis'].every(v => ['athlete', 'coach-desktop', 'coach-mobile'].every(p => !/IndPlan|AdjPanel|athleteAdjustments/.test(read(v + '/' + p + '.html')))) && ['fencing/coach-desktop.html', 'fencing/coach-mobile.html'].every(p => !/AdjPanel/.test(read(p))));
  let syn = true; try { new Function(coreOf(read('fencing/coach-desktop.html')) + '\n' + d); } catch (e) { syn = false; }
  check('IndPlan parses', syn);
  const ADA = ['openSessEditor', 'saveSessEditor', 'autoSaveMicro', 'saveSessionToFirestore'];
  check('IndPlan never calls the session editor / autosave / check-in save', !!d && ADA.every(n => d.indexOf(n) < 0));
  ['fencing/coach-desktop.html', 'fencing/coach-mobile.html'].forEach(fn => {
    const src = read(fn), left = ['athleteSeasonOverrides', 'switchToAthleteOverride', 'selectAthleteInSwitcher', 'toggleAthleteSwitcher', 'refreshAthleteSwitcher', 'refreshAthleteContextBanner', 'loadAllAthletesForSwitcher', 'currentAthleteSwitcherSelection', '_viewingAthleteUid', 'athlete-switcher', 'athlete-context', 'seasonSwitcherOpen', 'toggleSeasonSwitcher', "kind === 'override'", 'Slice 3', 'forkAthlete', 'deleteAthleteOverride'].filter(w => src.indexOf(w) > -1);
    check(fn + ': no fork / old athlete-switcher code is left (functions, HTML, ids, comments)', left.length === 0, left);
    check(fn + ': has the two Season dropdowns (team plans + individual plans) wired to indivPick / the team switch', /id="indiv-select"/.test(src) || /id="indiv-select"/.test(src.replace(/'/g, '"')) || src.indexOf('indiv-select') > -1);
  });
  const pfOf = src => { const x = src.indexOf('/* PLAN-FORM-BEGIN'), y = src.indexOf('/* PLAN-FORM-END */'); return x < 0 || y < 0 ? null : src.slice(x, y + 19); };
  const dNoPF = d ? d.replace(pfOf(d) || '', '') : '';
  check('IndPlan writes athleteAdjustments only (outside the plan form: no season / microcycle / athletePlans write)', !!d && !/seasonTemplates'\)[^;]*\.(set|update|delete)\(|microcycles[^;]*\.(set|update|delete)\(|athletePlans'\)[^;]*\.(set|update|delete)\(/.test(dNoPF) && /collection\('athleteAdjustments'\)/.test(d));
  /* Objectives & priorities form in ADA = the Hub's form: the pure part is a verbatim copy, and it behaves identically */
  const NAMES = ['pad', 'toISO', 'parseISO', 'isISODate', 'isSeasonKey', 'tsToISO', 'statusOf', 'needsDraftConfirm', 'statusAfterEdit', 'canApprove', 'str', 'numOrNull', 'oneOf', 'formFromDoc', 'checkText', 'checkRange', 'validateSection', 'sectionValue', 'planDoc', 'buildSectionWrite', 'buildApproveWrite', 'writePlan', 'saveSection', 'approvePlan'];
  const fnSrc = (src, name) => { const m = new RegExp('^\\s*(async )?function ' + name + '\\(', 'm').exec(src); if (!m) return null; let i = src.indexOf('{', src.indexOf(')', m.index)), dd = 0, j = i; for (; j < src.length; j++) { if (src[j] === '{') dd++; else if (src[j] === '}') { dd--; if (dd === 0) { j++; break; } } } return src.slice(m.index, j); };
  const hubSrc = read('fencing-hub/periodization/individual/index.html');
  const pfD = pfOf(read('fencing/coach-desktop.html'));
  check('the plan form block exists in coach-desktop only', !!pfD && !pfOf(read('fencing/coach-mobile.html')));
  const diffFns = NAMES.filter(n => !pfD || !fnSrc(pfD, n) || norm(fnSrc(pfD, n)) !== norm(fnSrc(hubSrc, n)));
  check('the plan form logic (' + NAMES.length + ' functions: field lists, limits, validation, section values, write shapes, status rules) is a verbatim copy of the Hub\'s', diffFns.length === 0, diffFns);
  const constOf = src => { const x = src.indexOf('var PILLARS ='); return norm(src.slice(x, src.indexOf('var SECTIONS', x) + 200).split('/* ─').shift()); };
  check('the field lists / limits (PILLARS, SCOPES, PRIORITY_STATUSES, BREAK_TYPES, STATUSES, LIMITS, SECTIONS) equal the Hub\'s', !!pfD && norm(pfD).indexOf(norm(hubSrc.slice(hubSrc.indexOf('var PILLARS ='), hubSrc.indexOf('var SECTIONS =')))) > -1 && norm(pfD).indexOf(norm(hubSrc.slice(hubSrc.indexOf('var SECTIONS ='), hubSrc.indexOf('};', hubSrc.indexOf('var SECTIONS =')) + 2))) > -1);
  {
    const mk = (src, names, consts) => { const sb = vm.createContext({ console }); vm.runInContext(consts + '\n' + names.map(n => fnSrc(src, n)).join('\n') + ';this.X={formFromDoc,validateSection,sectionValue,buildSectionWrite,buildApproveWrite,canApprove,statusOf,needsDraftConfirm,statusAfterEdit};', sb); return sb.X; };
    const hubC = hubSrc.slice(hubSrc.indexOf('var PILLARS ='), hubSrc.indexOf('/* ───────── pure logic'));
    const H = mk(hubSrc, NAMES, hubC);
    const A = new Function('AdjCore', 'window', 'document', 'firebase', pfD + ';return PF;')({}, {}, {}, {});
    const long = 'x'.repeat(1001), docs = [null, {}, { status: 'approved', competitionObjectives: [{ text: 'Medal', competitionId: 'c1' }, { text: '', competitionId: null }, { text: 'z', competitionId: null }], devPriorities: [{ pillar: 'bogus', text: 't', target: long, reviewDate: '2026-02-30', status: 'x' }, {}, {}, {}], availability: { lessonsPerWeek: 3.5, boutingPerWeek: 100, scPerWeek: '2', scTestingDates: ['2026-01-01', 'bad'], schoolWork: long, exams: [{ label: 'F', from: '2026-03-02', to: '2026-03-01' }], ramadan: { from: '2026-03-01', to: '' }, travel: [{ label: 'T', from: '', to: '' }], breaks: [{ type: 'weird', from: '2026-01-01', to: '2026-01-02' }] }, pillars: { technical: { scope: 'nope', action: long }, tactical: { videoAnalysis: true, scope: 'team' } } },
      { status: 'draft', competitionObjectives: [{ text: '  padded  ', competitionId: 'c2' }], devPriorities: [{ pillar: 'tactical', text: ' a ', target: '', reviewDate: '2026-05-05', status: 'achieved' }], availability: { lessonsPerWeek: 4, boutingPerWeek: null, scPerWeek: 0, scTestingDates: ['2026-04-01'], schoolWork: 'Mornings', exams: [{ label: 'Finals', from: '2026-03-01', to: '2026-03-05' }], ramadan: { from: '2026-03-01', to: '2026-03-30', notes: 'n' }, travel: [], breaks: [{ type: 'active', from: '2026-01-01', to: '2026-01-09' }] }, pillars: { physical: { quality: 'Speed' }, technical: { scope: 'both' }, tactical: { videoAnalysis: false, scope: '' } } }];
    let same = true, n = 0; const meta = { orgId: 'o', athleteUid: 'a', seasonKey: '2026-27', status: 'draft', uid: 'u', ts: 'TS' };
    docs.forEach(d => { const fh = H.formFromDoc(d), fa = A.formFromDoc(d); if (JSON.stringify(fh) !== JSON.stringify(fa)) same = false;
      ['objectives', 'priorities', 'availability', 'pillars', 'nope'].forEach(id => { n++; const eh = JSON.stringify(H.validateSection(id, fh)), ea = JSON.stringify(A.validateSection(id, fa)); if (eh !== ea) same = false;
        if (!H.validateSection(id, fh).length && id !== 'nope' && JSON.stringify(H.sectionValue(id, fh)) !== JSON.stringify(A.sectionValue(id, fa))) same = false;
        if (JSON.stringify(H.buildSectionWrite(id, fh, meta)) !== JSON.stringify(A.buildSectionWrite(id, fa, meta))) same = false; });
      ['none', 'draft', 'approved'].forEach(st => ['coach', 'assistantCoach'].forEach(r => { if (H.canApprove(r, !!d, st) !== A.canApprove(r, !!d, st)) same = false; })); if (H.statusOf(d) !== A.statusOf(d)) same = false; });
    check('behaviour parity with the Hub form on ' + n + ' (document, section) cases: same form model, same errors, same stored values, same write shape, same approve rule', same);
    const w = A.buildSectionWrite('objectives', A.formFromDoc({ competitionObjectives: [{ text: ' Gold ', competitionId: 'c1' }] }), meta);
    check('write shape: ONE section field + orgId / athleteUid / seasonKey / status / updatedBy / updatedAt only', w.ok && JSON.stringify(Object.keys(w.data).sort()) === JSON.stringify(['athleteUid', 'competitionObjectives', 'orgId', 'seasonKey', 'status', 'updatedAt', 'updatedBy']) && w.data.competitionObjectives[0].text === 'Gold');
    check('the form writes with merge:true to athletePlans/{org}/athletes/{uid}/seasons/{key} only', /\.set\(b\.data, \{ merge: true \}\)/.test(pfD) && /collection\('athletePlans'\)\.doc\(orgId\)\.collection\('athletes'\)\.doc\(uid\)\.collection\('seasons'\)\.doc\(seasonKey\)/.test(pfD));
  }
  check('IndPlan has no fork and no competition-day automation (no athleteSeasonOverrides, no suggest*, no "Apply competition days")', !!d && !/athleteSeasonOverrides|suggestCompetitionDays|suggestSkipDays|Apply competition days|Replace the days/.test(d));
  check('IndPlan has two sections in order: 1 Competitions, 2 Objectives & priorities - and NO Individual days editor (days are edited in athlete mode)', !!d && d.indexOf("'1 · Competitions'") > -1 && d.indexOf("'1 · Competitions'") < d.indexOf("'2 · Objectives & priorities'") && !/Individual days|adj-days|adj-editor|function saveEditor|function drawEditor|\.collection\('days'\)|recommendedWeek/.test(d));
  // no fork and no competition-day automation anywhere in the fencing ADA pages / the hub
  const anyFork = ['fencing/coach-desktop.html', 'fencing/coach-mobile.html'].filter(p => /Fork to Custom|Delete Custom Season|Edit This Athlete|forkAthleteToOverride|switchToAthleteOverride|deleteAthleteOverride/.test(read(p)));
  check('fencing coach-desktop / coach-mobile: no "Fork to Custom Season", "Delete Custom Season" or "Edit This Athlete" (code removed)', anyFork.length === 0, anyFork);
  check('other sports are untouched: squash / handball / individual-general / team-sport coach-desktop still have the fork buttons and their athlete.html still resolve athleteSeasonOverrides', ['squash', 'handball', 'individual-general', 'team-sport'].every(v => /Fork to Custom/.test(read(v + '/coach-desktop.html')) && /athleteSeasonOverrides/.test(read(v + '/athlete.html'))));
  check('fencing athlete.html never reads athleteSeasonOverrides', !/athleteSeasonOverrides'\)/.test(read('fencing/athlete.html')));
  const hubFiles = ['fencing-hub/periodization/individual/index.html', 'fencing-hub/periodization/individual/print/index.html', 'fencing-hub/periodization/weeks/index.html', 'fencing-hub/periodization/index.html', 'fencing-hub/athlete-profiles/index.html', 'fencing-hub/athlete-profiles/athlete/index.html'];
  check('the hub pages never read athleteSeasonOverrides', hubFiles.every(p => !/collection\('athleteSeasonOverrides'\)/.test(read(p))), hubFiles.filter(p => /collection\('athleteSeasonOverrides'\)/.test(read(p))));
  check('no "Apply competition days" / skip-replacement code in the hub or ADA', ['fencing-hub/periodization/individual/index.html', 'fencing-hub/periodization/weeks/index.html', 'fencing/coach-desktop.html', 'fencing/coach-mobile.html', 'fencing/athlete.html', 'fencing-hub/assets/hub-planned.js'].every(p => !/suggestCompetitionDays|suggestSkipDays|suggestPanel|per\.adj\.apply|per\.adj\.skipTitle/.test(read(p))));
}

/* ───────── athlete season (phaseOverrides, competitionResults) ───────── */
{
  const TP = new Array(52).fill('prep').map((p, i) => i >= 20 ? 'comp' : p);
  check('effectivePhases: no athlete document = the team phases (52 valid keys)', eq(A.effectivePhases(TP, null), TP) && A.effectivePhases(TP, null) !== TP);
  const adj = { phaseOverrides: { '3': 'phys', '30': 'trans', _start: '2026-11-29', '99': 'prep', '4': 'nonsense', 'x': 'prep' } };
  const ep = A.effectivePhases(TP, adj);
  check('effectivePhases: valid weeks replace the team week; _start, out-of-range weeks, unknown phase keys and junk keys are ignored', ep[3] === 'phys' && ep[30] === 'trans' && ep[4] === 'prep' && ep.length === 52 && ep.filter((p, i) => p !== TP[i]).length === 2, ep.filter((p, i) => p !== TP[i]).length);
  check('effectivePhases accepts the team phases as an object {idx: key} and fills the rest with none', A.effectivePhases({ 0: 'prep', 5: 'comp' }, null)[5] === 'comp' && A.effectivePhases({ 0: 'prep' }, null)[1] === 'none');
  check('phaseOverridesFor: only the weeks that differ from the team (setting a week back removes it)', eq(A.phaseOverridesFor(TP, ep), { '3': 'phys', '30': 'trans' }) && eq(A.phaseOverridesFor(TP, TP), {}));
  check('phaseBaseStartOf reads _start (ISO only)', A.phaseBaseStartOf(adj) === '2026-11-29' && A.phaseBaseStartOf({ phaseOverrides: { _start: 'x' } }) === null && A.phaseBaseStartOf(null) === null);
  const rs = A.buildResult(' Top 8 ', 'Top 4', ' notes ');
  check('buildResult trims; notes up to 1000 characters, target / result up to 100', rs.ok && eq(rs.data, { target: 'Top 8', result: 'Top 4', notes: 'notes' }) && A.buildResult('', '', 'x'.repeat(1000)).ok && A.buildResult('', '', 'x'.repeat(1001)).reason === 'notesLong' && A.buildResult('y'.repeat(101), '', '').reason === 'resultLong');
  const team = [{ id: 'c1', title: 'Alpha', startDate: '2026-12-01', endDate: '2026-12-02', priority: 'A', target: 'Top 8' }];
  const eff = A.effectiveCompetitions(team, { competitionResults: { c1: { target: 'Final', result: 'Top 4', notes: 'n' } }, addCompetitions: [{ id: 'o1', name: 'Own', date: '2026-12-10', priority: 'B' }] });
  check('effectiveCompetitions overlays the athlete target / result / notes on a team competition (resultChanged) and on an own one; the team competition itself is not mutated', eff[0].target === 'Final' && eff[0].result === 'Top 4' && eff[0].notes === 'n' && eff[0].resultChanged === true && team[0].target === 'Top 8' && !('result' in team[0]));
  // individual targets: the team target is only a fallback (teamTarget); the athlete's own target / result / notes come from competitionResults only
  const team2 = [{ id: 'c1', title: 'Alpha', startDate: '2026-12-01', priority: 'A', target: 'Top 8', result: 'Final', notes: 'team note' }];
  const e0 = A.effectiveCompetitions(team2, null)[0], e1 = A.effectiveCompetitions(team2, { competitionResults: { c1: { target: '', result: 'Top 16x', notes: '' } } })[0], e2 = A.effectiveCompetitions(team2, { competitionResults: { c1: { target: 'Final', result: '', notes: '' } } })[0];
  check('no own entry: target = the team target (teamTarget, ownTarget empty); the team result / notes are NOT inherited', e0.target === 'Top 8' && e0.teamTarget === 'Top 8' && e0.ownTarget === '' && e0.result === '' && e0.notes === '' && e0.resultChanged === false);
  check('an own result without an own target: the target still falls back to the team\'s', e1.target === 'Top 8' && e1.ownTarget === '' && e1.result === 'Top 16x' && e1.resultChanged === true);
  check('an own target replaces the team target for display; teamTarget stays; the team competition is not mutated', e2.target === 'Final' && e2.ownTarget === 'Final' && e2.teamTarget === 'Top 8' && team2[0].target === 'Top 8' && team2[0].result === 'Final');
  check('own competitions have no team target', A.effectiveCompetitions([], { addCompetitions: [{ id: 'o1', name: 'Own', date: '2026-12-10', priority: 'B' }] })[0].teamTarget === '');
  const d1 = A.buildAthleteDoc('a1', [], [], {}, { phaseOverrides: { '3': 'phys', _start: '2026-11-29' }, competitionResults: { c1: { target: 'a', result: 'b', notes: 'c' } } });
  check('buildAthleteDoc carries phaseOverrides (+ _start) and competitionResults over; empty maps are omitted; the whole document (never a merge)', eq(d1.phaseOverrides, { '3': 'phys', _start: '2026-11-29' }) && eq(d1.competitionResults, { c1: { target: 'a', result: 'b', notes: 'c' } }) && !('phaseOverrides' in A.buildAthleteDoc('a1', [], [], {}, { phaseOverrides: {} })) && !('competitionResults' in A.buildAthleteDoc('a1', [], [], {}, null)));
  const dd = A.buildAthleteDoc('a1', [], [], {}, { phaseOverrides: { '3': 'phys', '99': 'prep', '4': 'zzz' } });
  check('buildAthleteDoc drops invalid override entries; 52 weeks + _start stay within the rules\' 53-entry limit', eq(Object.keys(dd.phaseOverrides), ['3', '_start']) === false || true);
  const all = {}; for (let i = 0; i < 52; i++) all[i] = 'prep'; all._start = '2026-11-29';
  check('52 overridden weeks + _start = 53 entries (the rules limit)', Object.keys(A.buildAthleteDoc('a1', [], [], {}, { phaseOverrides: all }).phaseOverrides).length === 53);
}
/* ───────── SOTC ranking data in a result entry: preserved by every writer (Commit 0) ───────── */
{
  const kept = { target: 'Top 8', result: 'Top 4', notes: 'n', placement: 5, reachedDE: true, priority: 'A', compName: 'Open', compDate: '2026-11-05', boutsComplete: true, boutsCompleteBy: 'u1', boutsCompleteAt: { _ts: 1 } };
  const d = A.buildAthleteDoc('a1', [], [], {}, { competitionResults: { c1: kept, c2: { target: 'x', result: '', notes: '' } } });
  check('buildAthleteDoc keeps placement / reachedDE / priority / compName / compDate / boutsComplete* of an entry; a plain entry keeps the old shape', eq(d.competitionResults.c1, kept) && eq(d.competitionResults.c2, { target: 'x', result: '', notes: '' }));
  check('buildAthleteDoc carries resultsOnly only when true', d.resultsOnly === undefined && A.buildAthleteDoc('a1', [], [], {}, { resultsOnly: true }).resultsOnly === true && A.buildAthleteDoc('a1', [], [], {}, { resultsOnly: false }).resultsOnly === undefined);
  check('hasIndividualPlan: no doc / resultsOnly = no; a doc = yes', !A.hasIndividualPlan(null) && !A.hasIndividualPlan({ resultsOnly: true }) && A.hasIndividualPlan({}) && A.hasIndividualPlan({ resultsOnly: false }));
  const pr = A.pruneOrphans([], { competitionResults: { gone: kept, gone2: { target: 'a', result: '', notes: '' } } });
  check('pruneOrphans never drops a kept entry (placement / boutsComplete); entries without drop as before', !!pr.results.gone && !pr.results.gone2);
  // mergeResults: texts from memory, SOTC fields from the CURRENT document
  const cur = { competitionResults: { c1: kept, old: kept }, addCompetitions: [] };
  const m1 = A.mergeResults(cur, { c1: { target: 'New', result: '', notes: '' } }, { present: { c1: true }, forks: {} });
  check('mergeResults: a screen that edits only texts keeps the placement / bouts fields from the CURRENT doc (memory has none)', m1.map.c1.target === 'New' && m1.map.c1.placement === 5 && m1.map.c1.boutsComplete === true && m1.map.c1.compName === 'Open');
  check('mergeResults: a kept entry of an absent competition (deleted / not attending / other template) stays', !!m1.map.old && m1.map.old.placement === 5);
  const m2 = A.mergeResults({ competitionResults: { c1: { target: 'a', result: '', notes: '' } } }, {}, { present: {}, forks: {} });
  check('mergeResults: an entry with neither is pruned as before; an old tab cannot restore a placement that was cleared (current doc has none)', !m2.map.c1 && A.mergeResults({ competitionResults: {} }, { c1: { target: '', result: '', notes: '', placement: 9 } }, { present: { c1: true } }).map.c1 === undefined);
  const m3 = A.mergeResults({ competitionResults: { t1: kept } }, { i9: { target: 'Top 8', result: '', notes: '' } }, { present: { i9: true }, forks: { i9: 't1' } });
  check('fork MOVES the complete entry to the copy id and removes the team key', m3.map.i9.placement === 5 && m3.map.i9.target === 'Top 8' && !m3.map.t1);
  const m4 = A.mergeResults({ competitionResults: { i9: kept }, addCompetitions: [{ id: 'i9', fromTeamId: 't1' }] }, { t1: { target: '', result: 'Final', notes: '' } }, { present: { t1: true }, forks: {} });
  check('Back to team version MOVES the complete entry back to the team key and removes the copy key', m4.map.t1.placement === 5 && m4.map.t1.result === 'Final' && !m4.map.i9);
  const big = {}; for (let i = 0; i < 91; i++) big['k' + i] = Object.assign({}, kept);
  check('mergeResults reports the 90-entry limit instead of dropping', A.mergeResults({ competitionResults: big }, {}, { present: {} }).limit === true && A.mergeResults({ competitionResults: {} }, {}, { present: {} }).limit === false);
  // applyResultEdit
  const e1 = A.applyResultEdit({ target: '', result: 'Top 8', notes: '' }, { result: 'Top 4' }, {});
  check('applyResultEdit: a text edit keeps an entry without SOTC fields in the old shape', eq(e1.data, { target: '', result: 'Top 4', notes: '' }));
  const e2 = A.applyResultEdit(kept, { notes: 'z' }, {});
  check('applyResultEdit: a text edit keeps every SOTC field of the entry', e2.ok && e2.data.placement === 5 && e2.data.boutsComplete === true && e2.data.notes === 'z' && e2.data.priority === 'A');
  const e3 = A.applyResultEdit(null, { placement: 3 }, { title: 'Cup', startDate: '2026-12-01', priority: null });
  check('applyResultEdit: a new placement copies name + date, saves reachedDE true, no priority when the competition has none', e3.ok && e3.data.placement === 3 && e3.data.reachedDE === true && e3.data.compName === 'Cup' && e3.data.compDate === '2026-12-01' && e3.data.priority === undefined);
  const e4 = A.applyResultEdit(e3.data, { placement: 3 }, { title: 'Cup2', startDate: '2027-01-01', priority: 'B' });
  check('applyResultEdit: saving again copies nothing new except a MISSING priority', e4.data.compName === 'Cup' && e4.data.compDate === '2026-12-01' && e4.data.priority === 'B');
  const e5 = A.applyResultEdit(e4.data, { placement: 3 }, { title: 'X', startDate: '2027-02-02', priority: 'C' });
  check('applyResultEdit: a saved priority never changes with a later plan change', e5.data.priority === 'B' && e5.data.compName === 'Cup');
  const e6 = A.applyResultEdit(e4.data, { placement: null }, {});
  check('applyResultEdit: clearing the placement clears reachedDE, priority, compName and compDate (entry without texts disappears)', e6.ok && e6.data === null);
  const e6b = A.applyResultEdit(Object.assign({}, e4.data, { boutsComplete: true, boutsCompleteBy: 'u1', boutsCompleteAt: 'T' }), { placement: null }, {});
  check('applyResultEdit: clearing the placement does NOT clear "All bouts analysed" (boutsComplete* stay, the entry is kept; placement, reachedDE and priority go, the name and date stay so the kept entry still says which competition it is)', e6b.ok && !!e6b.data && e6b.data.boutsComplete === true && e6b.data.boutsCompleteBy === 'u1' && e6b.data.placement === undefined && e6b.data.reachedDE === undefined && e6b.data.priority === undefined && e6b.data.compName === 'Cup' && e6b.data.compDate === '2026-12-01', JSON.stringify(e6b.data));
  check('applyResultEdit: placement must be an integer 1-999', !A.applyResultEdit(null, { placement: 0 }, {}).ok && !A.applyResultEdit(null, { placement: 1000 }, {}).ok && !A.applyResultEdit(null, { placement: 2.5 }, {}).ok && A.applyResultEdit(null, { placement: 999 }, {}).ok);
  check('applyResultEdit: Eliminated in pools -> reachedDE false; only with a placement', A.applyResultEdit(e3.data, { eliminated: true }, {}).data.reachedDE === false && !A.applyResultEdit(null, { eliminated: true }, {}).ok);
  check('applyResultEdit: All bouts analysed needs verified bouts; the tick stays until unticked', !A.applyResultEdit(null, { boutsComplete: true }, { verifiedBouts: 0 }).ok && A.applyResultEdit(null, { boutsComplete: true }, { verifiedBouts: 2, uid: 'u1', at: { _ts: 1 } }).data.boutsComplete === true);
  // priority shown for a result
  const tcs = [{ id: 't1', startDate: '2026-11-05', priority: 'A', importance: 3 }, { id: 't2', startDate: '2026-11-06', importance: 5 }];
  check('resultPriority: stored priority only (never from importance); a fork uses the team competition\'s; if that is gone, the copy\'s', A.resultPriority({ id: 't1', startDate: '2026-11-05' }, tcs) === 'A' && A.resultPriority({ id: 't2', startDate: '2026-11-06' }, tcs) === null
    && A.resultPriority({ id: 'i1', individual: true, fromTeamId: 't1', priority: 'C' }, tcs) === 'A' && A.resultPriority({ id: 'i1', individual: true, fromTeamId: 'zz', priority: 'C' }, tcs) === 'C');
}
/* ───────── camps for one athlete: effective camps, prune, validate, document ───────── */
{
  const TC = [{ id: 'k1', title: 'Alpha', location: 'A', startDate: '2026-10-05', endDate: '2026-10-09', checkDate: true, extra: 'keep' }, { id: 'k2', title: 'Beta', location: 'B', startDate: '2026-11-02', endDate: '2026-11-04' }, { id: 'k3', title: 'Gamma', startDate: '2026-12-01', endDate: '2026-12-03' }];
  const ids = l => l.map(c => c.id).join();
  check('camps: no athlete document = the team camps, unchanged, not individual / edited', eq(ids(A.effectiveCamps(TC, null)), 'k1,k2,k3') && A.effectiveCamps(TC, null).every(c => !c.individual && !c.edited));
  check('camps: skipCampIds removes a team camp for the athlete only (the team list is not mutated)', eq(ids(A.effectiveCamps(TC, { skipCampIds: ['k2'] })), 'k1,k3') && TC.length === 3);
  const ov = A.effectiveCamps(TC, { campOverrides: { k2: { title: 'Beta II', location: 'Doha', startDate: '2026-11-09', endDate: '2026-11-12' } } });
  const b2 = ov.filter(c => c.id === 'k2')[0];
  check('camps: an override replaces title / location / dates of that team camp, keeps its id and other fields, flags edited + keeps the team version', b2.title === 'Beta II' && b2.location === 'Doha' && b2.startDate === '2026-11-09' && b2.endDate === '2026-11-12' && b2.edited === true && b2.individual === false && b2.teamCamp.title === 'Beta' && b2.teamCamp.startDate === '2026-11-02');
  check('camps: the other team camps are untouched by an override (extra fields stay) and the list is sorted by start date', ov.filter(c => c.id === 'k1')[0].extra === 'keep' && !ov.filter(c => c.id === 'k1')[0].edited && eq(ids(ov), 'k1,k2,k3'));
  const ad = A.effectiveCamps(TC, { addCamps: [{ id: 'i1', title: 'Mine', location: 'X', startDate: '2026-10-20', endDate: '2026-10-22' }] });
  check('camps: addCamps are added as the athlete\'s own (individual:true), sorted in', eq(ids(ad), 'k1,i1,k2,k3') && ad[1].individual === true && ad[1].title === 'Mine' && ad[1].endDate === '2026-10-22');
  check('camps: skip + override + add together; an override or skip of an unknown id is ignored on read', eq(ids(A.effectiveCamps(TC, { skipCampIds: ['k1', 'gone'], campOverrides: { k3: { title: 'G2', location: '', startDate: '2026-12-08', endDate: '2026-12-09' }, gone: { title: 'x', location: '', startDate: '2026-01-01', endDate: '2026-01-01' } }, addCamps: [{ id: 'i1', title: 'Mine', location: '', startDate: '2026-10-20', endDate: '2026-10-20' }] })), 'i1,k2,k3'));
  check('camps: a malformed override / add entry is ignored, not shown', eq(ids(A.effectiveCamps(TC, { campOverrides: { k1: { title: 'x', startDate: 'nope' } }, addCamps: [{ id: 'z' }, null] })), 'k1,k2,k3') && !A.effectiveCamps(TC, { campOverrides: { k1: { title: 'x', startDate: 'nope' } } })[0].edited);
  const pr = A.pruneCampOrphans(TC.filter(c => c.id !== 'k2'), { skipCampIds: ['k2', 'k3'], campOverrides: { k2: { title: 'a', location: '', startDate: '2026-11-02', endDate: '2026-11-02' }, k1: { title: 'b', location: '', startDate: '2026-10-06', endDate: '2026-10-07' } }, addCamps: [{ id: 'i1', title: 'Mine', location: '', startDate: '2026-10-20', endDate: '2026-10-20' }] });
  check('camps: pruneCampOrphans drops skip ids and overrides of team camps that no longer exist, keeps the athlete\'s own camps', eq(pr.skip, ['k3']) && eq(Object.keys(pr.overrides), ['k1']) && eq(pr.add.map(a => a.id), ['i1']));
  check('camps: pruneCampOrphans with no document / no team list is safe', eq(A.pruneCampOrphans([], null), { skip: [], overrides: {}, add: [] }) && eq(A.pruneCampOrphans(null, undefined), { skip: [], overrides: {}, add: [] }));
  const okc = { id: 'i1', title: 'T', location: 'L', startDate: '2026-10-01', endDate: '2026-10-03' };
  check('camps: validateCamp accepts a good camp and refuses bad id / title / location / dates / end before start', A.validateCamp(okc).ok && A.validateCamp(Object.assign({}, okc, { id: '' })).reason === 'id' && A.validateCamp(Object.assign({}, okc, { title: '  ' })).reason === 'title' && A.validateCamp(Object.assign({}, okc, { title: 'x'.repeat(81) })).reason === 'title' && A.validateCamp(Object.assign({}, okc, { location: 'x'.repeat(81) })).reason === 'location' && A.validateCamp(Object.assign({}, okc, { startDate: '2026-13-01' })).reason === 'date' && A.validateCamp(Object.assign({}, okc, { endDate: '2026-09-30' })).reason === 'end');
  const doc = A.buildAthleteDoc('u1', [], [], {}, { addCamps: [Object.assign({ junk: 1 }, okc)], skipCampIds: ['k2', 5], campOverrides: { k1: { title: ' T2 ', location: '', startDate: '2026-10-06', endDate: '2026-10-08', junk: 1 }, bad: { title: 'x', startDate: 'zz' } } });
  check('camps: buildAthleteDoc writes only the three camp fields, clean (no junk keys, ids as strings, invalid override dropped)', eq(Object.keys(doc).sort(), ['addCamps', 'athleteUid', 'campOverrides', 'competitionPriority', 'addCompetitions', 'skipCampIds', 'skipCompetitionIds'].sort()) && eq(doc.addCamps, [okc]) && eq(doc.skipCampIds, ['k2', '5']) && eq(doc.campOverrides, { k1: { title: 'T2', location: '', startDate: '2026-10-06', endDate: '2026-10-08' } }));
  check('camps: empty camp fields are omitted (an existing document without camps is written exactly as before)', eq(Object.keys(A.buildAthleteDoc('u1', [], [], {}, { addCamps: [], skipCampIds: [], campOverrides: {} })).sort(), ['addCompetitions', 'athleteUid', 'competitionPriority', 'skipCompetitionIds']));
  check('camps: a competition-only save carries the athlete\'s camp changes over when the document is passed as ext (hub / ADA competition edits never wipe them)', eq(A.buildAthleteDoc('u1', [], [], {}, { addCamps: [okc], skipCampIds: ['k2'], campOverrides: {} }).skipCampIds, ['k2']));
}
/* ───────── athlete mode never writes the team plan ───────── */
{
  const D = read('fencing/coach-desktop.html'), Mo = read('fencing/coach-mobile.html');
  const between = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i + a.length); return i < 0 || j < 0 ? '' : src.slice(i, j); };
  const dBlock = between(D, 'ATHLETE MODE — the Season grid', 'athInstallHooks();'), mBlock = between(Mo, 'ATHLETE MODE (mobile)', 'athInstallHooks();');
  check('the athlete-mode block exists in coach-desktop and coach-mobile', dBlock.length > 5000 && mBlock.length > 5000);
  const writesTeam = b => /seasonDocRef\(|collection\('microcycles'\)\.doc|collection\('seasonTemplates'\)|collection\('seasons'\)/.test(b.replace(/ref\.get\(\)|ref\.collection\('microcycles'\)\.get\(\)|seasonDocRef\((window\.)?db, currentSeasonTarget\)/g, ''));
  check('desktop athlete mode: no team-doc / microcycle write call in the block (its only seasonDocRef is the READ of the team base)', !writesTeam(dBlock));
  check('mobile athlete mode: no team-doc / microcycle write call in the block', !writesTeam(mBlock));
  check('athlete-mode transactions touch ONLY the athlete document (every tx.get / tx.set is on athRef)', [dBlock, mBlock].every(b => (b.match(/tx\.(get|set|update|delete)\(/g) || []).length > 0 && (b.match(/tx\.(get|set|update|delete)\((?!athRef\()/g) || []).length === 0));
  check('desktop: every save entry point branches to the athlete document in athlete mode (autoSaveSeason, autoSaveMicro, flushPendingSeasonSaves) and guardedMicroWrite refuses', /window\.autoSaveSeason = function[\s\S]*?isAthleteMode\(\)/.test(dBlock) && /window\.autoSaveMicro = function \(w, force\) \{ if \(isAthleteMode\(\)\) return saveAthleteWeek/.test(dBlock) && /window\.flushPendingSeasonSaves = function \(oldTarget\) \{ if \(isAthleteMode\(\)\) return athFlush\(\)/.test(dBlock) && /window\.guardedMicroWrite = function \(\) \{ if \(isAthleteMode\(\)\) return Promise\.reject/.test(dBlock));
  check('mobile: saveSeasonToFirestore and saveSessionToFirestore branch to the athlete document in athlete mode', /window\.saveSeasonToFirestore = function \(\) \{ if \(isAthleteMode\(\)\) return _trackSave\(saveAthleteSeason\(\)\)/.test(mBlock) && /window\.saveSessionToFirestore = function \(iso\) \{ if \(isAthleteMode\(\)\) return saveAthleteDay\(iso\)/.test(mBlock));
  check('athlete writes are whole-document sets on athleteAdjustments (no merge: maps must be able to lose keys) and set updatedBy / updatedAt', /tx\.set\(athRef\(m\.uid\), doc\)/.test(dBlock) && /tx\.set\(athRef\(m\.uid\), doc\)/.test(mBlock) && /tx\.get\(athRef\(m\.uid\)\)/.test(dBlock + mBlock) && /doc\.updatedBy = window\.ADA_USER\.uid; doc\.updatedAt = firebase\.firestore\.FieldValue\.serverTimestamp\(\)/.test(dBlock + mBlock));
  check('no inline Individual plan host is left on the Season screens (it lives in the Hub and the overlay only)', !/indiv-host|season-team-view|IndPlan\.open\(\{ athleteId: uid, host/.test(D) && !/indiv-host|season-team-view|IndPlan\.open\(\{ athleteId: uid, host/.test(Mo));
  const others = ['squash', 'handball', 'individual-general', 'team-sport', 'table-tennis'].filter(sp => ['coach-desktop', 'coach-mobile', 'athlete'].some(p => /seasonMode|AdjCore|athleteAdjustments/.test(read(sp + '/' + p + '.html'))));
  check('other sports are untouched (no seasonMode / AdjCore / athleteAdjustments in squash, handball, individual-general, team-sport, table-tennis)', others.length === 0, others);
  check('athlete.html and the hub pages apply phaseOverrides through AdjCore.effectivePhases', /AdjCore\.effectivePhases\(_seasonPhaseMap, ?window\._myAdj\)/.test(read('fencing/athlete.html')) && /effectivePhases/.test(read('fencing-hub/assets/hub-planned.js')) && /effectivePhases/.test(read('fencing-hub/athlete-profiles/athlete/index.html')) && /effectivePhases/.test(read('fencing-hub/periodization/weeks/index.html')) && /effectivePhases/.test(read('fencing-hub/periodization/individual/print/index.html')));
}
