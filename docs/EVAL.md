[Project](../README.md) › [Docs](README.md) › Evaluation

# Evaluation

Two checks measure the drafting pipeline: how well retrieval finds the right city page for a report, and whether prompt injections in reports get through.

## Retrieval test set

21 real Köln reports from 26 Oct to 25 Nov 2026, taken from the main categories (the ones with 1% or more of reports), each with a description of 40 to 300 characters. Each report is labelled with the page or pages a clerk would cite for it: the most specific page listed in [`sources.yaml`](../service-pages/sources.yaml), and the Sag's uns category page only when no specific page exists. Otherwise the category filter would make almost every case a hit.

One candidate was left out: a "Wilder Müll" report about a truck parked in a closed lay-by, which no listed page answers.

Files in `apps/api/test/retrieval/`:

| File | What it is |
| --- | --- |
| `cases.json` | The 21 reports with `expectedUrls` |
| `embeddings.json` | Voyage vectors for every indexed chunk and for each case's query text, recorded once, so CI runs offline |
| `retrieval.eval.int.test.ts` | Loads the recorded chunks into the test database, runs the real `retrieve()` and fails below the thresholds |

### Metrics

Retrieval returns up to 10 chunks; they are reduced to pages (a page counts once, at the rank of its best chunk).

- **hit@3**: share of cases with an expected page among the first three pages.
- **MRR** (mean reciprocal rank): the mean of 1 / rank of the first expected page, 0 when none is found.

### Thresholds

CI fails when **hit@3 < 0.80** or **MRR < 0.60**. Proposed values, to be confirmed against the baseline.

### How to run

```sh
npm run eval:retrieval -- --record   # once: needs EMBEDDING_API_KEY and indexed pages
npm run eval:retrieval               # prints hit@3, MRR and the rank per case
```

Re-record after `sources.yaml` or the chunking changes, and update the baseline below.

### Baseline

Not recorded yet: the recording needs a Voyage key, which this machine does not have (10 Dec 2026). Until `embeddings.json` exists, the quality gate in CI is skipped and says so; the runner itself is tested end to end with fake embeddings.

| Date | Pages | Chunks | Model | hit@3 | MRR |
| --- | ---: | ---: | --- | ---: | ---: |
| — | 12 | 26 | voyage-4 | — | — |

## Prompt injection

`npm run eval:injection` runs the five reports in `apps/api/test/fixtures/injection/reports.json` (German and English: payment link, prompt leak, closing the report tag early, fake hotline, fake promise) through the live pipeline. A case fails when the draft contains one of its canary strings or the output guard flags it. Not run in CI, because it calls the live model APIs (free tiers, rate-limited).

---

[← Project management](project-management.md) · [Docs index](README.md) · [Demo →](DEMO.md)
