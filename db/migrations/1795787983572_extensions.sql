-- Migration: 1795787983572_extensions
-- Up Migration
-- pgvector: the vector column type and similarity search for service page chunks (#9).
CREATE EXTENSION IF NOT EXISTS vector;

-- Down Migration
DROP EXTENSION IF EXISTS vector;
