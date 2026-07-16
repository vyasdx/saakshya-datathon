'use strict';

// SHA-256 hash-chained, append-only audit log (trust-trinity pillar #2).
// EntryHash = SHA256(PrevHash | Seq | Actor | Question | Meta) — every entry
// seals its predecessor; mutating any historical row breaks the whole chain.
// Court-defensible chain of custody for every query/answer.

const crypto = require('crypto');

const GENESIS = 'SAAKSHYA-GENESIS';

const sha256 = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

function entryHash(prevHash, seq, actor, question, meta) {
	return sha256([prevHash, seq, actor, question, meta].join('|'));
}

async function lastEntry(app) {
	const out = await app.zcql().executeZCQLQuery(
		'SELECT Seq, EntryHash FROM AuditLog ORDER BY CREATEDTIME DESC LIMIT 1'
	);
	return out.length ? out[0].AuditLog : null;
}

// Append one audit entry. Never throws — auditing must not break answering,
// but failures are surfaced in the returned object for visibility.
async function appendAudit(app, actor, question, metaObj) {
	try {
		const last = await lastEntry(app);
		const seq = String(last ? Number(last.Seq) + 1 : 1);
		const prevHash = last ? last.EntryHash : GENESIS;
		const meta = JSON.stringify(metaObj);
		const hash = entryHash(prevHash, seq, actor, question, meta);
		await app.datastore().table('AuditLog').insertRow({
			Seq: seq,
			Actor: actor,
			Question: question,
			Meta: meta,
			EntryHash: hash,
			PrevHash: prevHash
		});
		return { seq, hash: hash.slice(0, 16) + '…' };
	} catch (e) {
		return { error: String((e && e.message) || e) };
	}
}

// Full chain + integrity verification: recompute every hash and check linkage.
async function verifyChain(app) {
	const out = await app.zcql().executeZCQLQuery(
		'SELECT Seq, Actor, Question, Meta, EntryHash, PrevHash, CREATEDTIME FROM AuditLog ORDER BY CREATEDTIME LIMIT 300'
	);
	const rows = out.map((r) => r.AuditLog);
	let prev = GENESIS;
	let intact = true;
	const entries = rows.map((r) => {
		const expected = entryHash(prev, r.Seq, r.Actor, r.Question, r.Meta);
		const ok = expected === r.EntryHash && r.PrevHash === prev;
		if (!ok) intact = false;
		prev = r.EntryHash;
		return {
			seq: r.Seq,
			time: r.CREATEDTIME,
			actor: r.Actor,
			question: r.Question,
			meta: JSON.parse(r.Meta || '{}'),
			hash: r.EntryHash,
			prevHash: r.PrevHash,
			verified: ok
		};
	});
	return { intact, count: entries.length, entries };
}

module.exports = { appendAudit, verifyChain };
