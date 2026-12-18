import React, { useEffect, useState, useRef } from "react";
import { Shell, Metric, api, read, save, start } from "./common";
import { Layers, Upload, FileText } from "lucide-react";
import "./relay.css";
type Event = {
  id: string;
  ts: string;
  actor: string;
  asset: string;
  kind: string;
  level: string;
  state: string;
  version: number;
};
type Review = { seq: number; analyst: string; note: string; state: string };
function App() {
  const [events, set] = useState<Event[]>([]),
    [id, pick] = useState(""),
    [notes, history] = useState<Review[]>([]),
    [error, fail] = useState(""),
    [q, search] = useState(""),
    [filter, level] = useState("All"),
    [open, active] = useState(false),
    [ids, choose] = useState<string[]>([]),
    [message, info] = useState(""),
    [draft, edit] = useState(""),
    [limit, more] = useState(50);
  const input = useRef<HTMLInputElement>(null),
    modal = useRef<HTMLDialogElement>(null);
  async function refresh() {
    const data = await api<Event[]>("events");
    set(data);
  }
  async function action(fn: () => Promise<void>) {
    fail("");
    info("");
    try {
      await fn();
    } catch (e) {
      fail(String(e));
    }
  }
  useEffect(() => {
    void action(refresh);
  }, []);
  async function upload(file?: File) {
    await action(async () => {
      const res = await api<{ added: number }>(
        file ? "import" : "demo",
        file
          ? (await read(file))
              .trim()
              .split(/\r?\n/)
              .map((x) => JSON.parse(x))
          : {},
      );
      info(res.added + " new events");
      await refresh();
    });
  }
  const visible = events.filter(
    (e) =>
      (filter === "All" || e.level === filter) &&
      (!open || e.state !== "closed") &&
      [e.id, e.actor, e.asset, e.kind]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const current = visible.find((e) => e.id === id) ?? visible[0];
  useEffect(() => {
    let live = true;
    history([]);
    if (current)
      api<Review[]>("history?event=" + encodeURIComponent(current.id))
        .then((n) => {
          if (live) history(n);
        })
        .catch((e) => fail(String(e)));
    return () => {
      live = false;
    };
  }, [current?.id, current?.version]);
  async function exportDraft() {
    await action(async () => {
      const result = await api<{ text: string }>("handoff", { ids });
      edit(result.text);
      modal.current?.showModal();
    });
  }
  return (
    <Shell
      icon={<Layers />}
      name="Relay"
      area="Incident review"
      error={error}
      actions={
        <>
          <button onClick={() => upload()}>Load sample</button>
          <button onClick={() => input.current?.click()}>
            <Upload size={15} />
            Import JSONL
          </button>
          <input
            type="file"
            hidden
            ref={input}
            onChange={(e) => {
              if (e.target.files?.[0]) void upload(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </>
      }
    >
      <div className="row">
        <div>
          <small>Case workspace · UTC</small>
          <h1>Event timeline</h1>
          <p>Review activity, collect evidence and prepare a handoff.</p>
        </div>
        <div className="end">
          <span role="status">{message}</span>
          <button disabled={!ids.length} onClick={() => choose([])}>
            Clear
          </button>
          <button
            className="primary"
            disabled={!ids.length}
            onClick={exportDraft}
          >
            <FileText size={16} />
            Handoff ({ids.length})
          </button>
        </div>
      </div>
      <div className="grid">
        <Metric label="Events" value={events.length} sub="In current case" />
        <Metric
          label="High priority"
          value={
            events.filter((e) => e.level === "high" && e.state !== "closed")
              .length
          }
          sub="Still active"
        />
        <Metric
          label="Assets"
          value={new Set(events.map((e) => e.asset)).size}
          sub="Distinct systems"
        />
        <Metric
          label="Closed"
          value={events.filter((e) => e.state === "closed").length}
          sub="With review notes"
        />
      </div>
      <div className="split">
        <article>
          <div className="pad row">
            <input
              aria-label="Search"
              placeholder="Search actor, asset, event…"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="Severity"
              value={filter}
              onChange={(e) => level(e.target.value)}
            >
              {["All", "high", "medium", "low"].map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={open}
                onChange={() => active(!open)}
              />
              Hide closed
            </label>
          </div>
          <div className="line row">
            <small>{visible.length} matching · newest first</small>
            <small className="end">Select up to 100</small>
          </div>
          {visible.slice(0, limit).map((e) => (
            <div
              key={e.id}
              className={"row line " + (e.id === current.id ? "highlight" : "")}
            >
              <input
                type="checkbox"
                aria-label={"Include " + e.id}
                checked={ids.includes(e.id)}
                disabled={ids.length >= 100 && !ids.includes(e.id)}
                onChange={() =>
                  choose(
                    ids.includes(e.id)
                      ? ids.filter((x) => x !== e.id)
                      : [...ids, e.id],
                  )
                }
              />
              <button className="event" onClick={() => pick(e.id)}>
                <span className="mono">
                  {e.ts.slice(0, 10)}
                  <br />
                  {e.ts.slice(11, 19)}
                </span>
                <div>
                  <b>{e.kind}</b>
                  <p>
                    {e.id} · {e.actor} → {e.asset}
                  </p>
                </div>
                <div className="end">
                  <span className={"tag " + (e.level === "high" ? "bad" : "")}>
                    {e.level}
                  </span>
                  {e.state}
                </div>
              </button>
            </div>
          ))}
          {visible.length > limit && (
            <button onClick={() => more(limit + 50)}>Load more</button>
          )}
          {!visible.length && (
            <p className="line">
              {events.length
                ? "No matches. Try clearing the filters."
                : "Load the sample or import a JSONL file to begin."}
            </p>
          )}
        </article>
        {current && (
          <aside key={current.id + ":" + current.version} className="stack">
            <small>
              Event {current.id} · Revision {current.version}
            </small>
            <h2>{current.kind}</h2>
            <div className="box">
              {current.actor} → {current.asset} · {current.level} severity
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const values = Object.fromEntries(
                  new FormData(e.currentTarget),
                );
                void action(async () => {
                  await api("review", {
                    ...values,
                    event: current.id,
                    version: current.version,
                  });
                  info("Review saved");
                  await refresh();
                });
              }}
            >
              <div className="pair">
                <label>
                  Reviewer
                  <input name="analyst" required maxLength={64} />
                </label>
                <label>
                  Decision
                  <select name="state" defaultValue={current.state}>
                    {["open", "reviewing", "closed"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Review note
                <textarea
                  rows={3}
                  name="note"
                  placeholder="What did you verify?"
                  required
                  maxLength={2000}
                />
              </label>
              <button className="primary">Save decision</button>
            </form>
            <h3>Decision history</h3>
            {!notes.length && <p>No reviews recorded.</p>}
            {notes.map((n) => (
              <div className="box" key={n.seq}>
                <b>
                  #{n.seq} {n.analyst} · {n.state}
                </b>
                <p>{n.note}</p>
              </div>
            ))}
          </aside>
        )}
      </div>
      <dialog ref={modal}>
        <h2>Review the handoff</h2>
        <p>
          Includes all selected events, even those hidden by filters. This is a
          snapshot.
        </p>
        <pre style={{ maxHeight: "40vh", overflow: "auto", margin: "14px 0" }}>
          {draft}
        </pre>
        <div className="row">
          <button onClick={() => modal.current?.close()}>Back</button>
          <button
            className="primary"
            onClick={() => save("handoff.txt", draft)}
          >
            Download text
          </button>
        </div>
      </dialog>
    </Shell>
  );
}
start(App);
