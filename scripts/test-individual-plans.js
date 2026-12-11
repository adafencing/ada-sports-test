#!/usr/bin/env node
/**
 * Tests for the Individual plans page (fencing-hub/periodization/individual/index.html). Node built-ins only.
 *
 *   node scripts/test-individual-plans.js
 *
 * Runs the REAL pure functions extracted from the page under TZ=UTC and TZ=Europe/Budapest:
 *   - seasonKey derivation ('YYYY-YY' from the start date of the athlete's resolved plan) and the key list
 *   - plan resolution (fork -> templateId -> default) is the same function as the Weekly plan page's
 *   - validation rules (max counts, text limits, dates and from <= to, whole numbers, choices)
 *   - status transitions (draft / approved, confirmation, who can approve)
 *   - every save writes ONLY its own section + orgId / athleteUid / seasonKey / status / updatedBy / updatedAt, with merge:true
 *   - cleared fields are written as empty values (merge:true merges nested maps, so omitting a key would keep the old value)
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');

if (!process.env.IP_TZ_CHILD) {
  let failed = 0;
  for (const tz of ['UTC', 'Europe/Budapest']) {
    const r = cp.spawnSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { IP_TZ_CHILD: '1', TZ: tz }), stdio: 'inherit' });
    if (r.status !== 0) failed++;
  }
  process.exit(failed ? 1 : 0);
}

const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
const scriptOf = (html, marker) => html.match(/<script>([\s\S]*?)<\/script>/g).map(x => x.replace(/<\/?script>/g, '')).filter(x => x.indexOf(marker) > -1)[0];
function pure(html, marker) {
  const js = scriptOf(html, marker), a = js.indexOf('var NUM_WEEKS'), b = js.indexOf('/* ───────── state');
  if (a < 0 || b < 0) throw new Error('pure section not found for ' + marker);
  const ctx = vm.createContext({ Number, Math, Date, String, Array, Object, parseInt, Promise });
  vm.runInContext(js.slice(a, b), ctx); return ctx;
}
const indHtml = read('fencing-hub/periodization/individual/index.html');
const I = pure(indHtml, 'INDIVIDUAL PLANS');
const W = pure(read('fencing-hub/periodization/weeks/index.html'), 'WEEKLY PLAN ROWS');
const S = pure(read('fencing-hub/periodization/season/index.html'), 'SEASON TIMELINE');

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log('FAIL  ' + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail))); } };
const j = x => JSON.stringify(x);
const tz = process.env.TZ;

/* ───────── seasonKey ───────── */
check('seasonKey from the plan start date', I.seasonKeyFor('2026-09-01') === '2026-27' && I.seasonKeyFor('2026-03-04') === '2026-27' && I.seasonKeyFor('2025-12-31') === '2025-26' && I.seasonKeyFor('2029-01-01') === '2029-30');
check('seasonKey wraps the century: 2099 -> "2099-00"; 2009 -> "2009-10"', I.seasonKeyFor('2099-06-01') === '2099-00' && I.seasonKeyFor('2009-06-01') === '2009-10');
check('seasonKey of a missing / invalid date is null', I.seasonKeyFor(null) === null && I.seasonKeyFor('') === null && I.seasonKeyFor('2026-13-01') === null && I.seasonKeyFor('2026-02-30') === null && I.seasonKeyFor('26-09-01') === null);
check('isSeasonKey accepts only consecutive-year keys', I.isSeasonKey('2026-27') && I.isSeasonKey('2099-00') && !I.isSeasonKey('2026-28') && !I.isSeasonKey('2026-2027') && !I.isSeasonKey('') && !I.isSeasonKey(null) && !I.isSeasonKey('2026/27'));
check('season selector keys: existing + current, unique, newest first, junk ignored', j(I.seasonKeys(['2024-25', '2026-27', 'junk', '2025-26'], '2027-28')) === j(['2027-28', '2026-27', '2025-26', '2024-25']) && j(I.seasonKeys([], '2026-27')) === j(['2026-27']) && j(I.seasonKeys(['2025-26'], null)) === j(['2025-26']));

/* ───────── plan resolution = the Weekly plan page's ───────── */
const TPLS = [{ id: 'T1', isDefault: false }, { id: 'T2', isDefault: true }, { id: 'T3', isDefault: false }];
let same = true, cases = 0;
[true, false].forEach(fork => [null, 'T1', 'T3', 'GONE'].forEach(tid => [TPLS, [{ id: 'T1', isDefault: false }], []].forEach(tp => { cases++; if (j(I.athletePlanSource(fork, tid, tp)) !== j(W.athletePlanSource(fork, tid, tp))) same = false; })));
check('plan resolution (fork -> templateId -> default) gives the same result as the Weekly plan page (' + cases + ' cases)', same);
check('resolution samples: fork wins; own templateId; default when none; deleted template -> null', j(I.athletePlanSource(true, 'T3', TPLS)) === j({ kind: 'fork', id: null }) && I.athletePlanSource(false, 'T3', TPLS).id === 'T3' && I.athletePlanSource(false, null, TPLS).kind === 'default' && I.athletePlanSource(false, 'GONE', TPLS) === null);
// week mapping + mesocycles are the Season page's
let wm = true;
['2026-03-02', '2026-03-04', '2026-03-29', '2026-10-25', '2026-12-30'].forEach(st => {
  for (let w = 0; w < 52; w++) if (I.toISO(I.weekStartDate(st, w)) !== S.toISO(S.weekStartDate(st, w)) || I.weekStartDate(st, w).getDay() !== 0) wm = false;
  for (let off = -10; off < 380; off += 7) { const a = new Date(2026, 0, 1 + off), f = S.toISO(a), t = S.toISO(new Date(2026, 0, 1 + off + 9)); if (j(I.weeksForRange(st, f, t)) !== j(S.weeksForRange(st, f, t))) wm = false; }
});
check('week mapping (Sunday weeks) and weeksForRange equal the Season page\'s', wm);
const ph = Array(52).fill('none'); for (let i = 0; i < 9; i++) ph[i] = 'prep'; for (let i = 9; i < 14; i++) ph[i] = 'comp';
check('suggested mesocycles equal the Season page\'s derivation; saved blocks win', j(I.deriveMesocycles(ph)) === j(S.deriveMesocycles(ph)) && I.mesoBlocks([{ code: 'Z-1', startWeek: 5, endWeek: 6 }, { code: 'Z-0', startWeek: 0, endWeek: 4 }], ph)[0].code === 'Z-0' && I.mesoBlocks(null, ph).length === S.deriveMesocycles(ph).length);

/* ───────── timestamps, status, summary ───────── */
check('tsToISO: Timestamp-like, {seconds}, ISO string, empty', I.tsToISO({ toDate: () => new Date(2026, 4, 17, 23, 30) }) === '2026-05-17' && I.tsToISO({ seconds: Math.floor(new Date(2026, 4, 17, 12).getTime() / 1000) }) === '2026-05-17' && I.tsToISO('2026-05-17T10:00:00.000Z') === '2026-05-17' && I.tsToISO(null) === '' && I.tsToISO({}) === '');
check('statusOf: no doc = none; status approved = approved; anything else = draft', I.statusOf(null) === 'none' && I.statusOf({ status: 'approved' }) === 'approved' && I.statusOf({ status: 'draft' }) === 'draft' && I.statusOf({}) === 'draft');
check('summary counts: Approved X / Draft Y / Not started Z', j(I.summarize(['approved', 'draft', 'none', 'none', 'approved', 'draft', 'draft'])) === j({ approved: 2, draft: 3, none: 2 }) && j(I.summarize([])) === j({ approved: 0, draft: 0, none: 0 }));

/* ───────── status transitions ───────── */
check('editing a draft or a new plan needs no confirmation; editing an approved plan does', I.needsDraftConfirm('draft') === false && I.needsDraftConfirm('none') === false && I.needsDraftConfirm('approved') === true);
check('every section save leaves the plan as a draft', I.statusAfterEdit('none') === 'draft' && I.statusAfterEdit('draft') === 'draft' && I.statusAfterEdit('approved') === 'draft');
check('only the head coach can approve, only a saved draft', I.canApprove('coach', true, 'draft') === true && I.canApprove('assistantCoach', true, 'draft') === false && I.canApprove('coach', false, 'none') === false && I.canApprove('coach', true, 'approved') === false && I.canApprove(undefined, true, 'draft') === false);

/* ───────── form <-> document ───────── */
const FULL = {
  competitionObjectives: [{ text: 'Medal at the Asian Championships', competitionId: 'c1' }, { text: 'Top 16 at a World Cup', competitionId: null }],
  devPriorities: [{ pillar: 'physical', text: 'Leg power', target: 'CMJ +3 cm', reviewDate: '2026-12-01', status: 'on_track' }, { pillar: 'tactical', text: 'Counter-attack', target: '', reviewDate: '', status: 'at_risk' }],
  availability: { lessonsPerWeek: 3, boutingPerWeek: 2, scPerWeek: 2, scTestingDates: ['2026-10-01', '2027-02-01'], schoolWork: 'Mornings', exams: [{ label: 'Finals', from: '2027-01-10', to: '2027-01-20' }],
                  ramadan: { from: '2027-02-08', to: '2027-03-09', notes: 'Evening sessions' }, travel: [{ label: 'Doha', from: '2026-11-01', to: '2026-11-05' }], breaks: [{ type: 'full', from: '2026-07-01', to: '2026-07-14' }, { type: 'active', from: '2027-04-01', to: '2027-04-07' }] },
  pillars: { physical: { quality: 'Speed', sessions: 'Mon/Thu', progressCheck: 'Monthly' }, technical: { action: 'Fleche', practice: 'Lessons', mustHoldUp: 'Fatigue', scope: 'individual' }, tactical: { situation: 'Priority', constraint: 'Left-handers', successMeasure: '60% touches', videoAnalysis: true, scope: 'both' } }
};
const F = I.formFromDoc(FULL);
check('formFromDoc / sectionValue round trip keeps every field of a complete plan', ['objectives', 'priorities', 'availability', 'pillars'].every(id => j(I.sectionValue(id, F)) === j(FULL[({ objectives: 'competitionObjectives', priorities: 'devPriorities', availability: 'availability', pillars: 'pillars' })[id]])));
const E = I.formFromDoc(null);
check('an empty plan: no objectives / priorities, availability and pillars carry ALL their keys with empty values', E.objectives.length === 0 && E.priorities.length === 0 && j(I.sectionValue('availability', E)) === j({ lessonsPerWeek: null, boutingPerWeek: null, scPerWeek: null, scTestingDates: [], schoolWork: '', exams: [], ramadan: { from: '', to: '', notes: '' }, travel: [], breaks: [] }) &&
  j(I.sectionValue('pillars', E)) === j({ physical: { quality: '', sessions: '', progressCheck: '' }, technical: { action: '', practice: '', mustHoldUp: '', scope: '' }, tactical: { situation: '', constraint: '', successMeasure: '', videoAnalysis: false, scope: '' } }));
check('stored text is trimmed; junk values fall back to safe defaults', (() => { const f = I.formFromDoc({ devPriorities: [{ pillar: 'bogus', text: '  hi  ', status: 'nope' }] }); const v = I.sectionValue('priorities', f); return v[0].text === 'hi' && v[0].pillar === 'physical' && v[0].status === 'not_started'; })());
const clone = x => JSON.parse(JSON.stringify(x));
const fresh = () => I.formFromDoc(clone(FULL));

/* ───────── validation ───────── */
const ks = errs => errs.map(e => e.k).join();
check('a complete valid plan validates in every section', ['objectives', 'priorities', 'availability', 'pillars'].every(id => I.validateSection(id, fresh()).length === 0));
check('empty sections are valid (everything is optional)', ['objectives', 'priorities', 'availability', 'pillars'].every(id => I.validateSection(id, E).length === 0));
let f1 = fresh(); f1.objectives.push({ text: 'third', competitionId: null });
check('objectives: a 3rd is refused (max 2)', ks(I.validateSection('objectives', f1)) === 'tooMany');
f1 = fresh(); f1.objectives[0].text = 'x'.repeat(300); check('objectives: 300 characters ok', I.validateSection('objectives', f1).length === 0);
f1.objectives[0].text = 'x'.repeat(301); check('objectives: 301 characters refused', ks(I.validateSection('objectives', f1)) === 'tooLong');
f1 = fresh(); f1.objectives[1].text = '   '; check('objectives: a blank objective is refused (remove the row instead)', ks(I.validateSection('objectives', f1)) === 'textRequired');
f1 = fresh(); f1.priorities.push({ pillar: 'technical', text: 't', target: '', reviewDate: '', status: 'achieved' }); check('priorities: 3 ok', I.validateSection('priorities', f1).length === 0);
f1.priorities.push({ pillar: 'technical', text: 't4', target: '', reviewDate: '', status: 'achieved' }); check('priorities: a 4th is refused (max 3)', ks(I.validateSection('priorities', f1)) === 'tooMany');
f1 = fresh(); f1.priorities[0].text = 'x'.repeat(1001); check('priorities: text over 1000 refused', ks(I.validateSection('priorities', f1)) === 'tooLong');
f1 = fresh(); f1.priorities[0].target = 'x'.repeat(1001); check('priorities: target over 1000 refused', ks(I.validateSection('priorities', f1)) === 'tooLong');
f1 = fresh(); f1.priorities[0].target = 'x'.repeat(1000); check('priorities: target of exactly 1000 ok', I.validateSection('priorities', f1).length === 0);
f1 = fresh(); f1.priorities[0].reviewDate = '2026-02-30'; check('priorities: an impossible review date is refused; empty is fine', ks(I.validateSection('priorities', f1)) === 'badDate' && (f1.priorities[0].reviewDate = '', I.validateSection('priorities', f1).length === 0));
f1 = fresh(); f1.priorities[0].pillar = 'mental'; check('priorities: only physical / technical / tactical', ks(I.validateSection('priorities', f1)) === 'badChoice');
f1 = fresh(); f1.priorities[0].status = 'done'; check('priorities: only not_started / on_track / at_risk / achieved', ks(I.validateSection('priorities', f1)) === 'badChoice');
f1 = fresh(); f1.priorities[1].text = ''; check('priorities: text is required', ks(I.validateSection('priorities', f1)) === 'textRequired');
[-1, 1.5, 100].forEach(v => { f1 = fresh(); f1.availability.lessonsPerWeek = v; check('availability: lessonsPerWeek ' + v + ' refused', ks(I.validateSection('availability', f1)) === 'badNumber'); });
f1 = fresh(); f1.availability.lessonsPerWeek = 0; f1.availability.boutingPerWeek = 99; f1.availability.scPerWeek = null; check('availability: 0, 99 and empty are fine', I.validateSection('availability', f1).length === 0);
f1 = fresh(); f1.availability.exams[0].from = '2027-01-21'; check('availability: an exam period with from after to is refused', ks(I.validateSection('availability', f1)) === 'rangeOrder');
f1 = fresh(); f1.availability.exams[0].to = ''; check('availability: an exam period needs both dates', ks(I.validateSection('availability', f1)) === 'badDate');
f1 = fresh(); f1.availability.exams[0].from = f1.availability.exams[0].to; check('availability: from = to (one day) is fine', I.validateSection('availability', f1).length === 0);
f1 = fresh(); f1.availability.travel[0].to = '2026-10-31'; check('availability: travel from after to refused', ks(I.validateSection('availability', f1)) === 'rangeOrder');
f1 = fresh(); f1.availability.breaks[1].from = '2027-04-08'; check('availability: break from after to refused', ks(I.validateSection('availability', f1)) === 'rangeOrder');
f1 = fresh(); f1.availability.breaks[0].type = 'long'; check('availability: break type must be full or active', ks(I.validateSection('availability', f1)) === 'badChoice');
f1 = fresh(); f1.availability.ramadan.to = ''; check('availability: Ramadan with only one date is refused', ks(I.validateSection('availability', f1)) === 'badDate');
f1 = fresh(); f1.availability.ramadan.from = ''; f1.availability.ramadan.to = ''; check('availability: Ramadan with no dates is fine (notes only)', I.validateSection('availability', f1).length === 0);
f1 = fresh(); f1.availability.ramadan.from = '2027-03-10'; check('availability: Ramadan from after to refused', ks(I.validateSection('availability', f1)) === 'rangeOrder');
f1 = fresh(); f1.availability.scTestingDates.push('2027-02-31'); check('availability: an impossible S&C testing date is refused', ks(I.validateSection('availability', f1)) === 'badDate');
f1 = fresh(); f1.availability.schoolWork = 'x'.repeat(1001); check('availability: school / work over 1000 refused', ks(I.validateSection('availability', f1)) === 'tooLong');
f1 = fresh(); f1.availability.exams[0].label = 'x'.repeat(1001); check('availability: exam label over 1000 refused', ks(I.validateSection('availability', f1)) === 'tooLong');
f1 = fresh(); f1.pillars.physical.quality = 'x'.repeat(1001); check('pillars: any text over 1000 refused', ks(I.validateSection('pillars', f1)) === 'tooLong');
f1 = fresh(); f1.pillars.tactical.constraint = 'x'.repeat(1000); check('pillars: exactly 1000 ok', I.validateSection('pillars', f1).length === 0);
f1 = fresh(); f1.pillars.technical.scope = 'everyone'; check('pillars: scope must be individual / team / both (or unset)', ks(I.validateSection('pillars', f1)) === 'badChoice' && (f1.pillars.technical.scope = '', I.validateSection('pillars', f1).length === 0));
check('an unknown section is refused', ks(I.validateSection('mental', fresh())) === 'badSection');

/* ───────── writes ───────── */
function fakeDb(failWith) {
  const calls = [];
  const node = p => ({ collection: n => node(p + '/' + n), doc: n => node(p + '/' + n), set: (d, o) => { calls.push({ op: 'set', path: p, data: d, opts: o }); return failWith ? Promise.reject(failWith) : Promise.resolve(); },
    update: () => { calls.push({ op: 'update', path: p }); return Promise.resolve(); }, delete: () => { calls.push({ op: 'delete', path: p }); return Promise.resolve(); }, add: () => { calls.push({ op: 'add', path: p }); return Promise.resolve(); } });
  return { db: { collection: n => node(n), batch: () => { calls.push({ op: 'batch' }); return {}; } }, calls };
}
const TS = { serverTimestamp: true };
const meta = (status, o) => Object.assign({ orgId: 'o1', athleteUid: 'a1', seasonKey: '2026-27', status: status, uid: 'u1', ts: TS }, o || {});
const FIELD = { objectives: 'competitionObjectives', priorities: 'devPriorities', availability: 'availability', pillars: 'pillars' };
(async () => {
  for (const id of Object.keys(FIELD)) {
    const f = fakeDb(), r = await I.saveSection(f.db, id, fresh(), meta('draft'));
    const c = f.calls[0];
    check(id + ': ONE set() on athletePlans/o1/athletes/a1/seasons/2026-27, merge:true', r.ok && f.calls.length === 1 && c.op === 'set' && c.path === 'athletePlans/o1/athletes/a1/seasons/2026-27' && j(c.opts) === '{"merge":true}', f.calls);
    check(id + ': the document holds only "' + FIELD[id] + '" + orgId + athleteUid + seasonKey + status + updatedBy + updatedAt', j(Object.keys(c.data).sort()) === j([FIELD[id], 'orgId', 'athleteUid', 'seasonKey', 'status', 'updatedBy', 'updatedAt'].sort()) && c.data.status === 'draft' && c.data.orgId === 'o1' && c.data.athleteUid === 'a1' && c.data.seasonKey === '2026-27' && c.data.updatedBy === 'u1' && c.data.updatedAt === TS && j(c.data[FIELD[id]]) === j(FULL[FIELD[id]]), Object.keys(c.data));
  }
  // status travels with every write (rules require it)
  let f = fakeDb(); let r = await I.saveSection(f.db, 'objectives', fresh(), meta('draft'));
  check('a new plan is written with status "draft"', r.ok && f.calls[0].data.status === 'draft');
  f = fakeDb(); r = await I.saveSection(f.db, 'objectives', fresh(), meta(I.statusAfterEdit('approved')));
  check('editing an approved plan writes status "draft" again', r.ok && f.calls[0].data.status === 'draft' && !('approvedAt' in f.calls[0].data));
  f = fakeDb(); const noStatus = [await I.saveSection(f.db, 'objectives', fresh(), meta(undefined)), await I.saveSection(f.db, 'objectives', fresh(), meta('')), await I.saveSection(f.db, 'objectives', fresh(), meta('published')), await I.saveSection(f.db, 'objectives', fresh(), meta(null))];
  check('a write without a valid status is refused (nothing written)', noStatus.every(x => !x.ok && x.reason === 'status') && f.calls.length === 0, noStatus.map(x => x.reason));
  f = fakeDb(); const badMeta = [await I.saveSection(f.db, 'objectives', fresh(), meta('draft', { orgId: '' })), await I.saveSection(f.db, 'objectives', fresh(), meta('draft', { athleteUid: '' })), await I.saveSection(f.db, 'objectives', fresh(), meta('draft', { seasonKey: '2026' })), await I.saveSection(f.db, 'objectives', fresh(), meta('draft', { seasonKey: '../x' })), await I.saveSection(f.db, 'objectives', fresh(), meta('draft', { uid: '' }))];
  check('a missing org / athlete / season key / user is refused (nothing written)', badMeta.every(x => !x.ok && x.reason === 'meta') && f.calls.length === 0, badMeta.map(x => x.reason));
  f = fakeDb(); const secBad = [await I.saveSection(f.db, 'status', fresh(), meta('draft')), await I.saveSection(f.db, 'orgId', fresh(), meta('draft')), await I.saveSection(f.db, 'constructor', fresh(), meta('draft')), await I.saveSection(f.db, 'mental', fresh(), meta('draft'))];
  check('only the four sections can be written (no status / orgId / mental section)', secBad.every(x => !x.ok && x.reason === 'section') && f.calls.length === 0);
  f = fakeDb(); const inv = fresh(); inv.priorities.push({ pillar: 'x', text: '', target: '', reviewDate: '', status: 'y' }); r = await I.saveSection(f.db, 'priorities', inv, meta('draft'));
  check('an invalid section is refused with its errors and nothing is written', !r.ok && r.reason === 'invalid' && r.errors.length > 0 && f.calls.length === 0);
  f = fakeDb(); const cleared = fresh(); cleared.availability.lessonsPerWeek = null; cleared.availability.schoolWork = ''; cleared.availability.ramadan = { from: '', to: '', notes: '' }; cleared.availability.exams = []; r = await I.saveSection(f.db, 'availability', cleared, meta('draft'));
  const av = f.calls[0].data.availability;
  check('cleared fields are written as empty values, never omitted (merge:true would keep the old nested value)', r.ok && av.lessonsPerWeek === null && av.schoolWork === '' && j(av.ramadan) === j({ from: '', to: '', notes: '' }) && j(av.exams) === '[]' && 'boutingPerWeek' in av && 'scTestingDates' in av && 'travel' in av && 'breaks' in av, av);
  f = fakeDb(); const blank = I.formFromDoc(null); r = await I.saveSection(f.db, 'pillars', blank, meta('draft'));
  check('an empty pillars section is written with every key (all empty)', r.ok && f.calls[0].data.pillars.technical.scope === '' && f.calls[0].data.pillars.tactical.videoAnalysis === false && j(Object.keys(f.calls[0].data.pillars.physical)) === j(['quality', 'sessions', 'progressCheck']));
  // approve
  f = fakeDb(); r = await I.approvePlan(f.db, meta('approved'));
  check('approve: ONE set() merge:true with status "approved", approvedAt, orgId, athleteUid, seasonKey, updatedBy, updatedAt - and no section', r.ok && f.calls.length === 1 && f.calls[0].path === 'athletePlans/o1/athletes/a1/seasons/2026-27' && j(f.calls[0].opts) === '{"merge":true}' && j(Object.keys(f.calls[0].data).sort()) === j(['approvedAt', 'athleteUid', 'orgId', 'seasonKey', 'status', 'updatedAt', 'updatedBy']) && f.calls[0].data.status === 'approved' && f.calls[0].data.approvedAt === TS);
  f = fakeDb(); r = await I.approvePlan(f.db, meta('approved', { seasonKey: 'x' })); check('approve with a bad season key is refused', !r.ok && f.calls.length === 0);
  // failures
  f = fakeDb(new Error('permission-denied')); r = await I.saveSection(f.db, 'objectives', fresh(), meta('draft')); check('a failing write returns { ok:false, reason:"error", err }', !r.ok && r.reason === 'error' && /permission-denied/.test(String(r.err)));
  f = fakeDb(new Error('offline')); r = await I.approvePlan(f.db, meta('approved')); check('a failing approve returns the error too', !r.ok && r.reason === 'error');
  // transitions end to end (pure)
  let status = 'none';
  status = I.statusAfterEdit(status); check('flow: new plan -> first save -> draft', status === 'draft');
  check('flow: draft + saved -> can approve', I.canApprove('coach', true, status));
  status = 'approved'; check('flow: approved -> editing asks first, then the plan is a draft again', I.needsDraftConfirm(status) && (status = I.statusAfterEdit(status)) === 'draft' && I.canApprove('coach', true, status));
  /* source scan: the page can write nothing else */
  const code = scriptOf(indHtml, 'INDIVIDUAL PLANS');
  const writes = code.match(/\.(set|update|delete|add|commit)\s*\(/g) || [];
  check('page source: exactly one write call (the set() in writePlan); no update / delete / add / batch / transaction', writes.length === 1 && writes[0].startsWith('.set') && !/\.batch\s*\(|runTransaction/.test(code), writes);
  check('page source: that set() goes through planDoc() = athletePlans/.../seasons/{key}; every other collection is only read', (code.match(/collection\('athletePlans'\)/g) || []).length === 2 && /function planDoc\(db, orgId, uid, seasonKey\)/.test(code) && /planDoc\(db, meta\.orgId, meta\.athleteUid, meta\.seasonKey\)\.set\(b\.data, \{ merge: true \}\)/.test(code));
  console.log('test-individual-plans [' + tz + ']: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
