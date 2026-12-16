# Changelog

All notable changes to this project. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versions follow [Semantic Versioning](https://semver.org/).

## [0.1.0] – MVP

The first release: real Köln reports, a reply draft from the city's service pages, and the sources next to it.

### Added

- **Report import** from the Köln Open311 API (`npm run import-reports`). Works in one-day windows, halving any
  window that returns a full page, because Köln's paging loses records
  ([ADR 0006](docs/decisions/0006-halve-full-windows.md)). Timeouts, retries with backoff, upserts, one import run
  logged per import. Source, licence and fetch time are stored with every report (#5, #6, #7).
- **Service page indexing** of the pages listed in [`service-pages/sources.yaml`](service-pages/sources.yaml)
  (`npm run index-service-pages`): text extraction, chunks of about 2,400 characters, Voyage AI `voyage-4` embeddings
  (1024 dimensions) in pgvector with an HNSW index. 12 pages; the Sag's uns category page covers every report category (#9, #10).
- **Retrieval** of the closest chunks for a report, pages of the report's category first (#11).
- **Reply drafts** (`POST /reports/:id/draft`) written by Gemini (free tier) from the retrieved chunks only; each cited quote is checked word for word against its chunk ([ADR 0007](docs/decisions/0007-free-model-providers.md)).
  When the model is overloaded, rate-limited or too slow, the next model in `LLM_FALLBACK_MODELS` answers (default `gemini-3.5-flash`).
  A draft is a suggestion for a clerk and is never sent (#8, #13).
- **Prompt-injection guard**: the report is delimited and treated as data; the output check withholds drafts
  without citations and flags URLs, e-mail addresses and phone numbers that are not in the sources (#14).
- **Read API**: `GET /reports` (filters, paging), `GET /reports/:id`, `GET /meta` with the "data as of" time (#12).
- **Web app**: one page with the report list, the report, and the draft next to its cited passages (#16).
- **Evaluation**: 21 labelled real reports for retrieval (hit@3, MRR) with a CI gate, and a prompt-injection
  check with canaries ([docs/EVAL.md](docs/EVAL.md)) (#14, #15).
- **CI**: lint, format, typecheck, unit and integration tests, migrations up–down–up, then production images
  built, smoke-tested and pushed to GHCR (#4, #17).
- **Deployment**: multi-stage non-root images, a production Compose stack with a migration step, an EC2 runbook,
  a deploy workflow over GitHub OIDC and SSM, and manual data jobs for import and indexing (#17, #18, #19).
- **Reports snapshot**: Köln's report site does not answer cloud servers, so the import runs locally,
  `npm run publish-snapshot` uploads the reports to a GitHub release, and the server job `load-reports-snapshot`
  validates and loads them ([ADR 0008](docs/decisions/0008-reports-snapshot.md)).
- Docs: requirements, use cases, data flow, architecture, eight ADRs, a reviewer tour and a demo script (#20).

### Costs

- None: Gemini free tier, Voyage free allowance, and the AWS free plan for hosting.

### Not in this release

- Triage rules: the rules engine passes reports through unchanged; real rules come in v0.2.
- The retrieval baseline is recorded once embedding keys are available; until then the CI gate is skipped.

[0.1.0]: https://github.com/dariooliveirajr/civic-report-triage/releases/tag/v0.1.0
