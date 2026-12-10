import { formatDateTime, type Meta } from "../api.js";

/** Title, data source, licence and the "data as of" time (CLAUDE.md rule). */
export function Header({ meta }: { meta: Meta | null }) {
  return (
    <header className="header">
      <h1>Köln reports: triage</h1>
      {meta && (
        <p className="header-meta">
          {meta.reportCount.toLocaleString("de-DE")} reports from{" "}
          <a href={meta.sourceUrl}>{meta.source}</a> ·{" "}
          {meta.dataAsOf ? `data as of ${formatDateTime(meta.dataAsOf)}` : "not imported yet"} ·
          licence <a href={meta.licenceUrl}>{meta.licence}</a>
        </p>
      )}
    </header>
  );
}
