import { it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { demo } from "./demo";
import { Flag, Tail, carrierCode } from "./insignia";
import { summarize } from "./stats";
import { Passport } from "./passport";

it("resolves airport countries and skips unknown IATA codes", () => {
  for (const [code, region] of [
    ["HND", "Japan"],
    ["JFK", "United States"],
    ["LHR", "United Kingdom"],
    ["BOM", "India"],
  ]) {
    expect(renderToStaticMarkup(<Flag code={code} />)).toContain(
      `aria-label="${region}"`,
    );
  }
  expect(renderToStaticMarkup(<Flag code="???" />)).toBe("");
});
it("maps all demo carriers and falls back to a neutral fin", () => {
  for (const flight of demo)
    expect(carrierCode(flight.airline)).toBe(flight.number.slice(0, 2));
  expect(renderToStaticMarkup(<Tail name="Unknown" />)).toContain(
    'data-carrier="other"',
  );
});
it("counts only confirmed legs, groups return paths and renders export badges without personal fields", () => {
  const rows = demo.slice(0, 2);
  const stats = summarize([
    ...rows,
    { ...rows[0], status: "review" },
    { ...rows[1], status: "cancelled" },
  ]);
  expect(stats.flights).toBe(2);
  expect(stats.countries).toBe(1);
  expect(stats.distance).toBeGreaterThan(5100);
  expect(stats.distance).toBeLessThan(5300);
  expect(stats.routes).toHaveLength(1);
  const image = renderToStaticMarkup(<Passport stats={stats} year="2015" />);
  expect(image).toContain('data-carrier="UA"');
  expect(image).toContain('aria-label="United States"');
  expect(image).not.toContain(rows[0].date);
  expect(image).not.toContain(rows[0].number);
});
