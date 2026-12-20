# Airlog Web

Turn a flight history into an interactive atlas and a printable flight passport. Explore one year or a lifetime, review uncertain trips and export an illustrated record of your routes.

**Start without an account.** The demo runs on synthetic flights. No API keys, mailbox access or database required.

<p align="center">
  <img src="docs/flight-passport.png" width="500" alt="Sample Airlog passport: 53 flights, 189,405 great-circle miles and 26 airports across 21 countries and territories.">
</p>

<p align="center"><em>An actual PNG export from the synthetic demo.</em></p>

## Quick start

Install Node.js 24 LTS (24.16 or later) with npm. From the repository root:

```sh
npm ci
npm run dev -- --hostname localhost --port 3847
```

Open [localhost:3847](http://localhost:3847) and choose **Explore demo**. Demo edits reset on refresh or exit. Press Control-C in the terminal to stop.

On macOS, after `npm ci`, `bash "Open Airlog.command"` starts the same local development server. No environment file is needed for the demo.

## How it works

- **Atlas:** Next.js, TypeScript and Tailwind CSS power the browser UI. [D3 geographic paths](src/atlas.tsx) draw great-circle routes on local world geometry. [The passport exporter](src/passport.tsx) converts SVG to PNG in the browser.
- **Flight history:** [The ledger](src/ledger.tsx) lets you edit and review trips. [Statistics](src/stats.ts) derive from confirmed flights, not all extracted bookings.
- **Optional import:** [The Gmail importer](src/import/README.md) reads candidate messages and ticket PDFs in the browser. [The update preview](src/preview.tsx) keeps existing flights unchanged unless you approve individual changes. [Supabase](src/account/README.md) provides Google sign-in and per-account storage.

## Try the passport

1. Explore demo → choose a year or All time. Select an airport or route, or zoom in and drag the map. Expand the rankings to see more airlines and airports.
2. In Flight history, filter by Needs review. Open a row, correct it and set the status to Confirmed. Search by city, airport, airline, flight number or date. Add missing flights or remove an incorrect row.
3. Choose Export passport → Download PNG. Check the preview before sharing: the 2160 × 2400 graphic shows routes, period, totals, top airport and top airline, not account or booking details. Routes can still identify someone.

Only confirmed legs count. Distance is an estimate in statute miles along great-circle paths, not the distance actually flown. Return directions share a route. Airport rankings count endpoints; countries include territories. The year selector covers 2015 to the current year and any additional years represented in the history.

## Give feedback

Open **Feedback** from the landing page or passport. Pick a rating, answer any prompts, or both. Review the exact reply, then **Copy reply** and paste it into your invitation chat. If copying is blocked, use **Select text** and your device's Copy command. **Share** appears only on supported browsers; choose the original chat yourself. Airlog does not send, store or confirm delivery of replies. Drafts stay in memory and reset on refresh, account changes or demo entry/exit. No flight, account, device or email details are appended. Keep private information out of your answers.

## Optional private beta

Use isolated **test** projects and synthetic mailboxes. Read [account setup, authorization and isolation checks](src/account/README.md) and [Gmail extraction and limits](src/import/README.md). Apply the [Supabase migration](supabase/migrations/20261217000000_airlog.sql) in a dedicated project. Copy `.env.example` to `.env.local` and fill only the three public values. Restart or rebuild after changing them.

Use the exact port for this launcher: Google JavaScript origin `http://localhost:3847`, Supabase site and allowed return URL `http://localhost:3847/`. The Google OAuth redirect URI is the callback shown in Supabase, **not** localhost. The Google client secret belongs only in the Supabase provider panel.

Google sign-in and optional Gmail authorization are separate. Import Gmail opens a read-only consent prompt. Gmail read access covers the mailbox; Airlog looks for travel-related messages, including archived mail, and processes messages and PDFs in the browser. Cancel before saving to discard a scan. Check the skipped-message count, new records and proposed changes. Existing flights stay unchanged unless you approve each update. Mail is not proof of travel, and English-language extraction may miss trips or misinterpret dates. Correct records manually.

Saving sends normalized flight records and optional hashed booking links to Supabase, not emails or attachments. Use Account to disconnect Gmail, sign out or permanently delete the account and its saved passport. Sign-out alone does not revoke Google consent. After reload, token expiry or uncertain revocation, remove the grant in [Google Connections](https://myaccount.google.com/connections).

## Verify the build

```sh
npm test
npm run typecheck
npm run build
npm start -- --hostname localhost --port 3847
```

Stop the dev server first if using the same port. Automated tests use synthetic inputs and mocked services. They do not validate live OAuth, a real mailbox or hosted database permissions. Before a private pilot, run [the isolation SQL](supabase/tests/isolation.sql) on a disposable database and the two-account checks in the module guides.

Gmail read access is a restricted Google scope. Publishing source code does not authorize a public Gmail integration. Review [the launch requirements](src/account/README.md#public-launch-is-a-separate-decision) before inviting external users. Never commit credentials, exported personal histories, production data or authentication logs.

## Data and attribution

- [OurAirports](https://ourairports.com/data/) supplies the public-domain airport data. `src/airports.json` includes 9,052 IATA codes, with municipality, country and coordinates. This snapshot is for visualization, not navigation.
- [Natural Earth](https://www.naturalearthdata.com/) supplies the map geometry through [world-atlas](https://github.com/topojson/world-atlas). [TopoJSON](https://github.com/topojson/topojson-client) and [D3 Geo](https://github.com/d3/d3-geo) turn it into SVG.
- [country-flag-icons](https://www.npmjs.com/package/country-flag-icons) supplies airport country flags. Simplified, locally drawn tail markings identify selected carriers. Airline marks belong to their respective owners and do not imply endorsement.
- [Lucide](https://lucide.dev/) supplies the interface icons. [Fontsource](https://fontsource.org/) serves Manrope, Newsreader and IBM Plex Mono locally. [PDF.js](https://mozilla.github.io/pdf.js/) extracts ticket text.
