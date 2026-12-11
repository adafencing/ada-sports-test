#!/usr/bin/env node
/**
 * Tests for the fencing recommended weekly plan (fencing/coach-desktop.html): the REAL FENCING_WEEK_PATTERNS data and the
 * pure buildWeekPlan() are extracted from the page and run under TZ=UTC and TZ=Europe/Budapest. Node built-ins only.
 *
 *   node scripts/test-fencing-weekplan.js
 *
 * Covers: a normal week per phase (sessions and weekly AU match the agreed table), Mon + Thu the heaviest days, Fri rest / Sat
 * recovery, a Fri-Sun competition across two weeks, a mid-week competition, back-to-back events, a competition on the
 * season's first and last day, a competition in a phase-none week, double-day labels, and that nothing but the generator's own
 * output is touched (the function is pure: inputs are not mutated).
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');

if (!process.env.WP_TZ_CHILD) {
  let failed = 0;
  for (const tz of ['UTC', 'Europe/Budapest']) {
    const r = cp.spawnSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { WP_TZ_CHILD: '1', TZ: tz }), stdio: 'inherit' });
    if (r.status !== 0) failed++;
  }
  process.exit(failed ? 1 : 0);
}

const src = fs.readFileSync(path.resolve(__dirname, '..', 'fencing/coach-desktop.html'), 'utf8');
function grabFn(name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('function not found: ' + name);
  let j = src.indexOf('{', i), depth = 0;
  for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}' && --depth === 0) break; }
  return src.slice(i, j + 1);
}
function grabConst(name) {                      // `const NAME = ...;` up to the first line that is just `};` (objects) or the line end
  const i = src.indexOf('const ' + name + ' =');
  if (i < 0) throw new Error('const not found: ' + name);
  const eol = src.indexOf('\n', i);
  const line = src.slice(i, eol);
  if (/;\s*(\/\/.*)?$/.test(line)) return line;
  return src.slice(i, src.indexOf('\n};', i) + 3);
}
const code = ['const DAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];', 'const REST_DAY', 'const SAT_RECOVERY', 'const FENCING_WEEK_PATTERNS', 'const ACTIVE_WEEK_PATTERN', 'const COMP_OVERRIDE_SESSIONS']
  .map(n => n.startsWith('const DAYS') ? n : grabConst(n.slice(6))).join('\n') + '\n' + ['planIsoAdd', 'planPlusDay', 'buildWeekPlan'].map(grabFn).join('\n') + '\nthis.P = FENCING_WEEK_PATTERNS; this.ACTIVE = ACTIVE_WEEK_PATTERN; this.build = buildWeekPlan; this.COS = COMP_OVERRIDE_SESSIONS;';
const ctx = vm.createContext({ Math, Date, String, Array, Object, parseInt });
vm.runInContext(code, ctx);
const { P, ACTIVE, build } = ctx;
const PAT = P[ACTIVE];

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log('FAIL  ' + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail))); } };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const au = s => s.reduce((t, x) => t + x.duration * x.rpe, 0);
const dayAU = (plan, d) => au(plan[d]);
const weekAU = plan => DAYS.reduce((t, d) => t + dayAU(plan, d), 0);
const summary = plan => DAYS.map(d => plan[d].map(s => (s.type === 'rest' ? 'rest' : s.type + ':' + s.label + ':' + s.duration + '/' + s.rpe)).join('+')).join(' | ');
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const SUN0 = new Date(2026, 2, 1);                       // Sunday 2026-03-01 (week 0); DST changes fall on 2026-03-29 (Budapest)
const wk = w => addDays(SUN0, w * 7);
const dayISO = (w, i) => iso(addDays(wk(w), i));
const gen = (phase, w, comps) => build(PAT, phase, wk(w), comps || [], c => c.priority);

/* ───────── a normal week per phase: the agreed table ───────── */
const EXPECT = { prep: 3390, phys: 3165, precomp: 2090, comp: 1580, trans: 950, off: 0 };
Object.keys(EXPECT).forEach(ph => {
  const p = gen(ph, 3);
  check(ph + ': weekly AU = ' + EXPECT[ph], weekAU(p) === EXPECT[ph], weekAU(p));
  check(ph + ': day order Sun..Sat, Fri = rest', Object.keys(p).join() === DAYS.join() && p.Fri.length === 1 && p.Fri[0].type === 'rest');
  check(ph + ': Sat = ' + (ph === 'off' ? 'rest' : 'recovery 40/2'), ph === 'off' ? p.Sat[0].type === 'rest' : (p.Sat.length === 1 && p.Sat[0].type === 'recovery' && p.Sat[0].duration === 40 && p.Sat[0].rpe === 2));
  if (ph !== 'off') {
    const others = DAYS.filter(d => d !== 'Mon' && d !== 'Thu').map(d => dayAU(p, d));
    check(ph + ': Mon and Thu are strictly the heaviest days (no ties)', Math.min(dayAU(p, 'Mon'), dayAU(p, 'Thu')) > Math.max.apply(null, others), DAYS.map(d => dayAU(p, d)));
  }
  check(ph + ': every generated session is recommended:true with an id (rest placeholders aside)', DAYS.every(d => p[d].every(s => s.recommended === true && s.id)));
});
check('prep exact sessions', summary(gen('prep', 3)) === 'technical:AM Speed:40/7+technical:PM Technical:60/5 | strength:AM Strength:60/7+technical:PM Technical:90/6 | technical:Technical:60/4 | conditioning:AM Conditioning:45/6+technical:PM Technical:60/5 | strength:AM Strength:60/7+tactical:PM Tactical:90/6 | rest | recovery:Recovery:40/2', summary(gen('prep', 3)));
check('phys exact sessions', summary(gen('phys', 3)) === 'technical:AM Speed:40/8+technical:PM Technical:45/6 | strength:AM Strength:50/8+tactical:PM Tactical:60/7 | technical:Technical:40/5 | conditioning:AM Conditioning:40/7+technical:PM Technical:45/6 | strength:AM Strength:50/8+tactical:PM Tactical / bouting:75/7 | rest | recovery:Recovery:40/2', summary(gen('phys', 3)));
check('precomp exact sessions', summary(gen('precomp', 3)) === 'technical:Technical / speed:45/7 | technical:AM Speed / power:30/8+tactical:PM Tactical:60/8 | technical:Technical:45/5 | tactical:Tactical:45/6 | tactical:Tactical / bouting:60/8 | rest | recovery:Recovery:40/2', summary(gen('precomp', 3)));
check('comp (quiet week) exact sessions; no competition baked in', summary(gen('comp', 3)) === 'technical:Technical / speed:45/6 | tactical:Tactical:60/7 | technical:Technical:45/5 | tactical:Tactical:45/6 | match:Bouting:45/7 | rest | recovery:Recovery:40/2' && !JSON.stringify(gen('comp', 3)).includes('competition'), summary(gen('comp', 3)));
check('trans exact sessions', summary(gen('trans', 3)) === 'technical:Technical:50/4 | conditioning:Conditioning:45/5 | recovery:Recovery:40/2 | conditioning:Conditioning:35/4 | technical:Technical / games:45/5 | rest | recovery:Recovery:40/2', summary(gen('trans', 3)));
check('pattern is data: only rhythm "5+1" for now, every phase has all 7 day keys', Object.keys(P).join() === '5+1' && ['prep', 'phys', 'precomp', 'comp', 'trans', 'off'].every(ph => DAYS.every(d => Array.isArray(PAT[ph][d]) && PAT[ph][d].length > 0)));
check('phase none / missing: all-rest placeholder (as before)', DAYS.every(d => gen('none', 3)[d].length === 1 && gen('none', 3)[d][0].type === 'rest' && gen('none', 3)[d][0].id === 'rest' && gen('none', 3)[d][0].recommended === false) && weekAU(gen(undefined, 3)) === 0);
check('generator output is independent per call (editing one plan never edits the pattern)', (() => { const a = gen('prep', 3); a.Mon[0].duration = 999; return PAT.prep.Mon[0].duration === 60 && gen('prep', 3).Mon[0].duration === 60; })());

/* ───────── competition overrides ───────── */
const C = (title, s, e, pr) => ({ title: title, startDate: s, endDate: e, priority: pr });
const typesOf = (plan) => DAYS.map(d => plan[d].map(s => s.type + (s.label ? ':' + s.label : '')).join('+')).join(' | ');

// Fri-Sun event: Fri/Sat in week 3, Sunday in week 4 (+ Monday recovery in week 4, Thursday activation in week 3)
const fs3 = C('Doha Open', dayISO(3, 5), dayISO(4, 0), 'A');
const w3 = gen('comp', 3, [fs3]), w4 = gen('comp', 4, [fs3]);
check('Fri-Sun event, week N: Fri + Sat are competition days labelled with title + priority; Thursday is Activation',
  w3.Fri.length === 1 && w3.Fri[0].type === 'competition' && w3.Fri[0].label === 'Doha Open (A)' && w3.Fri[0].duration === 120 && w3.Fri[0].rpe === 10 && w3.Sat[0].type === 'competition' && w3.Sat[0].label === 'Doha Open (A)' && w3.Thu.length === 1 && w3.Thu[0].type === 'technical' && w3.Thu[0].label === 'Activation' && w3.Thu[0].duration === 30 && w3.Thu[0].rpe === 5, typesOf(w3));
check('Fri-Sun event, week N+1: Sunday competition, Monday Recovery, rest of the week follows the phase pattern',
  w4.Sun[0].type === 'competition' && w4.Sun[0].label === 'Doha Open (A)' && w4.Mon.length === 1 && w4.Mon[0].type === 'recovery' && w4.Mon[0].duration === 40 && w4.Mon[0].rpe === 2 && typesOf(w4).split(' | ').slice(2).join(' | ') === typesOf(gen('comp', 4)).split(' | ').slice(2).join(' | '), typesOf(w4));
check('Fri-Sun event: week N keeps its Sun..Wed base sessions', typesOf(w3).split(' | ').slice(0, 4).join(' | ') === typesOf(gen('comp', 3)).split(' | ').slice(0, 4).join(' | '));
check('activation / recovery / competition replace even a double day (prep Mon is AM+PM -> one session)', (() => { const c = C('X', dayISO(3, 2), dayISO(3, 2), 'B'); const p = gen('prep', 3, [c]); return p.Mon.length === 1 && p.Mon[0].label === 'Activation' && p.Tue[0].type === 'competition' && p.Wed.length === 1 && p.Wed[0].type === 'recovery' && p.Thu.length === 2; })());
check('activation replaces a rest day (event on Saturday -> Friday rest becomes Activation)', (() => { const p = gen('prep', 3, [C('Sat Cup', dayISO(3, 6), dayISO(3, 6), 'C')]); return p.Fri[0].label === 'Activation' && p.Sat[0].label === 'Sat Cup (C)'; })());

// mid-week competition (single day, Wednesday)
const mid = gen('precomp', 3, [C('Mid Cup', dayISO(3, 3), dayISO(3, 3), 'B')]);
check('mid-week one-day event: Tue Activation, Wed competition, Thu Recovery, the rest is the base pattern',
  mid.Tue[0].label === 'Activation' && mid.Wed[0].type === 'competition' && mid.Wed[0].label === 'Mid Cup (B)' && mid.Thu[0].type === 'recovery' && summary(mid).split(' | ')[0] === summary(gen('precomp', 3)).split(' | ')[0] && mid.Fri[0].type === 'rest' && mid.Sat[0].type === 'recovery', typesOf(mid));
check('weekly AU of the mid-week event week = Sun + Mon + 1200 + 150 + 80 + 0 + 80 (precomp base)', weekAU(mid) === dayAU(gen('precomp', 3), 'Sun') + dayAU(gen('precomp', 3), 'Mon') + 1200 + 150 + 80 + 0 + 80, weekAU(mid));

// multi-day event inside one week: Tue-Wed
const tw = gen('comp', 3, [C('Two Day', dayISO(3, 2), dayISO(3, 3), 'A')]);
check('two-day event: Mon Activation, Tue + Wed competition, Thu Recovery (no activation/recovery in between)', tw.Mon[0].label === 'Activation' && tw.Tue[0].type === 'competition' && tw.Wed[0].type === 'competition' && tw.Thu[0].type === 'recovery' && tw.Thu.length === 1, typesOf(tw));

// back-to-back events: A ends Tue, B starts Wed -> competition days win over recovery/activation
const a1 = C('First', dayISO(3, 1), dayISO(3, 2), 'A'), b1 = C('Second', dayISO(3, 3), dayISO(3, 4), 'B');
const bb = gen('comp', 3, [a1, b1]);
check('back-to-back events (Mon-Tue, Wed-Thu): every day keeps its own event label; no recovery or activation day in between; Sunday Activation, Friday Recovery', bb.Mon[0].label === 'First (A)' && bb.Tue[0].label === 'First (A)' && bb.Wed[0].label === 'Second (B)' && bb.Thu[0].label === 'Second (B)' && [bb.Mon, bb.Tue, bb.Wed, bb.Thu].every(x => x.length === 1 && x[0].type === 'competition') && bb.Sun[0].label === 'Activation' && bb.Fri[0].type === 'recovery' && bb.Fri.length === 1, typesOf(bb));
check('back-to-back events: input order does not change the result', typesOf(gen('comp', 3, [b1, a1])) === typesOf(bb));
// one free day between events: that day is both "after A" and "before B" -> Activation
const gap = gen('comp', 3, [C('A1', dayISO(3, 1), dayISO(3, 1), 'A'), C('B1', dayISO(3, 3), dayISO(3, 3), 'B')]);
check('one free day between two events: it is Activation (before the next event), never rest or two markers', gap.Tue.length === 1 && gap.Tue[0].label === 'Activation', typesOf(gap));
// overlapping events: both labels on the shared days
const ov = gen('comp', 3, [C('Alpha', dayISO(3, 1), dayISO(3, 3), 'A'), C('Beta', dayISO(3, 3), dayISO(3, 5), 'B')]);
check('overlapping events: the shared day is ONE competition session labelled with both events, the first one first', ov.Wed.length === 1 && ov.Wed[0].type === 'competition' && ov.Wed[0].label === 'Alpha (A) + Beta (B)' && ov.Tue[0].label === 'Alpha (A)' && ov.Thu[0].label === 'Beta (B)' && ov.Fri[0].label === 'Beta (B)' && ov.Sat[0].type === 'recovery', typesOf(ov));
check('an event without priority or endDate: label is just the title, single day', (() => { const p = gen('comp', 3, [{ title: 'Bare', startDate: dayISO(3, 3) }]); return p.Wed[0].label === 'Bare' && p.Tue[0].label === 'Activation' && p.Thu[0].type === 'recovery'; })());

// season edges: first day (Sunday of week 0) and last day (Saturday of week 51)
const first = C('Opener', dayISO(0, 0), dayISO(0, 0), 'A'), last = C('Closer', dayISO(51, 6), dayISO(51, 6), 'C');
const f0 = gen('prep', 0, [first]), f1 = gen('prep', 1, [first]);
check('competition on the season\'s first day (week 0 Sunday): competition on Sun, Monday Recovery; the activation day lies before the season and is not generated', f0.Sun[0].type === 'competition' && f0.Mon[0].type === 'recovery' && f0.Wed.length === 2 && f1.Sun.length === 2, typesOf(f0));
const l51 = gen('prep', 51, [last]), l52 = gen('prep', 52, [last]);
check('competition on the season\'s last day (week 51 Saturday): Friday Activation, Saturday competition; the recovery day lies after the season (week 52 Sunday would hold it)', l51.Fri[0].label === 'Activation' && l51.Sat[0].label === 'Closer (C)' && l52.Sun[0].type === 'recovery', typesOf(l51));
check('week with no event nearby is exactly the base pattern even when other weeks have events', summary(gen('prep', 10, [first, last])) === summary(gen('prep', 10)));

// phase none
const none = gen('none', 3, [C('Off-plan', dayISO(3, 4), dayISO(3, 4), 'B')]);
check('phase-none week: the competition overrides still apply (Wed Activation, Thu competition, Fri Recovery) and every other day is the rest placeholder', none.Wed[0].label === 'Activation' && none.Thu[0].label === 'Off-plan (B)' && none.Fri[0].type === 'recovery' && ['Sun', 'Mon', 'Tue', 'Sat'].every(d => none[d].length === 1 && none[d][0].type === 'rest'), typesOf(none));
check('off-season week with an event: passive rest except the event days', (() => { const p = gen('off', 3, [C('Off Cup', dayISO(3, 3), dayISO(3, 3), 'C')]); return p.Tue[0].label === 'Activation' && p.Wed[0].type === 'competition' && p.Thu[0].type === 'recovery' && p.Sun[0].type === 'rest' && p.Sat[0].type === 'rest'; })());

// pure: inputs untouched
const input = [C('Pure', dayISO(3, 3), dayISO(3, 4), 'A')], snap = JSON.stringify(input), patSnap = JSON.stringify(P);
gen('comp', 3, input); gen('comp', 4, input);
check('buildWeekPlan does not modify its inputs or the pattern', JSON.stringify(input) === snap && JSON.stringify(P) === patSnap);

// every date over a DST-crossing season: each competition date appears as exactly one competition session in exactly one week
(() => {
  const c = C('Long', iso(addDays(SUN0, 20)), iso(addDays(SUN0, 33)), 'A');   // 14 days across the 2026-03-29 DST change
  let comp = 0, bad = 0;
  for (let w = 0; w < 8; w++) { const p = gen('comp', w, [c]); DAYS.forEach((d, i) => { const dt = dayISO(w, i), inside = dt >= c.startDate && dt <= c.endDate; const isC = p[d].length === 1 && p[d][0].type === 'competition'; if (isC) comp++; if (isC !== inside) bad++; }); }
  check('a 14-day event across the DST change: exactly its 14 dates are competition days (TZ=' + process.env.TZ + ')', comp === 14 && bad === 0, [comp, bad]);
})();

console.log('test-fencing-weekplan [' + process.env.TZ + ']: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
