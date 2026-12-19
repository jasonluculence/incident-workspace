# Relay

Reconstruct an incident and hand it to the next reviewer without losing the evidence. A React timeline and FastAPI service keep identifiers, UTC timestamps and the latest decision together. The handoff is assembled deterministically from the database. No language model processes the case.

Choose **Record event** to enter an observation in your local time. Relay stores UTC and generates an ID if the source has none. Use **Import JSONL** for a batch, or POST a JSON array to `/api/import` from a local collector with Content-Type application/json. Replaying an identical event is safe. A conflicting ID rejects the entire batch.

Select an event, record a decision and check the box to include it in a handoff. Selections survive filtering. Review the text before sharing.

The API rejects duplicate or unknown handoff IDs and stale decisions with conflicting revisions. Reload to see another tab's edits before retrying. Selection order determines export order. Text in the export is untrusted source material. The visible tab polls summaries every four seconds, pauses replacement while a review is being edited, and renders them in pages of 50. It fetches history only for the selected event.

Use one SQLite file per case. Default storage is `local/relay.db`. Set `APP_DB` to change it. The independent CLI defaults to `events.db`. JSONL uploads are limited to 1.8 MB in the client.

A new case starts empty. Existing databases keep their events. Test data is only used when explicitly imported. The latest successful Actions run includes a browser screenshot from an isolated test case.

## Run locally

Use Python 3.14 and Node 24. Run these commands from the repository root in an activated virtual environment.

~~~sh
python -m pip install -r requirements.txt
npm ci
npm run build
python -m uvicorn server:app --host 127.0.0.1 --port 8000
~~~

Open [the workspace](http://127.0.0.1:8000). The web UI is for one trusted local operator. Keep it bound to loopback. There is no login or tenant isolation. Use synthetic or redacted inputs. Exports may contain everything you imported.

## Verify

~~~sh
python -m unittest discover -v
npx playwright install chromium
npm test
~~~

CI builds the TypeScript client, runs API and domain tests and exercises the browser flow against a separate local server. The CLI below can also run with the Python standard library alone.

## Under the hood

Reconcile repeated event exports, record triage decisions and produce an offline timeline. Open [example.html](example.html) locally for a five-event synthetic case.

~~~sh
python incident.py --import-file sample.jsonl
python incident.py --review E1 Alex reviewing "Check role assignment"
python incident.py --review E1 Alex closed "Approved change verified"
~~~

Open timeline.html after each command. Search for ari, choose high severity and toggle Hide closed. E1 should disappear after closure while both decisions remain visible. Reimporting the file inserts zero rows. Use --db and --out for separate cases.

~~~mermaid
flowchart TD
 A[JSONL batch] --> B[Normalize UTC and validate]
 B --> C{Existing ID}
 C -->|Identical| D[Skip]
 C -->|Different| E[Roll back batch]
 C -->|New| F[(SQLite events)]
 G[Analyst CLI] --> H[(Review history)]
 H --> I[Join latest revision]
 F --> I
 I --> J[Escaped HTML snapshot]
~~~

## Invariants

Each row follows [sample.jsonl](sample.jsonl). Use nonempty strings, an ISO timestamp with offset, and low, medium or high severity. Event IDs are unique within one database. UTC normalization makes equivalent instants comparable. The event index breaks time ties by ID. Reviews use insertion order and retain prior decisions. Review states are open, reviewing and closed.

## Scale and boundaries

Run `python load_test.py` to repeat [these trials](example.json). Two local 10,000-row imports took 79–86 ms each. HTML export took 51–55 ms each. The repeated synthetic rows have identical timestamps. Measurement excludes JSON parsing, browser layout and interactive filtering. For larger cases, paginate by timestamp and ID before rendering.

This is a single-user local tool. Analyst names are self-reported. Anyone holding the database can edit it. Every snapshot contains the full history even when rows are hidden. Use synthetic data for demos. No cloud deployment, shared access control or tamper-proof audit trail.
