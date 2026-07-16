'use strict';

// GLM-4.7-Flash chat client (QuickML LLM Serving).
// Endpoint/model/org values from the Catalyst console API-details page.

const CHAT_URL = 'https://api.catalyst.zoho.in/quickml/v1/project/53340000000013024/glm/chat';
const CATALYST_ORG = '60076537122';
const MODEL = 'crm-di-glm47b_30b_it';
const CONNECTION_LINK_NAME = 'quickml'; // must match the Connection link name in the console

async function chat(app, messages, tools) {
	const creds = await app.connections().getConnectionCredentials(CONNECTION_LINK_NAME);
	const headers = Object.assign(
		{ 'Content-Type': 'application/json', 'CATALYST-ORG': CATALYST_ORG },
		creds.headers // carries the Authorization header
	);
	const body = {
		model: MODEL,
		messages,
		max_tokens: 1200,
		temperature: 0.2, // low temp: groundedness over creativity
		stream: false,
		chat_template_kwargs: { enable_thinking: false } // ponytail: thinking off to stay inside the 30s function cap; Job Function later
	};
	if (tools) {
		body.tools = tools;
		body.tool_choice = 'auto';
	}
	const resp = await fetch(CHAT_URL, { method: 'POST', headers, body: JSON.stringify(body) });
	const text = await resp.text();
	if (!resp.ok) {
		throw new Error(`LLM HTTP ${resp.status}: ${text.slice(0, 500)}`);
	}
	let data;
	try { data = JSON.parse(text); } catch {
		throw new Error(`LLM returned non-JSON: ${text.slice(0, 500)}`);
	}
	// QuickML GLM returns a flattened shape: { response, tool_calls, usage, model }
	if (typeof data.response === 'string' || Array.isArray(data.tool_calls)) {
		return {
			role: 'assistant',
			content: data.response || '',
			tool_calls: Array.isArray(data.tool_calls) && data.tool_calls.length ? data.tool_calls : undefined
		};
	}
	// fallback: standard OpenAI shape, bare or wrapped in a data envelope
	const payload = data.choices ? data : (data.data && data.data.choices ? data.data : null);
	if (!payload) {
		throw new Error(`Unexpected LLM response shape: ${text.slice(0, 800)}`);
	}
	return payload.choices[0].message;
}

module.exports = { chat };
