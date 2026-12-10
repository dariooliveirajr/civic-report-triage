-- Migration: 1796915889015_service-page-chunks
-- Up Migration
-- One row per chunk of a service page listed in service-pages/sources.yaml.
CREATE TABLE service_page_chunks (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    url         text NOT NULL,
    chunk_index integer NOT NULL CHECK (chunk_index >= 0),
    title       text NOT NULL,             -- page title, shown next to the draft
    categories  text[] NOT NULL,           -- Köln service names this page applies to
    text        text NOT NULL,             -- fetched page text, untrusted input
    embedding   vector(1024) NOT NULL,     -- voyage-3.5 (#8)
    source      text NOT NULL,
    licence     text NOT NULL,
    fetched_at  timestamptz NOT NULL,
    UNIQUE (url, chunk_index)
);

-- Down Migration
DROP TABLE IF EXISTS service_page_chunks;
