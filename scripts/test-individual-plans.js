#!/usr/bin/env node
/**
 * Tests for the Individual plans page (fencing-hub/periodization/individual/index.html). Node built-ins only.
 *
 *   node scripts/test-individual-plans.js
 *
 * Runs the REAL pure functions extracted from the page under TZ=UTC and TZ=Europe/Budapest:
 *   - seasonKey derivation ('YYYY-YY' from the start date of the athlete's resolved plan) and the key list
 *   - plan resolution (templateId -> default; no fork) is the same function as the Weekly plan page's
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
const W = pure(read('fencing-hub/periodization/weeks/index.html'), 'WEEKLY PLAN EDITOR');
vm.runInContext(read('scripts/fixtures/weekly-rows-reference.js'), W);   // buildRows + athletePlanSource of the former table page (frozen reference, see the fixture)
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

/* ───────── plan resolution = the Weekly plan reference ───────── */
const TPLS = [{ id: 'T1', isDefault: false }, { id: 'T2', isDefault: true }, { id: 'T3', isDefault: false }];
let same = true, cases = 0;
[null, 'T1', 'T3', 'GONE'].forEach(tid => [TPLS, [{ id: 'T1', isDefault: false }], []].forEach(tp => { cases++; if (j(I.athletePlanSource(tid, tp)) !== j(W.athletePlanSource(false, tid, tp))) same = false; }));
check('plan resolution (templateId -> default; no fork) gives the same result as the Weekly plan reference (' + cases + ' cases)', same);
check('resolution samples: own templateId; default when none; deleted template -> null; never a fork', I.athletePlanSource('T3', TPLS).id === 'T3' && I.athletePlanSource(null, TPLS).kind === 'default' && I.athletePlanSource('GONE', TPLS) === null);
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
  check('page source: the plan write (the set() in writePlan) plus the adjustments writes (athlete document set() when creating / editing; Remove: day documents deleted in batches, then the athlete document); the adjustments document writes run in a transaction that reads the current document (writeAthleteDoc, removePlan); no update / add, no write outside athletePlans + athleteAdjustments', writes.slice().sort().join() === ['.commit(', '.delete(', '.delete(', '.set(', '.set(', '.set('].join() && (code.match(/\.batch\s*\(/g) || []).length === 1 && (code.match(/runTransaction/g) || []).length === 2 && (code.match(/tx\.(set|delete)\((?!adjRef\(uid\)|ref\b)/g) || []).length === 0 && !/\.update\s*\(|\.add\s*\(/.test(code), writes);
  check('page source: that set() goes through planDoc() = athletePlans/.../seasons/{key}; every other collection is only read', (code.match(/collection\('athletePlans'\)/g) || []).length === 2 && /function planDoc\(db, orgId, uid, seasonKey\)/.test(code) && /planDoc\(db, meta\.orgId, meta\.athleteUid, meta\.seasonKey\)\.set\(b\.data, \{ merge: true \}\)/.test(code));
  /* ───────── the PDF report page: same functions as the editor / Weekly plan / Season pages, and read-only ───────── */
  const printHtml = read('fencing-hub/periodization/individual/print/index.html');
  const R = pure(printHtml, 'INDIVIDUAL PLAN REPORT');
  check('print page: seasonKey / season-key validation / status / timestamps equal the editor\'s', ['2026-09-01', '2026-03-04', '2099-06-01', '', null, '2026-02-30'].every(d => R.seasonKeyFor(d) === I.seasonKeyFor(d)) && ['2026-27', '2099-00', '2026-28', 'x', null].every(k => R.isSeasonKey(k) === I.isSeasonKey(k)) &&
    [null, {}, { status: 'approved' }, { status: 'draft' }].every(d => R.statusOf(d) === I.statusOf(d)) && [null, '2026-05-01T10:00:00Z', { seconds: 1767225600 }, { toDate: () => new Date(2026, 0, 1) }].every(v => R.tsToISO(v) === I.tsToISO(v)));
  let sameRes = true; [null, 'T1', 'T3', 'GONE'].forEach(tid => [TPLS, [], [{ id: 'T1', isDefault: false }]].forEach(tp => { if (j(R.athletePlanSource(tid, tp)) !== j(I.athletePlanSource(tid, tp))) sameRes = false; }));
  check('print page: plan resolution (templateId -> default; no fork) equals the editor\'s', sameRes);
  check('print page: formFromDoc gives the editor\'s form for a full plan, an empty plan and junk values', [FULL, null, {}, { devPriorities: [{ pillar: 'x', text: ' hi ', status: 'nope' }], availability: { lessonsPerWeek: '3', exams: [{ label: 5 }] }, pillars: { technical: { scope: 'zzz' } } }].every(d => j(R.formFromDoc(clone(d))) === j(I.formFromDoc(clone(d)))));
  let sameWeeks = true;
  ['2026-03-02', '2026-03-29', '2026-10-25', '2026-12-30'].forEach(st => { for (let w = 0; w < 52; w++) if (R.toISO(R.weekStartDate(st, w)) !== S.toISO(S.weekStartDate(st, w)) || R.toISO(R.weekEndDate(st, w)) !== S.toISO(S.weekEndDate(st, w))) sameWeeks = false; });
  check('print page: Sunday-Saturday week mapping, mesocycles and the camp limit equal the Season page\'s', sameWeeks && j(R.deriveMesocycles(ph)) === j(S.deriveMesocycles(ph)) && [[], [{ startDate: '2026-01-01', endDate: '2026-01-09' }], [1, 2, 3, 4].map(() => ({ startDate: '2026-01-01', endDate: '2026-01-02' })), [{ startDate: '2026-01-01', endDate: '2026-01-07' }]].every(c => R.campLimitExceeded(c) === S.campLimitExceeded(c)));
  const plans = [null, {}, { Mon: [{ duration: 60, rpe: 5 }, { duration: 30 }], Sat: [{ duration: 45, rpe: 6.5 }], Funday: [{ duration: 9, rpe: 9 }] }];
  check('print page: planned load / volume / intensity, executed load, weekly buckets and % thresholds equal the Weekly plan page\'s', plans.every(p => j(R.planStats(p)) === j(W.planStats(p))) && [null, {}, { tl: 4 }, { sessions: [{ tl: 1 }, { tl: 2 }] }, { tl: 9, sessions: [{ tl: 1 }] }].every(d => R.docAU(d) === W.docAU(d)) &&
    j(R.athleteWeekTotals([{ date: '2026-03-01', au: 5 }, { date: '2026-03-08', au: 7 }, { date: 'bad', au: 1 }], '2026-03-04')) === j(W.athleteWeekTotals([{ date: '2026-03-01', au: 5 }, { date: '2026-03-08', au: 7 }, { date: 'bad', au: 1 }], '2026-03-04')) &&
    [0.79, 0.8, 1, 1.2, 1.21, null].every(r => R.pctFlag(r) === W.pctFlag(r)) && [[450, 900], [0, 900], [1, 0], [null, 5]].every(a => R.ratioOf(a[0], a[1]) === W.ratioOf(a[0], a[1])));
  const START2 = '2026-03-04', ph2 = Array(52).fill('none'); for (let i = 0; i < 9; i++) ph2[i] = 'prep';
  const comps2 = [{ title: 'Alpha', startDate: '2026-03-14', endDate: '2026-03-15', priority: 'A' }, { title: 'Beta', startDate: '2026-03-21', importance: 3 }], camps2 = [{ title: 'Camp', startDate: '2026-03-10', endDate: '2026-03-12' }];
  const micro2 = { 0: W.planStats({ Mon: [{ duration: 60, rpe: 5 }] }), 1: W.planStats({ Mon: [{ duration: 100, rpe: 6 }] }) };
  const wr = W.buildRows({ start: START2, phases: ph2, competitions: comps2, camps: camps2, saved: null, micro: micro2, today: '2026-03-10', execFor: w => ({ au: w === 0 ? 240 : w === 1 ? 900 : null, n: 1, N: 1 }) });
  const rr = R.buildRows({ start: START2, phases: ph2, competitions: comps2, camps: camps2, saved: null, micro: micro2, today: '2026-03-10', totals: { 0: 240, 1: 900 }, own: {}, cat: {} });
  /* DELIBERATE CHANGE (Individual plan PDF, weekly sessions): the frozen reference (scripts/fixtures/weekly-rows-reference.js, the former table page) took each week's planned numbers from the SAVED
     microcycle only. The print page now feeds buildRows the stats of the athlete's EFFECTIVE week (saved plan, else the recommended plan, with the individual days put in) and a src map; the row builder
     itself gained exactly one field, rec (the week's numbers come from the recommended plan, shown as "(recommended)"). So the rows are still compared with the reference field by field - fed the same
     inputs they are identical (rec is false) - and the new behaviour is checked separately below (effectiveWeek / rec / currentBlock). */
  check('print page: the 52 weekly rows (dates, phase, mesocycle, events, planned, executed, ratio, flag, current, future) equal the Weekly plan page\'s', rr.length === 52 && rr.every((r, i) => { const x = wr[i]; return r.w === x.w && r.start === x.start && r.end === x.end && r.phase === x.phase && r.meso === x.meso && j(r.planned) === j(x.planned) && r.exec === (x.exec ? x.exec.au : null) && r.ratio === x.ratio && r.flag === x.flag && r.current === x.current && r.future === x.future && j(r.events.map(e => [e.kind, e.p || ''])) === j(x.events.map(e => [e.kind, e.p || ''])); }));
  check('print page rows: rec is false for saved weeks and true only where src marks the week as recommended', rr.every(x => x.rec === false) && (() => { const q = R.buildRows({ start: START2, phases: ph2, competitions: [], camps: [], saved: null, micro: { 0: R.planStats({ Mon: [{ duration: 60, rpe: 5 }] }), 1: R.planStats({ Mon: [{ duration: 60, rpe: 5 }] }) }, src: { 1: 'rec' }, totals: {}, own: {}, cat: {}, today: '2026-03-10' }); return q[0].rec === false && q[1].rec === true && q[2].rec === false && q[2].planned === null; })());
  vm.runInContext(read('fencing-hub/assets/hub-planned.js'), R);   // AdjCore (a global in the page)
  const ST = '2026-09-06';   // a Sunday: week 0 = 6-12 Sep
  const team = { Mon: [{ type: 'technical', duration: 60, rpe: 5, label: 'AM Bouting' }], Tue: [{ type: 'strength', duration: 45, rpe: 7 }], Thu: [{ type: 'strength', duration: 50, rpe: 7 }] };
  const ew0 = R.effectiveWeek(team, ST, 0, {});
  check('effectiveWeek: no individual days = the team plan, 7 days in Sun..Sat order, none individual', ew0.length === 7 && ew0.map(d => d.key).join() === 'Sun,Mon,Tue,Wed,Thu,Fri,Sat' && ew0[1].iso === '2026-09-07' && ew0.every(d => !d.individual) && j(R.planStats(R.planOfDays(ew0))) === j(R.planStats(team)));
  const ew1 = R.effectiveWeek(team, ST, 0, { '2026-09-08': { date: '2026-09-08', sessions: [{ type: 'recovery', duration: 40, rpe: 2, label: 'Light swim' }], reason: 'Travel back' }, '2026-09-10': { date: '2026-09-10', sessions: [], reason: 'Knee' } });
  const st1 = R.planStats(R.planOfDays(ew1));
  check('effectiveWeek: an individual day REPLACES the team day (Tue 45x7 -> recovery 40x2 = 80; Thu becomes an individual rest day), flagged individual with its reason; other days untouched', ew1[2].individual && ew1[2].entries.length === 1 && ew1[2].entries[0].label === 'Light swim' && ew1[2].reason === 'Travel back' && ew1[4].individual && ew1[4].entries.length === 0 && ew1[4].reason === 'Knee' && !ew1[1].individual && st1.load === 300 + 80 && st1.minutes === 60 + 40);
  check('effectiveWeek: a team athlete without individual days (days undefined / null) is the team plan; a team plan of null is an empty week', j(R.planStats(R.planOfDays(R.effectiveWeek(team, ST, 3, null)))) === j(R.planStats(team)) && R.planStats(R.planOfDays(R.effectiveWeek(null, ST, 0, undefined))).load === 0);
  check('splitSlot: "AM Strength" -> AM + Strength; "PM" alone; no slot keeps the label', j(R.splitSlot('AM Strength')) === j({ slot: 'AM', text: 'Strength' }) && j(R.splitSlot('pm')) === j({ slot: 'PM', text: '' }) && j(R.splitSlot('Light swim')) === j({ slot: '', text: 'Light swim' }) && j(R.splitSlot(undefined)) === j({ slot: '', text: '' }));
  const BL = [{ code: 'GP-1', startWeek: 0, endWeek: 3 }, { code: 'SP-1', startWeek: 4, endWeek: 8 }, { code: 'C-1', startWeek: 12, endWeek: 15 }];
  check('currentBlock (range=meso): the block holding the current week; the week is clamped into the season; a gap week -> the next block; after the last -> the last; no blocks -> null', R.currentBlock(BL, 5).code === 'SP-1' && R.currentBlock(BL, -4).code === 'GP-1' && R.currentBlock(BL, 99).code === 'C-1' && R.currentBlock(BL, 10).code === 'C-1' && R.currentBlock(BL, 0).code === 'GP-1' && R.currentBlock([], 3) === null);
  const nf = R.noteFor({ 4: { monitoringNote: 'own', weekPriority: '  ' } }, { 4: { monitoringNote: 'cat', weekPriority: 'catP', adjustment: 'catA' }, 5: { monitoringNote: 'only cat' } }, 4, 'monitoringNote');
  check('notes: the athlete\'s own text wins; empty or blank own text falls back to the category text (marked category); nothing anywhere = empty', nf.text === 'own' && nf.category === false && j(R.noteFor({ 4: { weekPriority: '  ' } }, { 4: { weekPriority: 'catP' } }, 4, 'weekPriority')) === j({ text: 'catP', category: true }) &&
    j(R.noteFor({}, { 5: { monitoringNote: 'only cat' } }, 5, 'monitoringNote')) === j({ text: 'only cat', category: true }) && j(R.noteFor({}, {}, 3, 'adjustment')) === j({ text: '', category: false }) && j(R.noteFor(null, null, 3, 'adjustment')) === j({ text: '', category: false }) && R.noteFor({ 1: { adjustment: 'x' } }, { 1: { adjustment: 'y' } }, 1, 'adjustment').text === 'x');
  const rowsN = R.buildRows({ start: START2, phases: ph2, competitions: [], camps: [], saved: null, micro: {}, totals: {}, own: { 2: { weekPriority: 'mine' } }, cat: { 2: { weekPriority: 'cat', adjustment: 'catAdj' } }, today: '2026-03-10' });
  check('buildRows notes: W3 priority is the athlete\'s, W3 adjustment is the category\'s (marked), W4 has none', rowsN[2].priority.text === 'mine' && !rowsN[2].priority.category && rowsN[2].adjustment.text === 'catAdj' && rowsN[2].adjustment.category === true && rowsN[3].priority.text === '');
  const ent = [{ name: 'Cesar', doc: { status: 'approved' } }, { name: 'Ali', doc: { status: 'approved' } }, { name: 'Bader', doc: { status: 'draft' } }, { name: 'Eman', doc: null }, { name: 'Dina', doc: { status: 'draft' } }];
  check('bundle selection: approved only by default, sorted by name; "all" adds the drafts; athletes without a saved plan never', j(R.bundleSelect(ent, 'approved').map(e => e.name)) === j(['Ali', 'Cesar']) && j(R.bundleSelect(ent, 'all').map(e => e.name)) === j(['Ali', 'Bader', 'Cesar', 'Dina']) && j(R.bundleSelect([], 'all')) === '[]');
  const pcode = scriptOf(printHtml, 'INDIVIDUAL PLAN REPORT');
  check('print page: "Weekly sessions" section after the 52-week table, range from ?range=meso|season (default meso), week blocks never split (break-inside avoid), purple Individual lines', /cell\.appendChild\(renderWeekly\(r\)\); cell\.appendChild\(renderSessions\(r\)\)/.test(pcode) && /qRange = qs\.get\('range'\) === 'season' \? 'season' : 'meso'/.test(pcode) && /\.rp-wkb\{[^}]*break-inside:avoid/.test(printHtml) && /\.rp-sl\.ind\{color:#5B21B6\}/.test(printHtml) && /HubPlanned\.recommendedPlan\(tplData, wi\)/.test(pcode) && /AdjCore\.effectiveDay/.test(pcode));
  const indSrc = read('fencing-hub/periodization/individual/index.html');
  check('Individual plan page: a "Print range" choice (Current mesocycle | Whole season) next to Print, in the athlete page and the list; the PDF url carries &range=', /function printUrl\(params\) \{ return listUrl\(\) \+ 'print\/\?' \+ params \+ '&range=' \+ printRange\(\); \}/.test(indSrc) && (indSrc.match(/rangeSelect\(function/g) || []).length === 2);
  check('print page source: read only - no set / update / delete / add / batch / transaction anywhere (classList.add is DOM only)', !/(?<!classList)\.(set|update|delete|add|commit)\s*\(/.test(pcode) && !/\.batch\s*\(|runTransaction/.test(pcode), (pcode.match(/(?<!classList)\.(set|update|delete|add|commit)\s*\(/g) || []));
  check('print page: A4 landscape @page, page-break rules (heading keep-with-next, rows never split, repeating table header, color-adjust exact, per-athlete footer + watermark rows)', /@page\{size:A4 landscape;margin:12mm\}/.test(printHtml) && /\.rp-h2\{[^}]*break-after:avoid/.test(printHtml) && /\.rp-t tr\{break-inside:avoid/.test(printHtml) && /\.rp-t thead\{display:table-header-group\}/.test(printHtml) && /print-color-adjust:exact/.test(printHtml) && /tfoot\{display:table-footer-group\}/.test(printHtml) && /rp-wmcell/.test(printHtml));
  console.log('test-individual-plans [' + tz + ']: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
