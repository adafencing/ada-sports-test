/* Team Saudi Fencing hub — shared constants (all hub apps).
   Stored on users/{uid} as: team (string), programme (the id), location (string).
   Keep in sync with the Firestore rules allow-lists. */
var HUB_TEAMS = ['Senior', 'U20', 'U17', 'U14'];
var HUB_PROGRAMMES = [
  { id: 'SOTC',    label: 'SOTC' },
  { id: 'Reserve', label: 'Reserve' }
];
/* C athlete and Academy were merged into Reserve (scripts/migrate-programme-reserve.js). Until every user doc is migrated, a stored 'C' / 'Academy' is READ as Reserve.
   The Firestore rules still accept the legacy values (tighten them to SOTC / Reserve only after the migration has run on every project). */
var HUB_LEGACY_RESERVE = ['C', 'Academy'];
function hubProgramme(p) { return HUB_LEGACY_RESERVE.indexOf(p) > -1 ? 'Reserve' : (p === 'SOTC' || p === 'Reserve' ? p : null); }
var HUB_LOCATIONS = ['Dammam', 'Riyadh'];

/* Performance Analysis: Season Efficiency (SE, rolling 365 days) targets per team: the bouts, the lessons (attendance records ticked "Lesson") and the touches (points scored)
   within 365 days that count as a full workload. PLACEHOLDERS: every team starts on the same values (150 / 30 / 800, as the old stand-alone app). The head coach has to set the real values. */
var HUB_PERF_TARGETS = {
  Senior: { bouts: 150, lessons: 30, touches: 800 },
  U20:    { bouts: 150, lessons: 30, touches: 800 },
  U17:    { bouts: 150, lessons: 30, touches: 800 },
  U14:    { bouts: 150, lessons: 30, touches: 800 }
};

/* CES levels, from the OLD stand-alone Fencing Performance app (src/features/dashboard/Dashboard.jsx barColor + metricsCopy.jsx "traffic light"): CES >= 70 green,
   50-69 yellow, < 50 red. The old app calls them strong / average / weak; the athlete app shows them as above average / average / below average. */
/* CES is a WHOLE PERCENT 0-100 everywhere (old React app: Math.round(clamp01(points / attempts) * 100); hub-perf.js HubPerf.ces: the same). Levels from the old app's dashboard: >= 70 above average (green), 50-69 average (yellow), < 50 below average (red). Compare a CES with these directly - never a 0-1 decimal. */
var HUB_CES_LEVELS = { above: 70, average: 50 };
function hubCesLevel(v) { return typeof v !== 'number' || !isFinite(v) ? null : v >= HUB_CES_LEVELS.above ? 'above' : v >= HUB_CES_LEVELS.average ? 'average' : 'below'; }
/* Recovery ring colour bands (Fencing athlete app, Today): the score (0-100) from the existing check-in calculation is green 67-100, yellow 34-66, red 0-33. */
var HUB_RECOVERY_BANDS = { green: 67, yellow: 34 };
function hubRecoveryBand(v) { return typeof v !== 'number' || !isFinite(v) ? null : v >= HUB_RECOVERY_BANDS.green ? 'green' : v >= HUB_RECOVERY_BANDS.yellow ? 'yellow' : 'red'; }

/* Hub Home "Training apps" section: live fencing apps on their own sites (open in a new tab). The one place their URLs live.
   id = icon id on Home and the key home.train.<id>.desc in hub-i18n.js; title = the app name (not translated). */
var HUB_TRAINING_APPS = [
  { id: 'pool',  title: 'Fencing Pool', href: 'https://fencingpool.netlify.app/' },
  { id: 'de',    title: 'DE Brackets',  href: 'https://debrackets.netlify.app/' },
  { id: 'relay', title: 'Team Relay',   href: 'https://fencing-team-sheet.netlify.app/' }
];

/* Phase load targets per week, per phase. SOURCE: ADA's PHASE_LOAD_TARGETS in fencing/coach-desktop.html (copied because the hub
   pages cannot import from an ADA page). volume / intensity / sessions are ADA's display values (the hub translates the words);
   wtl is ADA's weekly-load range text; lo / hi are the same range as numbers (AU) for the Mesocycle chart band ('< 300' = 0..300).
   The test scripts/test-mesocycle.js compares every value with ADA's own object, so a change in ADA fails the test. */
var HUB_PHASE_TARGETS = {
  off:     { volume: 'Rest',     intensity: 'None',     wtl: '< 300',     lo: 0,    hi: 300,  sessions: '0–2' },
  prep:    { volume: 'High',     intensity: 'Moderate', wtl: '2800–3400', lo: 2800, hi: 3400, sessions: '5–6' },
  phys:    { volume: 'Mod-High', intensity: 'High',     wtl: '2600–3200', lo: 2600, hi: 3200, sessions: '5–6' },
  precomp: { volume: 'Low',      intensity: 'High',     wtl: '1500–2200', lo: 1500, hi: 2200, sessions: '4–5' },
  comp:    { volume: 'Very Low', intensity: 'Max',      wtl: '1000–1800', lo: 1000, hi: 1800, sessions: '3–4' },
  trans:   { volume: 'Low',      intensity: 'Low',      wtl: '800–1400',  lo: 800,  hi: 1400, sessions: '3–4' }
};

/* Roles in the hub (users/{uid}.role): 'coach' = head coach, 'assistantCoach', 'hpd' = High Performance Director (view everything of ONE org, plus comments).
   Pages decide what to show with these helpers: only the head coach edits plans; assistants take attendance; the HPD is read-only everywhere
   (it can still open Attendance Reports, CSV exports and every print / PDF, and write comments). */
/* Timeline | Calendar switch + Print button (Season and Mesocycle pages). The choice is remembered per page and per device in localStorage
   ('ada:fencing:seasonView' / 'ada:fencing:mesoView'); the default is the Timeline. The calendar views never write anything. */
var HUB_VIEW_KEYS = { season: 'ada:fencing:seasonView', meso: 'ada:fencing:mesoView' };
var HUB_GROUP_COLORS = { fencing: '#3b82f6', sc: '#ef4444', recovery: '#94a3b8', competition: '#FF6F61', activation: '#f59e0b' };   // the colours of the Weekly plan cards (+ the Activation chip)
function hubViewGet(page) { try { return window.localStorage.getItem(HUB_VIEW_KEYS[page]) === 'calendar' ? 'calendar' : 'timeline'; } catch (e) { return 'timeline'; } }
function hubViewSet(page, v) { try { window.localStorage.setItem(HUB_VIEW_KEYS[page], v === 'calendar' ? 'calendar' : 'timeline'); } catch (e) {} }
function hubWeekdayNames() { var o = []; for (var i = 0; i < 7; i++) o.push(hubFmtDate('2026-01-' + (i + 4 < 10 ? '0' : '') + (i + 4), 'wd')); return o; }   // Sun..Sat (2026-01-04 is a Sunday), translated
var HUB_ICONS = {
  timeline: '<svg class="ti ti-timeline" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M5 17V9a2 2 0 0 1 2-2h8M19 7v8a2 2 0 0 1-2 2H9"/></svg>',
  calendar: '<svg class="ti ti-calendar" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M16 3v4M8 3v4M4 11h16"/></svg>',
  printer: '<svg class="ti ti-printer" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M17 17h2a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h2"/><path d="M17 9V5a2 2 0 0 0-2-2H9a2 2 0 0 0-2 2v4"/><rect x="7" y="13" width="10" height="8" rx="2"/></svg>'
};
/* host: an empty element at the top-right of the page body. o = {page:'season'|'meso', onChange(view), onPrint()}. Returns {view(), set(v), paint()}. */
function hubMountViewBar(host, o) {
  var view = hubViewGet(o.page), seg = document.createElement('div'), btns = {};
  host.className = (host.className ? host.className + ' ' : '') + 'hub-viewbar';
  seg.className = 'hub-seg'; seg.setAttribute('role', 'group');
  ['timeline', 'calendar'].forEach(function (v) {
    var b = document.createElement('button'); b.type = 'button'; b.dataset.view = v; b.id = 'hub-view-' + v;
    b.innerHTML = HUB_ICONS[v] + '<span></span>';
    b.addEventListener('click', function () { if (view === v) return; view = v; hubViewSet(o.page, v); paint(); if (o.onChange) o.onChange(v); });
    seg.appendChild(b); btns[v] = b;
  });
  var pr = document.createElement('button'); pr.type = 'button'; pr.id = 'hub-view-print'; pr.className = 'hub-viewprint'; pr.innerHTML = HUB_ICONS.printer + '<span></span>';
  pr.addEventListener('click', function () { if (o.onPrint) o.onPrint(view); else window.print(); });
  host.textContent = ''; host.appendChild(seg); host.appendChild(pr);
  function paint() {
    seg.setAttribute('aria-label', hubT('cal.view'));
    ['timeline', 'calendar'].forEach(function (v) { btns[v].querySelector('span').textContent = hubT('cal.' + v); btns[v].setAttribute('aria-pressed', v === view ? 'true' : 'false'); btns[v].className = v === view ? 'on' : ''; });
    pr.querySelector('span').textContent = hubT('cal.print'); pr.setAttribute('aria-label', hubT('cal.print'));
  }
  window.addEventListener('hub:lang', paint);
  paint();
  return { view: function () { return view; }, set: function (v) { view = v === 'calendar' ? 'calendar' : 'timeline'; hubViewSet(o.page, view); paint(); if (o.onChange) o.onChange(view); }, paint: paint };
}

function hubIsHead(u) { return !!u && u.role === 'coach'; }
function hubIsAssistant(u) { return !!u && u.role === 'assistantCoach'; }
function hubIsHpd(u) { return !!u && u.role === 'hpd'; }
function hubRoleLabel(u) { return !u ? '' : u.role === 'hpd' ? hubT('common.roleHpd') : u.role === 'assistantCoach' ? hubT('common.roleAssistant') : hubT('common.roleHead'); }
