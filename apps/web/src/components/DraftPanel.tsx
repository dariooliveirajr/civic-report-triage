import { useState } from "react";
import { ApiError, formatDateTime, requestDraft, type DraftResult } from "../api.js";

type DraftState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "done"; result: DraftResult }
  | { phase: "failed"; message: string };

const statusMessages: Record<Exclude<DraftResult["status"], "drafted">, string> = {
  no_source: "No listed service page matches this report, so no draft was written. Reply by hand.",
  refused: "The model declined to write a draft for this report. Reply by hand.",
  truncated: "The draft was cut off before it was finished. Try again.",
  rejected: "The draft was withheld because it did not cite a service page. Reply by hand.",
};

/**
 * Asks for a reply draft and shows it next to the passages it cites. The
 * draft is a suggestion for a clerk: this panel has no way to send it.
 */
export function DraftPanel({ reportId }: { reportId: string }) {
  const [state, setState] = useState<DraftState>({ phase: "idle" });

  async function draft() {
    setState({ phase: "loading" });
    try {
      setState({ phase: "done", result: await requestDraft(reportId) });
    } catch (error) {
      const message =
        error instanceof ApiError && error.statusCode === 503
          ? "Drafting is not configured on this server (no model API keys)."
          : (error as Error).message;
      setState({ phase: "failed", message });
    }
  }

  return (
    <section className="draft-panel" aria-label="Reply draft">
      <div className="draft-actions">
        <button type="button" onClick={draft} disabled={state.phase === "loading"}>
          {state.phase === "done" ? "Draft again" : "Draft reply"}
        </button>
        <span className="draft-note">Suggestion for a human; never sent anywhere.</span>
      </div>

      {state.phase === "loading" && <p>Writing a draft from the service pages…</p>}
      {state.phase === "failed" && <p role="alert">{state.message}</p>}
      {state.phase === "done" && <DraftView result={state.result} />}
    </section>
  );
}

function DraftView({ result }: { result: DraftResult }) {
  if (result.status !== "drafted") {
    return <p role="status">{statusMessages[result.status]}</p>;
  }
  return (
    <div className="draft-result">
      <div className="draft-text">
        <h3>Suggested reply</h3>
        {result.guard.verdict === "flagged" && (
          <div className="guard-warning" role="alert">
            <strong>Check before using:</strong>
            <ul>
              {result.guard.findings.map((finding) => (
                <li key={finding}>{finding}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="draft-body">{result.draft}</p>
        <p className="draft-model">Model: {result.model}</p>
      </div>
      <aside className="draft-sources" aria-label="Sources">
        <h3>Sources</h3>
        <ol>
          {result.sources.map((source) => (
            <li key={`${source.url}#${source.citedText}`}>
              <blockquote>{source.citedText}</blockquote>
              <a href={source.url}>{source.title}</a>
              <span className="source-fetched"> · fetched {formatDateTime(source.fetchedAt)}</span>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}
