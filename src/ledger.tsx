import { useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import type { Flight } from "./model";
import { airport, isKnownAirport } from "./airports";
import { direction } from "./stats";
import { Flag, Tail } from "./insignia";

const labels = {
  all: "All flights",
  confirmed: "Confirmed",
  review: "Needs review",
  cancelled: "Cancelled",
};
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  year: "numeric",
  day: "numeric",
  timeZone: "UTC",
});
type Filter = keyof typeof labels;
export function Ledger({
  rows,
  edit,
}: {
  rows: Flight[];
  edit: (flight?: Flight) => void;
}) {
  const [query, search] = useState("");
  const [filter, select] = useState<Filter>("all");
  const [page, setPage] = useState(0);
  const filtered = rows
    .filter(
      (f) =>
        (filter === "all" || filter === f.status) &&
        [
          f.date,
          f.number,
          f.airline,
          f.from,
          f.to,
          airport(f.from)?.city,
          airport(f.to)?.city,
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const last = Math.max(0, Math.ceil(filtered.length / 8) - 1);
  const index = Math.min(page, last);
  const pending = rows.filter((f) => f.status === "review").length;
  return (
    <section className="ledger" id="history">
      <div className="row">
        <h2>Flight history</h2>
        <button className="secondary" onClick={() => edit()}>
          <Plus />
          Add flight
        </button>
      </div>
      <div className="filters">
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {(Object.keys(labels) as Filter[]).map((k) => (
            <button
              key={k}
              aria-pressed={filter === k}
              onClick={() => {
                select(k);
                setPage(0);
              }}
            >
              {labels[k]}
              {k === "review" && pending > 0 && <b>{pending}</b>}
            </button>
          ))}
        </div>
        <label className="search">
          <Search />
          <input
            aria-label="Search history"
            placeholder="City, airline, flight…"
            type="search"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              setPage(0);
            }}
          />
        </label>
      </div>
      {!filtered.length && (
        <p className="py-8 text-center">No matching flights.</p>
      )}
      {filtered.slice(index * 8, index * 8 + 8).map((f) => (
        <button
          className="flight"
          key={f.id}
          onClick={() => edit(f)}
          aria-label={`Edit ${direction(f)} ${f.date} ${f.airline} ${f.number} ${labels[f.status]}`}
        >
          <span className="date">
            {dateFormat.format(new Date(`${f.date}T00:00:00Z`))}
          </span>
          <strong>
            <Flag code={f.from} />
            {f.from}
            <ArrowRight />
            <Flag code={f.to} />
            {f.to}
          </strong>
          <span className="carrier">
            <Tail name={f.airline} number={f.number} />
            <span>
              {f.airline} <small>{f.number}</small>
            </span>
          </span>
          <span className={f.status}>{labels[f.status]}</span>
          <Pencil />
        </button>
      ))}
      <div className="row pt-4">
        <small>
          {filtered.length} flights
          {last > 0 && ` · Page ${index + 1} of ${last + 1}`}
        </small>
        {last > 0 && (
          <div className="flex gap-2">
            <button
              className="secondary"
              disabled={!index}
              aria-label="Previous page"
              onClick={() => setPage(index - 1)}
            >
              <ChevronLeft />
            </button>
            <button
              className="secondary"
              disabled={index === last}
              aria-label="Next page"
              onClick={() => setPage(index + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export function Editor({
  original,
  save,
  busy,
}: {
  original?: Flight;
  save: (flight: Flight | null) => void;
  busy: boolean;
}) {
  const [from, setFrom] = useState(original?.from ?? "");
  const [to, setTo] = useState(original?.to ?? "");
  const [carrier, setCarrier] = useState(original?.airline ?? "");
  const [remove, ask] = useState(false);
  const [error, warn] = useState("");
  if (remove)
    return (
      <>
        <p>
          Remove {original && direction(original)} from your history? Importing
          again may bring this flight back.
        </p>
        <div className="row">
          <button
            className="secondary"
            disabled={busy}
            onClick={() => ask(false)}
          >
            Keep flight
          </button>
          <button disabled={busy} className="danger" onClick={() => save(null)}>
            Remove flight
          </button>
        </div>
      </>
    );
  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        const get = (name: string) => String(values.get(name) ?? "").trim();
        const airline = get("airline"),
          number = get("number").toUpperCase();
        const status = get("status") as Flight["status"];
        if (from === to || !isKnownAirport(from) || !isKnownAirport(to))
          return warn("Enter two different, recognized IATA airport codes.");
        if (!airline || !/^[A-Z0-9 -]{0,16}$/.test(number))
          return warn(
            "Add an airline and use only letters, numbers, spaces or hyphens in the flight number.",
          );
        save({
          ...original,
          id: original?.id ?? crypto.randomUUID(),
          from,
          to,
          date: get("date"),
          number,
          airline,
          status,
          reason: status === "review" ? original?.reason : undefined,
        });
      }}
    >
      {original?.reason && <p className="notice">{original.reason}</p>}
      <div className="pair">
        {(
          [
            ["From", from, setFrom],
            ["To", to, setTo],
          ] as const
        ).map(([label, code, change]) => (
          <label key={label}>
            {label}
            <input
              required
              maxLength={3}
              value={code}
              onChange={(e) => change(e.target.value.toUpperCase())}
              placeholder="IATA"
            />
            <small>
              <Flag code={code} /> {airport(code)?.city || "3-letter code"}
            </small>
          </label>
        ))}
      </div>
      <div className="pair">
        <label>
          Departure date
          <input
            type="date"
            name="date"
            defaultValue={original?.date}
            min="1900-01-01"
            max="2099-12-31"
            required
          />
        </label>
        <label>
          Flight number
          <input
            name="number"
            defaultValue={original?.number}
            maxLength={16}
            placeholder="Optional"
          />
        </label>
      </div>
      <label>
        <span>
          Airline <Tail name={carrier} />
        </span>
        <input
          name="airline"
          required
          maxLength={100}
          value={carrier}
          onChange={(e) => setCarrier(e.target.value)}
        />
      </label>
      <label>
        Status
        <select name="status" defaultValue={original?.status ?? "confirmed"}>
          <option value="confirmed">Confirmed</option>
          <option value="review">Needs review</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </label>
      <small>Only confirmed flights count toward your passport.</small>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        {original && (
          <button
            disabled={busy}
            type="button"
            className="danger"
            onClick={() => ask(true)}
          >
            <Trash2 />
            Remove
          </button>
        )}
        <button className="primary ml-auto" disabled={busy}>
          {busy ? "Saving…" : original ? "Save changes" : "Add flight"}
        </button>
      </div>
    </form>
  );
}
