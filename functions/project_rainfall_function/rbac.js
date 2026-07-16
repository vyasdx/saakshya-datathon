'use strict';

// RBAC by rank — PoC officer registry.
// ponytail: in-code map for the demo; production = Officers table fed by CCTNS
// SSO (KGID), per the sovereign architecture. Scope 'ALL' = cross-district;
// a station name = that station only (constable-level jurisdiction).
const OFFICERS = {
	'vyas4c3@gmail.com': { name: 'SP Vedavyas', rank: 'SP', scope: 'ALL' },
	'vedavyasv@outlook.com': { name: 'PC Vedavyas', rank: 'Constable', scope: 'Jayanagar PS' }
};

// Resolve the calling officer. Preferred: server-side session (cookies).
// PQ-07 fallback: the Slate and function domains differ, so browsers won't
// send the auth cookie cross-site — the client (which HAS a verified Zoho
// session) asserts its identity via ?officer=<email>. PoC-grade transport;
// production binds identity server-side via CCTNS SSO.
async function resolveOfficer(catalyst, req, assertedEmail) {
	let email = '';
	try {
		const userApp = catalyst.initialize(req);
		const user = await userApp.userManagement().getCurrentUser();
		email = (user && (user.email_id || user.email)) || '';
	} catch { /* no server session */ }
	const source = email ? 'session' : assertedEmail ? 'client-assertion' : 'none';
	if (!email && assertedEmail) email = assertedEmail;
	if (!email) return { email: '', name: 'demo-officer', rank: 'Demo', scope: 'ALL', authenticated: false, source };
	const officer = OFFICERS[email.toLowerCase()];
	if (officer) return Object.assign({ email, authenticated: true, source }, officer);
	return { email, name: email, rank: 'Unmapped', scope: 'ALL', authenticated: true, source };
}

// Jurisdiction filter: rows an officer is allowed to see.
function scopeRows(rows, officer) {
	if (!officer || officer.scope === 'ALL') return rows;
	return rows.filter((r) => r.PoliceStation === officer.scope);
}

module.exports = { resolveOfficer, scopeRows };
