import { geoDistance } from "d3-geo";
import { airport } from "./airports";
import type { Flight } from "./model";

export const count = (n: number) => Math.round(n).toLocaleString("en-US");
export const direction = (flight: Flight) => `${flight.from} → ${flight.to}`;

function rank(values: string[]) {
  const totals = new Map<string, number>();
  for (const key of values) totals.set(key, (totals.get(key) ?? 0) + 1);
  return [...totals].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
}

export function summarize(flights: Flight[]) {
  const confirmed = flights.filter((f) => f.status === "confirmed");
  const codes = confirmed.flatMap((f) => [f.from, f.to]);
  const airports = rank(codes);
  const countries = new Set(
    codes.map((c) => airport(c)?.country).filter(Boolean),
  );
  const airlines = rank(confirmed.map((f) => f.airline || "Unknown carrier"));
  const routes = new Map<
    string,
    { from: string; to: string; times: number; miles: number }
  >();
  let distance = 0,
    unmapped = 0;
  for (const { from, to } of confirmed) {
    const a = airport(from),
      b = airport(to);
    if (!a || !b) {
      unmapped++;
      continue;
    }
    const miles = geoDistance(a.coords, b.coords) * 3958.76;
    distance += miles;
    const key = [from, to].sort().join("-");
    const previous = routes.get(key);
    if (previous) previous.times++;
    else routes.set(key, { from, to, times: 1, miles });
  }
  return {
    flights: confirmed.length,
    airports,
    countries: countries.size,
    airlines,
    routes: [...routes.values()].sort((a, b) => b.miles - a.miles),
    distance,
    unmapped,
  };
}
export type Stats = ReturnType<typeof summarize>;
