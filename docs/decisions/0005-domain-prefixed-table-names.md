[Project](../../README.md) › [Docs](../README.md) › [Decisions](README.md) › ADR 0005

# ADR 0005: Table names start with their domain: `reports_import_runs`

- Status: Accepted
- Date: 2026-11-27
- Issue: #3

## Context

The table that records each run of the report import was planned as `import_runs`. The app gets outside data in through more than one pipeline ("ingestion" in the [glossary](../README.md#glossary)): the report import from Köln, and the service page indexing. Only the report import is an ETL with runs today, but the name `import_runs` does not say what is imported.

## Options

1. **`import_runs`**: short, and unambiguous while there is only one import.
2. **`reports_import_runs`**: the domain first, then what the table holds.

## Decision

Option 2. The table belongs to the reports domain ([ADR 0003](0003-code-structure.md)), and the name says so. Reading `reports_import_runs` next to `reports` and `service_page_chunks`, it is clear which domain owns each table without opening the docs.

## Consequences

- Tables that belong to a domain start with that domain's name. Existing names already fit: `reports`, `service_page_chunks`.
- If service page indexing later records its runs, that table is `service_pages_index_runs`, not a second meaning of `import_runs`.
- The TypeScript row type and repository live in the `reports/` folder and use the same name.

## Revisit when

A table is shared by two domains. It then gets a name of its own instead of either prefix.

---

[← ADR 0004](0004-sql-migrations-no-orm.md) · [Decisions index](README.md) · [ADR 0006 →](0006-halve-full-windows.md)
