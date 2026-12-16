[Project](../../README.md) › [Docs](../README.md) › [Decisions](README.md) › ADR 0008

# ADR 0008: Reports reach the server as a snapshot

- Status: Accepted
- Date: 2026-12-16
- Issue: #19 (first deploy)

## Context

The first production import failed on every day window with `fetch failed`. From the EC2 server
(AWS, eu-north-1), `curl` to `sags-uns.stadt-koeln.de` times out; from a German home connection
it answers in under a second. `www.stadt-koeln.de` answers both, so the server's network is fine:
the report site drops connections from this address. A firewall rule against cloud or foreign
addresses is the likely reason; we cannot see it.

Options:

1. **Another AWS region.** Frankfurt is blocked by the Free plan's service control policy, and a
   Frankfurt address is still a cloud address.
2. **Route the server's requests through a German connection** (proxy, VPN). This works around a
   block the city set up on purpose; not acceptable.
3. **Import where the city answers, ship the result.** The import keeps running on a machine Köln
   answers; the server loads a file.

## Decision

Option 3.

- `npm run import-reports` runs on a developer machine, as before.
- `npm run publish-snapshot` exports every stored report plus the time of the last successful
  import to one gzipped JSON file and uploads it as the asset of the `reports-snapshot` GitHub
  release (a pre-release, replaced on each publish).
- The server job `load-reports-snapshot` downloads that file, validates it (format, version, field
  types, Köln as the only source) and upserts the reports. It records one succeeded import run with
  the snapshot's own import time, so "data as of" in the UI stays the time the data left Köln.

Only reports go into the snapshot. They are open data under Datenlizenz Deutschland – Zero 2.0,
so publishing them is allowed. Service page text is © Stadt Köln and is not republished;
`www.stadt-koeln.de` answers the server, so indexing stays a server job.

## Consequences

- The deployed data is only as fresh as the last publish. Fine for v0.1, which imports by hand
  anyway. The scheduled worker (v0.2) has to run where Köln answers, or the city has to allow the
  server.
- The API still reads only from Postgres, and the city is never called during a user request.
- The snapshot comes over the network, so it is treated as untrusted input and checked with zod
  before anything is written.
- The `import-last-30-days` server job stays: it works if the city ever answers cloud addresses.

---

[← ADR 0007](0007-free-model-providers.md) · [Decisions index](README.md)
