import { useMemo, useState } from "react";
import { mergeFlights } from "./import";
import { Flag, Tail } from "./insignia";
import type { Flight } from "./model";

function Detail({ flight }: { flight: Flight }) {
  return (
    <p className="detail">
      <Flag code={flight.from} />
      {flight.from} → <Flag code={flight.to} />
      {flight.to} · {flight.date}
      <br />
      <Tail name={flight.airline} number={flight.number} /> {flight.airline}{" "}
      {flight.number} · <b className={flight.status}>{flight.status}</b>
      {flight.reason && <> · {flight.reason}</>}
    </p>
  );
}

export function Preview({
  rows,
  pending,
  busy,
  discard,
  save,
}: {
  rows: Flight[];
  pending: Flight[];
  busy: boolean;
  discard: () => void;
  save: (next: Flight[]) => void;
}) {
  const [approved, setApproved] = useState(new Set<string>());
  const { changes, added } = useMemo(() => {
    const proposed = mergeFlights(rows, pending);
    const saved = new Map(rows.map((f) => [f.id, f]));
    const changes = new Map<string, Flight>();
    const added: Flight[] = [];
    for (const row of proposed) {
      const old = saved.get(row.id);
      if (!old) added.push(row);
      else if (
        (Object.keys({ ...old, ...row }) as (keyof Flight)[]).some(
          (field) => old[field] !== row[field],
        )
      )
        changes.set(row.id, row);
    }
    return { changes, added };
  }, [rows, pending]);
  const next = rows
    .map((f) => (approved.has(f.id) ? changes.get(f.id)! : f))
    .concat(added);
  return (
    <>
      <p>
        {added.length} new flights · {changes.size} proposed updates. After
        saving: {next.length} flights, including{" "}
        {next.filter((f) => f.status === "review").length} needing review and{" "}
        {next.filter((f) => f.status === "cancelled").length} cancelled.
      </p>
      {changes.size > 0 && (
        <p className="notice">
          Existing flights stay as saved unless you approve an update below.
          Check manually added flights carefully.
        </p>
      )}
      {rows.map((before) => {
        const after = changes.get(before.id);
        if (!after) return null;
        return (
          <section className="change" key={before.id}>
            <b>Before</b>
            <Detail flight={before} />
            <b>After</b>
            <Detail flight={after} />
            {before.bookingKey !== after.bookingKey && (
              <p>
                Booking link: {before.bookingKey ? "linked" : "none"} →{" "}
                {after.bookingKey
                  ? before.bookingKey
                    ? "different booking"
                    : "linked"
                  : "none"}
              </p>
            )}
            <label>
              <input
                type="checkbox"
                checked={approved.has(before.id)}
                disabled={busy}
                onChange={(e) => {
                  const updated = new Set(approved);
                  if (e.target.checked) updated.add(before.id);
                  else updated.delete(before.id);
                  setApproved(updated);
                }}
              />
              {after.status === "cancelled"
                ? "Apply cancellation"
                : "Apply update"}
            </label>
          </section>
        );
      })}
      {!!added.length && (
        <details>
          <summary>View {added.length} new flights</summary>
          {added.map((f) => (
            <Detail flight={f} key={f.id} />
          ))}
        </details>
      )}
      <div className="row">
        <button disabled={busy} onClick={discard}>
          Discard
        </button>
        <button
          disabled={busy || (!approved.size && !added.length)}
          className="primary"
          onClick={() => save(next)}
        >
          {busy ? "Saving…" : "Save import"}
        </button>
      </div>
    </>
  );
}
