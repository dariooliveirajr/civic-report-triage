[Project](../../README.md) › [Docs](../README.md) › [Decisions](README.md) › ADR 0007

# ADR 0007: Free model providers: Gemini for drafts, Voyage 4 for embeddings

- Status: Accepted
- Date: 2026-12-11
- Issue: #8 (revisited)

## Context

In #8 the drafts went to the Anthropic API (Claude Opus 5.5) and the embeddings to Voyage AI `voyage-3.5`.
Neither choice was checked against a budget, and both are paid per token: Anthropic has no free API tier,
and Voyage gives its free allowance only to the `voyage-4` models, not to `voyage-3.5`.
The project has a hard rule from now on: it must cost nothing to run.

The drafting code talks to the model through the `LlmClient` and `EmbeddingClient` interfaces (ADR 0003),
so a provider is one module.

## Options

| | Anthropic (paid) | Gemini API, free tier | A local model (Ollama) |
| --- | --- | --- | --- |
| Cost | Per token | None within the free tier's rate limits | None, but needs a machine with a GPU or a lot of memory; the free host has neither |
| Citations | Built in: the API returns each quoted passage with its document | None built in: the model returns quotes as JSON, and the client checks them | None built in |
| Data use | Not used for training | On the free tier Google may use prompts to improve its products | Stays local |
| Quality for short German replies | Very good | Good (Flash class) | Depends on the model; small models are weaker in German |

For embeddings, `voyage-4` keeps the same endpoint, the same 1024 dimensions and multilingual quality,
and the first 200 million tokens are free per account. This project needs a few thousand.

## Decision

- Drafts: Gemini API free tier, model `gemini-3.8-flash` (stable), called over REST with JSON output.
- Embeddings: Voyage AI `voyage-4`.
- The Gemini client keeps a citation only if its quote is found word for word (whitespace aside) in the
  document it names. A draft left without citations is withheld by the existing guard.
- The Anthropic client and its SDK are removed: only what the release needs.

## Consequences

- No model costs. The free tier has rate limits: a busy demo can get HTTP 429, which the client retries once.
- Prompts on the free tier may be used by Google. Acceptable here: the reports are anonymised open data and
  the pages are public. Nothing private is sent.
- Citation checking moved from the provider into our code, which makes it visible and testable.
- Nothing was indexed with `voyage-3.5`, so the model switch needs no re-indexing.

## Revisit when

- The free tier's rate limits block normal use, or its terms change.
- The retrieval evaluation ([EVAL.md](../EVAL.md)) shows `voyage-4` below the thresholds.

---

[← ADR 0006](0006-halve-full-windows.md) · [Decisions index](README.md) · [ADR 0008 →](0008-reports-snapshot.md)
