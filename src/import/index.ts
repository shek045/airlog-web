import type { Flight } from "../model";
import { readMail, type Message } from "./mime";
import { extract, type Evidence } from "./parse";
import { reconcile } from "./reconcile";

export { mergeFlights } from "./reconcile";

// No date window or inbox label: archived trips are part of the passport.
const search = `{subject:flight subject:itinerary subject:"boarding pass" subject:"e-ticket" subject:eticket subject:"electronic ticket" subject:"ticket receipt" subject:"receipt for your trip" subject:"passenger receipt" subject:"booking confirmation" subject:"booking cancellation" subject:"booking cancelled" subject:"booking canceled" subject:"reservation confirmed" subject:"reservation cancellation" subject:"reservation cancelled" subject:"reservation canceled" subject:"schedule change" "flight number" "flight confirmation" "departure airport" "flight cancelled" "flight canceled"}`;
const base = "https://gmail.googleapis.com/gmail/v1/users/me/messages";

function pause(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
  });
}

function mailbox(token: string, signal: AbortSignal) {
  let nextStart = 0;
  return async function get<T>(path: string): Promise<T | null> {
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      const delay = nextStart - Date.now();
      nextStart = Math.max(Date.now(), nextStart) + 125;
      if (delay > 0) await pause(delay, signal);
      let response: Response;
      try {
        response = await fetch(base + path, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          redirect: "error",
          credentials: "omit",
          signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
        });
      } catch {
        signal.throwIfAborted();
        throw new Error("Could not reach Gmail. Check your connection and scan again.");
      }
      signal.throwIfAborted();
      if (response.ok) {
        try {
          return await response.json() as T;
        } catch {
          signal.throwIfAborted();
          throw new Error("Could not read Gmail’s response. Please scan again.");
        }
      }
      // A message or attachment may have been deleted since listing.
      if (response.status === 404 && path.startsWith("/")) return null;
      if (response.status === 401) throw new Error("Gmail access expired. Reconnect Google and try again.");
      if (response.status === 403) {
        const body = await response.json().catch(() => null);
        const reasons = body?.error?.errors ?? [];
        if (!reasons.some((e: { reason?: string }) => /rateLimitExceeded/i.test(e.reason ?? ""))) {
          throw new Error("Gmail access denied. Reconnect with read-only access and check that the Gmail API is enabled.");
        }
      }
      if (![403, 429, 500, 502, 503, 504].includes(response.status) || attempt >= 3) {
        throw new Error(`Gmail could not complete the scan (${response.status}). Please try again later.`);
      }
      const wait = Number(response.headers.get("Retry-After"));
      if (wait > 60) throw new Error("Gmail’s rate limit was reached. Please try again later.");
      await pause(Math.max(wait || 0, 2 ** attempt) * 1000, signal);
    }
  };
}

type Page = { messages?: { id: string }[]; nextPageToken?: string };

export async function scanGmail(
  token: string,
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
  onSkipped?: (count: number) => void,
): Promise<Flight[]> {
  signal.throwIfAborted();
  if (typeof window === "undefined" || !globalThis.crypto?.subtle) {
    throw new Error("Scan Gmail in a browser using HTTPS or localhost.");
  }
  if (!token) throw new Error("Connect Gmail before scanning.");
  const controller = new AbortController();
  const stop = AbortSignal.any([controller.signal, signal]);
  const get = mailbox(token, stop);
  const candidates = new Set<string>();
  const params = new URLSearchParams({ q: search, maxResults: "500", fields: "messages/id,nextPageToken" });
  onProgress(0, 0);
  for (;;) {
    const page = await get<Page>(`?${params}`);
    for (const { id } of page?.messages ?? []) candidates.add(id);
    if (!page?.nextPageToken) break;
    params.set("pageToken", page.nextPageToken);
  }

  const total = candidates.size;
  const queue = candidates.values();
  const evidence: Evidence[] = [];
  let done = 0;
  let skipped = 0;
  onProgress(0, total);
  async function worker() {
    for (const id of queue) {
      const path = `/${encodeURIComponent(id)}`;
      const message = await get<Message>(`${path}?format=full&fields=internalDate,payload`);
      if (message?.payload) {
        const mail = await readMail(message, async (attachmentId) => {
          const attachment = await get<{ data: string }>(`${path}/attachments/${encodeURIComponent(attachmentId)}?fields=data`);
          return attachment?.data;
        }, stop);
        const result = await extract(mail);
        if (result.skipped) skipped++;
        else evidence.push(result);
      }
      stop.throwIfAborted();
      onProgress(++done, total);
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(3, total) }, worker));
    stop.throwIfAborted();
    onSkipped?.(skipped);
    return reconcile(evidence);
  } finally {
    controller.abort();
  }
}
