# Saakshya — evidence-grounded AI investigation assistant

> **साक्ष्य · "evidence."** Ask a police FIR corpus questions in **Kannada or English** and get answers
> where **every claim is footnoted to a source record** — or an honest refusal. Every query and answer is
> written into a **SHA-256 hash-chained audit log** (a tamper-evident chain of custody), so the record of
> what the system said cannot be altered after the fact.

Built for the **KSP Datathon 2026** (Challenge 01) on **Zoho Catalyst**. Runs against a **synthetic** FIR
corpus — no real police data.

**Live demo:** https://saakshya-wpawmmbv.onslate.in

---

## Why this exists

Modern policing AI is moving *away* from "predict who will offend" (banned or shut down in many
jurisdictions) and *toward* **retrospective, explainable retrieval**. India's crime records are broad but
only keyword-searchable — the investigative signal (M.O., aliases, vehicles) sits in unstructured,
code-mixed free-text FIRs. Saakshya makes that text **askable in natural language** and **proves every
answer from the source records**.

Design line: **flag patterns and places, never people.** No suspect risk-scoring, no "who will offend
next," no opaque people-rankings. Caste/religion are excluded from the corpus entirely.

## The trust trinity

1. **Grounded citations** — every answer is footnoted to `[Crime No / Station]`. If the evidence isn't in
   the corpus, the assistant **refuses** ("not found in the records") instead of extrapolating. A
   verification pass checks that cited records were actually retrieved before the answer is returned.
2. **Tamper-evident audit** — each query+answer is appended to a hash chain:
   `EntryHash = SHA256(PrevHash | Seq | Actor | Question | Meta)`. Alter any past row and every subsequent
   hash breaks — `/audit` re-walks the chain and flags `INTACT` or `TAMPERED`.
3. **Multilingual** — Kannada + English questions over a code-mixed corpus.

## Three workflows (v1 scope)

1. **Ask the crime database** — cited retrieval + summarisation.
2. **Find linked records** — same M.O. / alias / vehicle cluster across stations.
3. **Investigation brief** — one-click structured case summary (Summary / Linked cases / M.O. / Leads /
   Status), every claim cited. Retrospective only.

Plus **role-based access** (a constable sees only their station; an SP sees all) and **local PDF export**
of any answer as a branded, citation-stamped document.

## Architecture

```
Browser UI (saakshya/, hosted on Catalyst Slate)
   │  GET /ask?q=...[&mode=brief][&officer=<email>]
   ▼
Catalyst Serverless function (functions/project_rainfall_function/)
   ├─ rbac.js     — resolve officer + jurisdiction scope
   ├─ agent.js    — tool-calling loop + grounding verification (+ brief mode)
   ├─ quickml.js  — LLM client (Zoho QuickML GLM chat), credentials via a Catalyst Connection
   └─ audit.js    — SHA-256 hash chain + seal
        │
   Catalyst Data Store: FIRs table (seeded from data/) + AuditLog table
```

The agent runs a tool loop: it calls a `search_firs` tool with structured filters, the function queries the
Data Store, and results are fed back until the model produces a grounded answer. The answer is verified
against the retrieved records before it's returned; empty evidence forces a refusal. PDF export is
client-side (browser print-to-PDF) so a case brief can be saved locally.

| Path | What |
|---|---|
| `functions/project_rainfall_function/index.js` | Function entry — routes: `/ask`, `/audit`, `/whoami`, `/seed`, `/firs`, `/debug` |
| `functions/project_rainfall_function/agent.js` | Agent loop — tool-calling, grounding verification, brief mode |
| `functions/project_rainfall_function/quickml.js` | LLM client (Zoho QuickML `/glm/chat`) |
| `functions/project_rainfall_function/audit.js` | Tamper-evident audit chain + SHA-256 seal |
| `functions/project_rainfall_function/rbac.js` | Role-based access control by rank |
| `saakshya/` | Frontend (`index.html`, `main.js`, styles, embedded Catalyst login) |
| `data/` | Synthetic FIR corpus + seed/validate scripts |

## Run it yourself

Prerequisites: a [Zoho Catalyst](https://catalyst.zoho.com) project, the Catalyst CLI, and Node.js.

```bash
# 1. install the Catalyst CLI and log in
npm i -g zcatalyst-cli
catalyst login

# 2. point this repo at your own Catalyst project
catalyst init            # select your project; creates the local .catalystrc

# 3. create the Data Store tables `FIRs` and `AuditLog` in the Catalyst console
#    (columns match the seed rows built in index.js / audit.js)

# 4. configure the LLM: create a Catalyst Connection (link name `quickml`) with the
#    QuickML deployment scope, and set the frontend's API_BASE in saakshya/main.js
#    to your deployed function URL

# 5. deploy
catalyst deploy

# 6. seed the synthetic corpus (36 cases across 4 stations)
curl "https://<your-function-url>/seed?force=1"
```

Then open the Slate URL. Try: *"Are there any house break-in cases with similar tool marks?"* or the
Kannada *"ಜಯನಗರದಲ್ಲಿ ಕಳ್ಳತನ ಪ್ರಕರಣಗಳ ಬಗ್ಗೆ ಮಾಹಿತಿ ಕೊಡಿ."*

## Data & ethics

The corpus in `data/` is **fully synthetic** — generated case records, no real people, no real FIRs, no
caste/religion fields. Saakshya is decision *support*: a sworn officer reviews every output. The audit
chain exists so that support is accountable.

---

*Prototype for the KSP Datathon 2026. Synthetic data only.*
