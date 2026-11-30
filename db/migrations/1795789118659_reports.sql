-- Migration: 1795789118659_reports
-- Up Migration
CREATE TABLE reports (
    id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    service_request_id text NOT NULL UNIQUE,  -- Köln's id, the upsert key
    service_code       text NOT NULL,
    service_name       text NOT NULL,
    description        text,                  -- citizen's text, untrusted input
    address            text,
    district           text,                  -- parsed from Köln's address_string
    lat                double precision,
    lon                double precision,
    status             text NOT NULL CHECK (status IN ('open', 'closed')),
    requested_at       timestamptz NOT NULL,
    updated_at         timestamptz,           -- optional in the Open311 spec
    media_url          text,
    raw                jsonb NOT NULL,        -- the whole original record
    source             text NOT NULL,
    licence            text NOT NULL,
    fetched_at         timestamptz NOT NULL
);

-- Down Migration
DROP TABLE IF EXISTS reports;