'use strict';
// Self-checks. Run: node agent.selftest.js  (no framework)
//   SAKSH-BUG-16: punctuation-insensitive keyword/crime_type matching (matchRow)
//   SAKSH-BUG-17: turn-budget exhaustion must never yield a blank answer (ask)
const assert = require('assert');
const { matchRow, ask, REFUSAL } = require('./agent');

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

console.log('SAKSH-BUG-16 punctuation-insensitive matching verified');

// SAKSH-BUG-17: simulate the model burning every turn on searches (never composing
// an answer). ask() must NOT return a blank — the tool-free finalization (or the
// last-resort) must produce the refusal.
(async () => {
	const fakeApp = { zcql: () => ({ executeZCQLQuery: async () => [] }) };
	const officer = { name: 'Test', rank: 'SP', scope: 'ALL', email: 't@x' };
	let n = 0;
	const fakeChat = async (app, messages, tools) => {
		if (tools && tools.length) {
			// keep asking to search (distinct filters so the dup-guard doesn't skip)
			return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'search_firs', arguments: JSON.stringify({ keyword: 'murder' + (n++) }) } }] };
		}
		// tool-free finalization turn -> compose the honest refusal
		return { role: 'assistant', content: REFUSAL };
	};
	const r = await ask(fakeApp, 'Show me all murder cases', officer, undefined, { chat: fakeChat });
	assert.ok(r.answer && r.answer.trim().length, 'answer must never be blank on turn exhaustion');
	assert.strictEqual(r.answer.trim(), REFUSAL, 'exhaustion with no records -> refusal');
	assert.strictEqual(r.refused, true, 'refused flag set');
	console.log('SAKSH-BUG-17 no-blank-answer-on-exhaustion verified');
	console.log('agent.selftest OK');
})().catch((e) => { console.error('SELFTEST FAILED:', e.message); process.exit(1); });
