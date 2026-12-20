import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { Geography } from "./atlas";
import { count, type Stats } from "./stats";
import { Flag, Tail, carrierCode } from "./insignia";

export function Passport({ stats, year }: { stats: Stats; year: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [error, setError] = useState(false);
  const carrier = stats.airlines[0]?.[0],
    hub = stats.airports[0]?.[0];
  useEffect(() => {
    if (!svg.current) return;
    let active = true;
    const source = new XMLSerializer().serializeToString(svg.current);
    const image = new Image();
    const url = URL.createObjectURL(
      new Blob([source], { type: "image/svg+xml;charset=utf-8" }),
    );
    image.src = url;
    void image
      .decode()
      .then(() => {
        if (!active) return;
        const canvas = document.createElement("canvas");
        canvas.width = 2160;
        canvas.height = 2400;
        canvas.getContext("2d")!.drawImage(image, 0, 0, 2160, 2400);
        setImageUrl(canvas.toDataURL("image/png"));
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [stats, year]);
  return (
    <div className="export">
      <svg
        ref={svg}
        viewBox="0 0 1080 1200"
        width="1080"
        height="1200"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={`${year} passport`}
        fontFamily="Arial, sans-serif"
        fill="#fff7e7"
      >
        <defs>
          <clipPath id="mapclip">
            <rect x="40" y="270" width="1000" height="422" />
          </clipPath>
        </defs>
        <rect width="1080" height="1200" fill="#f1e4c9" />
        <rect x="24" y="24" width="1032" height="1152" rx="38" fill="#10334e" />
        <text x="75" y="109" fontSize="42" fontWeight="bold">
          AIRLOG
        </text>
        <text
          x="1005"
          y="109"
          textAnchor="end"
          fontSize="32"
          fill="#ff9967"
          letterSpacing="5"
          fontFamily="monospace"
        >
          {year.toUpperCase()}
        </text>
        <text
          x="70"
          y="222"
          fontFamily="Georgia, serif"
          fontSize="98"
          fontStyle="italic"
        >
          Flight passport
        </text>
        <g clipPath="url(#mapclip)">
          <g transform="translate(40 270)">
            <Geography stats={stats} />
          </g>
        </g>
        <path
          d="M70 718H1010 M70 1060H1010"
          stroke="#91afbc"
          strokeWidth="2"
          strokeDasharray="10 10"
        />
        {[
          [stats.flights, "FLIGHTS"],
          [count(stats.distance), "MILES"],
          [stats.airports.length, "AIRPORTS"],
          [stats.countries, "COUNTRIES*"],
        ].map(([value, label], i) => (
          <g key={label} transform={`translate(${[80, 280, 582, 793][i]} 820)`}>
            <text
              fontSize={i === 1 ? (String(value).length > 9 ? 36 : 48) : 68}
              fontWeight="bold"
            >
              {value}
            </text>
            <text
              y="50"
              fontSize="23"
              fill="#ff9967"
              letterSpacing="3"
              fontFamily="monospace"
            >
              {label}
            </text>
          </g>
        ))}
        {carrier && hub && (
          <g fontFamily="monospace" fontSize="26" letterSpacing="2">
            <text x="80" y="993">
              TOP AIRLINE
            </text>
            <g transform="translate(295 950)">
              <Tail name={carrier} width={68} />
            </g>
            <text x="382" y="993">
              {carrierCode(carrier) ?? "–"}
            </text>
            <text x="583" y="993">
              TOP AIRPORT
            </text>
            <g transform="translate(805 961)">
              <Flag code={hub} width={57} />
            </g>
            <text x="898" y="993">
              {hub}
            </text>
          </g>
        )}
        <text
          x="76"
          y="1113"
          fontSize="21"
          fontFamily="monospace"
          letterSpacing="2"
        >
          * INCLUDES TERRITORIES
        </text>
        {Array.from({ length: 76 }, (_, i) => (
          <path
            key={i}
            d={`M${625 + i * 5} 1080v48`}
            stroke="#fff7e7"
            strokeWidth={1 + ((i * i + 3 * i) % 5)}
          />
        ))}
      </svg>
      <p>
        Includes routes, totals, top airline and top airport. No names, dates of
        travel or booking details.
      </p>
      {imageUrl ? (
        <a
          className="primary w-full"
          href={imageUrl}
          download={`Airlog-${year.replace(" ", "-")}.png`}
        >
          <Download />
          Download PNG
        </a>
      ) : (
        <small role="status">
          {error
            ? "Could not create image. Reopen the passport to try again."
            : "Preparing image…"}
        </small>
      )}
    </div>
  );
}
