import { useId, type ReactNode } from "react";
import * as flags from "country-flag-icons/react/3x2";
import { airport } from "./airports";

const regions = new Intl.DisplayNames("en", { type: "region" });

export function Flag({ code, width = 22 }: { code: string; width?: number }) {
  const country = airport(code)?.country;
  if (!country || !/^[A-Z]{2}$/.test(country) || !Object.hasOwn(flags, country))
    return null;
  const Vector = flags[country as keyof typeof flags];
  return (
    <Vector
      role="img"
      aria-label={regions.of(country)}
      className="flag"
      width={width}
      height={(width * 2) / 3}
    />
  );
}

const white = "#fff",
  red = "#d80c2a",
  blue = "#002d70";
const liveries: Record<string, [string, string, ReactNode]> = {
  BA: [
    "British Airways",
    blue,
    <>
      <path fill={white} d="M3 26Q15 2 33 7L29 17Q20 9 3 26" />
      <path fill={red} d="M5 24Q16 4 33 9L33 14Q19 8 5 24M22 0H33L10 13Z" />
    </>,
  ],
  UA: [
    "United Airlines",
    "#063895",
    <g fill="none" stroke="#61c5fa" strokeWidth="1.3">
      <circle cx="29" cy="11" r="15" />
      <ellipse cx="29" cy="11" rx="7" ry="15" transform="rotate(-30 29 11)" />
      <path d="M13 11Q26 11 32 0M12 16Q27 17 34 4M10 21Q29 22 36 9M18 1Q18 18 33 25" />
    </g>,
  ],
  DL: [
    "Delta Air Lines",
    "#082254",
    <>
      <path fill="#f20935" d="M4 23 23 6 34 19 23 14Z" />
      <path fill="#af1232" d="M23 6V14L34 19ZM4 24 23 16 35 24Z" />
    </>,
  ],
  AA: [
    "American Airlines",
    "#e6edf2",
    <>
      <path stroke={red} strokeWidth="3" d="M4 3H34M3 8H34M4 13H36" />
      <path stroke="#1763ad" strokeWidth="3.5" d="M2 18H36M2 23H36" />
    </>,
  ],
  SQ: [
    "Singapore Airlines",
    "#082350",
    <path
      fill="#fac049"
      d="M8 19H31V22H8ZM10 17 18 12 24 2H27L21 14H24L29 3H31L26 17ZM13 15 19 4H22L18 12Z"
    />,
  ],
  QF: [
    "Qantas",
    red,
    <path
      fill={white}
      d="M2 16Q14 24 18 14Q19 9 23 10L23 6 26 10 30 11 27 13 25 12Q25 15 28 17L23 16 21 18 26 24 21 23 17 19Q10 22 2 16"
    />,
  ],
  AF: [
    "Air France",
    white,
    <path
      fill={blue}
      d="M8 25 24 0H28L13 25ZM15 25 30 0H33L20 25ZM22 25 35 3V12L27 25Z"
    />,
  ],
  LH: [
    "Lufthansa",
    "#05194a",
    <g stroke={white} fill="none" strokeWidth="1.3">
      <circle cx="22" cy="13" r="8" />
      <path d="M15 11 23 14Q25 10 29 10M17 13 24 16 28 12" />
    </g>,
  ],
  EK: [
    "Emirates",
    white,
    <>
      <path fill="#009a4f" d="M3 20Q19 0 34 0L34 7Q20 4 3 20" />
      <path fill="#111" d="M3 24Q21 9 34 12L34 22Q20 13 3 24" />
      <path fill={red} d="M7 18Q25 14 28 26H1Z" />
    </>,
  ],
  JL: [
    "Japan Airlines",
    white,
    <>
      <circle cx="22" cy="13" r="8" fill={red} />
      <path
        fill={white}
        d="M14 10 21 16 20 8 24 10 22 11 23 15 30 8 25 17 20 19Z"
      />
    </>,
  ],
  KL: [
    "KLM",
    "#2db8ee",
    <g fill={white}>
      <path d="M16 11 19 13 22 10 25 13 28 11 27 16H17ZM17 17H27V19H17ZM21 5H23V10H21ZM19.5 6.5H24.5V8.5H19.5Z" />
    </g>,
  ],
  QR: [
    "Qatar Airways",
    "#d1d5dc",
    <path
      fill="#771449"
      d="M5 22Q19 9 25 13L35 8 27 14 34 19 24 17 15 23 20 16ZM19 12Q8 0 2 0Q12 2 23 12"
    />,
  ],
  CX: [
    "Cathay Pacific",
    "#006568",
    <path fill={white} d="M6 22 20 12 14 7 26 12Z" />,
  ],
  TK: [
    "Turkish Airlines",
    red,
    <>
      <circle cx="22" cy="13" r="8" fill={white} />
      <path fill={red} d="M14 18 23 14Q24 10 19 6L24 8Q30 13 25 16Z" />
    </>,
  ],
  KE: [
    "Korean Air",
    "#88c8ed",
    <>
      <circle cx="22" cy="13" r="7.5" fill={white} />
      <path fill={blue} d="M15 14Q18 20 23 14Q26 10 29 14A7 7 0 0 1 15 14" />
      <path fill={red} d="M15 12A7 7 0 0 1 29 12Q26 7 21 12Q18 16 15 12" />
    </>,
  ],
  NZ: [
    "Air New Zealand",
    "#151619",
    <path
      stroke={white}
      strokeWidth="2.3"
      fill="none"
      d="M4 23Q22 21 26 12C29 4 18 5 19 12Q20 16 23 12M14 24Q23 21 25 18Q26 15 31 17"
    />,
  ],
  LA: [
    "LATAM",
    "#28105f",
    <path
      stroke="#e32f5b"
      strokeWidth="3"
      d="M12 23 33 12M13 17 33 7M14 11 33 2"
    />,
  ],
  TP: [
    "TAP Air Portugal",
    "#b7d932",
    <>
      <path fill="#129747" d="M8 7H23L19 27H0Z" />
      <path fill={red} d="M23 0H34L28 24H18Z" />
    </>,
  ],
  AC: [
    "Air Canada",
    "#16181b",
    <>
      <circle cx="22" cy="13" r="8" fill={red} />
      <path
        fill={white}
        d="M22 5 24 11 29 10 26 15 27 17 23 16 22 21 21 16 17 17 18 15 15 10 20 11Z"
      />
    </>,
  ],
  AS: [
    "Alaska Airlines",
    "#003962",
    <>
      <path fill="#89bb31" d="M2 24 19 1 10 24Z" />
      <path
        fill={white}
        d="M17 17Q13 5 23 5Q33 6 27 19L23 22ZM17 12 21 14 22 12ZM24 12 26 14 28 12ZM20 16 24 19 26 16Z"
        fillRule="evenodd"
      />
    </>,
  ],
  SA: [
    "South African Airways",
    blue,
    <>
      <path fill={red} d="M6 16 33 12V26H0" />
      <path
        fill="none"
        stroke={white}
        strokeWidth="6"
        d="M9 9 19 14 34 4M19 14 27 26"
      />
      <path
        fill="none"
        stroke="#02824b"
        strokeWidth="3.5"
        d="M9 9 19 14 34 4M19 14 27 26"
      />
    </>,
  ],
  AI: [
    "Air India",
    "#c41534",
    <>
      <path fill="#4b184f" d="M3 24Q23 20 32 0V24Z" />
      <path stroke="#e6b663" strokeWidth="2" fill="none" d="M3 24Q23 20 32 0" />
    </>,
  ],
  "6E": [
    "IndiGo",
    "#152798",
    <path fill="#62c5f3" d="M3 24Q15 5 32 7L24 18Z" />,
  ],
  EY: [
    "Etihad Airways",
    "#c9a776",
    <path
      fill="#794729"
      d="M14 7 30 19 31 0ZM15 7 16 23H3ZM16 23 27 12 27 24Z"
    />,
  ],
  LX: [
    "SWISS",
    red,
    <path fill={white} d="M20 6H24V11H29V15H24V20H20V15H15V11H20Z" />,
  ],
  WN: [
    "Southwest Airlines",
    "#2046af",
    <>
      <path fill={red} d="M2 23Q24 20 33 0V24H2" />
      <path fill="#ffba00" d="M6 23Q29 21 33 7V24H2" />
    </>,
  ],
  NH: [
    "ANA",
    "#174291",
    <>
      <path fill="#06b2df" d="M4 24 19 0H22L12 24Z" />
      <text
        x="14"
        y="16"
        fill={white}
        fontSize="7"
        fontStyle="italic"
        fontWeight="bold"
      >
        ANA
      </text>
    </>,
  ],
  B6: [
    "JetBlue",
    "#102968",
    <path
      fill="#39b4ee"
      d="M13 5H21V11H13ZM21 11H29V17H21ZM13 17H21V23H13ZM29 5H35V11H29Z"
    />,
  ],
  VS: [
    "Virgin Atlantic",
    "#b20f36",
    <path
      fill="none"
      stroke={white}
      strokeWidth="2"
      d="M14 9 17 18 28 5M13 21 27 13"
    />,
  ],
  FR: [
    "Ryanair",
    "#112854",
    <path fill="#ffce19" d="M10 9 29 6 23 19 19 20 20 12Z" />,
  ],
};
const names = new Map(
  Object.entries(liveries).map(([code, [name]]) => [name.toUpperCase(), code]),
);
names.set("DELTA", "DL");
names.set("UNITED", "UA");
names.set("LATAM AIRLINES", "LA");
names.set("ALL NIPPON AIRWAYS", "NH");

export function carrierCode(name: string, number = "") {
  const id = name.trim().toUpperCase();
  const code =
    names.get(id) ??
    (Object.hasOwn(liveries, id) ? id : number.slice(0, 2).toUpperCase());
  return Object.hasOwn(liveries, code) ? code : null;
}

export function Tail({
  name,
  number,
  width = 34,
}: {
  name: string;
  number?: string;
  width?: number;
}) {
  const id = "fin" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const code = carrierCode(name, number);
  const [, base, mark] = code
    ? liveries[code]
    : [
        "",
        "#607589",
        <path key="generic" fill="#a6c0ca" d="M0 24 32 8V15L6 24Z" />,
      ];
  const outline = "M1 23Q8 20 11 15L20 2Q21 1 23 1H31L28 20L31 23Z";
  return (
    <svg
      className="tail"
      data-carrier={code ?? "other"}
      aria-hidden="true"
      viewBox="0 0 32 24"
      width={width}
      height={width * 0.75}
    >
      <defs>
        <clipPath id={id}>
          <path d={outline} />
        </clipPath>
      </defs>
      <path d={outline} fill={base} />
      <g clipPath={`url(#${id})`}>
        {mark}
        {code === "AF" && <path fill={red} d="M25 25 34 8V25Z" />}
      </g>
      <path
        d={outline}
        stroke="#0c233f"
        strokeWidth=".7"
        strokeOpacity=".2"
        fill="none"
      />
    </svg>
  );
}
