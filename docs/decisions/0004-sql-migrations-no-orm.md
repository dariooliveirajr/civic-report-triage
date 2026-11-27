[Project](../../README.md) › [Docs](../README.md) › [Decisions](README.md) › ADR 0004

# ADR 0004: Plain SQL migrations, no ORM in v0.1

- Status: Accepted
- Date: 2026-11-27
- Issue: #3

## Context

In Symfony, Doctrine generates migrations from entity classes. Before writing the first tables, the question was whether this project should do the same, for example from the zod schemas that are used across the app.

The zod schemas cannot be that source. They describe a different thing: the Köln adapter's schema validates the Köln record (`long`, `address_string`, `requested_datetime`), while the table stores the app's report (`lon`, `district` parsed from the address, `requested_at`, `raw`, provenance). In Symfony terms, zod is the DTO with Validator constraints, not the Doctrine entity. No mature tool generates tables from zod.

## Options

1. **Drizzle ORM**: tables defined in TypeScript, `drizzle-kit generate` writes the SQL migrations, queries are typed, and `drizzle-zod` can derive zod schemas from the tables. The closest match to Doctrine.
2. **Plain SQL migrations** with `node-pg-migrate`, the `pg` driver and plain repository functions ([ADR 0003](0003-code-structure.md)).

## Decision

Option 2.

- v0.1 has three tables (`reports`, `reports_import_runs`, and `service_page_chunks` in #9). A generator saves little at that size.
- Switching would replace a tool that was already set up and change the remaining slices of #3, with a new ORM to learn under the 2 Dec deadline.
- The SQL is exactly what Postgres runs, including `CHECK` constraints, identity columns and later pgvector indexes.
- `drizzle-kit` does not write down migrations either.

## Consequences

- The schema is defined twice: in the SQL migration and in one TypeScript row type per table, next to its repository. Drift between them is caught by integration tests against the Compose database (insert through the repository, read back).
- Down migrations are written by hand. Each new migration is checked once with up, down, up.
- Migrations that have run are never edited; changes go into a new migration.

## Revisit when

More than about five tables, or the v0.2 rules bring relations and many queries. Drizzle is the first candidate then.

---

[← ADR 0003](0003-code-structure.md) · [Decisions index](README.md) · [ADR 0005 →](0005-domain-prefixed-table-names.md)
