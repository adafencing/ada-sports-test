// Static checks for the Team Saudi site: routing of every fencing page, manifest, service worker precache, no hard-coded ADA domain in fencing code. Node built-ins only; touches nothing.
const fs = require('fs'), path = require('path'); const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0; const check = (n, c, x) => { if (c) pass++; else { fail++; console.log('FAIL  ' + n + (x ? '  ' + x : '')); } };
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const walk = (d, out) => { out = out || []; fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).forEach(e => { const p = d + '/' + e.name; if (e.isDirectory()) walk(p, out); else if (/\.(html|js|json|webmanifest)$/.test(e.name)) out.push(p); }); return out; };
const fencing = walk('fencing').concat(walk('fencing-hub'), walk('teamsaudi'));
fencing.forEach(f => {
  const s = read(f);
  check(f + ': no hard-coded ada-sports.netlify.app', !/ada-sports\.netlify\.app/.test(s));
  check(f + ': no navigation to /login.html (sign-out, sign-in and reset all go to /teamsaudi/)', !/(href\s*=|replace\(|location\.href\s*=)\s*['"]\/login\.html/.test(s));
});
const hubI = read('fencing-hub/assets/hub-i18n.js');
check('hub sign-out goes to /teamsaudi/ (the standalone Attendance app keeps its login.html)', /window\.location\.replace\(window\.ADA_APP_HOME \? '\/login\.html' : '\/teamsaudi\/'\)/.test(hubI) && !/location\.replace\('\/login\.html'\)/.test(hubI));
check('hub sign-up links are <origin>/teamsaudi/signup.html?role=&code=', /window\.location\.origin \+ '\/teamsaudi\/signup\.html\?role='/.test(hubI) && !/'\/signup\.html\?role='/.test(hubI));
check('hub password reset passes the /teamsaudi/ continue URL', /\{ url: window\.location\.origin \+ '\/teamsaudi\/' \};/.test(hubI) && /sendPasswordResetEmail\(u\.email, copt\)/.test(hubI));
fencing.filter(f => /\.html$/.test(f) && !/^teamsaudi/.test(f)).forEach(f => {
  const s = read(f);
  if (/rel="manifest"/.test(s)) check(f + ': installed name: application-name "Team Saudi Fencing", apple-mobile-web-app-title "TS Fencing"', /<meta name="application-name" content="Team Saudi Fencing">/.test(s) && /<meta name="apple-mobile-web-app-title" content="TS Fencing">/.test(s));
  if (/rel="manifest"/.test(s)) check(f + ': Team Saudi manifest + apple-touch-icon', /rel="manifest" href="\/teamsaudi\/manifest\.webmanifest"/.test(s) && (!/apple-touch-icon/.test(s) || /rel="apple-touch-icon" href="\/teamsaudi\/apple-touch-icon\.png"/.test(s)) && !/site\.webmanifest/.test(s));
});
const gate = read('assets/auth-gate.js');
check('auth gate: a signed-out fencing page goes to /teamsaudi/?next=', /'\/teamsaudi\/\?next='/.test(gate));
const man = JSON.parse(read('teamsaudi/manifest.webmanifest'));
check('manifest: name Team Saudi Fencing, short_name TS Fencing, start_url /teamsaudi/, scope covers it', man.name === 'Team Saudi Fencing' && man.short_name === 'TS Fencing' && /^\/teamsaudi\//.test(man.start_url) && man.scope === '/' && man.display === 'standalone');
man.icons.forEach(i => {
  const f = path.join(ROOT, i.src), b = fs.existsSync(f) ? fs.readFileSync(f) : null, sz = i.sizes.split('x').map(Number);
  check('manifest icon ' + i.src + ' exists with the declared size (' + i.purpose + ')', !!b && b.readUInt32BE(16) === sz[0] && b.readUInt32BE(20) === sz[1]);
});
const sw = read('sw.js'), pre = (sw.match(/const PRECACHE_URLS = \[([\s\S]*?)\];/) || [])[1] || '';
['/teamsaudi/', '/teamsaudi/index.html', '/teamsaudi/signup.html', '/teamsaudi/teamsaudi.css', '/teamsaudi/ts-i18n.js', '/teamsaudi/manifest.webmanifest', '/assets/team-saudi-logo.png', '/assets/login-core.js', '/assets/signup-core.js']
  .forEach(u => check('sw precache has ' + u, pre.indexOf("'" + u + "'") > -1));
check('sw: the Team Saudi manifest is served network-first like the ADA one', /pathname === '\/teamsaudi\/manifest\.webmanifest'/.test(sw));
{
  // Netlify serves an existing file in preference to a non-forced redirect, and a root index.html (the ADA landing page) exists: the "/" rule must be forced, so "/" never serves it.
  const toml = read('netlify.toml').replace(/\r/g, ''), blocks = toml.split('[[redirects]]').slice(1), root = blocks.findIndex(b => /^\s*from = "\/"\s*$/m.test(b));
  const rb = blocks[root] || '';
  check('netlify.toml: "/" -> /teamsaudi/ with status 302 and force = true', root > -1 && /^\s*to = "\/teamsaudi\/"/m.test(rb) && /^\s*status = 302/m.test(rb) && /^\s*force = true/m.test(rb), rb.trim());
  check('the root index.html (ADA landing page) exists, so the forced rule is what stops it being served at "/"', fs.existsSync(path.join(ROOT, 'index.html')));
  const catchAll = blocks.findIndex(b => /^\s*from = "\/\*"\s*$/m.test(b));
  check('the "/" rule comes before the catch-all', root > -1 && catchAll > root);
  check('no other rule rewrites "/" or "/index.html" to the ADA landing page ahead of it', !blocks.slice(0, root).some(b => /^\s*from = "\/(index\.html)?"\s*$/m.test(b)));
}
const cfgOf = f => (read(f).match(/\/assets\/firebase-config[\w.]*\.js/) || [])[0];
['teamsaudi/index.html', 'teamsaudi/signup.html'].forEach(f => check(f + ': loads the same firebase config file as login.html (config swap is by group)', cfgOf(f) === cfgOf('login.html'), cfgOf(f) + ' vs ' + cfgOf('login.html')));
console.log('teamsaudi: ' + pass + ' checks passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
