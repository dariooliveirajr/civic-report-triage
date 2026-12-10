import { useEffect, useState } from "react";
import { fetchReport, formatDateTime, type Report } from "../api.js";
import { DraftPanel } from "./DraftPanel.js";

/** Links only to web pages: the URL comes from the report, which is untrusted input. */
export function isWebUrl(candidate: string): boolean {
  return /^https?:\/\//i.test(candidate);
}

/** One report: its text as the citizen wrote it, and the draft panel. */
export function ReportDetail({ reportId }: { reportId: string }) {
  const [report, setReport] = useState<Report | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setReport(null);
    setErrorMessage(null);
    fetchReport(reportId)
      .then((loaded) => current && setReport(loaded.report))
      .catch((error: Error) => current && setErrorMessage(error.message));
    return () => {
      current = false;
    };
  }, [reportId]);

  if (errorMessage) return <p role="alert">Could not load the report: {errorMessage}</p>;
  if (!report) return <p>Loading report…</p>;

  return (
    <article className="report-detail" aria-label="Report">
      <h2>{report.serviceName}</h2>
      <p className="report-detail-meta">
        #{report.serviceRequestId} · {formatDateTime(report.requestedAt)} · {report.status}
      </p>
      <p className="report-detail-address">
        {report.address ?? "No address"}
        {report.district && ` (${report.district})`}
      </p>
      {/* Plain text: React escapes it, and nothing in it is treated as an instruction. */}
      <p className="report-detail-description">{report.description ?? "No description."}</p>
      {report.mediaUrl && isWebUrl(report.mediaUrl) && (
        <p>
          <a href={report.mediaUrl} rel="noreferrer" target="_blank">
            Photo
          </a>
        </p>
      )}
      <p className="report-detail-source">
        Source {report.source}, fetched {formatDateTime(report.fetchedAt)}, {report.licence}
      </p>
      <DraftPanel key={report.id} reportId={report.id} />
    </article>
  );
}
