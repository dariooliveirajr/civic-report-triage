-- Migration: 1795789124414_reports-import-runs
-- Up Migration
CREATE TABLE reports_import_runs (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    started_at       timestamptz NOT NULL DEFAULT now(),
    finished_at      timestamptz,
    window_start     timestamptz NOT NULL,
    window_end       timestamptz NOT NULL,
    status           text NOT NULL DEFAULT 'running'
                     CHECK (status IN ('running', 'succeeded', 'failed')),
    reports_fetched  integer NOT NULL DEFAULT 0,
    reports_upserted integer NOT NULL DEFAULT 0,
    error            text,
    CHECK (window_end > window_start),
    CHECK ((status = 'running') = (finished_at IS NULL))
);

-- Down Migration
DROP TABLE IF EXISTS reports_import_runs;