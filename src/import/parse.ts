import { isKnownAirport } from "../airports";
import type { Flight } from "../model";

export type Mail = { sent: number; subject: string; bodies: string[]; overBudget?: boolean };
export const mailLimits = { text: 131072, subject: 512, bodies: 24, matches: 256, legs: 32 };
export type Evidence = {
  skipped?: boolean;
  sent: number;
  kind: "ticket" | "change" | "cancel";
  bookingKey?: string;
  wholeBooking: boolean;
  flights: Flight[];
};

const airlines: Record<string, string> = {
  AA: "American Airlines", AC: "Air Canada", AF: "Air France", AI: "Air India",
  AS: "Alaska Airlines", AY: "Finnair", AZ: "ITA Airways", B6: "JetBlue",
  BA: "British Airways", BR: "EVA Air", CX: "Cathay Pacific", DL: "Delta",
  EK: "Emirates", ET: "Ethiopian Airlines", EY: "Etihad Airways", F9: "Frontier Airlines",
  FR: "Ryanair", HA: "Hawaiian Airlines", IB: "Iberia", JL: "Japan Airlines",
  KL: "KLM", LH: "Lufthansa", LX: "SWISS", MH: "Malaysia Airlines",
  NH: "ANA", NK: "Spirit Airlines", NZ: "Air New Zealand", QF: "Qantas",
  QR: "Qatar Airways", SG: "SpiceJet", SQ: "Singapore Airlines", TK: "Turkish Airlines",
  U2: "easyJet", UA: "United Airlines", UK: "Vistara", VS: "Virgin Atlantic",
  WN: "Southwest Airlines", WS: "WestJet", "6E": "IndiGo",
};

async function digest(key: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

async function flightId(f: Omit<Flight, "id">) {
  const h = await digest(`airlog:leg:${f.date}:${f.from}:${f.to}:${f.number}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

type DateHint = { date: string; reason?: string };
const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const month = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const day = "(\\d{1,2})(?:st|nd|rd|th)?";
const year = "(?:[ ,./-]*(\\d{4}|\\d{2})(?![\\d:]))?";
const dates = new RegExp(`\\b(?:(\\d{4})-(\\d{2})-(\\d{2})|(\\d{1,2})[/.](\\d{1,2})[/.](\\d{4})|${month}[ .-]*${day}${year}|${day}[ .-]*${month}${year})\\b`, "gi");

function dateHint(m: RegExpExecArray, sent: number): DateHint | undefined {
  let y = Number(m[1] || m[6] || m[9] || m[12]);
  let mo = m[2] ? Number(m[2]) : months.indexOf((m[7] || m[11] || "").slice(0, 3).toLowerCase()) + 1;
  let d = Number(m[3] || m[8] || m[10]);
  let reason: string | undefined;
  if (m[4]) {
    mo = Number(m[4]);
    d = Number(m[5]);
    if (mo > 12) [mo, d] = [d, mo];
    else if (d <= 12 && d !== mo) reason = "Check the order of month and day.";
  }
  if (!y) {
    y = new Date(sent).getUTCFullYear();
    if (Date.UTC(y, mo - 1, d) < sent - 7 * 86400000) y++;
    reason = "Year missing. Check the proposed departure date.";
  }
  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1950 || y > 2100 || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return;
  return { date: date.toISOString().slice(0, 10), reason };
}

type Hint<T> = { at: number; line: number; value: T };
type Route = { from: string; to: string };
const route = /\b([A-Z]{3})\)? ?(?:[-–—→➡➜✈︎➔/]+>?|(?:[Tt][Oo]\b|[Aa]rriv(?:al|es?))(?: ?:)?) ?(?:[A-Za-z .'-]{2,44}\()?\(?([A-Z]{3})\b/g;
const flightCode = /\b([A-Z][A-Z0-9]|[0-9][A-Z])[ -]?(\d{1,4})\b(?![:/])/g;
const hasRoute = new RegExp(route.source);
const ticket = /\b(?:itinerary|booking|e[- ]?ticket|electronic ticket|passenger receipt|ticket receipt|receipt for your trip|reservation|boarding pass|confirmation|check[- ]?in|pnr|record locator|confirmed|schedule change)\b/i;
const aliases = new Map(Object.entries(airlines).map(([code, name]) => [name.toLowerCase(), code]));
aliases.set("delta air lines", "DL");
aliases.set("united", "UA");
aliases.set("southwest", "WN");
const namedFlight = new RegExp(`\\b(${[...aliases.keys()].join("|")}) (?:flight(?: ?(?:no\\.?|number))? ?|#)(\\d{1,4})\\b`, "gi");

function legs(text: string, sent: number, subject: string, budget: { matches: number }) {
  const paths: Hint<Route>[] = [];
  const days: Hint<DateHint>[] = [];
  const numbers: Hint<string>[] = [];
  const lines = text.replace(/https?:\/\/\S+/gi, " ").replace(/[^\S\r\n]+/g, " ")
    .split(/[\r\n]+/).map(l => l.trim()).filter(Boolean);
  if (lines.length > 4096) return null;
  let offset = 0;
  for (const [line, row] of lines.entries()) {
    if (row.length > 4096) return null;
    for (const m of row.matchAll(dates)) {
      if (--budget.matches < 0) return null;
      if (/(?:issued?|booked|purchase|receipt|payment|invoice|order)(?: date)?(?: ?:)? ?$/i.test(row.slice(Math.max(0, m.index - 32), m.index))) continue;
      const value = dateHint(m, sent);
      if (value) days.push({ at: offset + m.index, line, value });
    }
    for (const m of row.matchAll(flightCode)) {
      if (--budget.matches < 0) return null;
      if (!airlines[m[1]] && !/(?:flight|flt)(?: no\.?| number)?(?: ?[:#])? ?$/i.test(row.slice(Math.max(0, m.index - 32), m.index))) continue;
      if (Number(m[2])) numbers.push({ at: offset + m.index, line, value: m[1] + Number(m[2]) });
    }
    for (const m of row.matchAll(namedFlight)) {
      if (--budget.matches < 0) return null;
      const carrier = aliases.get(m[1].toLowerCase());
      if (carrier && Number(m[2])) numbers.push({ at: offset + m.index, line, value: carrier + Number(m[2]) });
    }
    const labeled = row.replace(/^(?:from|depart(?:ure|s)?)(?: ?:)? ?/i, "");
    const next = lines[line + 1] ?? "";
    const pair = /\b[A-Z]{3}\)?$/.test(labeled) && /^(?:[Tt][Oo]\b|[Aa]rrival\b|[A-Z]{3}\b|→)/.test(next);
    const joined = pair ? `${labeled} ${next}` : labeled;
    // Airline table cells often contain only the two codes and local times.
    const table = !hasRoute.test(joined)
      && joined.match(/^(?:.*?\()?\b([A-Z]{3})\)? (?:\d{1,2}:\d\d(?: ?(?:AM|PM))? )?([A-Z]{3})\b/);
    for (const m of table ? [table] : joined.matchAll(route)) {
      if (--budget.matches < 0) return null;
      const [, from, to] = m;
      if (from !== to && isKnownAirport(from) && isKnownAirport(to)) {
        if (paths.length === mailLimits.legs) return null;
        paths.push({ at: offset + (m.index ?? 0), line, value: { from, to } });
      }
    }
    offset += row.length + 1;
  }
  if (!paths.length || !days.length) return [];
  const supported = ticket.test(subject) || ticket.test(text) || cancelled.test(subject) || changed.test(subject);
  if (!supported && !numbers.length) return [];
  function associate<T>(hints: Hint<T>[], shared: boolean) {
    let start = 0;
    return paths.map((path, index) => {
      if (shared && hints.length === 1) return hints[0];
      if (hints.length === paths.length) return hints[index];
      const previous = paths[index - 1]?.at ?? -1;
      const next = paths[index + 1]?.at ?? Infinity;
      // Sorted windows overlap only adjacent legs. Each hint is visited at most twice.
      while (start < hints.length && hints[start].at < previous) start++;
      let best: Hint<T> | undefined;
      let score = Infinity;
      for (let i = start; i < hints.length && hints[i].at < next; i++) {
        const h = hints[i];
        const distance = Math.abs(h.at - path.at) + Math.abs(h.line - path.line) * 50;
        if (distance < score) {
          score = distance;
          best = h;
        }
      }
      return best;
    });
  }
  paths.sort((a, b) => a.at - b.at);
  const departures = associate(days, true);
  const codes = associate(numbers.sort((a, b) => a.at - b.at), false);
  const results: Omit<Flight, "id">[] = [];
  for (const [index, path] of paths.entries()) {
    const date = departures[index];
    if (!date) continue;
    const number = codes[index]?.value ?? "";
    const carrier = number.slice(0, 2);
    let reason = date.value.reason;
    if (!number) reason = "Flight number missing. Check the route and date.";
    else if (!supported) reason = "Check that this is a booked flight.";
    else if (Math.abs(date.line - path.line) > 10 || (paths.length > 1 && days.length !== paths.length)
      || (paths.length === 1 && new Set(days.map(d => d.value.date)).size > 1)
      || numbers.length !== paths.length) reason = "Several itinerary details could match. Check this leg.";
    results.push({
      ...path.value, date: date.value.date, number, airline: airlines[carrier] || carrier || "Unknown",
      status: reason ? "review" : "confirmed", ...(reason && { reason }),
    });
  }
  return results;
}

const reference = /\b(?:pnr|record locator|booking (?:id|ref(?:erence)?|code|number)|confirmation (?:code|number|no\.?)|reservation (?:code|number)|(?:confirmation|booking|reservation) ?[:#])(?: ?[:#-])? ?([a-z0-9]{5,8})\b/i;
const cancelled = /\b(?:cancel[l]?ed|cancellation)\b/i;
const changed = /\b(?:rebooked|rescheduled|schedule change|(?:flight|itinerary|booking) (?:has been |has )?(?:changed|updated)|updated itinerary)\b/i;

export async function extract({ subject, bodies, sent, overBudget }: Mail): Promise<Evidence> {
  const skipped: Evidence = { sent, kind: "ticket", wholeBooking: false, flights: [], skipped: true };
  if (overBudget || subject.length > mailLimits.subject || bodies.length > mailLimits.bodies
    || bodies.reduce((n, s) => n + s.length, subject.length) > mailLimits.text) return skipped;
  const budget = { matches: mailLimits.matches };
  const combined = [subject, ...bodies].join("\n");
  const ref = combined.replace(/\s+/g, " ").match(reference)?.[1]?.toUpperCase();
  const bookingKey = ref && !/^(NUMBER|DETAILS|NOTICE|RECEIPT|FLIGHT|TICKET|EMAIL|FLIGHTS|AIRLINE)$/.test(ref)
    ? await digest(`airlog:booking:${ref}`) : undefined;
  const cancel = (cancelled.test(subject) && !/(?:free cancellation|cancellation (?:policy|fee|terms|insurance|protection))/i.test(subject))
    || /\b(?:flight|booking|reservation|itinerary) (?:has been|was|is) cancel[l]?ed\b/i.test(combined);
  const kind = cancel ? "cancel" : changed.test(combined) ? "change" : "ticket";
  const wholeBooking = /\b(?:(?:booking|reservation|itinerary) (?:has been |was |is )?cancel(?:l?ed|lation)|cancelled (?:booking|reservation|itinerary))\b/i.test(combined);
  const flights: Flight[] = [];
  for (const body of bodies.length ? bodies : [""]) {
    const parts = kind === "change" ? body.split(/\b(?:new|updated|revised|replacement) (?:flight|itinerary|schedule)\b\s*:?/i, 2) : [body];
    for (const [i, part] of parts.entries()) {
      const bodyLegs = legs(part, sent, subject, budget);
      if (!bodyLegs) return skipped;
      const items = bodyLegs.length ? bodyLegs : legs(`${subject}\n${part}`, sent, subject, budget);
      if (!items || flights.length + items.length > mailLimits.legs) return skipped;
      for (const leg of items) {
        if (kind === "cancel" || (parts.length === 2 && i === 0 && /\b(?:old|previous|original)\b/i.test(part))) {
          leg.status = "cancelled";
          delete leg.reason;
        }
        flights.push({ ...leg, id: await flightId(leg), ...(bookingKey && { bookingKey }) });
      }
    }
  }
  return { sent, kind, bookingKey, wholeBooking, flights };
}
