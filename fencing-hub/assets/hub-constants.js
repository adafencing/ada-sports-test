/* Team Saudi Fencing hub — shared constants (all hub apps).
   Stored on users/{uid} as: team (string), programme (the id), location (string).
   Keep in sync with the Firestore rules allow-lists. */
var HUB_TEAMS = ['Senior', 'U20', 'U17', 'U14'];
var HUB_PROGRAMMES = [
  { id: 'SOTC',    label: 'SOTC' },
  { id: 'C',       label: 'C athlete' },
  { id: 'Academy', label: 'Academy' }
];
var HUB_LOCATIONS = ['Dammam', 'Riyadh'];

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
function hubIsHead(u) { return !!u && u.role === 'coach'; }
function hubIsAssistant(u) { return !!u && u.role === 'assistantCoach'; }
function hubIsHpd(u) { return !!u && u.role === 'hpd'; }
function hubRoleLabel(u) { return !u ? '' : u.role === 'hpd' ? hubT('common.roleHpd') : u.role === 'assistantCoach' ? hubT('common.roleAssistant') : hubT('common.roleHead'); }
