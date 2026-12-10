import { useEffect, useState } from "react";
import { fetchMeta, type Meta } from "./api.js";
import { Header } from "./components/Header.js";
import { ReportDetail } from "./components/ReportDetail.js";
import { ReportList } from "./components/ReportList.js";

export function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    fetchMeta()
      .then(setMeta)
      .catch((error: Error) => setMetaError(error.message));
  }, []);

  return (
    <div className="app">
      <Header meta={meta} />
      {metaError && <p role="alert">The API is not reachable: {metaError}</p>}
      <main className="layout">
        <ReportList
          categories={meta?.categories ?? []}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
        <div className="detail-column">
          {selectedId ? (
            <ReportDetail reportId={selectedId} />
          ) : (
            <p className="placeholder">Pick a report to see it and draft a reply.</p>
          )}
        </div>
      </main>
    </div>
  );
}
