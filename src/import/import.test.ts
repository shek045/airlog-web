import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mergeFlights, scanGmail } from "./index";
import { extract } from "./parse";
import { reconcile } from "./reconcile";
import { readMail } from "./mime";

const sent = Date.UTC(2024, 0, 1);
const ticket = (body: string, subject = "Flight confirmation", age = 0) =>
  extract({ subject, bodies: [body], sent: sent + age });
const ref = "Record locator: T5V1AZ";
const leg = "May 17, 2024  SFO → JFK  AA 0088";
const returning = "23 May 2024 JFK to SFO AA 89";
const signal = () => new AbortController().signal;
const data = (s: string) => Buffer.from(s).toString("base64url");

describe("synthetic tickets", () => {
  it("normalizes booking labels and bounded separators without flattening routes", async () => {
    const expected = (await ticket(`${ref}\n${leg}`)).bookingKey;
    expect(expected).toBeDefined();
    for (const label of ["Record\t \nlocator  :\u00a0 T5V1AZ", "PNR\t- T5V1AZ", "Booking \u2003 ref   T5V1AZ"]) {
      const event = await ticket(`${label}\nUnited\u2003 Airlines flight \t number  412\n2024-04-17\nFrom : ORD\nTo : SEA`);
      expect(event.bookingKey).toBe(expected);
      expect(event.flights).toMatchObject([{ from: "ORD", to: "SEA", number: "UA412" }]);
    }
    expect((await ticket(`PNR \n\t  !\n${leg}`)).bookingKey).toBeUndefined();
  });

  it("extracts local dates and both legs of a round trip, without mail fields", async () => {
    const { flights } = await ticket(`${ref}\n${leg}\n${returning}\nSeat: 20A\nPayment: $345.67`);
    expect(flights).toMatchObject([
      { date: "2024-05-17", from: "SFO", to: "JFK", airline: "American Airlines", number: "AA88", status: "confirmed" },
      { date: "2024-05-23", from: "JFK", to: "SFO", number: "AA89", status: "confirmed" },
    ]);
    expect(flights[0].bookingKey).toMatch(/^[a-f0-9]{64}$/);
    expect(flights[0].id).toMatch(/^[a-f0-9-]{36}$/);
    expect(JSON.stringify(flights)).not.toMatch(/T5V1AZ|20A|345\.67/);
  });

  it.each([
    ["Delta passenger receipt", "Date issued: Jan 2, 2024\n12 MAR 2024\nDL 412\nAtlanta (ATL) to Boston (BOS)", "DL412", "2024-03-12"],
    ["IndiGo boarding pass", "6E-0234 12MAR24 DEL - BOM", "6E234", "2024-03-12"],
    ["Southwest reservation confirmed", "Flight WN 402\n2024-04-05\nFrom: DAL\nTo: DEN", "WN402", "2024-04-05"],
    ["British Airways e-ticket", "BA117 3 Sep 2024\nLHR 08:25 JFK 11:30", "BA117", "2024-09-03"],
    ["JetBlue itinerary", "B6 104\nMay 1st, 2024\nJFK\nLAX", "B6104", "2024-05-01"],
    ["Receipt for your trip", "United Airlines flight 412\n2024-04-17 ORD to SEA", "UA412", "2024-04-17"],
    ["Boarding pass", "Delta Air Lines #423 2024-04-17 ATL - SLC", "DL423", "2024-04-17"],
  ])("recognizes %s", async (subject, body, number, date) => {
    expect((await ticket(body, subject)).flights).toMatchObject([{ number, date, status: "confirmed" }]);
  });

  it("holds inferred years, uncertain numeric dates and absent flight numbers for review", async () => {
    for (const body of ["12 JAN SFO to JFK UA548", "03/02/2024 SFO-JFK UA 548", "Oct 2 2024 SFO-JFK"]) {
      expect((await ticket(body)).flights).toMatchObject([{ status: "review", reason: expect.any(String) }]);
    }
  });

  it("avoids invalid dates, unknown routes, promotions and cancellation boilerplate", async () => {
    for (const body of ["2024-02-31 SFO to JFK UA 548", "2024-02-29 SFO to XXX UA 548", "SFO to JFK on sale 2024-06-12"]) {
      expect((await ticket(body, "Summer deals")).flights).toEqual([]);
    }
    expect((await ticket(`${leg}\nRead our cancellation policy`)).kind).toBe("ticket");
    expect((await ticket("BA117 3 Sep 2024 LHR to JFK")).bookingKey).toBeUndefined();
  });
});

describe("reconciliation", () => {
  it("folds duplicate confirmations, boarding passes, and incomplete receipts", async () => {
    const first = await ticket(`${ref}\n${leg}`);
    const pass = await ticket("AA88 17 May 2024 SFO-JFK", "Boarding pass", 1);
    const receipt = await ticket("2024-05-17 SFO to JFK", "Passenger receipt", 2);
    expect(reconcile([pass, first, receipt])).toEqual(first.flights);
  });

  it("applies an explicit cancellation only to its leg, regardless of mailbox order", async () => {
    const first = await ticket(`${ref}\n${leg}\n${returning}`);
    const notice = await ticket(`${ref}\n${returning}`, "Flight cancelled", 2);
    expect(reconcile([notice, first])).toMatchObject([{ status: "confirmed" }, { status: "cancelled" }]);
  });

  it("requires a matching booking before cancelling a previously confirmed leg", async () => {
    const original = await ticket(`${ref}\n${leg}`);
    for (const body of [leg, `PNR: D29FQX\n${leg}`, "2024-05-17 SFO to JFK"]) {
      const notice = await ticket(body, "Flight cancelled", 3);
      expect(reconcile([notice, original])[0].status).toBe("review");
      const merged = mergeFlights(original.flights, notice.flights);
      expect(merged.some(f => f.status === "review")).toBe(true);
      expect(merged.some(f => f.status === "cancelled")).toBe(false);
    }
    const verified = await ticket(`${ref}\n${leg}`, "Flight cancelled", 3);
    expect(mergeFlights(original.flights, verified.flights)[0].status).toBe("cancelled");
    expect(mergeFlights([], reconcile([original, verified]))[0].status).toBe("cancelled");
  });

  it("does not cancel manually entered or edited rows by route and number", async () => {
    const [original] = (await ticket(`${ref}\n${leg}`)).flights;
    const notice = await ticket(`${ref}\n${leg}`, "Flight cancelled", 3);
    for (const saved of [
      { ...original, id: "manual", bookingKey: undefined },
      { ...original, airline: "Corrected" },
      { ...original, to: "BOS" },
    ]) expect(mergeFlights([saved], notice.flights)).toEqual([saved]);
  });

  it("distinguishes entire-booking cancellations from ambiguous notices", async () => {
    const first = await ticket(`${ref}\n${leg}\n${returning}`);
    const partial = await ticket(ref, "Your flight was canceled", 2);
    const whole = await ticket(ref, "Reservation cancelled", 2);
    expect(reconcile([first, partial]).map(f => f.status)).toEqual(["review", "review"]);
    expect(reconcile([first, whole]).map(f => f.status)).toEqual(["cancelled", "cancelled"]);
  });

  it("reconciles a schedule change and leaves another booking intact", async () => {
    const first = await ticket(`${ref}\n${leg}`);
    const other = await ticket("PNR: B90XYZ\n2024-10-15 SFO-JFK AA88");
    const update = await ticket(`${ref}\n2024-05-18 SFO to JFK AA99`, "Schedule change", 3);
    expect(reconcile([update, first, other])).toMatchObject([
      { status: "cancelled" }, { status: "confirmed" }, { status: "confirmed", number: "AA99" },
    ]);
  });

  it("distinguishes explicit old and new flights and holds uncertain reroutes", async () => {
    const first = await ticket(`${ref}\n${leg}`);
    const update = await ticket(`${ref}\n2024-05-18 SFO-LGA AA99`, "Schedule change", 3);
    expect(reconcile([first, update]).map(f => f.status)).toEqual(["review", "review"]);
    const explicit = await ticket(`${ref}\nOriginal flight: ${leg}\nNew flight: AA99 18 May 2024 SFO-LGA`, "Updated itinerary", 3);
    expect(reconcile([first, explicit]).map(f => f.status)).toEqual(["cancelled", "confirmed"]);
  });

  it("enriches a single incomplete match without changing the saved identifier", async () => {
    const [partial] = (await ticket("17 May 2024 SFO-JFK")).flights;
    const [complete] = (await ticket(leg)).flights;
    const merged = mergeFlights([partial], [complete]);
    expect(merged).toEqual([{ ...complete, id: partial.id }]);
    expect(mergeFlights(merged, [complete])).toEqual(merged);
  });

  it("preserves edits and review decisions, supports new cancellations and never mutates saved rows", async () => {
    const old = reconcile([await ticket(`${ref}\n${leg}\n${returning}`)]);
    const updated = reconcile([await ticket(`${ref}\n${leg}\n${returning}`), await ticket(returning, "Flight canceled", 2)]);
    const edited = { ...old[0], date: "2024-05-18", airline: "Corrected" };
    const merged = mergeFlights([edited, old[1]], updated);
    expect(merged).toEqual([edited, updated[1]]);
    expect(old[1].status).toBe("confirmed");
    expect(mergeFlights(merged, updated)).toEqual(merged);
    const [uncertain] = (await ticket("17 May 2024 SFO-JFK")).flights;
    const resolved = { ...uncertain, number: "AA88", status: "confirmed" as const, reason: undefined };
    expect(mergeFlights([resolved], [uncertain])).toEqual([resolved]);
  });
});

describe("browser-only mail", () => {
  beforeEach(() => { vi.stubGlobal("window", {}); });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("refuses server-side scans before any Gmail request", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("window", undefined);
    await expect(scanGmail("test-token", vi.fn(), signal())).rejects.toThrow(/browser/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("limits aggregate decoded mail and skips excessive HTML markup", async () => {
    const mail = await readMail({ internalDate: String(sent), payload: {
      headers: [{ name: "Subject", value: "Itinerary" }],
      parts: [
        { mimeType: "text/html", body: { data: data("<br>".repeat(5000) + leg) } },
        ...Array.from({ length: 10 }, () => ({ mimeType: "text/plain", body: { data: data("x".repeat(30_000)) } })),
      ],
    } }, vi.fn(), signal());
    expect(mail.bodies.join("")).not.toContain(leg);
    expect((await extract(mail)).skipped).toBe(true);
    const large = await readMail({ internalDate: String(sent), payload: {
      parts: Array.from({ length: 10 }, () => ({ mimeType: "text/plain", body: { data: data("x".repeat(30_000)) } })),
    } }, vi.fn(), signal());
    expect(large.bodies.join("").length + large.subject.length).toBeLessThanOrEqual(131072);
    expect((await extract(large)).skipped).toBe(true);
  });

  it("skips excessive route or date matches rather than trusting a partial itinerary", async () => {
    expect((await ticket(`${leg}\n`.repeat(40))).flights.length).toBe(0);
    expect((await ticket("2024-05-17 ".repeat(300) + leg)).flights.length).toBe(0);
  });

  it("stops a PDF text stream at the remaining message budget and retains its siblings", async () => {
    const cancel = vi.fn();
    const destroy = vi.fn();
    const read = vi.fn().mockResolvedValue({ value: { items: [{ str: "x".repeat(14000) }] } });
    const page = { streamTextContent: () => ({ getReader: () => ({ read, cancel }) }) };
    vi.doMock("pdfjs-dist", () => ({
      GlobalWorkerOptions: {},
      getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: () => page }), destroy }),
    }));
    try {
      const mail = await readMail({ internalDate: String(sent), payload: { parts: [
        { mimeType: "text/plain", body: { data: data("x".repeat(120000)) } },
        { mimeType: "application/pdf", body: { data: data("mock PDF") } },
      ] } }, vi.fn(), signal());
      expect(mail.bodies.map(b => b.length)).toEqual([120000]);
      expect((await extract(mail)).skipped).toBe(true);
      expect(cancel).toHaveBeenCalledWith(expect.any(Error));
      expect(read).toHaveBeenCalledTimes(1);
      expect(destroy).toHaveBeenCalledOnce();
    } finally {
      vi.doUnmock("pdfjs-dist");
    }
  });

  it("reads nested text/HTML, skips remote images, and extracts schema.org departure local dates", async () => {
    const schema = { "@type": "FlightReservation", reservationFor: {
      "@type": "Flight", airline: { iataCode: "BA" }, flightNumber: "11",
      departureTime: "2024-01-15T23:45:00-08:00", departureAirport: { iataCode: "LHR" }, arrivalAirport: { iataCode: "SIN" },
    } };
    const html = `<img src="https://invalid.example/pixel"><script type="application/ld+json">${JSON.stringify(schema)}</script>
      <table><tr><td>17 May 2024</td><td>SFO &rarr; JFK</td><td>AA&nbsp;88</td></tr></table>`;
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const mail = await readMail({ internalDate: String(sent), payload: {
      headers: [{ name: "Subject", value: "Itinerary" }],
      parts: [{ parts: [
        { mimeType: "text/plain", body: { data: data(leg) } },
        { mimeType: "text/html", body: { data: data(html) } },
        { mimeType: "text/plain", body: { data: "!!" } },
        { mimeType: "image/png", body: { attachmentId: "pixel" } },
      ] }],
    } }, fetch, signal());
    expect((await extract(mail)).flights).toMatchObject([
      { number: "AA88" }, { number: "AA88" }, { date: "2024-01-15", number: "BA11" },
    ]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports over-budget mail without fetching large attachments or trusting partial cancellations", async () => {
    const skipped = vi.fn();
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ messages: [{ id: "A" }] }))
      .mockResolvedValueOnce(Response.json({ internalDate: String(sent), payload: {
        headers: [{ name: "Subject", value: "Flight cancelled" }],
        parts: [
          { mimeType: "text/plain", body: { data: data(`${ref}\n${leg}`) } },
          { mimeType: "application/pdf", body: { size: 10_000_000, attachmentId: "too_big" } },
        ],
      } }));
    vi.stubGlobal("fetch", fetch);
    expect(await scanGmail("test-token", vi.fn(), signal(), skipped)).toEqual([]);
    expect(skipped).toHaveBeenCalledWith(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("paginates all history, deduplicates IDs, reports progress, and reads attachments with GET only", async () => {
    const progress = vi.fn();
    const fetch = vi.fn(async (path: string, init: RequestInit) => {
      const url = new URL(path);
      expect(url.origin).toBe("https://gmail.googleapis.com");
      expect(url.search).not.toMatch(/test-token|after:|newer_than:/);
      expect(init.method ?? "GET").toBe("GET");
      expect(init).toMatchObject({ cache: "no-store", redirect: "error", headers: { Authorization: "Bearer test-token" } });
      if (url.searchParams.has("pageToken")) return Response.json({ messages: [{ id: "A" }, { id: "B" }] });
      if (url.searchParams.has("q")) return Response.json({ messages: [{ id: "A" }], nextPageToken: "next" });
      if (url.pathname.endsWith("/B")) return new Response(null, { status: 404 });
      if (url.pathname.endsWith("/attachments/part")) return Response.json({ data: data(`${ref}\n${leg}`) });
      return Response.json({ internalDate: String(sent), payload: {
        headers: [{ name: "Subject", value: "Flight confirmation" }], mimeType: "text/plain", body: { attachmentId: "part" },
      } });
    });
    vi.stubGlobal("fetch", fetch);
    const rows = await scanGmail("test-token", progress, signal());
    expect(rows).toMatchObject([{ number: "AA88", status: "confirmed" }]);
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(progress.mock.calls).toEqual([[0, 0], [0, 2], [1, 2], [2, 2]]);
  });

  it("retries quota errors and aborts pending work", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(Response.json({ messages: [{ id: "A" }] }));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    const running = scanGmail("test-token", vi.fn(), controller.signal);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetch).toHaveBeenCalledTimes(2);
    controller.abort();
    await expect(running).rejects.toMatchObject({ name: "AbortError" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([401, 403])("reports %s without exposing Gmail errors", async status => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: { message: "discard-me" } }, { status })));
    await expect(scanGmail("test-token", vi.fn(), signal())).rejects.toThrow(/^(?!.*discard-me).*Reconnect/);
  });
});
