'use strict';

const API_BASE =
	'https://project-rainfall-60076537122.development.catalystserverless.in/server/project_rainfall_function';

const $ = (id) => document.getElementById(id);
let officerEmail = ''; // set from the verified client auth session (PQ-07 transport)
let demoMode = false;  // SAKSH-ENH-16: ?demo=1 — open evaluation access, no account
const officerParam = () => (officerEmail ? `&officer=${encodeURIComponent(officerEmail)}` : '');
const demoRequested = () => new URLSearchParams(location.search).get('demo') === '1';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// md-lite: escape first, then **bold** only
const md = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');

const ICONS = {
	ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m5 12 4 4L19 6"/><circle cx="12" cy="12" r="9"/></svg>',
	search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
	ban: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="m5.7 5.7 12.6 12.6"/></svg>',
	shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 20 6v6c0 5-2.7 8.5-8 11-5.3-2.5-8-6-8-11V6l8-3Z"/><path d="m8.5 12 2.2 2.2 4.8-5"/></svg>',
	cite: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m5 12 4 4L19 6"/></svg>'
};

/* ---------- auth gate ---------- */
async function initAuth() {
	// SAKSH-ENH-16: frictionless evaluation access. `?demo=1` skips the sign-in gate
	// and runs as the unauthenticated demo officer — rbac.resolveOfficer already
	// returns {rank:'Demo', scope:'ALL'} when there is no session and no assertion,
	// so every demo query still flows through scoping and the audit chain.
	if (demoRequested()) return showApp(null, true);
	if (!window.catalyst || !catalyst.auth) return showApp(null);
	try {
		const result = await catalyst.auth.isUserAuthenticated();
		if (result && result.content) return showApp(result.content);
	} catch { /* not signed in */ }
	openSignin();
}

let loginSync = null;

// SAKSH-BUG-10: passing css_url REPLACES Zoho's default embedded stylesheet —
// including the rules that lay out the card and hide inactive auth steps —
// so every flow (password/OTP/TOTP/captcha) rendered stacked at once.
// Fix: keep Zoho's default CSS, and since the iframe is same-origin on Slate,
// layer our dark theme on top by injecting a <style> from the parent.
const LOGIN_DARK_THEME = `
	/* color-scheme mismatch makes Chrome paint the iframe canvas opaque white */
	:root { color-scheme: dark !important; }
	html, body { background: transparent !important; }
	::-webkit-scrollbar { width: 8px; }
	::-webkit-scrollbar-thumb { background: rgba(150,170,210,.25); border-radius: 8px; }
	::-webkit-scrollbar-track { background: transparent; }
	body, body * { font-family: Inter, "Segoe UI", system-ui, sans-serif !important; }
	div, section, form { background-color: transparent !important; }
	label, span, p, h1, h2, h3, a:not([class*=btn]) { color: #9FB0C8 !important; }
	input[type=text], input[type=email], input[type=password], input[type=number], input[type=tel] {
		background: rgba(5,8,14,.6) !important; color: #E9EDF4 !important;
		border: 1px solid rgba(190,205,235,.22) !important; border-radius: 10px !important;
		box-shadow: none !important;
	}
	input:focus { border-color: #F0C542 !important; outline: none !important; }
	button, input[type=submit] {
		background: linear-gradient(135deg,#F0C542,#A8770E) !important; color: #181205 !important;
		border: none !important; border-radius: 10px !important; font-weight: 700 !important;
	}
	a { color: #F0C542 !important; }
	[class*=error], [id*=error] { color: #F85149 !important; background: transparent !important; }
	body { overflow-x: hidden !important; }
`;

function syncLoginFrame() {
	const frame = document.querySelector('#loginDivElementId iframe');
	const doc = frame && frame.contentDocument;
	if (!doc || !doc.body) return;
	if (!doc.getElementById('sk-dark-theme')) {
		const s = doc.createElement('style');
		s.id = 'sk-dark-theme';
		s.textContent = LOGIN_DARK_THEME;
		(doc.head || doc.body).appendChild(s);
	}
	const active = doc.getElementById('signin_div') || doc.querySelector('.signin_box') || doc.body;
	// cap so the whole card always fits the viewport (card chrome ≈ 280px)
	const cap = Math.max(380, Math.min(640, window.innerHeight - 280));
	const h = Math.min(Math.max(Math.ceil(active.getBoundingClientRect().height) + 30, 380), cap);
	frame.style.height = h + 'px';
	$('loginDivElementId').style.height = h + 'px';
}

function openSignin() {
	const modal = $('signinModal');
	modal.removeAttribute('inert');
	modal.setAttribute('aria-hidden', 'false');
	modal.classList.add('open');
	try {
		// service_url: post-login redirect — default is /app/index.html, which we don't have
		catalyst.auth.signIn('loginDivElementId', { service_url: '/' });
	} catch { /* SDK missing: stay open with hint */ }
	if (!loginSync) loginSync = setInterval(syncLoginFrame, 400);
}

function renderBadge(initials, name, detail) {
	$('officerBadge').textContent = initials;
	$('officerBadge').classList.remove('hidden');
	$('officerMeta').innerHTML = `<strong>${esc(name)}</strong><span>${esc(detail)}</span>`;
	$('signOutBtn').classList.remove('hidden');
}

async function showApp(clientUser, isDemo) {
	demoMode = !!isDemo;
	if (loginSync) { clearInterval(loginSync); loginSync = null; }
	const modal = $('signinModal');
	modal.classList.remove('open');
	modal.setAttribute('aria-hidden', 'true');
	modal.setAttribute('inert', '');

	// SAKSH-ENH-16: demo session — labelled honestly, never dressed up as a sworn officer
	if (demoMode) {
		officerEmail = '';
		renderBadge('DEMO', 'Demo Officer', 'Evaluation access · All stations');
		$('signOutBtn').title = 'Exit demo';
		return;
	}

	// client-side identity first: badge + sign-out always work once signed in
	if (clientUser) {
		officerEmail = clientUser.email_id || clientUser.email || '';
		renderBadge('👮', `${clientUser.first_name || ''} ${clientUser.last_name || ''}`.trim() || officerEmail, officerEmail);
	}
	// resolve rank + jurisdiction (server session preferred; client assertion fallback)
	try {
		const r = await fetch(`${API_BASE}/whoami?x=1${officerParam()}`, { credentials: 'include' });
		const o = await r.json();
		if (o && o.authenticated) {
			renderBadge(o.rank === 'Constable' ? 'PC' : o.rank, o.name,
				`${o.rank} · ${o.scope === 'ALL' ? 'All stations' : o.scope}`);
		}
	} catch { /* keep client badge */ }
}

$('signOutBtn').addEventListener('click', () => {
	if (demoMode) { location.href = '/'; return; } // leaving demo just drops ?demo=1
	if (window.catalyst && catalyst.auth) catalyst.auth.signOut(window.location.href);
});

// "Continue as Demo Officer" on the sign-in card — navigates so the URL stays shareable
document.addEventListener('DOMContentLoaded', () => {
	const b = $('demoEnterBtn');
	if (b) b.addEventListener('click', () => { location.href = '/?demo=1'; });
});

document.addEventListener('DOMContentLoaded', initAuth);

/* ---------- answer states ---------- */
function showState(html, title) {
	$('idleView').classList.add('hidden');
	$('groundedView').classList.add('hidden');
	$('exportBar').classList.add('hidden');
	$('stateView').classList.remove('hidden');
	$('stateView').innerHTML = html;
	$('answerTitle').textContent = title;
}

const stateLoading = () => showState(`
	<div class="state-card">
		<div class="state-icon" style="color:var(--accent-a)">${ICONS.search}</div>
		<h3>Verifying source records</h3>
		<p>Searching FIRs, checking policy boundaries, and sealing the query into the audit chain.</p>
		<div class="loading-bars" aria-hidden="true"><i></i><i></i><i></i></div>
	</div>`, 'Verification in progress');

const stateRefused = () => showState(`
	<div class="state-card">
		<div class="state-icon" style="color:var(--muted)">${ICONS.search}</div>
		<h3>Not found in database</h3>
		<p>No source record supports an answer to this question. SAAKSHYA refuses rather than guesses — this is the anti-hallucination guarantee.</p>
	</div>`, 'Evidence unavailable');

const statePolicy = (answer) => showState(`
	<div class="state-card">
		<div class="state-icon" style="color:var(--accent-a)">${ICONS.ban}</div>
		<h3>Request declined by policy</h3>
		<p>${md(answer)}</p>
		<p style="margin-top:10px"><code>FLAGS PATTERNS &amp; PLACES — NEVER PEOPLE</code></p>
	</div>`, 'Policy refusal');

const stateError = (msg) => showState(`
	<div class="state-card">
		<div class="state-icon" style="color:var(--bad)">${ICONS.ban}</div>
		<h3>Something went wrong</h3>
		<p>${esc(msg)}</p>
	</div>`, 'Error');

/* ---------- render a grounded answer ---------- */
function renderGrounded(q, data) {
	$('idleView').classList.add('hidden');
	$('stateView').classList.add('hidden');
	$('groundedView').classList.remove('hidden');
	$('exportBar').classList.remove('hidden');
	$('answerTitle').textContent = data.mode === 'brief' ? 'Investigation brief' : 'Grounded response';

	$('statusLine').className = 'status-line';
	$('statusMain').innerHTML =
		`${ICONS.ok}<span>Grounded on ${data.retrievedCount} record(s) · ${data.citations.length} citation(s) verified</span>`;
	$('statusCode').innerHTML = data.audit && data.audit.hash ? `🔒 AUDIT SEAL<br>${esc(data.audit.hash)}` : '';
	$('answerMeta').innerHTML = `QUERY #${esc((data.audit && data.audit.seq) || '—')}<br>${new Date().toLocaleTimeString('en-IN')} IST`;

	$('questionEcho').textContent = q;
	$('answerText').innerHTML = md(data.answer);

	$('citationRow').innerHTML = data.citations
		.map((c) => `<span class="citation">${ICONS.cite}[${esc(c.CrimeNo)} · ${esc(c.PoliceStation)}]</span>`)
		.join('');

	const st = $('stamp');
	if (data.citations.length) {
		$('stampMeta').textContent = `${data.citations.length} / ${data.citations.length} SOURCES · SHA-256`;
		st.classList.remove('hidden');
	} else st.classList.add('hidden');

	$('evidenceTable').innerHTML = data.citations
		.map(
			(c) =>
				`<div class="record"><strong>${esc(c.CrimeNo)} · ${esc(c.PoliceStation)}</strong>` +
				`<span>${esc(c.CrimeMinorHead)} — ${esc(c.BriefFacts || '')}…</span>` +
				`<time>${esc(c.CrimeRegisteredDate || '')} · ${esc(c.CaseStatus)}</time></div>`
		)
		.join('');

	// evidence path from the real trace + verification
	const steps = [];
	(data.trace || []).forEach((t) => {
		if (t.skipped) return steps.push(`<b>Duplicate search skipped</b> — model nudged to conclude.`);
		let s = `<b>Searched</b> ${esc(JSON.stringify(t.filters))} → ${t.matches ?? 0} record(s)`;
		if (t.withheldByJurisdiction) s += ` · <b>${t.withheldByJurisdiction} withheld by jurisdiction (RBAC)</b>`;
		if (t.error) s += ` · error: ${esc(t.error)}`;
		steps.push(s);
	});
	const v = data.verification || {};
	steps.push(`<b>Grounding verified:</b> ${((v.valid || []).length)} citation(s) matched to retrieved records; ${(v.invalid || []).length} stripped.`);
	steps.push(`<b>Answer bounded:</b> evidence linkage only — no guilt, identity, or future-risk inference.`);
	$('traceBody').innerHTML = steps
		.map((s, i) => `<div class="trace-step"><b>${i + 1}</b><div>${s}</div></div>`)
		.join('');
}

/* ---------- ask ---------- */
let lastResult = null; // for PDF export

async function ask(question, mode) {
	stateLoading();
	$('runQuery').disabled = true;
	try {
		const m = mode === 'brief' ? '&mode=brief' : '';
		const resp = await fetch(`${API_BASE}/ask?q=${encodeURIComponent(question)}${officerParam()}${m}`, { credentials: 'include' });
		const data = await resp.json();
		if (data.error) return stateError(data.error);
		if (data.policy) { lastResult = null; statePolicy(data.answer); }
		else if (data.refused) { lastResult = null; stateRefused(); }
		else { lastResult = Object.assign({ question }, data); renderGrounded(question, data); }
		loadAudit(); // chain grows with every query — keep the panel live
	} catch (e) {
		stateError(String(e.message || e));
	} finally {
		$('runQuery').disabled = false;
	}
}

// §1 "Save the Conversation History in PDF format locally" — browser-native
// print-to-PDF of a clean, branded, print-friendly document. No external
// service, works offline, officer chooses where it saves.
function briefPrintHtml(d) {
	const answerHtml = esc(d.answer)
		.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
		.replace(/\[(\d{18})\s*\/\s*([^\]]+)\]/g, '<span class="cite">[$1 / $2]</span>')
		.replace(/\n/g, '<br>');
	const rows = (d.citations || [])
		.map((c) => `<tr><td class="mono">${esc(c.CrimeNo)}</td><td>${esc(c.PoliceStation)}</td><td>${esc(c.CrimeMinorHead || '')}</td><td>${esc(c.CaseStatus || '')}</td><td>${esc(c.CrimeRegisteredDate || '')}</td></tr>`)
		.join('');
	const o = d.officer || {};
	const title = d.mode === 'brief' ? 'Investigation Brief' : 'Evidence-Grounded Query Result';
	const n = (d.citations || []).length;
	return `<!doctype html><html><head><meta charset="utf-8"><title>Saakshya — ${esc(title)}</title><style>
		@page { margin: 18mm; }
		* { box-sizing: border-box; }
		body { font-family: Arial, sans-serif; color: #1a1a1a; font-size: 12.5px; line-height: 1.6; }
		.head { display: flex; justify-content: space-between; border-bottom: 3px solid #A8770E; padding-bottom: 12px; }
		.brand { font-size: 21px; font-weight: 800; color: #8a6209; letter-spacing: 2px; }
		.brand small { display: block; font-size: 10.5px; color: #555; font-weight: normal; letter-spacing: .3px; }
		.meta { text-align: right; font-size: 10.5px; color: #555; font-family: monospace; }
		h1 { font-size: 15px; margin: 20px 0 4px; }
		.q { background: #faf6ea; border-left: 4px solid #A8770E; padding: 9px 13px; margin: 8px 0 16px; font-style: italic; }
		.cite { color: #8a6209; font-family: monospace; font-weight: bold; }
		table { width: 100%; border-collapse: collapse; margin-top: 16px; }
		th { text-align: left; font-size: 10px; text-transform: uppercase; color: #666; border-bottom: 2px solid #ddd; padding: 6px; }
		td { padding: 6px; border-bottom: 1px solid #eee; }
		.mono { font-family: monospace; font-weight: bold; }
		.seal { margin-top: 18px; border: 2px solid #1e7b45; color: #1e7b45; display: inline-block; padding: 4px 12px; font-weight: 800; font-size: 11px; letter-spacing: 1px; }
		.foot { margin-top: 24px; border-top: 1px solid #ddd; padding-top: 10px; font-size: 9.5px; color: #777; }
		.hash { font-family: monospace; word-break: break-all; }
	</style></head><body onload="window.print()">
		<div class="head">
			<div class="brand">ಸಾಕ್ಷ್ಯ SAAKSHYA<small>Evidence-grounded crime intelligence · Karnataka State Police (PoC)</small></div>
			<div class="meta">${esc(title.toUpperCase())}<br>Query #${esc((d.audit && d.audit.seq) || '—')}<br>${esc(new Date().toLocaleString('en-IN'))}<br>Officer: ${esc(o.name || '—')} · ${esc(o.rank || '')}</div>
		</div>
		<h1>${esc(title)}</h1>
		<div class="q"><strong>Query:</strong> ${esc(d.question || '')}</div>
		<div>${answerHtml}</div>
		${rows ? `<table><thead><tr><th>Crime No</th><th>Station</th><th>Type</th><th>Status</th><th>Registered</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
		${n ? `<div class="seal">EVIDENCE VERIFIED · ${n}/${n} SOURCES · SHA-256</div>` : ''}
		<div class="foot">
			Generated by Saakshya · synthetic records only · flags patterns &amp; places, never people.<br>
			Every claim is cited to a source FIR; this session is sealed in an append-only SHA-256 audit chain.<br>
			<span class="hash">Audit seal: ${esc((d.audit && d.audit.hash) || 'n/a')}</span>
		</div>
	</body></html>`;
}

function exportPdf() {
	if (!lastResult) return;
	const w = window.open('', '_blank');
	if (!w) { alert('Please allow pop-ups to export the PDF.'); return; }
	w.document.write(briefPrintHtml(lastResult));
	w.document.close();
}
$('exportPdfBtn').addEventListener('click', exportPdf);

$('runQuery').addEventListener('click', () => {
	const q = $('queryInput').value.trim();
	if (q) ask(q);
});
$('queryInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('runQuery').click(); });
document.querySelectorAll('.chip[data-question]').forEach((chip) =>
	chip.addEventListener('click', () => {
		$('queryInput').value = chip.dataset.question;
		ask(chip.dataset.question, chip.dataset.mode);
	})
);

/* ---------- audit chain ---------- */
async function loadAudit() {
	try {
		const resp = await fetch(`${API_BASE}/audit`, { credentials: 'include' });
		const data = await resp.json();
		$('auditList').innerHTML = data.entries
			.slice()
			.reverse()
			.map((e) => {
				const kind = e.meta.policy ? 'Policy gate declined request' : e.meta.refused ? 'Refusal sealed (no evidence)' : `Evidence answer sealed · ${(e.meta.citations || []).length} citation(s)`;
				return (
					`<article class="audit-entry ${e.verified ? '' : 'tampered'}">` +
					`<div class="audit-top"><strong>#${esc(e.seq)} · ${kind}</strong>` +
					`<span class="state-pill ${e.verified ? '' : 'bad'}">${e.verified ? 'Intact' : 'Tampered'}</span></div>` +
					`<p>${esc(e.actor)} — “${esc(e.question)}”</p>` +
					`<code class="hash">prev: ${esc(e.prevHash.slice(0, 14))}… · hash: ${esc(e.hash.slice(0, 20))}…</code></article>`
				);
			})
			.join('') || '<p class="audit-hint">Chain is empty — ask a question to create entry #1.</p>';
		const cs = $('chainSummary');
		cs.classList.remove('hidden');
		cs.className = `chain-summary ${data.intact ? '' : 'bad'}`;
		cs.innerHTML = data.intact
			? `<strong>Chain intact · ${data.count}/${data.count} entries verified</strong><span>SHA-256 · APPEND-ONLY</span>`
			: `<strong>⚠ CHAIN TAMPERED — integrity broken</strong><span>REVIEW REQUIRED</span>`;
	} catch { /* panel stays as-is */ }
}
$('auditRefresh').addEventListener('click', loadAudit);
