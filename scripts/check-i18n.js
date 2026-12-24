#!/usr/bin/env node
/**
 * i18n consistency check for the hub (Node built-ins only).
 *
 *   node scripts/check-i18n.js            report; exit 1 on missing keys / placeholder mismatch
 *   node scripts/check-i18n.js --table    also print every AR string as a markdown table (key | English | Arabic)
 *
 * Checks, against fencing-hub/assets/hub-i18n.js (HUB_STRINGS):
 *   1. every key exists in BOTH en and ar, and the {placeholders} match
 *   2. every key referenced by the pages exists (data-i18n*, hubT/hubOpt/gateText/say literals, 'prefix.' + x patterns)
 *   3. keys that nothing references (reported, not an error)
 *   4. heuristics for hard-coded English left in the UI (static text without data-i18n, string literals passed to
 *      textContent / el() / confirm() / placeholder / title / setMsg / createTextNode without hubT)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const PAGES = ['fencing/athlete.html', 'fencing/coach-mobile.html', 'fencing-hub/index.html', 'fencing-hub/athlete-profiles/index.html', 'fencing-hub/athlete-profiles/athlete/index.html', 'fencing-hub/athlete-profiles/groups/index.html', 'fencing-hub/attendance/index.html', 'fencing-hub/attendance/reports/index.html', 'fencing-hub/periodization/index.html', 'fencing-hub/periodization/season/index.html', 'fencing-hub/periodization/mesocycle/index.html', 'fencing-hub/periodization/weeks/index.html', 'fencing-hub/periodization/individual/index.html', 'fencing-hub/periodization/individual/print/index.html', 'fencing-hub/performance/index.html', 'apps/attendance/login.html'];
const EXTRA_JS = ['assets/auth-gate.js'];   // gateText('common.*', ...) keys

// ---- load dictionaries
const i18nSrc = fs.readFileSync(path.join(ROOT, 'fencing-hub/assets/hub-i18n.js'), 'utf8');
const ctx = vm.createContext({
  window: { localStorage: { getItem() { return null; }, setItem() {} }, dispatchEvent() {} },
  document: { documentElement: {}, readyState: 'complete', addEventListener() {}, querySelectorAll() { return []; } },
  CustomEvent: class {}, Intl, console
});
vm.runInContext(i18nSrc + ';this.__S = HUB_STRINGS;', ctx);
const S = ctx.__S;
const en = S.en, ar = S.ar;

let errors = 0;
const bad = (m) => { errors++; console.log('ERROR  ' + m); };
const info = (m) => console.log(m);

// ---- 1. parity
Object.keys(en).forEach(k => { if (!(k in ar)) bad('missing in ar: ' + k); });
Object.keys(ar).forEach(k => { if (!(k in en)) bad('missing in en: ' + k); });
const ph = s => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
Object.keys(en).forEach(k => { if (k in ar && ph(en[k]) !== ph(ar[k])) bad('placeholder mismatch in ' + k + ': en[' + ph(en[k]) + '] ar[' + ph(ar[k]) + ']'); });
Object.keys(ar).forEach(k => { if (!String(ar[k]).trim()) bad('empty ar string: ' + k); });

// ---- 2/3. usage
const used = new Set();            // exact keys referenced
const prefixes = new Set();        // 'common.mark.' style dynamic prefixes (key built by concatenation) or hubOpt prefixes
const attrKeys = [];               // keys that MUST exist exactly (data-i18n*)
const literalKeys = [];            // quoted literals that look like keys
const KEYRE = "((?:common|att|rep|csv|login|per|home|athl|ap)\\.[A-Za-z0-9_.]+)";
const sources = {};
for (const f of PAGES.concat(EXTRA_JS)) sources[f] = fs.readFileSync(path.join(ROOT, f), 'utf8');

for (const f of Object.keys(sources)) {
  const t = sources[f];
  let m;
  const reAttr = /data-i18n(?:-(?:placeholder|title|alt|aria))?="([^"]+)"/g;
  while ((m = reAttr.exec(t))) attrKeys.push([f, m[1]]);
  const reLit = new RegExp("['\"]" + KEYRE + "['\"]", 'g');
  while ((m = reLit.exec(t))) literalKeys.push([f, m[1]]);
  const rePre = new RegExp("['\"]" + KEYRE + "\\.['\"]\\s*\\+|['\"]" + KEYRE + "\\.['\"]\\s*,", 'g');
  const reConcat = new RegExp("['\"]((?:common|att|rep|csv|login|per|home|athl)\\.[A-Za-z0-9_.]*\\.)['\"]\\s*\\+", 'g');
  while ((m = reConcat.exec(t))) prefixes.add(m[1]);
  const reOpt = new RegExp("hubOpt\\(\\s*['\"]" + KEYRE + "['\"]", 'g');
  while ((m = reOpt.exec(t))) prefixes.add(m[1] + '.');
}
attrKeys.forEach(([f, k]) => { used.add(k); if (!(k in en)) bad(f + ': data-i18n key not in dictionary: ' + k); });
literalKeys.forEach(([f, k]) => {
  if (k in en) { used.add(k); return; }
  const asPrefix = Object.keys(en).some(x => x.indexOf(k + '.') === 0 || x.indexOf(k) === 0);
  if (!asPrefix) bad(f + ': string looks like an i18n key but is not in the dictionary: ' + k);
});
// dynamic keys: every dictionary key under a used prefix counts as used (and the prefix must match something)
prefixes.forEach(p => {
  const hit = Object.keys(en).filter(x => x.indexOf(p) === 0);
  if (!hit.length) bad('dynamic key prefix matches nothing: ' + p);
  hit.forEach(x => used.add(x));
});
const unused = Object.keys(en).filter(k => !used.has(k));
info('keys: en ' + Object.keys(en).length + ', ar ' + Object.keys(ar).length + ' | referenced ' + used.size + ' | dynamic prefixes: ' + Array.from(prefixes).join(' '));
info('unused keys (' + unused.length + '): ' + (unused.join(', ') || 'none'));

// ---- 4. hard-coded English heuristics
const hard = [];
const LETTERS = /[A-Za-z]{3,}/;
const ALLOW_TEXT = /^(EN|ADA Sports|P|L|E|I|A)$/;
for (const f of PAGES) {
  let t = sources[f];
  const body = t.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  let m;
  const reTag = /<([a-zA-Z0-9]+)([^>]*)>([^<]*)/g;
  while ((m = reTag.exec(body))) {
    const attrs = m[2], text = m[3].replace(/&[a-z]+;/g, ' ').trim();
    if (/^(head|html|title|meta|link)$/.test(m[1])) { if (m[1] === 'title' && !/data-i18n/.test(attrs)) hard.push([f, '<title> without data-i18n']); continue; }
    if (text && LETTERS.test(text) && !/data-i18n(?!-)/.test(attrs) && !ALLOW_TEXT.test(text) && !/id="hub-(user-name|subtitle)"/.test(attrs) && !/data-lang=/.test(attrs)) {
      // elements filled by JS keep placeholder text for the no-JS case only when they have data-i18n; anything else is a leak
      hard.push([f, '<' + m[1] + '> static text: "' + text.slice(0, 60) + '"']);
    }
    ['aria-label', 'title', 'placeholder', 'alt'].forEach(a => {
      const am = new RegExp('(?:^|\\s)' + a + '="([^"]*)"').exec(attrs);
      if (am && LETTERS.test(am[1]) && !new RegExp('data-i18n-' + (a === 'aria-label' ? 'aria' : a) + '=').test(attrs)) hard.push([f, '<' + m[1] + '> ' + a + '="' + am[1] + '" has no data-i18n-*']);
    });
  }
  // JS sinks
  const js = (t.match(/<script>([\s\S]*?)<\/script>/g) || []).map(x => x.replace(/<\/?script>/g, '')).join('\n');
  js.split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\/\*|\*)/.test(line)) return;
    const code = line.replace(/\/\/.*$/, '');
    const sinks = [
      /textContent\s*=\s*(['"])([^'"]*[A-Za-z]{3,}[^'"]*)\1/,
      /\bel\('[a-z0-9]+',\s*(?:'[^']*'|null|[^,()]+),\s*(['"])([^'"]*[A-Za-z]{3,}[^'"]*)\1/,
      /confirm\(\s*(['"])([^'"]*[A-Za-z]{3,}[^'"]*)\1/,
      /placeholder\s*=\s*(['"])([^'"]*[A-Za-z]{3,}[^'"]*)\1/,
      /\.title\s*=\s*(['"])([^'"]*[A-Za-z]{3,}[^'"]*)\1/,
      /(?:setMsg|createTextNode)\(\s*(['"])([^'"]*[A-Za-z]{3,}[^'"]*)\1/,
      /setAttribute\('aria-label',\s*(['"])([^'"]*[A-Za-z]{3,}[^'"]*)\1/
    ];
    sinks.forEach(re => { const m2 = re.exec(code); if (m2) hard.push([f, 'JS line ~' + (i + 1) + ': "' + m2[2].slice(0, 60) + '"']); });
  });
}
info('hard-coded English candidates (' + hard.length + '):');
hard.forEach(([f, d]) => info('  ' + f + ' — ' + d));

if (process.argv.indexOf('--table') > -1) {
  console.log('\n| Key | English | Arabic |\n|---|---|---|');
  const esc = s => String(s).replace(/\|/g, '\\|');
  Object.keys(en).forEach(k => console.log('| `' + k + '` | ' + esc(en[k]) + ' | ' + esc(ar[k] || '') + ' |'));
}
console.log(errors ? '\n' + errors + ' error(s)' : '\ni18n check passed (no missing keys, placeholders match)');
process.exit(errors ? 1 : 0);
