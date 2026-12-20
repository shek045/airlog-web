import type { Flight } from "../model";
import type { Evidence } from "./parse";

function sameRoute(a: Flight, b: Flight) {
  return a.from === b.from && a.to === b.to;
}

function journey(f: Flight) {
  return `${f.date}:${f.from}:${f.to}`;
}

function signature(f: Flight) {
  return `${journey(f)}:${f.number.replace(/[ -]/g, "")}`;
}

function index(map: Map<string, Flight[]>, key: string, flight: Flight) {
  const group = map.get(key);
  if (group) group.push(flight);
  else map.set(key, [flight]);
}

function cancel(f: Flight) {
  f.status = "cancelled";
  delete f.reason;
}

const checkChange = "A booking update could not be matched to one leg. Check the itinerary.";

function review(f: Flight) {
  f.status = "review";
  f.reason = checkChange;
}

function applyCancellation(prior: Flight, notice: Flight) {
  if (prior.status === "cancelled") return;
  if (prior.status === "confirmed" && prior.bookingKey && prior.bookingKey === notice.bookingKey) cancel(prior);
  else review(prior);
}

function uniqueLegs(rows: Flight[]) {
  const byId = new Map<string, Flight>();
  for (const f of rows) {
    const prior = byId.get(f.id);
    if (prior?.status === "cancelled" || (prior?.status === "confirmed" && f.status === "review")) continue;
    byId.set(f.id, { ...f });
  }
  return [...byId.values()];
}

export function reconcile(events: Evidence[]): Flight[] {
  const rows = new Map<string, Flight>();
  const bookings = new Map<string, Flight[]>();
  const numbered = new Map<string, Flight[]>();
  for (const event of events.sort((a, b) => a.sent - b.sent)) {
    const legs = uniqueLegs(event.flights);
    const booking = event.bookingKey && event.kind !== "ticket"
      ? (bookings.get(event.bookingKey) ?? []).filter(f => f.status !== "cancelled")
      : [];
    if ((event.wholeBooking && event.kind === "cancel") || (!legs.length && event.kind !== "ticket")) {
      const certain = event.kind === "cancel" && (booking.length === 1 || event.wholeBooking);
      booking.forEach(certain ? cancel : review);
    }
    if (event.kind === "change" && booking.length && legs.length && !legs.some(leg => leg.status === "cancelled")) {
      const unmatched = legs.filter(leg => !booking.some(old => sameRoute(old, leg)));
      if (unmatched.length) {
        unmatched.forEach(review);
        booking.filter(old => !legs.some(leg => sameRoute(old, leg))).forEach(review);
      }
    }
    for (const leg of legs) {
      const previous = rows.get(leg.id);
      if (previous) {
        if (leg.status === "cancelled") {
          applyCancellation(previous, leg);
          continue;
        }
        if (previous.status === "review" && previous.reason !== checkChange && leg.status === "confirmed") {
          previous.status = "confirmed";
          delete previous.reason;
        }
        if (!previous.bookingKey && leg.bookingKey) {
          previous.bookingKey = leg.bookingKey;
          index(bookings, leg.bookingKey, previous);
        }
        continue;
      }

      const matches = booking.filter(f => f.status !== "cancelled" && sameRoute(f, leg));
      if (event.kind === "change" && leg.status !== "cancelled") {
        const superseded = matches.filter(f => !legs.some(l => l.id === f.id));
        if (superseded.length === 1 && leg.status === "confirmed") cancel(superseded[0]);
        else if (superseded.length) {
          superseded.forEach(review);
          review(leg);
        }
      }
      if (leg.status === "cancelled") review(leg);
      rows.set(leg.id, leg);
      if (leg.bookingKey) index(bookings, leg.bookingKey, leg);
      if (leg.number) index(numbered, journey(leg), leg);
    }
  }

  // A duplicate receipt may omit the flight number. Only fold it into a unique match.
  for (const leg of rows.values()) {
    if (leg.number) continue;
    const matches = (numbered.get(journey(leg)) ?? []).filter(other =>
      !other.bookingKey || !leg.bookingKey || other.bookingKey === leg.bookingKey);
    if (matches.length === 1) {
      if (leg.status === "cancelled" || leg.reason === checkChange) review(matches[0]);
      else matches[0].bookingKey ??= leg.bookingKey;
      rows.delete(leg.id);
    } else if ((leg.status === "cancelled" || leg.reason === checkChange) && matches.length > 1) {
      matches.forEach(review);
      rows.delete(leg.id);
    }
  }
  return [...rows.values()];
}

export function mergeFlights(existing: Flight[], incoming: Flight[]): Flight[] {
  const rows = existing.map(f => ({ ...f }));
  const byId = new Map(rows.map(f => [f.id, f]));
  const bySignature = new Map(rows.map(f => [signature(f), f]));
  const incomplete = new Map<string, Flight[]>();
  for (const f of rows) {
    if (f.status === "review" && !f.number) index(incomplete, journey(f), f);
  }
  const legs = uniqueLegs(incoming);
  const byJourney = new Map<string, Flight[]>();
  for (const f of legs) index(byJourney, journey(f), f);
  for (const leg of legs) {
    const prior = byId.get(leg.id) ?? bySignature.get(signature(leg));
    if (!prior) {
      if (leg.status === "cancelled" && !leg.bookingKey) review(leg);
      const key = journey(leg);
      const candidates = incomplete.get(key);
      if (leg.status === "confirmed" && leg.number && candidates?.length === 1 && byJourney.get(key)?.length === 1
        && (!candidates[0].bookingKey || candidates[0].bookingKey === leg.bookingKey)) {
        const saved = candidates[0];
        Object.assign(saved, leg, { id: saved.id });
        if (!leg.reason) delete saved.reason;
        continue;
      }
      rows.push(leg);
      byId.set(leg.id, leg);
      bySignature.set(signature(leg), leg);
      continue;
    }
    // The source ID stays attached after edits. A rescan must not roll the edit back.
    if (prior.id !== leg.id || signature(prior) !== signature(leg) || prior.airline !== leg.airline) continue;
    if (leg.status === "cancelled") {
      applyCancellation(prior, leg);
      continue;
    }
    if (leg.reason === checkChange) {
      if (prior.status !== "cancelled") review(prior);
      continue;
    }
    if (prior.status === "review" && leg.status === "confirmed") {
      prior.status = "confirmed";
      delete prior.reason;
    }
    prior.bookingKey ??= leg.bookingKey;
  }
  return rows;
}
