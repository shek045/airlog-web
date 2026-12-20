import { mailLimits, type Mail } from "./parse";
import type { TextContent } from "pdfjs-dist/types/src/display/api";

type Part = {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; attachmentId?: string; size?: number };
  parts?: Part[];
};
export type Message = { internalDate: string; payload: Part };

function header(part: Part, key: string) {
  return part.headers?.find(h => h.name.toLowerCase() === key)?.value ?? "";
}

function decode(data: string) {
  return Uint8Array.from(atob(data.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}

async function pdfText(bytes: Uint8Array, signal: AbortSignal, remaining: number) {
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).href;
  signal.throwIfAborted();
  const task = pdf.getDocument({
    data: bytes, verbosity: 0, disableFontFace: true, useSystemFonts: false,
  });
  const stop = () => { void task.destroy(); };
  signal.addEventListener("abort", stop, { once: true });
  try {
    const doc = await task.promise;
    let result = "";
    let itemsLeft = 16384;
    for (let i = 1; i <= Math.min(30, doc.numPages); i++) {
      signal.throwIfAborted();
      const page = await doc.getPage(i);
      const reader = page.streamTextContent().getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        signal.throwIfAborted();
        for (const item of (value as TextContent).items) {
          if (--itemsLeft < 0 || ("str" in item && result.length + item.str.length + 2 > remaining)) {
            await reader.cancel(new Error("PDF text limit reached"));
            return null;
          }
          if (!("str" in item)) continue;
          result += item.str + (item.hasEOL ? "\n" : " ");
        }
      }
      if (result.length === remaining) return null;
      result += "\n";
      page.cleanup();
    }
    return result;
  } finally {
    signal.removeEventListener("abort", stop);
    if (!signal.aborted) await task.destroy();
  }
}

function reservationText(value: unknown, depth = 0): string {
  if (!value || typeof value !== "object" || depth > 8) return "";
  if (Array.isArray(value)) return value.slice(0, mailLimits.legs).map(v => reservationText(v, depth + 1)).join("\n");
  const obj = value as Record<string, unknown>;
  if (obj["@graph"]) return reservationText(obj["@graph"], depth + 1);
  if (obj.reservationFor) {
    const ref = typeof obj.reservationNumber === "string" ? `PNR: ${obj.reservationNumber}\n` : "";
    return ref + reservationText(obj.reservationFor, depth + 1);
  }
  if (obj["@type"] !== "Flight") return "";
  const code = (item: unknown) => {
    const value = (item as { iataCode?: unknown })?.iataCode;
    return typeof value === "string" ? value : "";
  };
  if (typeof obj.departureTime !== "string") return "";
  const number = typeof obj.flightNumber === "string" || typeof obj.flightNumber === "number" ? obj.flightNumber : "";
  return `${obj.departureTime.slice(0, 10)} ${code(obj.departureAirport)} to ${code(obj.arrivalAirport)} Flight ${code(obj.airline)}${number}`;
}

// Don't instantiate a DOM for email: even detached documents can fetch tracking images.
function htmlText(html: string, budget: { tags: number; schemas: number }) {
  const structured: string[] = [];
  const pieces: string[] = [];
  let cursor = 0;
  // Advance past every scanned range, including unterminated comments and script tags.
  while (cursor < html.length) {
    const open = html.indexOf("<", cursor);
    if (open < 0) {
      pieces.push(html.slice(cursor));
      break;
    }
    if (--budget.tags < 0) return [];
    pieces.push(html.slice(cursor, open));
    if (html.startsWith("<!--", open)) {
      const end = html.indexOf("-->", open + 4);
      if (end < 0) break;
      cursor = end + 3;
      continue;
    }
    const close = html.indexOf(">", open + 1);
    if (close < 0) break;
    if (close - open > 4096) return null;
    const tag = html.slice(open + 1, close);
    cursor = close + 1;
    const hidden = tag.match(/^(script|style)\b/i);
    if (hidden) {
      const end = new RegExp(`</${hidden[1]}\\s*>`, "ig");
      end.lastIndex = cursor;
      const match = end.exec(html);
      if (!match) break;
      if (/ld\+json/i.test(tag) && match.index - cursor <= 32768 && --budget.schemas >= 0) {
        try {
          structured.push(reservationText(JSON.parse(html.slice(cursor, match.index))));
        } catch {
          // A malformed schema block doesn't invalidate the human-readable itinerary.
        }
      }
      cursor = end.lastIndex;
    } else {
      pieces.push(/^\/?(?:br|div|tr|li|p|h[1-6]|table)\b/i.test(tag) ? "\n" : " ");
    }
  }
  const visible = pieces.join("")
    .replace(/&(?:nbsp|amp|gt|lt|rarr|ndash|mdash|#x[\da-f]{1,8}|#\d{1,8});/gi, (entity) => {
      const named: Record<string, string> = { nbsp: " ", amp: "&", gt: ">", lt: "<", rarr: "→", ndash: "-", mdash: "-" };
      const key = entity.slice(1, -1).toLowerCase();
      if (named[key]) return named[key];
      const n = key.startsWith("#x") ? parseInt(key.slice(2), 16) : Number(key.slice(1));
      return n <= 0x10ffff ? String.fromCodePoint(n) : " ";
    });
  return [visible, ...structured.filter(Boolean)];
}

export async function readMail(
  message: Message,
  attachment: (id: string) => Promise<string | undefined>,
  signal: AbortSignal,
): Promise<Mail> {
  const bodies: string[] = [];
  const rawSubject = header(message.payload, "subject");
  const subject = rawSubject.slice(0, mailLimits.subject);
  let overBudget = rawSubject.length > mailLimits.subject;
  const markup = { tags: 4096, schemas: 8 };
  let remaining = mailLimits.text - subject.length;
  let sourceBytes = 512 * 1024;
  let pdfBytes = 8 * 1024 * 1024;
  let pdfCount = 0;
  function add(text: string | null) {
    if (text === null || text.length > remaining || bodies.length >= mailLimits.bodies) {
      overBudget = true;
      return;
    }
    if (!text) return;
    remaining -= text.length;
    bodies.push(text);
  }
  const parts = [message.payload];
  for (const part of parts) {
    signal.throwIfAborted();
    if (overBudget) break;
    if (part.parts) {
      if (parts.length + part.parts.length > 48) {
        overBudget = true;
        break;
      }
      parts.push(...part.parts);
    }
    const type = part.mimeType?.toLowerCase().split(";")[0];
    const pdf = type === "application/pdf" || /\.pdf$/i.test(part.filename ?? "");
    if (!pdf && type !== "text/plain" && type !== "text/html") continue;
    const limit = pdf ? pdfBytes : sourceBytes;
    const body = part.body;
    if (!body) continue;
    if ((pdf && pdfCount >= 3) || (body.size ?? 0) > limit) {
      overBudget = true;
      break;
    }
    const data = body.data || (body.attachmentId && await attachment(body.attachmentId));
    if (!data) continue;
    if (data.length > Math.ceil(limit / 3) * 4) {
      overBudget = true;
      break;
    }
    try {
      const bytes = decode(data);
      if (bytes.length > limit) {
        overBudget = true;
        break;
      }
      if (pdf) {
        pdfCount++;
        pdfBytes -= bytes.length;
        add(await pdfText(bytes, signal, remaining));
      } else {
        sourceBytes -= bytes.length;
        const charset = header(part, "content-type").match(/charset\s*=\s*["']?([\w.-]+)/i)?.[1];
        const text = new TextDecoder(charset || "utf-8").decode(bytes);
        if (type === "text/html") {
          const visible = htmlText(text, markup);
          if (!visible || markup.tags < 0 || markup.schemas < 0) overBudget = true;
          else visible.forEach(add);
        } else add(text);
      }
    } catch {
      signal.throwIfAborted();
      // Encrypted or unreadable parts must not discard valid siblings or expose decoder errors.
    }
  }
  return { sent: Number(message.internalDate), subject, bodies, overBudget };
}
