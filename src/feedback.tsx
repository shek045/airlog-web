import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Copy, Mail, Send, Share2 } from "lucide-react";
import "./feedback.css";

const prompts = [
  ["What worked well?", "What felt especially useful?"],
  ["Where did you get stuck?", "What did you expect to happen?"],
  ["What would you change?", "One improvement you’d like to see"],
] as const;

export function Feedback({
  back,
  dashboard,
}: {
  back: () => void;
  dashboard: boolean;
}) {
  const [rating, rate] = useState(0);
  const [answers, update] = useState(["", "", ""]);
  const [canShare, setCanShare] = useState(false);
  const [status, report] = useState("");
  const [busy, setBusy] = useState(false);
  const preview = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);
  const parts = answers.flatMap((answer, i) =>
    answer.trim() ? [`${prompts[i][0]}\n${answer.trim()}`] : [],
  );
  if (rating) parts.unshift(`Overall rating: ${rating}/5`);
  const reply = parts.length
    ? ["Airlog beta feedback", ...parts].join("\n\n")
    : "";

  function selectText() {
    preview.current?.focus();
    preview.current?.select();
  }
  async function deliver(action: "copy" | "share") {
    if (!reply || busy) return;
    setBusy(true);
    report("");
    try {
      if (action === "share") {
        await navigator.share({ text: reply });
        report(
          "Share sheet closed. Check your invitation chat to confirm delivery.",
        );
      } else {
        await navigator.clipboard.writeText(reply);
        report("Copied. Paste your reply into the invitation chat.");
      }
    } catch (error) {
      if (action === "share") {
        report(
          typeof error === "object" &&
            error !== null &&
            "name" in error &&
            error.name === "AbortError"
            ? "Sharing cancelled. Your reply is still here."
            : "Sharing unavailable. Copy your reply instead.",
        );
      } else {
        selectText();
        report(
          "Automatic copy is unavailable. Copy the selected text and paste it into the invitation chat.",
        );
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="feedback">
      <button className="link" onClick={back}>
        <ArrowLeft />
        Back to {dashboard ? "passport" : "home"}
      </button>
      <h1>
        Beta <em>feedback</em>
      </h1>
      <p>
        Answer any question. Leave out names, booking references and personal
        travel details.
      </p>
      <div className="reply-grid">
        <div className="questions">
          <fieldset disabled={busy}>
            <legend>How was your experience?</legend>
            <div className="scale">
              {[1, 2, 3, 4, 5].map((value) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="rating"
                    checked={rating === value}
                    value={value}
                    onChange={() => {
                      rate(value);
                      report("");
                    }}
                  />
                  <span>{value}</span>
                </label>
              ))}
            </div>
            <div className="row">
              <small>Difficult</small>
              {rating > 0 && (
                <button
                  onClick={() => {
                    rate(0);
                    report("");
                  }}
                >
                  Clear rating
                </button>
              )}
              <small>Excellent</small>
            </div>
          </fieldset>
          {prompts.map(([label, hint], i) => (
            <label key={label}>
              {label}
              <textarea
                rows={2}
                maxLength={600}
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                placeholder={hint}
                value={answers[i]}
                onChange={(e) => {
                  const value = e.target.value;
                  update((old) =>
                    old.map((answer, j) => (i === j ? value : answer)),
                  );
                  report("");
                }}
              />
            </label>
          ))}
        </div>
        <section className="reply-ticket">
          <div className="row">
            <span className="kicker">
              <Mail />
              Reply preview
            </span>
            <Send aria-hidden />
          </div>
          <h2>Back to the invitation</h2>
          <p>
            Copy your reply into the chat where you were invited, or share it
            there. Only the text below is included.
          </p>
          <textarea
            ref={preview}
            readOnly
            aria-label="Your feedback reply"
            rows={8}
            placeholder="Choose a rating or write an answer to preview your reply."
            value={reply}
          />
          <div className="actions">
            <button
              className="primary"
              disabled={!reply || busy}
              onClick={() => deliver("copy")}
            >
              <Copy />
              Copy reply
            </button>
            {canShare && (
              <button
                className="secondary"
                disabled={!reply || busy}
                onClick={() => deliver("share")}
              >
                <Share2 />
                Share
              </button>
            )}
            {reply && (
              <button className="link" onClick={selectText}>
                Select text
              </button>
            )}
          </div>
          <p role="status">
            {status ||
              "Nothing is sent automatically. Drafts reset on refresh."}
          </p>
        </section>
      </div>
    </main>
  );
}
