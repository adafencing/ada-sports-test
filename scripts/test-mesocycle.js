#!/usr/bin/env node
/**
 * Tests for the Mesocycle page (fencing-hub/periodization/mesocycle/index.html). Node built-ins only.
 *
 *   node scripts/test-mesocycle.js
 *
 * Runs the REAL pure functions extracted from the page, once under TZ=UTC and once under TZ=Europe/Budapest:
 *   - every function copied from the Season / Weekly plan page is character-for-character identical to its original
 *   - the phase targets (HUB_PHASE_TARGETS) and the phase objective texts equal ADA's PHASE_LOAD_TARGETS / PHASE_GUIDANCE
 *   - default block = the block containing this week, else the first upcoming one; block status Completed / Current x of n / Upcoming
 *   - the suggested-role rule, incl. competition weeks (Compete / Taper the week before / Maintain), prep+phys deload, precomp peak
 *   - week data: planned, executed (past + current weeks only), % of plan, events, priority of the week (read-only)
 *   - saving objective / notes writes ONLY mesocycles + updatedAt + updatedBy, changes ONLY that block's two text fields, uses the
 *     fresh array from the re-read, and is refused when updatedAt moved (conflict) or the block / template is gone
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');

if (!process.env.MS_TZ_CHILD) {
  let failed = 0;
  for (const tz of ['UTC', 'Europe/Budapest']) {
    const r = cp.spawnSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { MS_TZ_CHILD: '1', TZ: tz }), stdio: 'inherit' });
    if (r.status !== 0) failed++;
  }
  process.exit(failed ? 1 : 0);
}

const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
const scriptOf = (html, marker) => html.match(/<script>([\s\S]*?)<\/script>/g).map(x => x.replace(/<\/?script>/g, '')).filter(x => x.indexOf(marker) > -1)[0];
function pure(html, marker) {
  const js = scriptOf(html, marker), a = js.indexOf('var NUM_WEEKS'), b = js.indexOf('/* ───────── state');
  if (a < 0 || b < 0) throw new Error('pure section not found for ' + marker);
  const ctx = vm.createContext({ Number, Math, Date, String, Array, Object, JSON, parseInt, Promise });
  vm.runInContext(js.slice(a, b), ctx); return { ctx, js, src: js.slice(a, b) };
}
const mesoHtml = read('fencing-hub/periodization/mesocycle/index.html'), seasonHtml = read('fencing-hub/periodization/season/index.html'), weeksHtml = read('fencing-hub/periodization/weeks/index.html');
const M = pure(mesoHtml, 'MESOCYCLE VIEW'), S = pure(seasonHtml, 'SEASON TIMELINE'), W = pure(weeksHtml, 'WEEKLY PLAN EDITOR');
const m = M.ctx;
const desk = read('fencing/coach-desktop.html');

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log('FAIL  ' + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail))); } };
const tz = process.env.TZ;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function grabFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) return null;
  let j = src.indexOf('{', i), depth = 0;
  for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(i, j + 1); } }
  return null;
}

/* ───────── 1. copies are identical to their originals ───────── */
['pad', 'toISO', 'parseISO', 'daysBetween', 'seasonAnchor', 'weekStartDate', 'weekEndDate', 'weekIndexForDate', 'weeksForRange', 'normalizePhases', 'derivePhaseRuns',
 'deriveMesocycles', 'mesoMatches', 'derivePriority', 'effPrio', 'isStale', 'buildUpdate', 'runGuardedUpdate'].forEach(n => {
  const a = grabFn(M.src, n), b = grabFn(S.src, n);
  check('copy of the Season page function is identical: ' + n, !!a && a === b);
});
['planStats', 'docAU', 'athleteWeekTotals', 'categoryWeek', 'ratioOf', 'pctFlag'].forEach(n => {
  const a = grabFn(M.src, n), b = grabFn(W.src, n);
  check('copy of the Weekly plan page function is identical: ' + n, !!a && a === b);
});
['NUM_WEEKS', 'WEEK_START', 'DAY_KEYS', 'PHASES', 'PHASE_CODE', 'CAT_KEY', 'LOW_PCT', 'HIGH_PCT', 'RANKS'].forEach(n => {
  const mine = vm.runInContext('typeof ' + n + " === 'undefined' ? undefined : " + n, m);
  const src = n === 'LOW_PCT' || n === 'HIGH_PCT' ? W.ctx : S.ctx;
  const theirs = vm.runInContext('typeof ' + n + " === 'undefined' ? undefined : " + n, src);
  check('constant matches the original page: ' + n, mine !== undefined && eq(mine, theirs), [mine, theirs]);
});

/* ───────── 2. phase targets and objectives = ADA's ───────── */
const hubConst = vm.createContext({}); vm.runInContext(read('fencing-hub/assets/hub-constants.js'), hubConst);
const T = vm.runInContext('HUB_PHASE_TARGETS', hubConst);
const adaTargets = vm.runInContext(desk.slice(desk.indexOf('const PHASE_LOAD_TARGETS = {'), desk.indexOf('};', desk.indexOf('const PHASE_LOAD_TARGETS = {')) + 2).replace('const PHASE_LOAD_TARGETS', 'var X') + ';X', vm.createContext({}));
['off', 'prep', 'phys', 'precomp', 'comp', 'trans'].forEach(p => {
  const a = adaTargets[p], t = T[p];
  check('phase targets equal ADA (volume, intensity, weekly load text, sessions): ' + p, !!t && t.volume === a.volume && t.intensity === a.intensity && t.wtl === a.wtl && t.sessions === a.sessions, [t, a]);
  const nums = (a.wtl.match(/\d+/g) || []).map(Number), lo = nums.length === 2 ? nums[0] : 0, hi = nums.length === 2 ? nums[1] : nums[0];
  check('numeric range lo/hi matches the text ("' + a.wtl + '"): ' + p, t.lo === lo && t.hi === hi, [t.lo, t.hi, lo, hi]);
});
check('no other phase in HUB_PHASE_TARGETS', eq(Object.keys(T).sort(), Object.keys(adaTargets).sort()));
const i18n = read('fencing-hub/assets/hub-i18n.js');
const i18nCtx = vm.createContext({ window: { localStorage: { getItem() { return null; }, setItem() {} }, dispatchEvent() {} }, document: { documentElement: {}, readyState: 'complete', addEventListener() {}, querySelectorAll() { return []; } }, CustomEvent: class {}, Intl, console });
vm.runInContext(i18n + ';this.__S = HUB_STRINGS;', i18nCtx);
const STR = i18nCtx.__S;
const adaObj = {}; let om; const reObj = /^  (off|prep|phys|precomp|comp|trans): \{[\s\S]*?\n    objective:'((?:[^'\\]|\\.)*)'/gm;
while ((om = reObj.exec(desk))) adaObj[om[1]] = om[2].replace(/\\'/g, "'");
Object.keys(T).forEach(p => {
  check('English phase objective equals ADA PHASE_GUIDANCE.objective: ' + p, !!adaObj[p] && STR.en['per.meso.obj.' + p] === adaObj[p], [STR.en['per.meso.obj.' + p], adaObj[p]]);
  check('Arabic phase objective exists: ' + p, !!STR.ar['per.meso.obj.' + p]);
  const L = vm.runInContext('LEVELS', m);
  ['volume', 'intensity'].forEach(k => check('level word "' + T[p][k] + '" is translated (en + ar): ' + p + '.' + k, !!L[T[p][k]] && !!STR.en['per.meso.lvl.' + L[T[p][k]]] && !!STR.ar['per.meso.lvl.' + L[T[p][k]]]));
});

/* ───────── 3. block selection and status ───────── */
const B = (code, phase, s, e, extra) => Object.assign({ id: 'm_' + code, code, phase, startWeek: s, endWeek: e, objective: '', notes: '' }, extra || {});
const blocks = [B('GP-1', 'prep', 2, 7), B('SP-1', 'phys', 8, 12), B('PC-1', 'precomp', 13, 15), B('C-1', 'comp', 16, 20), B('T-1', 'trans', 21, 22)];
const pick = cw => m.pickDefaultBlock(blocks, cw);
check('default block: the block containing this week', pick(2).code === 'GP-1' && pick(7).code === 'GP-1' && pick(8).code === 'SP-1' && pick(15).code === 'PC-1' && pick(22).code === 'T-1');
check('default block before the season (week < 0) = the first block', pick(-3).code === 'GP-1' && pick(0).code === 'GP-1' && pick(1).code === 'GP-1');
check('default block in a gap (a week with no block) = the first upcoming block', pick(2) && m.pickDefaultBlock([B('A', 'prep', 0, 3), B('B', 'comp', 8, 10)], 5).code === 'B');
check('default block after the last block = the last block', pick(30).code === 'T-1' && pick(51).code === 'T-1');
check('default block of an unsorted list and of an empty list', m.pickDefaultBlock(blocks.slice().reverse(), 9).code === 'SP-1' && m.pickDefaultBlock([], 3) === null);
check('status Completed (after the block)', eq(m.blockStatus(blocks[0], 8), { kind: 'completed', x: 6, n: 6 }), m.blockStatus(blocks[0], 8));
check('status Current x of n (first, middle, last week)', eq(m.blockStatus(blocks[0], 2), { kind: 'current', x: 1, n: 6 }) && eq(m.blockStatus(blocks[0], 4), { kind: 'current', x: 3, n: 6 }) && eq(m.blockStatus(blocks[0], 7), { kind: 'current', x: 6, n: 6 }));
check('status Upcoming (before the block, and before the season)', m.blockStatus(blocks[1], 7).kind === 'upcoming' && m.blockStatus(blocks[0], -2).kind === 'upcoming');
check('status after the season (week 60) = Completed for every block', blocks.every(b => m.blockStatus(b, 60).kind === 'completed'));
check('findBlock: by id, by code, ids win over codes, unknown / empty = null', m.findBlock(blocks, 'm_SP-1').code === 'SP-1' && m.findBlock(blocks, 'PC-1').id === 'm_PC-1' && m.findBlock(blocks, 'nope') === null && m.findBlock(blocks, '') === null && m.findBlock(blocks, null) === null &&
  m.findBlock([B('X', 'prep', 0, 1, { id: 'Y' }), B('Y', 'comp', 2, 3, { id: 'Z' })], 'Y').code === 'X');
const phases = Array(52).fill('none'); for (let w = 0; w < 52; w++) phases[w] = w < 2 ? 'off' : w < 10 ? 'prep' : w < 15 ? 'phys' : w < 18 ? 'precomp' : w < 23 ? 'comp' : w < 25 ? 'trans' : 'none';
const sug = m.deriveMesocycles(phases);
check('suggested blocks come from the phases and have no id', sug.length > 3 && sug.every(b => !b.id) && m.displayBlocks(null, phases).mode === 'suggested' && eq(m.displayBlocks([], phases).blocks, sug));
const savedOk = m.deriveMesocycles(phases).map((b, i) => Object.assign({ id: 's' + i, objective: '', notes: '' }, b));
const dsp = m.displayBlocks(savedOk.slice().reverse(), phases);
check('saved blocks are shown (sorted) and flagged when they do not match the phases', dsp.mode === 'saved' && !dsp.mismatch && dsp.blocks[0].startWeek === 0 && m.displayBlocks(savedOk.slice(1), phases).mismatch === true);
check('block keys: id when saved, code when suggested', m.blockKey(savedOk[0]) === 's0' && m.blockKey(sug[0]) === sug[0].code && m.blockKey(null) === '');

/* ───────── 4. suggested role ───────── */
const roles = (b, comps) => { const cws = m.compWeekSet(comps || [], '2026-03-01'); const out = []; for (let w = b.startWeek; w <= b.endWeek; w++) out.push(m.suggestedRole(b, w, cws)); return out.join(','); };
check('prep block of 6 weeks: Build x5, last week Deload', roles(B('GP', 'prep', 0, 5)) === 'build,build,build,build,build,deload');
check('phys block of 4 weeks: Build x3, last week Deload', roles(B('SP', 'phys', 10, 13)) === 'build,build,build,deload');
check('prep / phys block of 3 weeks (< 4): all Build, no Deload', roles(B('GP', 'prep', 0, 2)) === 'build,build,build' && roles(B('SP', 'phys', 5, 6)) === 'build,build');
check('precomp: Taper, the last week Peak', roles(B('PC', 'precomp', 13, 16)) === 'taper,taper,taper,peak' && roles(B('PC', 'precomp', 13, 13)) === 'peak');
check('trans and off blocks: Recover in every week', roles(B('T', 'trans', 21, 23)) === 'recover,recover,recover' && roles(B('OFF', 'off', 0, 1)) === 'recover,recover');
const wkDay = (w, d) => { const a = new Date(2026, 2, 1 + w * 7 + d); return a.getFullYear() + '-' + String(a.getMonth() + 1).padStart(2, '0') + '-' + String(a.getDate()).padStart(2, '0'); };   // 2026-03-01 is a Sunday
const comps = [{ startDate: wkDay(32, 3) }, { startDate: wkDay(35, 6) }];
check('comp block: week with a competition = Compete, the week before = Taper, otherwise Maintain', roles(B('C', 'comp', 30, 35), comps) === 'maintain,taper,compete,maintain,taper,compete', roles(B('C', 'comp', 30, 35), comps));
check('comp block without competitions: Maintain in every week', roles(B('C', 'comp', 30, 32), []) === 'maintain,maintain,maintain');
check('comp: a competition in the NEXT block makes the last week a Taper', roles(B('C', 'comp', 30, 33), [{ startDate: wkDay(34, 0) }]) === 'maintain,maintain,maintain,taper');
check('comp: a competition spanning Sat -> Sun marks both weeks Compete (and the week before Taper)', roles(B('C', 'comp', 30, 34), [{ startDate: wkDay(32, 6), endDate: wkDay(33, 0) }]) === 'maintain,taper,compete,compete,maintain');
check('comp: back-to-back competition weeks are all Compete (Compete wins over Taper)', roles(B('C', 'comp', 30, 33), [{ startDate: wkDay(31, 2) }, { startDate: wkDay(32, 2) }]) === 'taper,compete,compete,maintain');
check('comp: competition without a date is ignored', roles(B('C', 'comp', 30, 31), [{ title: 'x' }]) === 'maintain,maintain');
check('competition weeks = Sunday-Saturday overlap (Saturday and Sunday of the same competition week)', eq(Object.keys(m.compWeekSet([{ startDate: wkDay(4, 6) }], '2026-03-01')), ['4']) && eq(Object.keys(m.compWeekSet([{ startDate: wkDay(5, 0) }], '2026-03-01')), ['5']));

/* ───────── 5. week data (cards + chart) ───────── */
const START = '2026-03-01';
const dayISO = (w, d) => wkDay(w, d);
const todayISO = dayISO(10, 3);                                        // Wednesday of week 10 -> current week 10
const micro = {}; for (let w = 8; w <= 12; w++) if (w !== 11) micro[w] = m.planStats({ Mon: [{ duration: 60, rpe: 5 }], Thu: [{ duration: 40 + w, rpe: 7 }] });
const execMap = { 8: { au: 600, n: 2, N: 3 }, 9: { au: 3000, n: 3, N: 3 }, 10: { au: 100, n: 1, N: 3 } };
const notes = { 9: { weekPriority: 'Build speed' }, 10: { weekPriority: 7 } };
const bw = m.blockWeeks({ block: B('SP-1', 'phys', 8, 12), start: START, competitions: [{ id: 'c1', title: 'Open', startDate: dayISO(12, 5), importance: 5, priority: 'A' }, { id: 'c2', title: 'Early', startDate: dayISO(9, 1), importance: 2 }],
  camps: [{ id: 'k1', title: 'Camp', startDate: dayISO(9, 0), endDate: dayISO(9, 4) }], micro, notes, execFor: w => execMap[w] || { au: null, n: 0, N: 3 }, today: todayISO });
check('one data object per week of the block, W9..W13 (0-based 8..12)', bw.length === 5 && bw[0].w === 8 && bw[4].w === 12);
check('week dates are Sunday-Saturday (7 days) and follow each other', bw.every((x, i) => new Date(x.start + 'T12:00:00').getDay() === 0 && new Date(x.end + 'T12:00:00').getDay() === 6 && (i === 0 || new Date(x.start + 'T12:00:00') - new Date(bw[i - 1].end + 'T12:00:00') === 86400000)), bw.map(x => x.start));
check('planned = ADA weekly calculation; a week without a microcycle has no planned numbers', bw[0].planned.load === 60 * 5 + 48 * 7 && bw[0].planned.minutes === 108 && bw[3].planned === null);
check('executed only for past and current weeks (the future week has none), % of plan and flag', bw[0].exec.au === 600 && bw[1].exec.au === 3000 && bw[2].exec.au === 100 && bw[3].exec === null && bw[4].exec === null);
check('% of plan: 600/636 = 94% (no flag), 3000/ 639 high, 100/ 640 low, none when not planned or not executed',
  Math.round(bw[0].ratio * 100) === 94 && bw[0].flag === '' && bw[1].flag === 'high' && bw[2].flag === 'low' && bw[3].ratio === null && bw[4].ratio === null, bw.map(x => [x.ratio, x.flag]));
check('current week flagged once; later weeks are future', bw.filter(x => x.current).length === 1 && bw[2].current && !bw[2].future && bw[3].future && bw[4].future && !bw[0].future);
check('priority of the week comes from weekNotes (strings only), empty otherwise', bw[1].priority === 'Build speed' && bw[2].priority === '' && bw[0].priority === '');
check('events per week: competitions with A/B/C (stored or derived) and camps', bw[1].events.length === 2 && bw[1].events.some(e => e.kind === 'comp' && e.p === 'B') && bw[1].events.some(e => e.kind === 'camp') && bw[4].events.length === 1 && bw[4].events[0].p === 'A' && bw[0].events.length === 0);
check('roles on the cards: phys block of 5 weeks -> Build x4, Deload', bw.map(x => x.role).join() === 'build,build,build,build,deload');
check('block weeks keep the Sunday week mapping under DST (every week of a Mar-Mar season, start/end 6 days apart)', (() => { const out = []; for (let w = 0; w < 52; w++) { const x = m.blockWeeks({ block: B('Z', 'prep', w, w), start: '2026-03-04', competitions: [], camps: [], micro: {}, notes: {}, execFor: null, today: '2026-01-01' })[0]; out.push(m.daysBetween(m.parseISO(x.start), m.parseISO(x.end)) === 6 && m.parseISO(x.start).getDay() === 0); } return out.every(Boolean); })());
const evs = m.blockEvents(B('SP-1', 'phys', 8, 12), [{ title: 'B', startDate: dayISO(12, 5) }, { title: 'A', startDate: dayISO(9, 1) }, { title: 'out', startDate: dayISO(14, 1) }, { title: 'nodate' }], [{ title: 'K', startDate: dayISO(7, 6), endDate: dayISO(8, 0) }, { title: 'far', startDate: dayISO(30, 0) }], START);
check('events in the block: competitions + camps touching its weeks, date order; others excluded', eq(evs.comps.map(c => c.title), ['A', 'B']) && eq(evs.camps.map(c => c.title), ['K']), evs);
check('chart top value is a round number >= 1000', m.niceMax(0) === 1000 && m.niceMax(1001) === 1500 && m.niceMax(3400 * 1.05) === 4000 && m.niceMax(3500) === 3500);

/* ───────── 6. saving objective / notes ───────── */
const code = h => h.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');   // source without comments
function fakeRef(data) {
  const calls = { get: 0, update: [], tx: 0, retries: 0 }; let doc = data === null ? null : JSON.parse(JSON.stringify(data)), committing = false;
  const ref = { calls, get: async () => { calls.get++; return { exists: !!doc, data: () => JSON.parse(JSON.stringify(doc)) }; },
    update: async u => { if (!committing) throw new Error('direct update() outside a transaction'); calls.update.push(JSON.parse(JSON.stringify(u))); if (calls.fail) throw new Error('boom'); Object.assign(doc, JSON.parse(JSON.stringify(u))); } };
  /* a transaction like Firestore's: reads inside the callback, writes staged and applied at commit, a throw aborts; calls.concurrent = an updatedAt
     another writer sets after the first attempt's reads -> the callback is re-run (as Firestore does) */
  ref.db = { runTransaction: async fn => {
    for (let attempt = 0; attempt < 5; attempt++) {
      calls.tx++; const staged = [];
      await fn({ get: r => r.get(), update: (r, u) => { staged.push([r, u]); } });
      if (calls.concurrent && attempt === 0) { doc.updatedAt = calls.concurrent; calls.concurrent = null; calls.retries++; continue; }
      committing = true; try { for (const [r, u] of staged) await r.update(u); } finally { committing = false; }
      return;
    }
  } };
  return ref;
}
const saved = [B('GP-1', 'prep', 0, 4, { objective: 'old a', notes: 'n a', custom: { keep: [1, 2] } }), B('SP-1', 'phys', 5, 9, { objective: 'old b', notes: 'n b' }), B('PC-1', 'precomp', 10, 12)];
const tplDoc = { name: 'Senior Plan', team: 'Senior', updatedAt: 'T0', weekPhases: ['prep'], weekEvents: { 3: { type: 'comp' } }, competitions: [{ id: 'c' }], camps: [], mesocycles: saved };
(async () => {
  let ref = fakeRef(tplDoc), r = await m.saveBlockText(ref.db, ref, 'T0', 'u1', 'm_SP-1', 'new objective', 'new notes', '2026-12-12T10:00:00.000Z');
  check('save ok: one update with exactly mesocycles + updatedAt + updatedBy', r.ok && ref.calls.update.length === 1 && eq(Object.keys(ref.calls.update[0]).sort(), ['mesocycles', 'updatedAt', 'updatedBy']) && ref.calls.update[0].updatedAt === '2026-12-12T10:00:00.000Z' && ref.calls.update[0].updatedBy === 'u1', ref.calls.update[0] && Object.keys(ref.calls.update[0]));
  const w = ref.calls.update[0].mesocycles;
  check('only the edited block changed, and only its objective + notes', w.length === 3 && eq(w[0], saved[0]) && eq(w[2], saved[2]) && w[1].objective === 'new objective' && w[1].notes === 'new notes' && eq(Object.assign({}, w[1], { objective: saved[1].objective, notes: saved[1].notes }), saved[1]), w[1]);
  check('weekPhases / weekEvents / competitions / camps / name are never written', !('weekPhases' in ref.calls.update[0]) && !('weekEvents' in ref.calls.update[0]) && !('competitions' in ref.calls.update[0]) && !('camps' in ref.calls.update[0]) && !('name' in ref.calls.update[0]));
  check('the result carries the new array and the new updatedAt (the page keeps both)', r.blocks.length === 3 && r.update.updatedAt === '2026-12-12T10:00:00.000Z');
  ref = fakeRef(Object.assign({}, tplDoc, { updatedAt: 'T1' })); r = await m.saveBlockText(ref.db, ref, 'T0', 'u1', 'm_SP-1', 'x', 'y', 'now');
  check('conflict: the template changed since the page loaded it -> refused, nothing written', !r.ok && r.reason === 'conflict' && ref.calls.update.length === 0);
  ref = fakeRef(tplDoc); ref.calls.concurrent = 'T-other'; r = await m.saveBlockText(ref.db, ref, 'T0', 'u1', 'm_SP-1', 'x', 'y', 'now');
  check('conflict detected INSIDE the transaction: another save lands during it -> the callback re-runs, aborts, nothing is written', !r.ok && r.reason === 'conflict' && ref.calls.update.length === 0 && ref.calls.tx === 2 && ref.calls.retries === 1, [r, ref.calls.tx]);
  ref = fakeRef(tplDoc); r = await m.saveBlockText(ref.db, ref, 'T0', 'u1', 'm_SP-1', 'x', 'y', 'now');
  check('a normal save is one transaction, one read inside it, one update (tx.update only)', r.ok && ref.calls.tx === 1 && ref.calls.get === 1 && ref.calls.update.length === 1);
  ref = fakeRef(Object.assign({}, tplDoc, { updatedAt: undefined })); r = await m.saveBlockText(ref.db, ref, null, 'u1', 'm_SP-1', 'x', 'y', 'now');
  check('template without updatedAt (never saved by ADA/hub): loaded null = still null -> allowed', r.ok && ref.calls.update.length === 1);
  ref = fakeRef(Object.assign({}, tplDoc, { updatedAt: 'T1' })); r = await m.saveBlockText(ref.db, ref, null, 'u1', 'm_SP-1', 'x', 'y', 'now');
  check('page loaded no updatedAt but the template has one now -> conflict', !r.ok && r.reason === 'conflict');
  ref = fakeRef(null); r = await m.saveBlockText(ref.db, ref, 'T0', 'u1', 'm_SP-1', 'x', 'y', 'now');
  check('template deleted -> refused (missing), nothing written', !r.ok && r.reason === 'missing' && ref.calls.update.length === 0);
  ref = fakeRef(Object.assign({}, tplDoc, { mesocycles: [saved[0], saved[2]] })); r = await m.saveBlockText(ref.db, ref, 'T0', 'u1', 'm_SP-1', 'x', 'y', 'now');
  check('the block no longer exists in the fresh template -> refused, nothing written', !r.ok && r.reason === 'block' && ref.calls.update.length === 0);
  ref = fakeRef(Object.assign({}, tplDoc, { mesocycles: undefined })); r = await m.saveBlockText(ref.db, ref, 'T0', 'u1', 'm_SP-1', 'x', 'y', 'now');
  check('template without saved blocks -> refused (block), nothing written', !r.ok && r.reason === 'block' && ref.calls.update.length === 0);
  const fresh = [Object.assign({}, saved[0], { objective: 'edited elsewhere, same updatedAt' }), saved[1], saved[2]];
  ref = fakeRef(Object.assign({}, tplDoc, { mesocycles: fresh })); r = await m.saveBlockText(ref.db, ref, 'T0', 'u1', 'm_SP-1', 'x', 'y', 'now');
  check('the write is built from the FRESH array of the re-read, not from what the page loaded', r.ok && ref.calls.update[0].mesocycles[0].objective === 'edited elsewhere, same updatedAt');
  ref = fakeRef(tplDoc); r = await m.saveBlockText(ref.db, ref, 'T0', 'u1', 'm_SP-1', 'x'.repeat(201), 'y', 'now');
  check('objective > 200 characters -> refused before anything is read or written', !r.ok && r.reason === 'tooLong' && ref.calls.get === 0 && ref.calls.update.length === 0);
  ref = fakeRef(tplDoc); r = await m.saveBlockText(ref.db, ref, 'T0', 'u1', 'm_SP-1', 'x'.repeat(200), 'y'.repeat(1000), 'now');
  check('objective 200 and notes 1000 characters (the limits) are accepted', r.ok);
  ref = fakeRef(tplDoc); r = await m.saveBlockText(ref.db, ref, 'T0', 'u1', 'm_SP-1', 'x', 'y'.repeat(1001), 'now');
  check('notes > 1000 characters -> refused', !r.ok && r.reason === 'tooLong' && ref.calls.update.length === 0);
  ref = fakeRef(tplDoc); r = await m.saveBlockText(ref.db, ref, 'T0', 'u1', 'm_SP-1', '', '', 'now');
  check('clearing both texts is a valid save (empty strings, block kept)', r.ok && ref.calls.update[0].mesocycles[1].objective === '' && ref.calls.update[0].mesocycles[1].code === 'SP-1');
  ref = fakeRef(tplDoc); ref.calls.fail = true; r = await m.saveBlockText(ref.db, ref, 'T0', 'u1', 'm_SP-1', 'x', 'y', 'now');
  check('a failing update is reported as an error (not as success)', !r.ok && r.reason === 'error' && /boom/.test(r.err.message));
  const sg = m.applyBlockText(sug, 'anything', 'o', 'n');
  check('suggested blocks have no id: nothing can be saved against them', !sg.ok && sg.reason === 'block');
  check('both pages write only through tx.update() inside runGuardedUpdate (no direct ref.update / set / add / delete, no read outside the transaction)', [mesoHtml, seasonHtml].every(h => { const j = code(scriptOf(h, h === mesoHtml ? 'MESOCYCLE VIEW' : 'SEASON TIMELINE')); return (j.match(/tx\.update\(/g) || []).length === 1 && !/(?<!tx)\.update\(/.test(j) && !/\.(set|add|delete)\(/.test(j.slice(j.indexOf('/* ───────── state'))) && !/ref\.get\(\)/.test(j); }));
  check('the page only ever calls update() with this one function (no set / delete / add of templates or microcycles)', !/\.(set|add|delete)\(/.test(code(M.js).slice(code(M.js).indexOf('var user = null'))) && (code(M.js).match(/\.update\(/g) || []).length === 1);
  check('the page does not read or write athlete plans, overrides or checkins of other roles it should not (no athletePlans / athleteSeasonOverrides)', !/athletePlans|athleteSeasonOverrides/.test(M.js));

  console.log('[' + tz + '] test-mesocycle: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
