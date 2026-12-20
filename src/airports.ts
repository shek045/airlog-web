import data from "./airports.json";

const airports = data as Record<string, (string | number)[]>;

export function isKnownAirport(code: string): boolean {
  return Object.hasOwn(airports, code);
}

export function airport(code: string) {
  if (!isKnownAirport(code)) return null;
  const [city, country, lon, lat] = airports[code] as [
    string,
    string,
    number,
    number,
  ];
  return { city, country, coords: [lon, lat] as [number, number] };
}
