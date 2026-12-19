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
  const entry = useRef<HTMLDialogElement>(null);
  const [entryError, entryFail] = useState("");
  const [pending, saving] = useState(false);
  const [online, connected] = useState<boolean | null>(null);
  const [waiting, mark] = useState(false);
  const dirty = useRef(false);
  const generation = useRef(0);

  async function refresh(background = false) {
    const seq = ++generation.current;
    const data = await api<Event[]>("events");
    if (seq !== generation.current) return;
    connected(true);
    if (background && dirty.current) {
      mark(true);
      return;
    }
    mark(false);
    set(data);
    pick(old => old || data[0]?.id || "");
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
    let stopped = false;
    let timer: number;
    async function poll() {
      try {
        if (!document.hidden) await refresh(true);
      } catch {
        connected(false);
      }
      if (!stopped) timer = window.setTimeout(poll, 4000);
    }
    void poll();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, []);

  async function upload(file: File) {
    await action(async () => {
      const rows = (await read(file)).trim().split(/\r?\n/).map((x,i) => {
        try { return JSON.parse(x); }
        catch { throw Error("Invalid JSON on line " + (i + 1)); }
      });
      const res = await api<{added:number}>("import", rows);
      info(res.added + " new events");
      await refresh(true);
    });
  }

  async function record(form: HTMLFormElement) {
    saving(true);
    entryFail("");
    try {
      const data = Object.fromEntries(new FormData(form));
      const result = await api<{added:number}>("import", [{
        ...data, id: String(data.id).trim() || crypto.randomUUID(),
        ts: new Date(String(data.ts)).toISOString()
      }]);
      entry.current?.close();
      form.reset();
      info(result.added ? "Event recorded" : "Already recorded");
      await refresh(true);
    } catch (err) {
      if (entry.current?.open) entryFail(String(err));
      else fail(String(err));
    } finally { saving(false); }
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
  useEffect(() => { dirty.current = false; }, [current?.id, current?.version]);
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
          <button className="primary" onClick={() => {
            entryFail("");
            const when = new Date();
            const field = entry.current?.querySelector<HTMLInputElement>('input[name="ts"]');
            if (field) field.value = new Date(when.getTime()-when.getTimezoneOffset()*60000).toISOString().slice(0,19);
            entry.current?.showModal();
          }}>Record event</button>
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
      <dialog ref={entry} onCancel={e => {if (pending) e.preventDefault()}}>
        <form className="stack" onSubmit={e => { e.preventDefault(); void record(e.currentTarget) }}>
          <h2>Record an event</h2>
          <label>Event name<input name="kind" required maxLength={200}/></label>
          <div className="pair">
            <label>Actor<input name="actor" required maxLength={150}/></label>
            <label>Asset<input name="asset" required maxLength={150}/></label>
          </div>
          <label>Observed at (local time)<input name="ts" type="datetime-local" step="1" required/></label>
          <label>Priority<select name="level" defaultValue="medium"><option>low</option><option>medium</option><option>high</option></select></label>
          <label>Source ID (optional)<input name="id" maxLength={100} placeholder="Auto-generated when blank"/></label>
          {entryError && <p role="alert">{entryError}</p>}
          <div className="row"><button type="button" disabled={pending} onClick={()=>entry.current?.close()}>Cancel</button><button className="primary" disabled={pending}>Save event</button></div>
        </form>
      </dialog>
      <div className="row">
        <div>
          <small>Case workspace · UTC · {online===false?"Disconnected, retrying":waiting?"Refresh paused during review":online?"Live · 4 s":"Connecting"}</small>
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
                : "Record an event or import a JSONL file to begin."}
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
            <form onChange={() => {dirty.current=true}}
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
                  dirty.current=false;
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
