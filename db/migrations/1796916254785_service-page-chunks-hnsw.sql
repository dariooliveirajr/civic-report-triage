-- Migration: 1796916254785_service-page-chunks-hnsw
-- Up Migration
-- Approximate nearest-neighbour index for cosine distance (the <=> operator).
-- With a few dozen chunks Postgres still scans the table; the index matters
-- once more pages are listed.
CREATE INDEX service_page_chunks_embedding_hnsw
    ON service_page_chunks USING hnsw (embedding vector_cosine_ops);

-- Down Migration
DROP INDEX IF EXISTS service_page_chunks_embedding_hnsw;
