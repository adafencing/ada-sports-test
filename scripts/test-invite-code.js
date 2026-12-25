#!/usr/bin/env node
/* Invite / link code: ONE definition (assets/invite-code.js) and every place that asks for or creates a code follows it. Node built-ins only. */
'use strict';
const fs = require('fs'), path = require('path');
const R = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const I = require('../assets/invite-code.js');
let pass = 0, fail = 0; const check = (n, c, d) => { if (c) pass++; else { fail++; console.log('FAIL  ' + n + (d === undefined ? '' : '  ' + JSON.stringify(d))); } };

check('length is 8', I.LENGTH === 8);
check('generate: 8 characters, unambiguous alphabet, 2000 samples', Array.from({ length: 2000 }, () => I.generate()).every(c => /^[A-HJ-NP-Z2-9]{8}$/.test(c)));
check('generate is deterministic with an injected random source', I.generate(() => 0) === 'AAAAAAAA' && I.generate(() => 0.999999) === '99999999');
check('normalize: trim + upper case', I.normalize('  abcd2345 ') === 'ABCD2345');
check('normalize: spaces and dashes dropped', I.normalize('abcd 2345') === 'ABCD2345' && I.normalize('ABCD-2345') === 'ABCD2345' && I.normalize('ab cd-23 45') === 'ABCD2345');
check('normalize: cut at 8, never padded; a 6-character legacy code stays 6', I.normalize('ABCD2345XY') === 'ABCD2345' && I.normalize('abc123') === 'ABC123' && I.normalize('ATH123') === 'ATH123');
check('normalize: null / undefined / junk -> empty string', I.normalize(null) === '' && I.normalize(undefined) === '' && I.normalize('--- !!') === '');
check('clean keeps everything (used to reject an over-long shared link)', I.clean('ABCDEFGHIJ') === 'ABCDEFGHIJ');

const signup = R('signup.html'), athlete = R('fencing/athlete.html'), fns = R('functions/index.js'), sw = R('sw.js');
check('signup.html: no 6-character maxlength on the athlete / assistant code fields', !/id="f-code"[^>]*maxlength/.test(signup) && !/id="f-assistant-code"[^>]*maxlength/.test(signup));
check('signup.html: loads the shared helper and uses it for both fields, the URL code and the generator', /src="\/assets\/invite-code\.js"/.test(signup) && (signup.match(/ADA_INVITE\.normalize\(/g) || []).length >= 2 && /ADA_INVITE\.generate\(\)/.test(signup) && !/i<6;i\+\+\) out \+= chars/.test(signup));
check('signup.html: the 6 + 2 timestamp-suffix fallback is gone', !/Date\.now\(\)\.toString\(36\)\.slice\(-2\)/.test(signup));
check('fencing/athlete.html: no maxlength on #clb-code-input, loads the helper, normalises through it', !/id="clb-code-input"[^>]*maxlength/.test(athlete) && /src="\/assets\/invite-code\.js"/.test(athlete) && /ADA_INVITE\.normalize\(input\.value\)/.test(athlete));
const m = /const ASSISTANT_CODE_LENGTH = (\d+);/.exec(fns);
check('functions: the assistant code generator length equals ADA_INVITE.LENGTH', !!m && +m[1] === I.LENGTH, m && m[1]);
check('sw.js precaches the shared helper', /'\/assets\/invite-code\.js'/.test(sw));
console.log('invite-code: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
