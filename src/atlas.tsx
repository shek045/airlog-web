import {
  geoEquirectangular,
  geoGraticule10,
  geoOrthographic,
  geoPath,
} from "d3-geo";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import world from "world-atlas/countries-110m.json";
import { useRef, useState, type ReactNode } from "react";
import { Flag } from "./insignia";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { airport } from "./airports";
import { count, type Stats } from "./stats";

const topo = world as unknown as Topology<{ countries: GeometryCollection }>;
const countries = feature(topo, topo.objects.countries);
const project = geoEquirectangular()
  .scale(1000 / (2 * Math.PI))
  .translate([500, 235]);
const pen = geoPath(project);
const grid = pen(geoGraticule10())!;
const land = pen(countries)!;
const globe = geoPath(
  geoOrthographic().rotate([-12, -23]).scale(238).translate([250, 250]),
);

export function Globe() {
  return (
    <svg aria-hidden viewBox="0 0 500 500" className="globe">
      <circle
        cx="250"
        cy="250"
        r="247"
        fill="none"
        stroke="#a0bcbc"
        strokeDasharray="2 5"
        strokeWidth="5"
      />
      <circle cx="250" cy="250" r="238" fill="#b9d6d7" />
      <path
        d={globe(countries)!}
        fill="#41758a"
        stroke="#a7c7cc"
        strokeWidth=".55"
      />
      <path
        d={globe(geoGraticule10())!}
        fill="none"
        stroke="white"
        strokeOpacity=".45"
        strokeWidth=".8"
      />
      <path
        className="sweep"
        d="M38 185Q155 29 242 131T435 325"
        fill="none"
        stroke="#bd4428"
        strokeDasharray="6 5"
        strokeWidth="2.6"
      />
      {[
        [38, 185],
        [242, 131],
        [435, 325],
      ].map(([x, y]) => (
        <circle
          key={x}
          cx={x}
          cy={y}
          r="5"
          fill="#e75835"
          stroke="#fff"
          strokeWidth="2"
        />
      ))}
    </svg>
  );
}

export function Geography({
  stats,
  interactive = false,
  hover,
}: {
  stats: Stats;
  interactive?: boolean;
  hover?: (text: ReactNode) => void;
}) {
  return (
    <>
      <path
        d={grid}
        stroke="#86b7c6"
        strokeWidth=".58"
        strokeOpacity=".26"
        fill="none"
      />
      <path d={land} fill="#34617a" stroke="#183f58" strokeWidth=".85" />
      {stats.routes.map(({ from, to, times, miles }, i) => {
        const a = airport(from)!,
          b = airport(to)!;
        const line = pen({
          type: "LineString",
          coordinates: [a.coords, b.coords],
        })!;
        const title = (
          <>
            <Flag code={from} /> {from} ↔ <Flag code={to} /> {to} ·{" "}
            {count(miles)} mi · {times} flight{times !== 1 ? "s" : ""}
          </>
        );
        return (
          <g key={from + to} className={interactive ? "arc" : undefined}>
            <path
              d={line}
              stroke="#ff925f"
              strokeWidth={times > 1 ? 2.5 : 1.75}
              fill="none"
              strokeLinecap="round"
              strokeOpacity=".94"
            />
            {interactive && (
              <path
                d={line}
                fill="none"
                stroke="transparent"
                strokeWidth="10"
                onPointerEnter={() => hover?.(title)}
                onClick={() => hover?.(title)}
                onPointerLeave={() => hover?.("")}
              />
            )}
            {interactive && i < 5 && (
              <circle r="3" fill="#fffbd9" pointerEvents="none">
                <animateMotion
                  path={line}
                  dur={`${6 + i * 1.3}s`}
                  repeatCount="indefinite"
                />
              </circle>
            )}
          </g>
        );
      })}
      {stats.airports.map(([code, n]) => {
        const a = airport(code);
        if (!a) return null;
        const [x, y] = project(a.coords)!;
        const title = (
          <>
            <Flag code={code} /> {code} · {a.city} · {n} flight
            {n !== 1 ? "s" : ""}
          </>
        );
        return (
          <g
            key={code}
            transform={`translate(${x},${y})`}
            onPointerEnter={() => hover?.(title)}
            onPointerLeave={() => hover?.("")}
            onClick={() => hover?.(title)}
          >
            <circle r={n > 5 ? 8 : 5} fill="#ff8658" opacity=".33" />
            <circle
              r={n > 5 ? 4.5 : 3.3}
              stroke="#fffcdf"
              strokeWidth="1.7"
              fill="#f57143"
            />
          </g>
        );
      })}
    </>
  );
}

const origin = { z: 1, x: 0, y: 0 };
function constrain({ z, x, y }: typeof origin) {
  return {
    z,
    x: Math.max(1000 * (1 - z), Math.min(0, x)),
    y: Math.max(422 * (1 - z), Math.min(0, y)),
  };
}

export function RouteMap({ stats }: { stats: Stats }) {
  const [view, setView] = useState(origin);
  const [tooltip, hover] = useState<ReactNode>("");
  const drag = useRef<{ x: number; y: number } | null>(null);
  function zoom(by: number) {
    setView((v) => {
      const z = Math.min(5, Math.max(1, v.z + by));
      return constrain({
        z,
        x: 500 - ((500 - v.x) * z) / v.z,
        y: 211 - ((211 - v.y) * z) / v.z,
      });
    });
  }
  return (
    <section className="map">
      <div className="maptop">
        <span className="kicker">
          <i className="beacon" />
          {stats.routes.length} routes
        </span>
        <div className="flex gap-1">
          <button
            aria-label="Reset map"
            onClick={() => setView(origin)}
            disabled={view.z === 1}
          >
            <RotateCcw />
          </button>
          <button
            aria-label="Zoom out"
            onClick={() => zoom(-1)}
            disabled={view.z === 1}
          >
            <Minus />
          </button>
          <button
            aria-label="Zoom in"
            onClick={() => zoom(1)}
            disabled={view.z === 5}
          >
            <Plus />
          </button>
        </div>
      </div>
      <svg
        aria-label="Great-circle paths for confirmed flights"
        role="img"
        className="atlas"
        viewBox="0 0 1000 422"
        style={view.z > 1 ? { cursor: "grab", touchAction: "none" } : {}}
        onPointerDown={(e) => {
          if (view.z === 1) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const ratio = 1000 / e.currentTarget.getBoundingClientRect().width;
          const dx = (e.clientX - drag.current.x) * ratio,
            dy = (e.clientY - drag.current.y) * ratio;
          setView((v) => constrain({ ...v, x: v.x + dx, y: v.y + dy }));
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onLostPointerCapture={() => (drag.current = null)}
        onPointerLeave={() => hover("")}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.z})`}>
          <Geography stats={stats} interactive hover={hover} />
        </g>
      </svg>
      <div className="mapkey">
        {tooltip ||
          (view.z > 1 ? "Drag to explore" : "Select an airport or route")}
      </div>
    </section>
  );
}
