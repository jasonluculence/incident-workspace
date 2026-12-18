# Incident workspace | Replayable event timelines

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

## Verification

Use Python 3.12–3.14 and the standard library. From the repository root run `python -m unittest discover -v`. The GitHub Actions workflow targets Python 3.12 and 3.14 on Ubuntu.
