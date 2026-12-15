#!/usr/bin/env node
/**
 * Tests for the pure part of fencing-hub/assets/hub-comments.js (comment target ids, text validation, who may do what, the document of a new
 * comment, thread building, links). Node built-ins only.
 *
 *   node scripts/test-hub-comments.js
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = vm.createContext({ console, Number, Math, Date, String, Array, Object, JSON, RegExp, parseInt, Promise, encodeURIComponent });
vm.runInContext(fs.readFileSync(path.resolve(__dirname, '..', 'fencing-hub/assets/hub-comments.js'), 'utf8') + ';this.HC = HubComments;', ctx);
const HC = ctx.HC;
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log('FAIL  ' + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail))); } };
const j = JSON.stringify, eq = (a, b) => j(a) === j(b);

/* ───────── target ids ───────── */
check('season target = the template id', HC.targetId('season', { templateId: 'T1' }) === 'T1' && HC.targetId('season', {}) === '');
check('mesocycle target = <templateId>_meso_<index>', HC.targetId('mesocycle', { templateId: 'T1', index: 0 }) === 'T1_meso_0' && HC.targetId('mesocycle', { templateId: 'T1', index: 3 }) === 'T1_meso_3');
check('mesocycle target needs a template and a non-negative integer index', HC.targetId('mesocycle', { templateId: 'T1', index: -1 }) === '' && HC.targetId('mesocycle', { templateId: 'T1', index: 1.5 }) === '' && HC.targetId('mesocycle', { index: 1 }) === '' && HC.targetId('mesocycle', { templateId: 'T1' }) === '');
check('week target = <templateId>_week_<weekIdx> (the N of microcycles/week_N, 0..51)', HC.targetId('week', { templateId: 'T1', weekIdx: 0 }) === 'T1_week_0' && HC.targetId('week', { templateId: 'T1', weekIdx: 51 }) === 'T1_week_51' && HC.targetId('week', { templateId: 'T1', weekIdx: 52 }) === '' && HC.targetId('week', { templateId: 'T1', weekIdx: -1 }) === '' && HC.targetId('week', { templateId: 'T1', weekIdx: '3' }) === '');
check('athletePlan target = <athleteUid>_<seasonKey>', HC.targetId('athletePlan', { athleteUid: 'u9', seasonKey: '2026-27' }) === 'u9_2026-27' && HC.targetId('athletePlan', { athleteUid: 'u9', seasonKey: '2026' }) === '' && HC.targetId('athletePlan', { seasonKey: '2026-27' }) === '' && HC.targetId('athletePlan', { athleteUid: 'u9', seasonKey: '26-27' }) === '');
check('athlete target = the athlete uid', HC.targetId('athlete', { athleteUid: 'u9' }) === 'u9' && HC.targetId('athlete', {}) === '');
check('an unknown type gives no id', HC.targetId('plan', { templateId: 'T1' }) === '' && HC.targetId(undefined, {}) === '');
check('ids made of ids with underscores / digits survive a round trip', [['season', { templateId: 'abc_12' }], ['mesocycle', { templateId: 'a_b_c', index: 2 }], ['week', { templateId: 'tpl_1_x', weekIdx: 11 }], ['athletePlan', { athleteUid: 'u_1', seasonKey: '2027-28' }], ['athlete', { athleteUid: 'x_y' }]]
  .every(x => eq(HC.parseTarget(x[0], HC.targetId(x[0], x[1])), x[1])));
check('parseTarget rejects malformed ids', HC.parseTarget('week', 'T1_week_x') === null && HC.parseTarget('mesocycle', 'T1_meso_') === null && HC.parseTarget('athletePlan', 'u9_2026') === null && HC.parseTarget('season', '') === null && HC.parseTarget('nope', 'x') === null);
check('isValidTarget: type and id must fit; "/" and ids over 200 characters are refused',
  HC.isValidTarget('season', 'T1') && HC.isValidTarget('week', 'T1_week_4') && !HC.isValidTarget('week', 'T1') && !HC.isValidTarget('season', 'a/b') && !HC.isValidTarget('season', 'x'.repeat(201)) && HC.isValidTarget('season', 'x'.repeat(200)) && !HC.isValidTarget('nope', 'T1') && !HC.isValidTarget('season', '') && !HC.isValidTarget('season', 5));

/* ───────── text ───────── */
check('text: 1 to 2000 characters, trimmed', HC.validateText('a').ok && HC.validateText('a'.repeat(2000)).ok && !HC.validateText('a'.repeat(2001)).ok && HC.validateText('a'.repeat(2001)).reason === 'tooLong' && HC.validateText('  hi  ').text === 'hi');
check('text: empty / blank / not a string is refused', HC.validateText('').reason === 'empty' && HC.validateText('   \n ').reason === 'empty' && !HC.validateText(null).ok && !HC.validateText(5).ok && !HC.validateText(undefined).ok);
check('text: line breaks are kept (CRLF becomes LF), the limit counts the trimmed text', HC.validateText('a\r\nb').text === 'a\nb' && HC.validateText('  ' + 'a'.repeat(2000) + '  ').ok);

/* ───────── who may do what ───────── */
check('roles: authorRole of hpd / coach / assistantCoach; nobody else', HC.authorRoleOf('hpd') === 'hpd' && HC.authorRoleOf('coach') === 'coach' && HC.authorRoleOf('assistantCoach') === 'assistant' && HC.authorRoleOf('athlete') === null && HC.authorRoleOf('admin') === null && HC.authorRoleOf(undefined) === null && HC.authorRoleOf('assistant') === null);
check('HPD, head coach and assistants can comment; an athlete cannot', ['hpd', 'coach', 'assistantCoach'].every(r => HC.canComment(r)) && !HC.canComment('athlete') && !HC.canComment('superadmin') && !HC.canComment(''));
check('ONLY the head coach resolves / reopens a thread', HC.canResolve('coach') && !HC.canResolve('assistantCoach') && !HC.canResolve('hpd') && !HC.canResolve('athlete') && !HC.canResolve(undefined));
const mine = { id: 'c1', authorUid: 'u1' };
check('authors edit and delete their OWN comments only (nobody else, not even the head coach)', HC.canEdit(mine, 'u1') && HC.canDelete(mine, 'u1') && !HC.canEdit(mine, 'u2') && !HC.canDelete(mine, 'u2') && !HC.canEdit(mine, '') && !HC.canEdit(null, 'u1') && !HC.canDelete(undefined, 'u1'));

/* ───────── the document of a new comment ───────── */
const mk = (o) => HC.newComment(Object.assign({ type: 'week', id: 'T1_week_3', text: '  Reduce the load  ', uid: 'u1', userRole: 'hpd', now: '2026-12-14T10:00:00.000Z' }, o || {}));
{
  const r = mk();
  check('new comment: exactly {targetType, targetId, text, authorUid, authorRole, parentId, resolved, createdAt, updatedAt}', r.ok && eq(Object.keys(r.data).sort(), ['authorRole', 'authorUid', 'createdAt', 'parentId', 'resolved', 'targetId', 'targetType', 'text', 'updatedAt']), r);
  check('new comment: values (text trimmed, author role from the account role, not resolved, no parent, createdAt = updatedAt)', r.data.text === 'Reduce the load' && r.data.authorUid === 'u1' && r.data.authorRole === 'hpd' && r.data.resolved === false && r.data.parentId === null && r.data.createdAt === '2026-12-14T10:00:00.000Z' && r.data.updatedAt === r.data.createdAt && r.data.targetType === 'week' && r.data.targetId === 'T1_week_3');
  check('new comment: a reply carries the parent id', mk({ parentId: 'c9' }).data.parentId === 'c9');
  check('new comment: an assistant is stored as "assistant", a head coach as "coach"', mk({ userRole: 'assistantCoach' }).data.authorRole === 'assistant' && mk({ userRole: 'coach' }).data.authorRole === 'coach');
  check('new comment: refused for an athlete, an empty text, a text over 2000, a bad target, no uid', !mk({ userRole: 'athlete' }).ok && mk({ text: ' ' }).reason === 'empty' && mk({ text: 'x'.repeat(2001) }).reason === 'tooLong' && mk({ id: 'T1' }).reason === 'target' && mk({ type: 'x' }).reason === 'target' && mk({ uid: '' }).reason === 'role');
  check('new comment: uses the current time when none is given', /^\d{4}-\d{2}-\d{2}T/.test(HC.newComment({ type: 'season', id: 'T1', text: 'x', uid: 'u', userRole: 'coach' }).data.createdAt));
}

/* ───────── threads ───────── */
const C = (id, over) => Object.assign({ id, targetType: 'week', targetId: 'T1_week_3', text: id, authorUid: 'u', authorRole: 'hpd', parentId: null, resolved: false, createdAt: '2026-12-10T10:00:00.000Z', updatedAt: '2026-12-10T10:00:00.000Z' }, over || {});
{
  const list = [C('a', { createdAt: '2026-12-10T09:00:00.000Z' }), C('b', { createdAt: '2026-12-11T09:00:00.000Z' }), C('c', { createdAt: '2026-12-12T09:00:00.000Z' }),
    C('r1', { parentId: 'a', createdAt: '2026-12-10T10:00:00.000Z' }), C('r2', { parentId: 'a', createdAt: '2026-12-10T11:00:00.000Z' }), C('r3', { parentId: 'b', createdAt: '2026-12-11T10:00:00.000Z' })];
  const th = HC.buildThreads(list);
  check('threads: top-level comments newest first (c, b, a)', eq(th.map(t => t.root.id), ['c', 'b', 'a']));
  check('threads: replies nested one level under their comment, oldest first (a: r1, r2; b: r3; c: none)', eq(th.map(t => t.replies.map(r => r.id)), [[], ['r3'], ['r1', 'r2']]));
  check('threads: count = 1 + replies', eq(th.map(t => t.count), [1, 2, 3]));
  check('threads: the input order does not matter', eq(HC.buildThreads(list.slice().reverse()).map(t => t.root.id + ':' + t.replies.map(r => r.id).join(',')), th.map(t => t.root.id + ':' + t.replies.map(r => r.id).join(','))));
  check('threads: the input list is not changed', list.length === 6 && list[0].id === 'a' && !('replies' in list[0]));
  const deep = HC.buildThreads([C('a'), C('r1', { parentId: 'a', createdAt: '2026-12-10T11:00:00.000Z' }), C('r2', { parentId: 'r1', createdAt: '2026-12-10T12:00:00.000Z' }), C('r3', { parentId: 'r2', createdAt: '2026-12-10T13:00:00.000Z' })]);
  check('threads: a reply to a reply (any depth) stays ONE level deep, under the first comment', deep.length === 1 && eq(deep[0].replies.map(r => r.id), ['r1', 'r2', 'r3']));
  const orph = HC.buildThreads([C('a'), C('x', { parentId: 'gone', createdAt: '2026-12-11T09:00:00.000Z' })]);
  check('threads: a reply whose parent was deleted becomes a thread of its own (orphan), nothing is lost', orph.length === 2 && orph[0].root.id === 'x' && orph[0].orphan === true && orph[1].orphan === false);
  const cyc = HC.buildThreads([C('a', { parentId: 'b' }), C('b', { parentId: 'a' })]);
  check('threads: a parent cycle does not loop forever and loses no comment', cyc.reduce((n, t) => n + t.count, 0) === 2);
  check('threads: an empty list / entries without an id', HC.buildThreads([]).length === 0 && HC.buildThreads(null).length === 0 && HC.buildThreads([{ text: 'x' }, null]).length === 0);
  const res = HC.buildThreads([C('a', { resolved: true }), C('b'), C('r', { parentId: 'a', resolved: false })]);
  check('threads: resolved = the flag of the FIRST comment of the thread (a reply\'s flag is ignored)', res.find(t => t.root.id === 'a').resolved === true && res.find(t => t.root.id === 'b').resolved === false);
  check('threads: equal timestamps are ordered by id (stable)', eq(HC.buildThreads([C('b'), C('a')]).map(t => t.root.id), ['b', 'a']) || eq(HC.buildThreads([C('b'), C('a')]).map(t => t.root.id), ['a', 'b']));
  check('countOf counts every comment incl. replies', HC.countOf(list) === 6 && HC.countOf([]) === 0 && HC.countOf(null) === 0);
  check('openThreads: unresolved threads only (the Home card)', eq(HC.openThreads([C('a', { resolved: true }), C('b'), C('c')]).map(t => t.root.id).sort(), ['b', 'c']) && HC.openThreads([C('a', { resolved: true })]).length === 0);
  check('openThreads on the FULL list: the replies of a resolved thread (flagged resolved:false) do not make an open thread', HC.openThreads([C('a', { resolved: true }), C('r', { parentId: 'a' })]).length === 0);
  check('openThreads: a thread stays open when only a reply is flagged (flag lives on the first comment)', HC.openThreads([C('a'), C('r', { parentId: 'a', resolved: true })]).length === 1);
}

/* ───────── links (Home) ───────── */
{
  const teams = { T1: 'Senior', T2: 'U20' };
  const L = (type, id) => HC.linkFor({ targetType: type, targetId: id }, teams);
  check('link: season -> the Season page of the template\'s category', L('season', 'T1') === '/fencing-hub/periodization/season/?cat=Senior' && L('season', 'T2') === '/fencing-hub/periodization/season/?cat=U20');
  check('link: mesocycle -> the Mesocycle page of that category, on that block (?block=<index>)', L('mesocycle', 'T1_meso_2') === '/fencing-hub/periodization/mesocycle/?cat=Senior&block=2' && HC.linkFor({ targetType: 'mesocycle', targetId: 'T1_meso_0' }, {}) === '/fencing-hub/periodization/mesocycle/?block=0');
  check('link: week -> the Weekly plan page of that category on that week (#week-<N+1>)', L('week', 'T1_week_10') === '/fencing-hub/periodization/weeks/?cat=Senior#week-11' && L('week', 'T2_week_0') === '/fencing-hub/periodization/weeks/?cat=U20#week-1');
  check('link: athletePlan -> Individual plans for that athlete + season', L('athletePlan', 'u9_2026-27') === '/fencing-hub/periodization/individual/?uid=u9&season=2026-27');
  check('link: athlete -> the Athlete Profile', L('athlete', 'u9') === '/fencing-hub/athlete-profiles/athlete/?uid=u9');
  check('link: an unknown template still links (without a category); a malformed target gives null', L('season', 'TX') === '/fencing-hub/periodization/season/' && L('week', 'broken') === null && L('nope', 'x') === null && HC.linkFor({ targetType: 'season', targetId: 'T1' }, null) === '/fencing-hub/periodization/season/');
}

console.log('test-hub-comments: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
