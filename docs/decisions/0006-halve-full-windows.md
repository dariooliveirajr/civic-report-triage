[Project](../../README.md) › [Docs](../README.md) › [Decisions](README.md) › ADR 0006

# ADR 0006: Halve a full time window instead of paging through Köln

- Status: Accepted
- Date: 2026-12-10
- Issue: #5

## Context

Issue #5 planned to page through results (`page=2`, `page=3`, …) until a short page comes back. A check against the live Köln API on 10 Dec 2026 showed that this loses reports:

| Query | Records |
| --- | --- |
| 2–6 Nov 2026 in one window, pages 1, 2, 3 | 100 + 24 + 0 = 124 |
| The same four days, one day per query | 66 + 74 + 71 + 13 = 224 |

Page 1 of the four-day window also returned different slices of the window on repeated calls. Responses are capped at 100 records. Query times with a time part (`2026-11-02T00:00:00Z`) are accepted, so a window can be shorter than a day.

## Options

1. **Page through**, as planned. Simple, but silently misses about 45% of the reports in the example above.
2. **Halve a full window.** Start with one-day windows. A window that returns as many records as the cap is split in two and each half is asked again, until it fits. Page only when a window is already shorter than one hour.
3. **Fixed short windows**, for example one hour. Always correct, but 24 requests per day even on quiet days.

## Decision

Option 2. A normal Köln day (13 to 74 reports) is one request; a busy day costs two or three. The `Open311Client` removes duplicates by `service_request_id`, because windows touch at their edges.

## Consequences

- The client needs the server's cap (`pageCap`, 100 for Köln) as a setting.
- Paging code stays, for a window that cannot be halved further; for Köln it is not expected to run.
- A burst of requests once returned empty lists for days that have reports. The client pauses between requests, and the import upserts, so a rerun of the window repairs a gap.

## Revisit when

Köln's paging returns stable, complete pages, or a second city with a different cap is added.

---

[← ADR 0005](0005-domain-prefixed-table-names.md) · [Decisions index](README.md) · [ADR 0007 →](0007-free-model-providers.md)
