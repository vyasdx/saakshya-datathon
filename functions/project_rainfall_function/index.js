'use strict';

const catalyst = require('zcatalyst-sdk-node');
const seed = require('./fir_seed.json');
const { ask } = require('./agent');
const { appendAudit, verifyChain } = require('./audit');
const { resolveOfficer } = require('./rbac');

function readBody(req) {
	return new Promise((resolve) => {
		let data = '';
		req.on('data', (c) => (data += c));
		req.on('end', () => {
			try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); }
		});
	});
}

const STATIONS = seed._meta.stations; // { "0006": "Jayanagar PS", ... }
const DISTRICT = seed._meta.district.name;

// Flatten the schema-shaped corpus into FIRs table rows
function seedRows() {
	return seed.cases.map((c) => ({
		CrimeNo: c.CrimeNo,
		CaseNo: c.CaseNo,
		CrimeRegisteredDate: c.CrimeRegisteredDate,
		PoliceStation: STATIONS[c.PoliceStationID] || c.PoliceStationID,
		District: DISTRICT,
		CrimeMajorHead: c.CrimeMajorHead,
		CrimeMinorHead: c.CrimeMinorHead,
		CaseStatus: c.CaseStatus,
		ActSection: `${c.Act} ${c.Section}`,
		Latitude: String(c.lat),
		Longitude: String(c.long),
		ComplainantName: c.complainant.ComplainantName,
		AccusedName: c.accused.map((a) => a.AccusedName).join(', '),
		AccusedAlias: c.accused.map((a) => a.alias).filter(Boolean).join(', '),
		BriefFacts: c.BriefFacts
	}));
}

async function handle(req, res) {
	// admin scope: server-side seeding/queries shouldn't depend on app-user table permissions
	const app = catalyst.initialize(req, { scope: 'admin' });
	const url = new URL(req.url, 'http://x');
	const path = url.pathname.replace(/\/+$/, '') || '/';

	// SAKSH-BUG-09: no CORS headers here — the gateway injects them for whitelisted
	// origins (Authentication → Authorized Domains); doubling ACAO makes browsers
	// reject every response.
	const send = (code, body) => {
		res.writeHead(code, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify(body, null, 2));
	};

	try {
		if (path === '/') {
			return send(200, { app: 'saakshya', status: 'live', version: 9, routes: ['/seed', '/firs', '/ask', '/ask?mode=brief', '/audit', '/whoami', '/debug'] });
		}

		if (path === '/debug') {
			// controlled ZCQL probes for BUG-04 diagnosis
			const probes = {
				version: 3,
				all: null, like_hyphen: null, eq_exact: null, like_word: null, sample: null
			};
			const run = async (q) => {
				try { return (await app.zcql().executeZCQLQuery(q)).length; }
				catch (e) { return `ERR: ${String(e.message || e).slice(0, 200)}`; }
			};
			probes.all = await run('SELECT CrimeNo FROM FIRs LIMIT 200');
			probes.like_hyphen = await run("SELECT CrimeNo FROM FIRs WHERE CrimeMinorHead LIKE '%House Break-in%' LIMIT 200");
			probes.eq_exact = await run("SELECT CrimeNo FROM FIRs WHERE CrimeMinorHead = 'House Break-in' LIMIT 200");
			probes.like_word = await run("SELECT CrimeNo FROM FIRs WHERE CrimeMinorHead LIKE '%Break%' LIMIT 200");
			try {
				const s = await app.zcql().executeZCQLQuery('SELECT CrimeNo, CrimeMinorHead FROM FIRs LIMIT 3');
				probes.sample = s.map((r) => r.FIRs);
			} catch (e) { probes.sample = `ERR: ${String(e.message || e).slice(0, 200)}`; }
			return send(200, probes);
		}

		if (path === '/whoami') {
			return send(200, await resolveOfficer(catalyst, req, url.searchParams.get('officer')));
		}

		if (path === '/ask') {
			const question =
				req.method === 'POST' ? (await readBody(req)).question : url.searchParams.get('q');
			if (!question || !question.trim()) {
				return send(400, { error: 'missing question — POST {"question":"..."} or GET /ask?q=...' });
			}
			const officer = await resolveOfficer(catalyst, req, url.searchParams.get('officer'));
			const mode = url.searchParams.get('mode') === 'brief' ? 'brief' : undefined;
			const result = await ask(app, question.trim(), officer, mode);
			result.officer = { name: officer.name, rank: officer.rank, scope: officer.scope };
			// audit every query/answer into the hash chain (never blocks the answer)
			result.audit = await appendAudit(app, `${officer.rank}:${officer.email || officer.name}`, question.trim(), {
				mode: result.mode,
				refused: result.refused,
				policy: !!result.policy,
				retrieved: result.retrievedCount,
				citations: result.citations.map((c) => c.CrimeNo),
				answerHash: require('crypto').createHash('sha256').update(result.answer, 'utf8').digest('hex').slice(0, 32)
			});
			return send(200, result);
		}

		if (path === '/audit') {
			return send(200, await verifyChain(app));
		}

		if (path === '/seed') {
			const force = url.searchParams.get('force') === '1';
			const existing = await app.zcql().executeZCQLQuery('SELECT ROWID FROM FIRs LIMIT 300');
			if (existing.length && !force) {
				return send(409, { seeded: false, reason: `FIRs already has ${existing.length} rows — use /seed?force=1 to wipe and re-seed` });
			}
			const table = app.datastore().table('FIRs');
			let deleted = 0;
			if (existing.length) {
				const ids = existing.map((r) => r.FIRs.ROWID);
				await table.deleteRows(ids);
				deleted = ids.length;
			}
			const inserted = await table.insertRows(seedRows());
			return send(200, { seeded: true, deleted, count: inserted.length });
		}

		if (path === '/firs') {
			const out = await app.zcql().executeZCQLQuery(
				'SELECT CrimeNo, PoliceStation, CrimeMinorHead, CaseStatus, AccusedAlias FROM FIRs LIMIT 50'
			);
			return send(200, out.map((r) => r.FIRs));
		}

		return send(404, { error: 'not found', routes: ['/', '/seed', '/firs'] });
	} catch (e) {
		return send(500, { error: String((e && e.message) || e) });
	}
}

module.exports = (req, res) => {
	handle(req, res);
};
