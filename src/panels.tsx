import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Globe2,
  Import,
  LockKeyhole,
  MapPin,
  Plane,
  PlaneTakeoff,
  Route,
  ShieldCheck,
  X,
} from "lucide-react";
import type { Stats } from "./stats";
import { count } from "./stats";
import { airport } from "./airports";
import { Globe, RouteMap } from "./atlas";
import { Flag, Tail } from "./insignia";

export function Revocation() {
  return (
    <a
      className="external"
      href="https://myaccount.google.com/connections"
      target="_blank"
      rel="noopener noreferrer"
    >
      Manage Google access ↗
    </a>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close?.();
      }}
      aria-labelledby="title"
    >
      <div className="row">
        <h2 id="title">{title}</h2>
        {close && (
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        )}
      </div>
      {children}
    </dialog>
  );
}
export function Stamp() {
  return (
    <div className="stamp" aria-hidden>
      <svg viewBox="0 0 120 120">
        <defs>
          <path id="ring" d="M60,60m-44,0a44,44 0 1,1 88,0a44,44 0 1,1 -88,0" />
        </defs>
        <circle cx="60" cy="60" r="57" />
        <circle cx="60" cy="60" r="36" />
        <text>
          <textPath href="#ring" textLength="276">
            {" "}
            AIRLOG ✦ WORLDWIDE ✦ AIRLOG ✦ WORLDWIDE ✦
          </textPath>
        </text>
      </svg>
      <Plane />
    </div>
  );
}
export function Landing({
  tryDemo,
  login,
  privacy,
}: {
  tryDemo: () => void;
  login: () => void;
  privacy: () => void;
}) {
  return (
    <>
      <main className="intro">
        <div className="pitch">
          <span className="kicker">
            <PlaneTakeoff />
            Personal flight atlas
          </span>
          <h1>
            Your life,
            <br />
            <em>in flights.</em>
          </h1>
          <p>
            Turn old flight confirmations into an interactive map, a travel
            journal and a passport to share.
          </p>
          <div className="actions">
            <button className="primary" onClick={tryDemo}>
              Explore demo <ArrowRight />
            </button>
            <button className="secondary" onClick={login}>
              Sign in with Google
            </button>
          </div>
          <button className="hint" onClick={privacy}>
            <LockKeyhole />
            Read-only Gmail access, only if you opt in.
          </button>
        </div>
        <div className="visual" aria-hidden>
          <Globe />
          <div className="ticket">
            <div className="row">
              <strong>Airlog</strong>
              <span>Boarding pass</span>
            </div>
            <div className="row cities">
              <Flag code="JFK" width={19} /> JFK <span />
              <Plane />
              <span /> LHR <Flag code="LHR" width={19} />
            </div>
            <div className="row">
              <span>New York</span>
              <span>London</span>
            </div>
            <div className="row stub">
              <span>
                Gate
                <br />
                <b>12</b>
              </span>
              <span>
                Seat
                <br />
                <b>8A</b>
              </span>
              <i className="barcode" />
            </div>
          </div>
          <Stamp />
        </div>
      </main>
      <div className="steps">
        <div>
          <ShieldCheck />
          <strong>Private by design</strong>
          <p>Mail and ticket PDFs are parsed in your browser.</p>
        </div>
        <div>
          <Route />
          <strong>Trace every route</strong>
          <p>Explore your flights year by year, or all at once.</p>
        </div>
        <div>
          <Download />
          <strong>Take it with you</strong>
          <p>Save a passport graphic without account details.</p>
        </div>
      </div>
    </>
  );
}

export function Dashboard({
  stats,
  year,
  choose,
  share,
  scan,
  years,
}: {
  stats: Stats;
  year: string;
  choose: (value: string) => void;
  share: () => void;
  scan?: () => void;
  years: string[];
}) {
  const index = years.indexOf(year);
  return (
    <>
      <div className="toolbar">
        <h1>
          Flight <em>passport</em>
        </h1>
        <div className="actions">
          <div className="years">
            <button
              aria-label="Earlier year"
              disabled={index === years.length - 1}
              onClick={() => choose(years[index + 1])}
            >
              <ChevronLeft />
            </button>
            <select
              aria-label="Select year"
              value={year}
              onChange={(e) => choose(e.target.value)}
            >
              {years.map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
            <button
              aria-label="Later year"
              disabled={!index}
              onClick={() => choose(years[index - 1])}
            >
              <ChevronRight />
            </button>
          </div>
          {scan && (
            <button className="secondary" onClick={scan}>
              <Import />
              Import Gmail
            </button>
          )}
          <button className="primary" disabled={!stats.flights} onClick={share}>
            <Download />
            Export passport
          </button>
        </div>
      </div>
      <div className="spread">
        <RouteMap key={year} stats={stats} />
        <section className="summary">
          <div className="kicker">Travel record</div>
          <Stamp />
          <div className="metrics">
            <div>
              <b>{count(stats.flights)}</b>
              <span>
                <Plane />
                Flights
              </span>
            </div>
            <div>
              <b>{count(stats.distance)}</b>
              <span>
                <Route />
                Miles flown
              </span>
            </div>
            <div>
              <b>{stats.airports.length}</b>
              <span>
                <MapPin />
                Airports
              </span>
            </div>
            <div>
              <b>{stats.countries}</b>
              <span>
                <Globe2 />
                Countries*
              </span>
            </div>
          </div>
          <div className="stub row">
            <span>{(stats.distance / 24901).toFixed(2)} × around Earth</span>
            <i className="barcode" />
          </div>
        </section>
      </div>
      <small className="explain">
        Confirmed flights only · Great-circle miles · *Includes territories
        {stats.unmapped > 0 &&
          ` · ${stats.unmapped} flights without coordinates excluded from distance and routes`}
      </small>
      <div className="ranks">
        <Ranking items={stats.airlines} title="Top airlines" />
        <Ranking items={stats.airports} title="Top airports" airports />
      </div>
    </>
  );
}

function Ranking({
  items,
  title,
  airports = false,
}: {
  items: Stats["airlines"];
  title: string;
  airports?: boolean;
}) {
  const [full, expand] = useState(false);
  return (
    <section>
      <div className="row">
        <h2>{title}</h2>
        {items.length > 4 && (
          <button className="link" onClick={() => expand(!full)}>
            {full ? "Show less" : `All ${items.length}`}
            <ArrowRight />
          </button>
        )}
      </div>
      {!items.length && <p className="py-4">No confirmed flights yet.</p>}
      {items.slice(0, full ? undefined : 4).map(([name, n], i) => (
        <div className="ranking" key={name}>
          <small>{String(i + 1).padStart(2, "0")}</small>
          <span className="rank-name">
            {airports ? <Flag code={name} /> : <Tail name={name} />}
            {name}
            {airports && <small> {airport(name)?.city}</small>}
          </span>
          <div>
            <i style={{ width: `${(100 * n) / items[0][1]}%` }} />
          </div>
          <b>{n}</b>
        </div>
      ))}
    </section>
  );
}
