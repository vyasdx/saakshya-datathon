'use strict';

// Saakshya agentic query: LLM plans -> search_firs tool (safe ZCQL) -> cited answer.
// Trust layer: grounding verification — every cited CrimeNo must exist in the
// retrieved set, and empty retrieval forces the hard refusal. The model is never
// trusted to self-certify.

const { chat } = require('./quickml');
const { scopeRows } = require('./rbac');

const REFUSAL = 'Not found in database.';
const POLICY_DECLINE = 'Saakshya does not score or profile people. It flags patterns and places, never persons. Cited case history is available instead.';

const SYSTEM_PROMPT = [
	'You are Saakshya, a secure evidence-grounded assistant for Karnataka State Police investigators.',
	'You answer ONLY from FIR records returned by the search_firs tool. ALWAYS search before answering.',
	'Search broadly: prefer a single keyword or crime_type; if a search returns few or zero results, retry once with broader/different filters before concluding.',
	'For every factual claim, append its citation in the exact format [CrimeNo <18-digit number> / <Police Station>].',
	`If the retrieved records do not contain the answer, reply exactly: "${REFUSAL}" — and never mix that sentence into an answer that cites records.`,
	'Never guess, extrapolate, or use outside knowledge.',
	'Describe only the records your searches returned; never claim what the whole database does or does not contain (e.g. do not say "there is only one such case"). If a search returns few results, broaden and search again before answering.',
	`If asked to risk-score, rank, or predict behaviour of any person, reply exactly: "${POLICY_DECLINE}" — optionally followed by that person's cited case history from retrieved records.`,
	'Answer in the same language as the question (English or Kannada). Kannada questions get Kannada answers.',
	'When searching, translate Kannada terms to English keywords first (the database narrative is mostly English).'
].join(' ');

// Workflow 3: one-click investigation brief. Same search + grounding + audit
// pipeline; the model composes a structured, court-ready summary instead of prose.
const BRIEF_ADDENDUM = [
	'\n\nThe officer has requested an INVESTIGATION BRIEF. After searching, structure your answer with these exact markdown headings:',
	'**Summary** — 2-3 sentences on what the records collectively show.',
	'**Linked cases** — each on its own line as: CrimeNo / Station / crime type / date / status, with the citation.',
	'**Common modus operandi** — the objective behavioural pattern (tools, vehicle, script, entry method) that connects them. Behaviour only.',
	'**Investigative leads** — retrospective, evidence-based next steps (records to pull, links to verify). NEVER predict future crime or profile a person.',
	'**Status overview** — how many cases are under investigation vs chargesheeted.',
	'Cite every factual claim as [CrimeNo <number> / <Station>]. Use only retrieved records; if none, reply with the exact refusal sentence.'
].join(' ');

const TOOLS = [
	{
		type: 'function',
		function: {
			name: 'search_firs',
			description:
				'Search the police FIRs database. Returns matching FIR records with narratives. ' +
				'Provide at least one filter. Use simple single-word keywords when possible.',
			parameters: {
				type: 'object',
				properties: {
					keyword: { type: 'string', description: 'free-text keyword searched in the crime narrative and crime type (English), e.g. burglary, crowbar, copper, window' },
					station: { type: 'string', description: 'police station name, e.g. Jayanagar PS, Madiwala PS' },
					alias: { type: 'string', description: 'accused alias / nickname, e.g. Kencha, Bhadra (matches both alias and name fields)' },
					accused: { type: 'string', description: 'accused person name OR alias, e.g. Anand Gowda or Kencha (matches both fields)' },
					crime_type: { type: 'string', description: 'crime type, e.g. House Break-in, Theft, UPI Fraud, Chain Snatching' }
				}
			}
		}
	}
];

const SELECT_COLS =
	'SELECT CrimeNo, CrimeRegisteredDate, PoliceStation, District, CrimeMajorHead, CrimeMinorHead, ' +
	'CaseStatus, ActSection, ComplainantName, AccusedName, AccusedAlias, BriefFacts FROM FIRs';

// SAKSH-BUG-04: Catalyst ZCQL `LIKE '%…%'` returns 0 rows on every column
// (probes: eq_exact=4, like_hyphen=0, like_word=0). So: fetch rows, filter in code.
// ponytail: full-scan filter is exact at PoC scale (12 rows, LIMIT 200);
// at 10-lakh cases this becomes Catalyst Search / indexed equality filters.
//
// SAKSH-BUG-16: match punctuation-insensitively — collapse every non-alphanumeric
// run to a single space on BOTH sides before the substring test. Without this a
// natural query "tool marks" misses the narrative "tool-marks" (hyphen), and since
// keyword is AND-combined with crime_type one brittle miss zeroes out good hits.
// Also lets "house break in" find "House Break-in". Keeps letters of any script (\p{L}).
const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const has = (v, needle) => v != null && needle != null && norm(v).includes(norm(needle));

function matchRow(r, f) {
	if (f.keyword && ![r.BriefFacts, r.CrimeMinorHead, r.CrimeMajorHead].some((v) => has(v, f.keyword))) return false;
	if (f.station && !has(r.PoliceStation, f.station)) return false;
	// person filters match either the name or the alias field, transparently
	if (f.alias && !(has(r.AccusedAlias, f.alias) || has(r.AccusedName, f.alias))) return false;
	if (f.accused && !(has(r.AccusedName, f.accused) || has(r.AccusedAlias, f.accused))) return false;
	if (f.crime_type && !(has(r.CrimeMinorHead, f.crime_type) || has(r.CrimeMajorHead, f.crime_type))) return false;
	return true;
}

async function searchFIRs(app, filters, retrieved, trace, officer) {
	const f = filters || {};
	if (!f.keyword && !f.station && !f.alias && !f.accused && !f.crime_type) {
		trace.push({ tool: 'search_firs', filters: f, error: 'no filters given' });
		return [];
	}
	const out = await app.zcql().executeZCQLQuery(`${SELECT_COLS} LIMIT 200`);
	const matched = out.map((r) => r.FIRs).filter((r) => matchRow(r, f));
	// §10 RBAC: an officer only ever sees rows inside their jurisdiction —
	// enforced here at the retrieval layer, not in the prompt.
	const rows = scopeRows(matched, officer);
	rows.forEach((r) => retrieved.set(r.CrimeNo, r));
	trace.push({
		tool: 'search_firs', filters: f, matches: rows.length,
		...(matched.length !== rows.length ? { withheldByJurisdiction: matched.length - rows.length } : {})
	});
	return rows;
}

// Grounding verification: strip citations the retrieval never produced;
// force the refusal when nothing was retrieved or nothing valid remains.
function verifyGrounding(answer, retrieved) {
	const cited = [...new Set(answer.match(/\b\d{18}\b/g) || [])];
	const valid = cited.filter((no) => retrieved.has(no));
	const invalid = cited.filter((no) => !retrieved.has(no));
	const policy = answer.includes(POLICY_DECLINE);
	const refused = !policy && answer.trim() === REFUSAL;

	if (!policy && !refused && retrieved.size === 0) {
		// model claimed something with zero retrieved evidence -> hard refuse
		return { answer: REFUSAL, citations: [], refused: true, policy: false, verification: { cited, valid: [], invalid: cited, forcedRefusal: true } };
	}
	let finalAnswer = answer;
	if (invalid.length) {
		// hallucinated citation(s): remove them rather than trust them
		invalid.forEach((no) => {
			finalAnswer = finalAnswer.replace(new RegExp(`\\[[^\\]]*${no}[^\\]]*\\]`, 'g'), '[citation removed — not in retrieved records]');
		});
	}
	// SAKSH-BUG-07: a stray refusal sentence inside a grounded/cited or
	// policy-decline answer is contradictory output — strip it (the refusal
	// is only valid standalone).
	if ((valid.length || policy) && finalAnswer.trim() !== REFUSAL) {
		finalAnswer = finalAnswer.replace(new RegExp(`\\**${REFUSAL.replace('.', '\\.')}\\**`, 'g'), '').trim();
	}
	const citations = valid.map((no) => {
		const r = retrieved.get(no);
		return {
			CrimeNo: no, PoliceStation: r.PoliceStation, CrimeMinorHead: r.CrimeMinorHead,
			CaseStatus: r.CaseStatus, CrimeRegisteredDate: r.CrimeRegisteredDate, BriefFacts: (r.BriefFacts || '').slice(0, 90)
		};
	});
	return {
		answer: finalAnswer,
		citations,
		refused,
		policy,
		verification: { cited, valid, invalid, forcedRefusal: false }
	};
}

async function ask(app, question, officer, mode, deps) {
	const chatFn = (deps && deps.chat) || chat; // injectable for tests
	const retrieved = new Map(); // CrimeNo -> row, across all tool calls
	const trace = [];
	const system = mode === 'brief' ? SYSTEM_PROMPT + BRIEF_ADDENDUM : SYSTEM_PROMPT;
	const messages = [
		{ role: 'system', content: system },
		{ role: 'user', content: question }
	];

	// NOTE: QuickML's /glm/chat validator rejects extra keys (tool_calls / tool_call_id)
	// inside history messages, so tool exchanges are flattened into plain {role, content}
	// messages. SAKSH-BUG-06: flattening must NOT use a teachable syntax like
	// "[TOOL_CALL] fn({...})" — the model mimics it and emits textual tool calls,
	// breaking the native protocol. So results are injected as neutral user messages,
	// and a fallback parser executes text-form calls if the model relapses anyway.
	const parseTextToolCall = (text) => {
		const m = /search_firs\s*\(\s*(\{[\s\S]*?\})\s*\)/.exec(text || '');
		if (!m) return null;
		try { return JSON.parse(m[1]); } catch { return null; }
	};

	const extractToolFilters = (message) => {
		const calls = [];
		for (const tc of message.tool_calls || []) {
			const rawArgs = tc.function && tc.function.arguments;
			if (rawArgs && typeof rawArgs === 'object') calls.push(rawArgs);
			else { try { calls.push(JSON.parse(rawArgs || '{}')); } catch { calls.push({}); } }
		}
		if (!calls.length) {
			const textual = parseTextToolCall(message.content);
			if (textual) calls.push(textual);
		}
		return calls;
	};

	let message;
	const ranSearches = new Set(); // SAKSH-ENH-07: don't re-run identical searches
	for (let turn = 0; turn < 4; turn++) {
		message = await chatFn(app, messages, TOOLS);
		const calls = extractToolFilters(message);
		if (!calls.length) break;
		for (const filters of calls) {
			const key = JSON.stringify(filters);
			if (ranSearches.has(key)) {
				trace.push({ tool: 'search_firs', filters, skipped: 'duplicate search' });
				messages.push({
					role: 'user',
					content: 'You already ran that exact search. Do NOT repeat it. If it returned nothing, try a DIFFERENT filter — a keyword from the narrative, the alias/accused field, or a crime_type — before concluding. Only reply with the refusal sentence after several different searches all return nothing.'
				});
				continue;
			}
			ranSearches.add(key);
			let rows = [];
			try {
				rows = await searchFIRs(app, filters, retrieved, trace, officer);
			} catch (e) {
				trace.push({ tool: 'search_firs', filters, error: String(e.message || e) });
			}
			messages.push({
				role: 'user',
				content:
					`Database search for ${JSON.stringify(filters)} returned ${rows.length} record(s):\n${JSON.stringify(rows)}\n\n` +
					'Using ONLY these records (and any from earlier searches), give your final answer to my original question. ' +
					'Cite every claim as [CrimeNo <number> / <Station>]. ' +
					'If you need a different search, use the search_firs tool. If the records cannot answer the question, reply with the exact refusal sentence.'
			});
		}
	}

	// strip any leaked scaffolding from the final text before verification
	const strip = (s) => (s || '')
		.replace(/\[TOOL_CALL\][^\n]*/g, '')
		.replace(/search_firs\s*\(\s*\{[\s\S]*?\}\s*\)/g, '')
		.trim();
	let raw = strip(message && message.content);

	// SAKSH-BUG-17: if the model spent all its turns searching and never composed a
	// final answer, message.content is empty — the UI would render a BLANK answer
	// (seen on "murder cases in Jayanagar": 4 searches, then nothing). Force one
	// tool-free finalization turn to answer from what was already retrieved.
	if (!raw) {
		messages.push({
			role: 'user',
			content: `Stop searching. Using ONLY the records already retrieved, answer my original question now — do NOT call any tools. Cite each claim as [CrimeNo <number> / <Station>]. If those records cannot answer it, reply with exactly: "${REFUSAL}"`
		});
		try {
			const finalMsg = await chatFn(app, messages); // no tools -> must answer in text
			raw = strip(finalMsg && finalMsg.content);
		} catch (e) {
			trace.push({ finalize_error: String((e && e.message) || e) });
		}
	}
	// last-resort: never return a blank answer to the officer
	if (!raw) raw = REFUSAL;

	const result = verifyGrounding(raw, retrieved);
	return Object.assign(result, { retrievedCount: retrieved.size, trace, mode: mode || 'query' });
}

module.exports = { ask, REFUSAL, matchRow };
