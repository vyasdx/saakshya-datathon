'use strict';
// SAKSH-BUG-16 self-check: punctuation-insensitive keyword/crime_type matching.
// Run: node agent.selftest.js  (no framework; asserts on the real matchRow)
const assert = require('assert');
const { matchRow } = require('./agent');

const crowbar = { BriefFacts: 'Blue-handled crowbar tool-marks were found on the window frame; copper wiring pulled out.', CrimeMinorHead: 'House Break-in', CrimeMajorHead: 'IPC' };
const outlier = { BriefFacts: 'Daytime break-in via duplicate key; cash missing. No tool marks.', CrimeMinorHead: 'House Break-in', CrimeMajorHead: 'IPC' };

// the bug: "tool marks" (space) must find "tool-marks" (hyphen)
assert.strictEqual(matchRow(crowbar, { keyword: 'tool marks' }), true, 'space query should match hyphenated narrative');
// keyword AND crime_type must still hold together
assert.strictEqual(matchRow(crowbar, { keyword: 'tool marks', crime_type: 'House Break-in' }), true, 'keyword+crime_type both match');
// spacing/case-insensitive crime_type
assert.strictEqual(matchRow(crowbar, { crime_type: 'house break in' }), true, 'unhyphenated crime_type matches');
// still discriminating — a keyword truly absent must NOT match
assert.strictEqual(matchRow(crowbar, { keyword: 'motorcycle' }), false, 'absent keyword must not match');
// outlier legitimately contains the phrase too (says "No tool marks") — matching is fine; the model reads context
assert.strictEqual(matchRow(outlier, { keyword: 'tool marks' }), true, 'outlier also contains the literal phrase');

console.log('agent.selftest OK — SAKSH-BUG-16 punctuation-insensitive matching verified');
