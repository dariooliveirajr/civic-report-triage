[Project](../../README.md) › [Docs](../README.md) › Decisions

# Architecture Decision Records

An ADR records one decision: the situation, the options, what was chosen and why, what it costs, and when to look at it again. ADRs are not rewritten when a decision changes; a new ADR replaces the old one and the old one is marked "Superseded".

| ADR | Decision | Status | Date |
| --- | --- | --- | --- |
| [0001](0001-backend-boundary.md) | One backend codebase with three entry points | Accepted | 2026-11-26 |
| [0002](0002-koeln-only-data-model.md) | Köln only: no `city` column in the data model | Accepted | 2026-11-26 |
| [0003](0003-code-structure.md) | Strategic DDD with domain folders, interfaces only at external boundaries | Accepted | 2026-11-27 |
| [0004](0004-sql-migrations-no-orm.md) | Plain SQL migrations, no ORM in v0.1 | Accepted | 2026-11-27 |
| [0005](0005-domain-prefixed-table-names.md) | Table names start with their domain: `reports_import_runs` | Accepted | 2026-11-27 |
| [0006](0006-halve-full-windows.md) | Halve a full time window instead of paging through Köln | Accepted | 2026-12-10 |
| [0007](0007-free-model-providers.md) | Free model providers: Gemini for drafts, Voyage 4 for embeddings | Accepted | 2026-12-11 |
| [0008](0008-reports-snapshot.md) | Reports reach the server as a snapshot | Accepted | 2026-12-16 |

Each ADR uses the same sections: Context, Options, Decision, Consequences, Revisit when.

---

[← 04 Architecture](../04-architecture.md) · [Docs index](../README.md) · [Working with Claude →](../working-with-claude.md)
