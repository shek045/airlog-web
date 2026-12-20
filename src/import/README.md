# Gmail import

Run `npm ci` from the project root with Node 24.16 or newer, then `npm test -- src/import`. These tests use synthetic tickets and mocked Gmail responses. No credentials or mailbox are needed.

For a live check, use the account setup guide, enable the Gmail API, allow `https://www.googleapis.com/auth/gmail.readonly` and use a consented Google test account containing only synthetic tickets. Open the app over HTTPS or localhost. Start a scan, cancel it, then scan to completion twice. Check progress, a known return trip, a cancellation and a manual correction. Check the network panel: Google should receive only read requests with a bearer token, not URL credentials. The application should store only normalized flight fields. Keep network captures and tokens private.

## Behavior

`scanGmail(token, onProgress, signal, onSkipped?)` searches the mailbox without an inbox or date restriction, including archived messages. Gmail excludes spam and trash by default. Progress starts at `(0, 0)` while listing, then reports completed unique messages against the total. `onSkipped(count)` reports how many messages exceeded processing limits, so the preview can tell the user what was omitted. Fetches are paced, use up to three workers and retry temporary Gmail quota or service errors. Abort the signal on cancellation, disconnect or account change. Only merge a completed scan into the same user's records.

The browser decodes text and HTML without rendering email or loading remote resources. It also recognizes some schema.org flight reservations. PDF.js loads on demand, with its worker bundled by Next. No Gmail token, message ID, subject, body, raw reference, passenger name or file goes into a flight row. A deterministic SHA-256 digest of a recognized booking reference links updates; treat it as private metadata, not an anonymization guarantee.

`mergeFlights(existing, incoming)` returns a proposal, not an authorized update. Preserve the original `id` and optional `bookingKey` when saving manual edits. IDs derive from local departure date, route and normalized flight number. An identical route and number alone cannot cancel an existing leg. Conflicting or unlinked notices require review. Mail is not authenticated as an airline statement, even when the booking reference agrees. Require approval of proposed changes before persistence. Review and cancelled rows should not count as confirmed travel.

## Beta limits

- English-language search and parsing are heuristic. Nonstandard or translated tickets, routes without known IATA pairs, missing dates, and messages outside the search terms may be missed. Missing years and ambiguous numeric dates produce review suggestions. A booking is not proof that the passenger flew.
- Per message: 48 MIME parts, 512 KiB total text source, 3 PDFs totaling 8 MiB, 24 extracted bodies and 131,072 combined text characters including PDF output and subject. The parser also limits HTML markup (4,096 tags), line length (4,096 characters), matches (256) and extracted legs (32). Over-budget messages do not contribute partial flight or cancellation records. PDF processing reads the first 30 pages and up to 16,384 text items per document. No OCR. Encrypted, malformed or image-only content may yield no rows.
- Reused references, codeshares, forwarded bookings, complex reroutes or incomplete notices may require manual cleanup. Without a matching reference or explicit leg, a cancellation may not be linked. Status-only corrections can be superseded by cancellation evidence. There are no deletion tombstones, so a deleted flight can reappear.
- Scans are full-history searches, not incremental sync. Very large mailboxes may outlast a Google access token; reconnect when prompted. This module does not store tokens, refresh them or persist intermediate scan results.
