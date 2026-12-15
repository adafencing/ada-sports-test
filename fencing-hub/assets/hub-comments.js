/* Team Saudi Fencing hub — comments on plans (High Performance Director, head coach, assistants).

   Data: hpdComments/{orgId}/comments/{id} = {targetType, targetId, text (1-2000), authorUid, authorRole ('hpd'|'coach'|'assistant'),
         parentId (null or the id of the comment replied to), resolved (bool), createdAt, updatedAt (ISO strings)}.
   Targets:  season      -> <templateId>
             mesocycle   -> <templateId>_meso_<block index, 0-based, in the order the Mesocycle page lists the blocks>
             week        -> <templateId>_week_<weekIdx, 0-based = the N of microcycles/week_N>
             athletePlan -> <athleteUid>_<seasonKey>   (e.g. uid_2026-27)
             athlete     -> <athleteUid>
   Who: HPD, head coach and assistants add comments and replies; an author edits / deletes their OWN comments; ONLY the head coach marks a thread
   resolved / unresolved (on the first comment of the thread).

   The pure part (ids, validation, permissions, thread building, links) has no DOM / Firestore and is run by scripts/test-hub-comments.js.
   The UI part: HubComments.mount({db, user, host, getTarget}) puts a "Comments (N)" button in `host` and opens a side drawer (bottom sheet <= 700px);
   HubComments.mountHome({db, user, host}) lists the unresolved threads (head coach + HPD). Texts come from hub-i18n.js (cm.* keys). */
var HubComments = (function () {
  var TYPES = ['season', 'mesocycle', 'week', 'athletePlan', 'athlete'];
  var ROLES = ['hpd', 'coach', 'assistant'];
  var MAX_TEXT = 2000;

  /* ───────── pure ───────── */
  function targetId(type, p) {
    p = p || {};
    if (type === 'season') return p.templateId ? String(p.templateId) : '';
    if (type === 'mesocycle') return p.templateId && Number.isInteger(p.index) && p.index >= 0 ? p.templateId + '_meso_' + p.index : '';
    if (type === 'week') return p.templateId && Number.isInteger(p.weekIdx) && p.weekIdx >= 0 && p.weekIdx < 52 ? p.templateId + '_week_' + p.weekIdx : '';
    if (type === 'athletePlan') return p.athleteUid && /^\d{4}-\d{2}$/.test(p.seasonKey || '') ? p.athleteUid + '_' + p.seasonKey : '';
    if (type === 'athlete') return p.athleteUid ? String(p.athleteUid) : '';
    return '';
  }
  function parseTarget(type, id) {
    id = String(id || ''); var m;
    if (type === 'season') return id ? { templateId: id } : null;
    if (type === 'mesocycle') { m = /^(.+)_meso_(\d+)$/.exec(id); return m ? { templateId: m[1], index: +m[2] } : null; }
    if (type === 'week') { m = /^(.+)_week_(\d+)$/.exec(id); return m ? { templateId: m[1], weekIdx: +m[2] } : null; }
    if (type === 'athletePlan') { m = /^(.+)_(\d{4}-\d{2})$/.exec(id); return m ? { athleteUid: m[1], seasonKey: m[2] } : null; }
    if (type === 'athlete') return id ? { athleteUid: id } : null;
    return null;
  }
  function isValidTarget(type, id) { return TYPES.indexOf(type) > -1 && typeof id === 'string' && id.length > 0 && id.length <= 200 && id.indexOf('/') < 0 && !!parseTarget(type, id); }
  function cleanText(t) { return typeof t === 'string' ? t.replace(/\r\n/g, '\n').trim() : ''; }
  function validateText(t) { var s = cleanText(t); return s.length >= 1 && s.length <= MAX_TEXT ? { ok: true, text: s } : { ok: false, reason: s.length ? 'tooLong' : 'empty' }; }
  function authorRoleOf(userRole) { return userRole === 'hpd' ? 'hpd' : userRole === 'coach' ? 'coach' : userRole === 'assistantCoach' ? 'assistant' : null; }
  function canComment(userRole) { return !!authorRoleOf(userRole); }                 // HPD, head coach, assistants
  function canResolve(userRole) { return userRole === 'coach'; }                      // head coach only
  function isAuthor(c, uid) { return !!c && !!uid && c.authorUid === uid; }
  function canEdit(c, uid) { return isAuthor(c, uid); }
  function canDelete(c, uid) { return isAuthor(c, uid); }
  /* the document of a new comment (exactly these fields) */
  function newComment(o) {
    var v = validateText(o.text), role = authorRoleOf(o.userRole);
    if (!v.ok) return { ok: false, reason: v.reason };
    if (!role || !o.uid) return { ok: false, reason: 'role' };
    if (!isValidTarget(o.type, o.id)) return { ok: false, reason: 'target' };
    var now = o.now || new Date().toISOString();
    return { ok: true, data: { targetType: o.type, targetId: o.id, text: v.text, authorUid: o.uid, authorRole: role, parentId: o.parentId || null, resolved: false, createdAt: now, updatedAt: now } };
  }
  function byTimeAsc(a, b) { return String(a.createdAt) < String(b.createdAt) ? -1 : String(a.createdAt) > String(b.createdAt) ? 1 : (a.id < b.id ? -1 : 1); }
  /* Threads of one target: top-level comments newest first, replies nested ONE level (a reply to a reply goes under the first comment of its thread),
     replies oldest first. A reply whose parent is gone becomes a thread of its own ("orphan"). A thread is resolved when its first comment is. */
  function buildThreads(list) {
    var byId = {}; (list || []).forEach(function (c) { if (c && c.id) byId[c.id] = c; });
    function rootOf(c) { var seen = {}, cur = c; while (cur && cur.parentId && byId[cur.parentId] && !seen[cur.id]) { seen[cur.id] = true; cur = byId[cur.parentId]; } return cur; }
    var threads = {}, order = [];
    (list || []).forEach(function (c) {
      if (!c || !c.id) return;
      var r = rootOf(c), key = r.id;
      if (!threads[key]) { threads[key] = { root: r, replies: [], orphan: !!r.parentId }; order.push(key); }
      if (c.id !== key) threads[key].replies.push(c);
    });
    return order.map(function (k) {
      var t = threads[k]; t.replies.sort(byTimeAsc); t.resolved = t.root.resolved === true; t.count = 1 + t.replies.length; return t;
    }).sort(function (a, b) { return byTimeAsc(b.root, a.root); });
  }
  function countOf(list) { return (list || []).filter(function (c) { return c && c.id; }).length; }
  function openThreads(list) { return buildThreads(list).filter(function (t) { return !t.resolved; }); }
  /* where a thread lives: [{templateId -> team}] is needed for the plan pages (they pick the plan by category) */
  function linkFor(c, teamOfTemplate) {
    var p = parseTarget(c.targetType, c.targetId); if (!p) return null;
    var cat = p.templateId && teamOfTemplate ? teamOfTemplate[p.templateId] : null, q = cat ? '?cat=' + encodeURIComponent(cat) : '';
    if (c.targetType === 'season') return '/fencing-hub/periodization/season/' + q;
    if (c.targetType === 'mesocycle') return '/fencing-hub/periodization/mesocycle/' + (q ? q + '&' : '?') + 'block=' + p.index;
    if (c.targetType === 'week') return '/fencing-hub/periodization/weeks/' + q + '#week-' + (p.weekIdx + 1);
    if (c.targetType === 'athletePlan') return '/fencing-hub/periodization/individual/?uid=' + encodeURIComponent(p.athleteUid) + '&season=' + encodeURIComponent(p.seasonKey);
    if (c.targetType === 'athlete') return '/fencing-hub/athlete-profiles/athlete/?uid=' + encodeURIComponent(p.athleteUid);
    return null;
  }

  /* ───────── Firestore ───────── */
  function col(db, orgId) { return db.collection('hpdComments').doc(orgId).collection('comments'); }
  function snapList(snap) { return snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; }); }
  function listFor(db, orgId, type, id) { return col(db, orgId).where('targetType', '==', type).where('targetId', '==', id).get().then(snapList); }
  /* every comment of the org: a thread is open or resolved by its FIRST comment, so the replies of a resolved thread must be loaded too (they are flagged resolved:false) */
  function listAll(db, orgId) { return col(db, orgId).get().then(snapList); }

  /* ───────── UI ───────── */
  var CSS = '.hub-cm-btn{min-height:44px;padding:0 16px;border:1px solid var(--ts-border,#d6ddd8);border-radius:10px;background:#fff;color:var(--ts-green,#204F35);font:600 .9rem var(--ts-body,inherit);cursor:pointer}' +
    '.hub-cm-btn:hover{border-color:var(--ts-mint,#67C29A)}' +
    '.hub-cm-drawer{position:fixed;z-index:80;top:0;right:0;bottom:0;width:400px;max-width:100%;display:flex;flex-direction:column;background:#fff;border-left:1px solid var(--ts-border,#d6ddd8);box-shadow:-6px 0 24px rgba(15,23,20,.14);font:500 .9rem var(--ts-body,inherit);color:var(--ts-ink,#14201a)}' +
    '.hub-cm-drawer[hidden]{display:none}' +
    '.hub-cm-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:14px 14px 10px;border-bottom:1px solid var(--ts-border,#d6ddd8)}' +
    '.hub-cm-head h2{margin:0;font-size:1.1rem;color:var(--ts-green,#204F35)}.hub-cm-for{font-size:.8rem;color:var(--ts-muted,#6B7A72);margin-top:2px;overflow-wrap:anywhere}' +
    '.hub-cm-x{min-width:44px;min-height:44px;border:1px solid var(--ts-border,#d6ddd8);border-radius:10px;background:#fff;cursor:pointer;font-size:1rem}' +
    '.hub-cm-body{flex:1;overflow:auto;padding:12px 14px}' +
    '.hub-cm-compose{display:flex;flex-direction:column;gap:8px;margin-bottom:14px}' +
    '.hub-cm-ta{width:100%;box-sizing:border-box;min-height:84px;padding:8px 10px;border:1px solid var(--ts-border,#d6ddd8);border-radius:10px;font:500 .9rem var(--ts-body,inherit);resize:vertical;text-align:start}' +
    '.hub-cm-act{display:flex;flex-wrap:wrap;gap:8px;align-items:center}' +
    '.hub-cm-b{min-height:44px;padding:0 14px;border:0;border-radius:10px;background:var(--ts-green,#204F35);color:#fff;font:600 .85rem var(--ts-body,inherit);cursor:pointer}' +
    '.hub-cm-b.ghost{background:#fff;color:var(--ts-green,#204F35);border:1px solid var(--ts-border,#d6ddd8)}.hub-cm-b.danger{background:#fff;color:#B91C1C;border:1px solid #F1C0B8}.hub-cm-b.sm{min-height:36px;padding:0 10px;font-size:.78rem}' +
    '.hub-cm-b:disabled{opacity:.5;cursor:not-allowed}' +
    '.hub-cm-thread{border:1px solid var(--ts-border,#d6ddd8);border-radius:12px;padding:10px;margin-bottom:12px;background:#fff}.hub-cm-thread.resolved{background:#F3F6F4}' +
    '.hub-cm-c{padding:6px 0}.hub-cm-reply{margin-inline-start:18px;padding-inline-start:10px;border-inline-start:3px solid var(--ts-tint,#e4efe8)}' +
    '.hub-cm-meta{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;font-size:.76rem;color:var(--ts-muted,#6B7A72)}.hub-cm-role{padding:1px 8px;border-radius:10px;background:var(--ts-tint,#e4efe8);color:var(--ts-green,#204F35);font-weight:700}' +
    '.hub-cm-role.hpd{background:#FFF4D6;color:#92400E}.hub-cm-text{white-space:pre-wrap;overflow-wrap:anywhere;margin:4px 0}' +
    '.hub-cm-tag{padding:1px 8px;border-radius:10px;background:#E4EFE8;color:#166534;font-weight:700;font-size:.72rem}' +
    '.hub-cm-sum{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:44px;border:0;background:none;text-align:start;font:600 .85rem var(--ts-body,inherit);color:var(--ts-muted,#6B7A72);cursor:pointer;padding:0}' +
    '.hub-cm-err{color:#B91C1C;font-size:.8rem;margin-top:4px}.hub-cm-empty{color:var(--ts-muted,#6B7A72);text-align:center;padding:18px 6px}' +
    '.hub-cm-home{margin:18px 0}.hub-cm-home h2{font-size:1.15rem;color:var(--ts-green,#204F35);margin:0 0 8px}.hub-cm-hrow{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;justify-content:space-between;padding:10px 12px;border:1px solid var(--ts-border,#d6ddd8);border-radius:12px;background:#fff;margin-bottom:8px}' +
    '.hub-cm-hrow .t{flex:1 1 220px;min-width:0}.hub-cm-hrow .for{font-weight:700;font-size:.82rem;color:var(--ts-green,#204F35)}.hub-cm-hrow .tx{overflow-wrap:anywhere}' +
    '.hub-cm-open{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border-radius:10px;border:1px solid var(--ts-border,#d6ddd8);color:var(--ts-green,#204F35);font-weight:700;font-size:.85rem;text-decoration:none;background:#fff}' +
    '@media(max-width:700px){.hub-cm-drawer{top:auto;left:0;right:0;width:auto;max-height:88vh;border-left:0;border-top:1px solid var(--ts-border,#d6ddd8);border-radius:16px 16px 0 0;box-shadow:0 -6px 24px rgba(15,23,20,.18)}}' +
    '@media print{.hub-cm-btn,.hub-cm-drawer{display:none!important}}';
  function injectCss() { if (document.getElementById('hub-cm-css')) return; var s = document.createElement('style'); s.id = 'hub-cm-css'; s.textContent = CSS; document.head.appendChild(s); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function errText(e) { return (e && (e.message || e.code)) || hubT('common.unknownError'); }
  function stamp(iso) {
    var d = new Date(iso); if (isNaN(d.getTime())) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return hubFmtDate(d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()), 'short') + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  var drawerEl = null;
  function ensureDrawer() {
    if (drawerEl) return drawerEl;
    injectCss();
    drawerEl = el('aside', 'hub-cm-drawer'); drawerEl.id = 'hub-cm-drawer'; drawerEl.hidden = true; drawerEl.setAttribute('role', 'dialog'); drawerEl.setAttribute('aria-label', hubT('cm.title'));
    document.body.appendChild(drawerEl);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !drawerEl.hidden && !document.getElementById('wk-sess-ov')) closeDrawer(); });
    return drawerEl;
  }
  function closeDrawer() { if (drawerEl) { drawerEl.hidden = true; drawerEl.textContent = ''; } active = null; }
  var active = null;     // the open drawer: {ctl, items, expanded:{rootId:true}, editing:id, replying:id, msg}

  function mount(o) {
    injectCss();
    var ctl = { db: o.db, user: o.user, getTarget: o.getTarget, items: [], count: 0, btn: el('button', 'hub-cm-btn'), tok: 0, host: o.host };
    ctl.btn.type = 'button'; ctl.btn.id = 'hub-cm-btn'; ctl.btn.textContent = hubT('cm.button', { n: 0 });
    ctl.btn.addEventListener('click', function () { openDrawer(ctl); });
    o.host.appendChild(ctl.btn);
    ctl.refresh = function () { return refresh(ctl); };
    ctl.repaintButton = function () { ctl.btn.textContent = hubT('cm.button', { n: ctl.count }); };
    window.addEventListener('hub:lang', function () { ctl.repaintButton(); if (active && active.ctl === ctl) paintDrawer(); });
    refresh(ctl);
    return ctl;
  }
  function currentTarget(ctl) { var t = ctl.getTarget && ctl.getTarget(); return t && isValidTarget(t.type, t.id) ? t : null; }
  async function refresh(ctl) {
    var t = currentTarget(ctl), tok = ++ctl.tok;
    ctl.btn.style.display = t ? '' : 'none';
    if (!t) { ctl.items = []; ctl.count = 0; ctl.repaintButton(); return; }
    ctl.items = []; ctl.count = 0; ctl.repaintButton();
    try { var rows = await listFor(ctl.db, ctl.user.orgId, t.type, t.id); if (tok !== ctl.tok) return; ctl.items = rows; ctl.loadErr = null; }
    catch (e) { if (tok !== ctl.tok) return; ctl.items = []; ctl.loadErr = e; }
    ctl.count = countOf(ctl.items); ctl.repaintButton();
    if (active && active.ctl === ctl) paintDrawer();
  }
  function openDrawer(ctl) {
    ensureDrawer(); active = { ctl: ctl, expanded: {}, editing: null, replying: null, msg: null, busy: false };
    drawerEl.hidden = false; paintDrawer();
    var ta = drawerEl.querySelector('#hub-cm-new'); if (ta) ta.focus(); else { var x = drawerEl.querySelector('.hub-cm-x'); if (x) x.focus(); }
    refresh(ctl);
  }
  function roleTag(c) { var r = ROLES.indexOf(c.authorRole) > -1 ? c.authorRole : 'assistant'; return el('span', 'hub-cm-role ' + r, hubT('cm.role.' + r)); }
  function fail(key, vars) { active.msg = { key: key, vars: vars }; paintDrawer(); }
  async function run(fn) {
    if (!active || active.busy) return;
    active.busy = true; active.msg = null;
    try { await fn(); } catch (e) { console.error('[hub] comment write failed', e); active.msg = { key: 'cm.saveError', vars: { err: errText(e) } }; }
    if (active) { active.busy = false; var ctl = active.ctl; await refresh(ctl); if (active) paintDrawer(); }
  }
  function composer(placeholder, onSend, initial, sendKey, onCancel) {
    var box = el('div', 'hub-cm-compose'), ta = el('textarea', 'hub-cm-ta'); ta.maxLength = MAX_TEXT + 200; ta.placeholder = placeholder; ta.value = initial || ''; ta.setAttribute('aria-label', placeholder);
    var act = el('div', 'hub-cm-act'), send = el('button', 'hub-cm-b', hubT(sendKey)); send.type = 'button';
    send.addEventListener('click', function () { onSend(ta.value); });
    act.appendChild(send);
    if (onCancel) { var cn = el('button', 'hub-cm-b ghost', hubT('cm.cancel')); cn.type = 'button'; cn.addEventListener('click', onCancel); act.appendChild(cn); }
    box.appendChild(ta); box.appendChild(act); box.send = send; box.ta = ta; return box;
  }
  function post(text, parentId) {
    var ctl = active.ctl, t = currentTarget(ctl), r = newComment({ type: t && t.type, id: t && t.id, text: text, uid: ctl.user.uid, userRole: ctl.user.role, parentId: parentId, now: null });
    if (!r.ok) { fail(r.reason === 'empty' || r.reason === 'tooLong' ? 'cm.tooLong' : 'cm.saveError', { err: r.reason }); return; }
    run(function () {
      active.replying = null;
      return col(ctl.db, ctl.user.orgId).add(r.data).then(function () { var ta = drawerEl && drawerEl.querySelector(parentId ? '#hub-cm-reply' : '#hub-cm-new'); if (ta) ta.value = ''; });   // the box is emptied only once the comment is saved
    });
  }
  function commentNode(c, isRoot, th) {
    var ctl = active.ctl, u = ctl.user, box = el('div', 'hub-cm-c' + (isRoot ? '' : ' hub-cm-reply')); box.dataset.id = c.id;
    var meta = el('div', 'hub-cm-meta'); meta.appendChild(roleTag(c)); meta.appendChild(el('span', null, stamp(c.createdAt)));
    box.appendChild(meta);
    if (active.editing === c.id) {
      var ed = composer(hubT('cm.placeholder'), function (v) {
        var val = validateText(v); if (!val.ok) { fail('cm.tooLong'); return; }
        run(function () { active.editing = null; return col(ctl.db, u.orgId).doc(c.id).update({ text: val.text, updatedAt: new Date().toISOString() }); });
      }, c.text, 'cm.save', function () { active.editing = null; paintDrawer(); });
      ed.ta.id = 'hub-cm-edit'; ed.send.id = 'hub-cm-edit-save'; box.appendChild(ed); return box;
    }
    box.appendChild(el('div', 'hub-cm-text', c.text));
    var act = el('div', 'hub-cm-act');
    function btn(label, cls, id, fn) { var b = el('button', 'hub-cm-b sm ' + cls, label); b.type = 'button'; b.dataset.act = id; b.addEventListener('click', fn); act.appendChild(b); return b; }
    if (canComment(u.role)) btn(hubT('cm.reply'), 'ghost', 'reply', function () { active.replying = th.root.id; paintDrawer(); var r = drawerEl.querySelector('#hub-cm-reply'); if (r) r.focus(); });
    if (canEdit(c, u.uid)) btn(hubT('cm.edit'), 'ghost', 'edit', function () { active.editing = c.id; paintDrawer(); var r = drawerEl.querySelector('#hub-cm-edit'); if (r) r.focus(); });
    if (canDelete(c, u.uid)) btn(hubT('cm.delete'), 'danger', 'delete', function () { if (!window.confirm(hubT('cm.confirmDelete'))) return; run(function () { return col(ctl.db, u.orgId).doc(c.id).delete(); }); });
    if (isRoot && canResolve(u.role)) btn(hubT(th.resolved ? 'cm.unresolve' : 'cm.resolve'), 'ghost', th.resolved ? 'unresolve' : 'resolve', function () { run(function () { return col(ctl.db, u.orgId).doc(c.id).update({ resolved: !th.resolved, updatedAt: new Date().toISOString() }); }); });
    box.appendChild(act);
    return box;
  }
  function paintDrawer() {
    if (!active || !drawerEl || drawerEl.hidden) return;
    var ctl = active.ctl, u = ctl.user, t = currentTarget(ctl), keepNew = drawerEl.querySelector('#hub-cm-new'), draft = keepNew ? keepNew.value : '';
    var keepReply = drawerEl.querySelector('#hub-cm-reply'), replyDraft = keepReply ? keepReply.value : '';
    drawerEl.textContent = ''; drawerEl.setAttribute('aria-label', hubT('cm.title'));
    var head = el('div', 'hub-cm-head'), ht = el('div'); ht.appendChild(el('h2', null, hubT('cm.title'))); var lab = el('div', 'hub-cm-for', t && t.label ? t.label : ''); lab.id = 'hub-cm-for'; ht.appendChild(lab); head.appendChild(ht);
    var x = el('button', 'hub-cm-x', '✕'); x.type = 'button'; x.id = 'hub-cm-close'; x.setAttribute('aria-label', hubT('cm.close')); x.addEventListener('click', closeDrawer); head.appendChild(x); drawerEl.appendChild(head);
    var body = el('div', 'hub-cm-body'); drawerEl.appendChild(body);
    if (canComment(u.role)) {
      var cm = composer(hubT('cm.placeholder'), function (v) { post(v, null); }, draft, 'cm.add'); cm.ta.id = 'hub-cm-new'; cm.send.id = 'hub-cm-send'; cm.send.disabled = !!active.busy; body.appendChild(cm);
    }
    if (active.msg) { var er = el('div', 'hub-cm-err', hubT(active.msg.key, active.msg.vars)); er.id = 'hub-cm-msg'; body.appendChild(er); }
    if (ctl.loadErr) { var le = el('div', 'hub-cm-err', hubT('cm.loadError', { err: errText(ctl.loadErr) })); le.id = 'hub-cm-loaderr'; body.appendChild(le); }
    var threads = buildThreads(ctl.items);
    var list = el('div'); list.id = 'hub-cm-list'; body.appendChild(list);
    if (!threads.length && !ctl.loadErr) list.appendChild(el('div', 'hub-cm-empty', hubT('cm.empty')));
    threads.forEach(function (th) {
      var tbox = el('div', 'hub-cm-thread' + (th.resolved ? ' resolved' : '')); tbox.dataset.id = th.root.id; tbox.dataset.resolved = th.resolved ? '1' : '0';
      if (th.resolved && !active.expanded[th.root.id]) {      // a resolved thread collapses to one line
        var sm = el('button', 'hub-cm-sum'); sm.type = 'button'; sm.dataset.act = 'expand'; sm.setAttribute('aria-expanded', 'false');
        sm.appendChild(el('span', null, hubT('cm.resolvedThread', { n: th.count }) + ' · ' + th.root.text.slice(0, 60) + (th.root.text.length > 60 ? '…' : '')));
        sm.appendChild(el('span', 'hub-cm-tag', hubT('cm.resolvedTag')));
        sm.addEventListener('click', function () { active.expanded[th.root.id] = true; paintDrawer(); });
        tbox.appendChild(sm); list.appendChild(tbox); return;
      }
      if (th.resolved) { var tg = el('div', 'hub-cm-act'); tg.appendChild(el('span', 'hub-cm-tag', hubT('cm.resolvedTag'))); var col_ = el('button', 'hub-cm-b sm ghost', '−'); col_.type = 'button'; col_.dataset.act = 'collapse'; col_.setAttribute('aria-label', hubT('cm.close')); col_.addEventListener('click', function () { delete active.expanded[th.root.id]; paintDrawer(); }); tg.appendChild(col_); tbox.appendChild(tg); }
      tbox.appendChild(commentNode(th.root, true, th));
      th.replies.forEach(function (r) { tbox.appendChild(commentNode(r, false, th)); });
      if (active.replying === th.root.id && canComment(u.role)) {
        var rp = composer(hubT('cm.replyPh'), function (v) { post(v, th.root.id); }, replyDraft, 'cm.reply', function () { active.replying = null; paintDrawer(); });
        rp.ta.id = 'hub-cm-reply'; rp.send.id = 'hub-cm-reply-send'; tbox.appendChild(rp);
      }
      list.appendChild(tbox);
    });
  }

  /* Home: the unresolved threads of the org (head coach + HPD) */
  function mountHome(o) {
    injectCss();
    var box = el('section', 'hub-cm-home'); box.id = 'hub-cm-home'; o.host.appendChild(box);
    var state = { items: null, err: null, teams: {} };
    function paint() {
      box.textContent = ''; box.appendChild(el('h2', null, hubT('cm.home.title') + (state.items ? ' (' + openThreads(state.items).length + ')' : '')));
      if (state.err) { var e = el('div', 'hub-cm-err', hubT('cm.home.error', { err: errText(state.err) })); e.id = 'hub-cm-home-err'; box.appendChild(e); return; }
      if (!state.items) { box.appendChild(el('div', 'hub-cm-empty', hubT('cm.loading'))); return; }
      var th = openThreads(state.items);
      if (!th.length) { var n = el('div', 'hub-cm-empty', hubT('cm.home.none')); n.id = 'hub-cm-home-none'; box.appendChild(n); return; }
      th.forEach(function (t) {
        var row = el('div', 'hub-cm-hrow'); row.dataset.id = t.root.id; row.dataset.type = t.root.targetType;
        var tx = el('div', 't'); tx.appendChild(el('div', 'for', hubT('cm.for.' + t.root.targetType, forVars(t.root, state)))); tx.appendChild(el('div', 'hub-cm-meta', '')); tx.lastChild.appendChild(roleTag(t.root)); tx.lastChild.appendChild(el('span', null, stamp(t.root.createdAt) + (t.replies.length ? ' · ' + hubT('cm.home.replies', { n: t.replies.length }) : '')));
        tx.appendChild(el('div', 'tx', t.root.text.length > 140 ? t.root.text.slice(0, 140) + '…' : t.root.text)); row.appendChild(tx);
        var href = linkFor(t.root, state.teams);
        if (href) { var a = el('a', 'hub-cm-open', hubT('cm.home.open')); a.href = href; row.appendChild(a); }
        box.appendChild(row);
      });
    }
    function forVars(c, st) {      // the label of a thread without loading every plan: the plan name when the template is known
      var p = parseTarget(c.targetType, c.targetId) || {}, name = (p.templateId && st.names[p.templateId]) || p.templateId || p.athleteUid || '';
      return { name: name, n: p.weekIdx != null ? p.weekIdx + 1 : '', code: p.index != null ? String(p.index + 1) : '', season: p.seasonKey || '' };
    }
    state.names = {};
    window.addEventListener('hub:lang', paint);
    paint();
    (async function () {
      try {
        var res = await Promise.all([listAll(o.db, o.user.orgId), o.db.collection('seasonTemplates').doc(o.user.orgId).collection('templates').get().then(function (s) { return s.docs; }, function () { return []; })]);
        res[1].forEach(function (d) { var x = d.data(); state.teams[d.id] = x.team || null; state.names[d.id] = x.name || d.id; });
        if (o.athleteName) { /* athlete names are not needed: the label shows the plan or the uid */ }
        state.items = res[0];
      } catch (e) { state.err = e; }
      paint();
    })();
    return { paint: paint, state: state };
  }

  return {
    TYPES: TYPES, MAX_TEXT: MAX_TEXT, targetId: targetId, parseTarget: parseTarget, isValidTarget: isValidTarget, validateText: validateText, authorRoleOf: authorRoleOf,
    canComment: canComment, canResolve: canResolve, canEdit: canEdit, canDelete: canDelete, newComment: newComment, buildThreads: buildThreads, countOf: countOf,
    openThreads: openThreads, linkFor: linkFor, mount: mount, mountHome: mountHome, closeDrawer: closeDrawer
  };
})();
