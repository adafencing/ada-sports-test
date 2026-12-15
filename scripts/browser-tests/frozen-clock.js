// A fixed "today" for the browser tests whose fixtures depend on the weekday (executed check-ins on Mon/Tue of "this week", the current-week highlight ...).
// The same instant is used by the Node-side fixture builder (new Date(FROZEN_MS)) and, through frozenClockSource(), by the page (Date / Date.now()).
// Wednesday 16 Dec 2026, 12:00 local: Sun..Wed of the current week are not in the future, Thu..Sat are.
const FROZEN_MS = new Date(2026, 11, 16, 12, 0, 0).getTime();
function frozenClockSource() {
  return '(function(){var T=' + FROZEN_MS + ',RD=Date;class FD extends RD{constructor(...a){if(a.length===0)super(T);else super(...a)}static now(){return T}}FD.UTC=RD.UTC;FD.parse=RD.parse;window.Date=FD})();';
}
module.exports = { FROZEN_MS, frozenClockSource };
