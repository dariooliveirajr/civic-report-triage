import { useEffect, useState } from "react";
import {
  fetchReports,
  formatDateTime,
  pageSize,
  type Meta,
  type ReportFilter,
  type ReportPage,
} from "../api.js";

type ReportListProps = {
  categories: Meta["categories"];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

/** Filterable, paged list of reports, newest first. */
export function ReportList({ categories, selectedId, onSelect }: ReportListProps) {
  const [filter, setFilter] = useState<ReportFilter>({ page: 1 });
  const [reportPage, setReportPage] = useState<ReportPage | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setErrorMessage(null);
    fetchReports(filter)
      .then((loaded) => current && setReportPage(loaded))
      .catch((error: Error) => current && setErrorMessage(error.message));
    return () => {
      current = false;
    };
  }, [filter]);

  const pageCount = reportPage ? Math.max(1, Math.ceil(reportPage.total / pageSize)) : 1;

  return (
    <section className="report-list" aria-label="Reports">
      <div className="filters">
        <label>
          Category
          <select
            value={filter.category ?? ""}
            onChange={(event) =>
              setFilter({ ...filter, category: event.target.value || undefined, page: 1 })
            }
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category.name} value={category.name}>
                {category.name} ({category.count})
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select
            value={filter.status ?? ""}
            onChange={(event) =>
              setFilter({
                ...filter,
                status: (event.target.value || undefined) as ReportFilter["status"],
                page: 1,
              })
            }
          >
            <option value="">Any status</option>
            <option value="open">open</option>
            <option value="closed">closed</option>
          </select>
        </label>
      </div>

      {errorMessage && <p role="alert">Could not load reports: {errorMessage}</p>}
      {!reportPage && !errorMessage && <p>Loading reports…</p>}
      {reportPage && reportPage.reports.length === 0 && <p>No reports match this filter.</p>}

      {reportPage && reportPage.reports.length > 0 && (
        <ul className="report-rows">
          {reportPage.reports.map((report) => (
            <li key={report.id}>
              <button
                type="button"
                className={report.id === selectedId ? "report-row selected" : "report-row"}
                aria-current={report.id === selectedId ? "true" : undefined}
                onClick={() => onSelect(report.id)}
              >
                <span className="report-row-category">{report.serviceName}</span>
                <span className="report-row-details">
                  {formatDateTime(report.requestedAt)} · {report.district ?? "no district"} ·{" "}
                  {report.status}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {reportPage && (
        <nav className="pagination" aria-label="Pages">
          <button
            type="button"
            disabled={filter.page <= 1}
            onClick={() => setFilter({ ...filter, page: filter.page - 1 })}
          >
            Previous
          </button>
          <span>
            Page {filter.page} of {pageCount} ({reportPage.total} reports)
          </span>
          <button
            type="button"
            disabled={filter.page >= pageCount}
            onClick={() => setFilter({ ...filter, page: filter.page + 1 })}
          >
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
