"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CircleUserRound,
  LogOut,
  Plane,
  ScanLine,
  ShieldCheck,
} from "lucide-react";
import type { Flight } from "../model";
import { demo } from "../demo";
import { summarize } from "../stats";
import { Ledger, Editor } from "../ledger";
import { Dashboard, Landing, Modal, Revocation } from "../panels";
import { Passport } from "../passport";
import * as account from "../account";
import { scanGmail } from "../import";
import { Preview } from "../preview";
import { Feedback } from "../feedback";

const titles = {
  edit: "Edit flight",
  add: "Add flight",
  passport: "Your passport",
  privacy: "Privacy",
  login: "Google sign-in",
  account: "Your account",
  remove: "Delete account?",
  scan: "Import from Gmail",
  preview: "Import summary",
};
type Panel = keyof typeof titles;
type User = NonNullable<Awaited<ReturnType<typeof account.getAccount>>>;
const all = "All time";

export default function Home() {
  const [loading, setLoading] = useState(account.isConfigured);
  const [readFailed, setReadFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [user, setUser] = useState<User | null>(null);
  const [guest, setGuest] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const [rows, setRows] = useState<Flight[]>([]);
  const [year, choose] = useState(all);
  const [panel, open] = useState<Panel | null>(null);
  const [edited, edit] = useState<Flight>();
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState("");
  const [notice, tell] = useState("");
  const [progress, report] = useState<[number, number] | null>(null);
  const [pending, stage] = useState<Flight[]>([]);
  const [skipped, setSkipped] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const locked = useRef(false);
  const dashboard = user || guest;
  const selected = useMemo(
    () =>
      year === all ? rows : rows.filter((f) => f.date.startsWith(year + "-")),
    [year, rows],
  );
  const stats = useMemo(() => summarize(selected), [selected]);
  const currentYear = new Date().getFullYear();
  const years = [
    all,
    ...new Set(
      [
        ...Array.from(
          { length: currentYear - 2014 },
          (_, i) => `${currentYear - i}`,
        ),
        ...rows.map((f) => f.date.slice(0, 4)),
      ]
        .sort()
        .reverse(),
    ),
  ];

  useEffect(() => {
    let active = true;
    void (async () => {
      let restored: User | null = null;
      try {
        restored = await account.getAccount();
        if (!active || !restored) return;
        const flights = await account.loadFlights();
        if (active) {
          setUser(restored);
          setRows(flights);
        }
      } catch {
        if (!active) return;
        setRows([]);
        setUser(restored);
        setReadFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      abort.current?.abort();
    };
  }, [attempt]);

  function show(next: Panel | null) {
    warn("");
    tell("");
    open(next);
    if (next !== "preview") stage([]);
  }
  function startDemo() {
    setFeedback(false);
    show(null);
    setGuest(true);
    setRows(demo);
    choose(all);
  }
  function leave() {
    setFeedback(false);
    setReadFailed(false);
    setGuest(false);
    setUser(null);
    setRows([]);
    edit(undefined);
    choose(all);
    show(null);
  }
  async function run(job: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    warn("");
    tell("");
    try {
      await job();
    } catch (err) {
      warn(
        err instanceof Error
          ? err.message
          : "Could not complete that action. Please try again.",
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function login() {
    if (!account.isConfigured()) show("login");
    else void run(account.signIn);
  }
  function save(next: Flight[], message: string) {
    void run(async () => {
      if (user) await account.saveFlights(next);
      setRows(next);
      edit(undefined);
      show(null);
      tell(message);
      if (
        !edited ||
        !next.some((f) => f.date.startsWith(year + "-")) ||
        next.some((f) => f.id === edited.id && !f.date.startsWith(year + "-"))
      )
        choose(all);
    });
  }
  function scan() {
    void run(async () => {
      const controller = new AbortController();
      abort.current = controller;
      setSkipped(0);
      try {
        const token = await Promise.race([
          account.getGmailToken(),
          new Promise<never>((_, reject) =>
            controller.signal.addEventListener(
              "abort",
              () => reject(controller.signal.reason),
              { once: true },
            ),
          ),
        ]);
        controller.signal.throwIfAborted();
        const found = await scanGmail(
          token,
          (done, total) => report([done, total]),
          controller.signal,
          setSkipped,
        );
        controller.signal.throwIfAborted();
        stage(found);
        show("preview");
      } catch (err) {
        if (!controller.signal.aborted) throw err;
        tell(
          "Import cancelled. No flights were saved. Close the Google popup if it is still open.",
        );
      } finally {
        abort.current = null;
        report(null);
      }
    });
  }
  const alert = error ? (
    <p role="alert">{error}</p>
  ) : notice ? (
    <p className="notice" role="status">
      {notice}
    </p>
  ) : null;
  function signOut() {
    void run(async () => {
      try {
        await account.signOut();
      } finally {
        leave();
        tell("Signed out. Manage remaining permissions in Google Connections.");
      }
    });
  }

  return (
    <div className="shell">
      <header className="row">
        <div className="flex items-center gap-4">
          <div className="brand">
            <Plane />
            Airlog
          </div>
          {guest && <span className="tag">Demo</span>}
        </div>
        {!readFailed && (
          <nav aria-label="Main">
            {feedback ? (
              <button onClick={() => setFeedback(false)}>
                {dashboard ? "Passport" : "Home"}
              </button>
            ) : dashboard ? (
              <a href="#history">Flight history</a>
            ) : (
              <button onClick={() => show("privacy")}>Privacy</button>
            )}
            <button
              className="feedback-tab"
              aria-pressed={feedback}
              disabled={loading || busy}
              onClick={() => {
                setFeedback(true);
                warn("");
                tell("");
              }}
            >
              Feedback
            </button>
            {guest ? (
              <button onClick={leave}>
                Exit demo <LogOut />
              </button>
            ) : user ? (
              <button onClick={() => show("account")}>
                <CircleUserRound />
                Account
              </button>
            ) : (
              <button disabled={loading || busy} onClick={login}>
                Sign in <ArrowRight />
              </button>
            )}
          </nav>
        )}
      </header>
      {!panel && alert}
      {!loading && !readFailed && (
        <div hidden={!feedback}>
          <Feedback
            key={user?.id ?? (guest ? "demo" : "visitor")}
            back={() => setFeedback(false)}
            dashboard={!!dashboard}
          />
        </div>
      )}
      <div hidden={feedback}>
        {loading ? (
          <p className="py-24" role="status">
            Opening your passport…
          </p>
        ) : readFailed ? (
          <main className="py-16">
            <h2>Passport unavailable</h2>
            <p className="my-5" role="alert">
              {user
                ? "You’re signed in, but your flights could not be loaded."
                : "Your session could not be verified."}{" "}
              Check your connection and retry.
            </p>
            <div className="actions">
              <button
                className="primary"
                disabled={busy}
                onClick={() => {
                  setLoading(true);
                  setUser(null);
                  setReadFailed(false);
                  retry((i) => i + 1);
                }}
              >
                Retry
              </button>
              <button className="secondary" disabled={busy} onClick={signOut}>
                Sign out
              </button>
            </div>
          </main>
        ) : !dashboard ? (
          <Landing
            tryDemo={startDemo}
            login={login}
            privacy={() => show("privacy")}
          />
        ) : (
          <main>
            {guest && (
              <p className="demo-note">
                Synthetic trips · Changes reset on exit or refresh
              </p>
            )}
            {user && !rows.length && (
              <p className="notice">
                Your passport is ready. Import from Gmail or add a flight below.
              </p>
            )}
            <Dashboard
              stats={stats}
              year={year}
              choose={choose}
              years={years}
              scan={user ? () => show("scan") : undefined}
              share={() => show("passport")}
            />
            <Ledger
              key={year}
              rows={selected}
              edit={(flight) => {
                edit(flight);
                show(flight ? "edit" : "add");
              }}
            />
          </main>
        )}
      </div>
      <footer className="row">
        <button onClick={() => show("privacy")}>
          <ShieldCheck />
          Privacy
        </button>
        <Revocation />
      </footer>
      {panel && (
        <Modal
          key={panel}
          title={titles[panel]}
          close={busy ? undefined : () => show(null)}
        >
          {alert}
          {panel === "passport" && <Passport stats={stats} year={year} />}
          {(panel === "edit" || panel === "add") && (
            <Editor
              original={edited}
              busy={busy}
              save={(flight) => {
                const updated = edited
                  ? rows.flatMap((f) =>
                      f.id === edited.id ? (flight ? [flight] : []) : [f],
                    )
                  : flight
                    ? [...rows, flight]
                    : rows;
                save(updated, flight ? "Flight saved." : "Flight removed.");
              }}
            />
          )}
          {panel === "login" && (
            <>
              <p>
                Google sign-in isn’t configured on this installation. Explore
                the full passport with sample trips, no account needed.
              </p>
              <button className="primary w-full" onClick={startDemo}>
                Explore demo <ArrowRight />
              </button>
            </>
          )}
          {panel === "privacy" && (
            <>
              <p>
                Demo flights are fictional and stay in memory. They disappear
                when you leave or refresh.
              </p>
              <p>
                Google sign-in creates a private account. Gmail import is a
                separate, optional read-only permission. Mail and PDFs are
                parsed in the browser, not uploaded to Airlog. No background
                syncing.
              </p>
              <p>
                On save, Supabase stores flight details, review status and
                opaque identifiers under your account. You can remove individual
                flights or delete your account. Downloaded images are yours to
                manage.
              </p>
              <p>
                Signing out or disconnecting doesn’t delete flights. To revoke
                access after a reload or expired session, remove Airlog in
                Google Connections.
              </p>
              <Revocation />
            </>
          )}
          {panel === "scan" && (
            <>
              {!busy ? (
                <>
                  <p>
                    Grant read-only Gmail access to search past flight
                    confirmations, schedule changes and ticket PDFs. Google
                    grants access to read all mail. Airlog searches for likely
                    matches and processes them in this tab.
                  </p>
                  <p>
                    Review the scan totals before saving flight records to your
                    private account. Messages and PDFs are not saved.
                  </p>
                  <button className="primary w-full" onClick={scan}>
                    <ScanLine />
                    Connect Gmail &amp; scan
                  </button>
                </>
              ) : (
                <>
                  <p role="status">
                    {!progress
                      ? "Waiting for Google authorization…"
                      : !progress[1]
                        ? "Finding past itineraries…"
                        : `Checked ${progress[0]} of ${progress[1]} messages`}
                  </p>
                  <progress
                    max={progress?.[1] || 1}
                    value={progress?.[1] ? progress[0] : undefined}
                  />
                  <button
                    className="secondary w-full"
                    onClick={() => abort.current?.abort()}
                  >
                    Cancel scan
                  </button>
                </>
              )}
              <Revocation />
            </>
          )}
          {panel === "preview" && skipped > 0 && (
            <p className="notice" role="status">
              Skipped {skipped} {skipped === 1 ? "message" : "messages"} that
              exceeded scan limits. Check for missing flights and add them
              manually.
            </p>
          )}
          {panel === "preview" && (
            <Preview
              rows={rows}
              pending={pending}
              busy={busy}
              discard={() => show(null)}
              save={(next) =>
                save(
                  next,
                  "Import saved. Check Flight history for anything needing review.",
                )
              }
            />
          )}
          {panel === "account" && (
            <>
              <p>{user?.email}</p>
              <button
                className="secondary w-full"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await account.disconnectGmail();
                    tell("Gmail disconnected. Saved flights were kept.");
                  })
                }
              >
                Disconnect Gmail
              </button>
              <p>
                Disconnect requires an active token in this tab. Otherwise
                remove Airlog from Google Connections.
              </p>
              <Revocation />
              <div className="row">
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() => show("remove")}
                >
                  Delete account
                </button>
                <button className="secondary" disabled={busy} onClick={signOut}>
                  Sign out
                </button>
              </div>
            </>
          )}
          {panel === "remove" && (
            <>
              <p>
                Permanently delete your Airlog account and all saved flights?
                This cannot be undone. Your Gmail messages stay untouched.
              </p>
              <p>
                Check Google Connections separately to remove any remaining
                access.
              </p>
              <Revocation />
              <button
                disabled={busy}
                className="danger w-full"
                onClick={() =>
                  run(async () => {
                    await account.deleteAccount();
                    leave();
                    tell(
                      "Account deleted. Remove any remaining access in Google Connections.",
                    );
                  })
                }
              >
                Permanently delete account
              </button>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
