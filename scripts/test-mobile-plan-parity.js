#!/usr/bin/env node
/**
 * Coach mobile reads the SAME plans as the desktop (fencing). Node built-ins only.
 *   node scripts/test-mobile-plan-parity.js
 *
 * Runs the REAL functions: hub-planned.js (Attendance: HubPlanned.getAthletePlan) and, from fencing/coach-mobile.html, the Training loader
 * (loadSeasonIntoState), the boot chooser (pickBootTemplate) and the athlete-mode day builder (athBuildSessions), against a fake Firestore holding what the
 * desktop Weekly Plan writes (seasonTemplates/{org}/templates/{id}/microcycles/week_N, plan[Sun..Sat] = [{id,type,label,duration,rpe}]).
 * Checks: a session created on the desktop (with its title) shows with the same title in mobile Training AND mobile Attendance, for the category plan and for an
 * athlete with an individual plan; the athlete follows users.templateId (else the org default) - not a team-field match; no per-device "last used" plan.
 * Runs under UTC and Europe/Budapest.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');
if (!process.env.PM_TZ_CHILD) {
  let failed = 0;
  for (const tz of ['UTC', 'Europe/Budapest']) { const r = cp.spawnSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { PM_TZ_CHILD: '1', TZ: tz }), stdio: 'inherit' }); if (r.status !== 0) failed++; }
  process.exit(failed ? 1 : 0);
}
const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
let pass = 0, fail = 0;
const check = (n, ok, d) => { if (ok) pass++; else { fail++; console.log('FAIL  ' + n + (d === undefined ? '' : '  ' + JSON.stringify(d))); } };
function grab(src, name) { const i = src.indexOf('function ' + name + '('); if (i < 0) throw new Error('missing ' + name); let j = src.indexOf('{', i), d = 0; for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (!d) return src.slice(i, j + 1); } } }

function fakeDb(store) {
  const mk = p => ({ collection: n => mk(p ? p + '/' + n : n), doc: n => mk(p ? p + '/' + n : n), where: () => mk(p),
    get: async () => {
      if (store[p] !== undefined) return { exists: true, id: p.split('/').pop(), data: () => store[p] };
      const pre = p + '/', docs = Object.keys(store).filter(k => k.startsWith(pre) && !k.slice(pre.length).includes('/')).map(k => ({ id: k.slice(pre.length), data: () => store[k] }));
      return { exists: false, docs, forEach: f => docs.forEach(f) };
    } });
  return mk('');
}
const hubCtx = vm.createContext({ Number, Math, Date, String, Array, Object, JSON, parseInt, Promise, RegExp, console });
vm.runInContext(read('fencing-hub/assets/hub-planned.js') + '\n;this.HP = HubPlanned;', hubCtx);
const HP = hubCtx.HP, mob = read('fencing/coach-mobile.html');

const O = 'o1', TP = 'seasonTemplates/' + O + '/templates/', DATE = '2026-12-22';   // a Tuesday; week of Sun 20 Dec - Sat 26 Dec
const START = '2026-09-06';                                                          // a Sunday
const N = HP.weekIndexForDate(START, DATE), DK = HP.dayKeyForDate(START, DATE);
const tpl = (name, team, isDefault) => ({ name, team, isDefault: !!isDefault, startDate: START, weekPhases: Array(52).fill('prep') });
const store = {};
store[TP + 'ORG'] = tpl('Org default season', null, true);              // the org default, no team
store[TP + 'SEN'] = tpl('Senior plan', 'Senior', false);
store[TP + 'U20'] = tpl('U20 plan', 'U20', false);
const desk = (id, label) => { store[TP + id + '/microcycles/week_' + N] = { weekIdx: N, updatedAt: 'x', plan: { [DK]: [{ id: 'technical_1', type: 'technical', label, duration: 90, rpe: 6 }] } }; };
desk('SEN', 'PM Senior footwork'); desk('U20', 'PM U20 blade work'); desk('ORG', 'PM Org default title');
store['athleteAdjustments/' + O + '/athletes/a3/days/' + DATE] = { athleteUid: 'a3', date: DATE, sessions: [{ id: 'i1', type: 'strength', label: 'AM Individual legs', duration: 60, rpe: 7 }], reason: '', updatedBy: O };
store['athleteAdjustments/' + O + '/athletes/a3'] = { updatedAt: 'x' };
const db = fakeDb(store);

const labels = r => r.sessions.map(s => s.label);
(async () => {
  /* ── mobile Attendance: each fencer's own plan ── */
  const sen = await HP.getAthletePlan(db, O, 'a1', 'Senior', DATE, 'SEN');
  check('Attendance, Senior fencer on the Senior plan: the desktop title', JSON.stringify(labels(sen)) === '["PM Senior footwork"]' && sen.templateId === 'SEN', sen);
  const u20 = await HP.getAthletePlan(db, O, 'a2', 'U20', DATE, 'U20');
  check('Attendance, U20 fencer: the U20 plan title', JSON.stringify(labels(u20)) === '["PM U20 blade work"]', u20);
  const ind = await HP.getAthletePlan(db, O, 'a3', 'U20', DATE, 'U20');
  check('Attendance, fencer with an individual plan: their own day, same title as the athlete sees', JSON.stringify(labels(ind)) === '["AM Individual legs"]' && ind.individual === true, ind);
  const follows = await HP.getAthletePlan(db, O, 'a4', 'Senior', DATE, 'U20');
  check('Attendance follows users.templateId, not the team field (Senior fencer on the U20 plan)', follows.templateId === 'U20' && labels(follows)[0] === 'PM U20 blade work', follows);
  const none = await HP.getAthletePlan(db, O, 'a5', 'Senior', DATE, null);
  check('Attendance, no templateId: the org default (what the athlete app shows)', none.templateId === 'ORG' && labels(none)[0] === 'PM Org default title', none);
  const gone = await HP.getAthletePlan(db, O, 'a6', 'Senior', DATE, 'DELETED');
  check('Attendance, templateId of a deleted plan: the org default', gone.templateId === 'ORG', gone);
  const noTeamField = await HP.getAthletePlan(db, O, 'a7', 'Foil', DATE, 'SEN');
  check('Attendance: a team name with no matching plan still gets its templateId plan', noTeamField.templateId === 'SEN');

  /* ── mobile Training: the plan chosen in the selector ── */
  const m = vm.createContext({ Date, Math, String, Array, Object, JSON, Number, parseInt, Promise, RegExp, console, hubT: k => k,
    window: { localStorage: { getItem: () => 'U20', setItem() {} } }, coach: {}, microStamps: {}, resetMicroGuard() {}, loadSeasonFromSnap() {}, HubPlanned: HP, NUM_WEEKS: 52 });
  vm.runInContext(['const WEEK_START = 0; const WEEK_DAY_KEYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];', 'var seasonStartDate = new Date(' + JSON.stringify(START) + ' + "T00:00:00"); var weekPhases = Array(52).fill("none"), competitions = [], sessions = {}, microHas = {};',
    ...['weekAnchorOf', 'dayKeyOf', 'toISO', 'parseLocalDate', 'p2', 'pickBootTemplate', 'seasonDocRef', 'teamTpl', 'sessFromEntry', 'weekSessionsInto', 'effectiveMap', 'loadSeasonIntoState', 'daysBetweenLocalDates', 'getWeekIdxForDate', 'athToMobile', 'athBuildSessions', 'athJ'].map(n => grab(mob, n)),
    'var currentSeasonTarget = null;'].join('\n'), m);
  const run = c => vm.runInContext(c, m);
  check('no per-device "last used" memory in the mobile file', !/readLastTemplate|saveLastTemplate|lastTemplate/.test(mob.replace(/\/\/[^\n]*/g, '')));
  const list = ['ORG', 'SEN', 'U20'].map(id => ({ id, name: store[TP + id].name, isDefault: !!store[TP + id].isDefault, team: store[TP + id].team || null }));
  check('boot plan = the Senior plan (team Senior) even when the org default is another plan and this device remembered U20 (localStorage says U20)', run('pickBootTemplate')(O, list) === 'SEN');
  check('boot plan: no Senior team, but a name starting "Senior" -> that plan', run('pickBootTemplate')(O, list.map(t => Object.assign({}, t, { team: null }))) === 'SEN');
  check('boot plan: nothing Senior -> the org default', run('pickBootTemplate')(O, list.filter(t => t.id !== 'SEN')) === 'ORG');
  async function training(templateId) {
    run('sessions = {}; microStamps = {}; coach.seasonStart = null; currentSeasonTarget = ' + JSON.stringify({ kind: 'template', orgId: O, templateId }));
    await run('loadSeasonIntoState')(db);
    return { s: run('sessions'), start: run('coach.seasonStart') };
  }
  const tSen = await training('SEN'), tU20 = await training('U20');
  check('Training, selector = Senior plan: same title as the desktop wrote', (tSen.s[DATE] || []).map(x => x.name).join() === 'PM Senior footwork', tSen.s[DATE]);
  check('Training, selector = U20 plan: same title, same week and day', (tU20.s[DATE] || []).map(x => x.name).join() === 'PM U20 blade work' && tU20.s[DATE][0].weekIdx === N && tU20.s[DATE][0].dayKey === DK, tU20.s[DATE]);
  check('Training and Attendance agree for the category (U20)', tU20.s[DATE][0].name === labels(u20)[0]);
  check('Training and Attendance agree for the category (Senior)', tSen.s[DATE][0].name === labels(sen)[0]);
  // individual athlete in Training: the team sessions + that athlete's day documents, through the real athBuildSessions
  run('coach.seasonStart = ' + JSON.stringify(START));
  m.__team = tU20.s;
  m.__days = { [DATE]: store['athleteAdjustments/' + O + '/athletes/a3/days/' + DATE] };
  run('seasonMode = { kind: "athlete", team: { sessions: __team }, days: __days }');
  const indTrain = run('athBuildSessions')();
  check('Training, athlete with an individual plan: the individual day title (same as Attendance)', (indTrain[DATE] || []).map(x => x.name).join() === 'AM Individual legs' && indTrain[DATE][0].name === labels(ind)[0], indTrain[DATE]);

  console.log((fail ? 'FAILED' : 'ok') + '  ' + pass + ' passed, ' + fail + ' failed  (TZ=' + process.env.TZ + ')');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
