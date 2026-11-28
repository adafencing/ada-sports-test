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
