[Project](../README.md) › [Docs](README.md) › Demo

# Demo script (3 minutes)

A walk through v0.1 for a reviewer or an interview. Times are cumulative.

**Before you start**

- The app is running (live URL, or locally with `docker compose up -d` after the steps in the
  [README](../README.md#run-it-locally)), with reports imported and the service pages indexed.
- Drafting needs both model keys (`LLM_API_KEY` for Gemini, `EMBEDDING_API_KEY` for Voyage; both free). Without them the draft button says
  drafting is not configured: show the rest and use the draft from the [tests](../apps/web/test/App.test.tsx)
  or a recorded one to explain step 3.
- Pick two reports in advance: one **Wilder Müll** report with a clear description, and one **Gully verstopft**
  report (no page of its own, only the general category page; see [service pages](../service-pages/README.md#coverage)).
- Open in tabs: the app, [`sources.yaml`](../service-pages/sources.yaml) and [`guard.ts`](../apps/api/src/drafting/guard.ts).

## 0:00 – The problem (30 s)

> Köln publishes every citizen report it receives as open data. This app imports them and drafts a reply from
> the city's own service pages, with the passages the draft is based on shown next to it. A clerk checks every
> draft; nothing is sent anywhere.

Point at the header: number of reports, source, licence, **data as of**. The app never calls the city API while
someone uses it; an import script fills Postgres ([ADR 0001](decisions/README.md)).

## 0:30 – The list (30 s)

- Filter by **Wilder Müll**: about a quarter of all reports.
- Open the prepared report. The citizen's text is shown as written, as plain text: report text is untrusted
  input and never treated as instructions.

## 1:00 – A draft with sources (60 s)

- Click **Draft reply**. While it runs: the report text is embedded, the closest chunks of the listed
  service pages are retrieved (pages of the report's category first), and the model writes a short reply
  from those chunks only.
- Read the draft, then the **Sources** column: each cited passage word for word, with its link and fetch time.
  Click a link to show the passage is on the city's page.
- Point at "Suggestion for a human; never sent anywhere": there is no send button by design.

## 2:00 – Where it says no (40 s)

- Open the **Gully verstopft** report. The draft can only say what the general category page says, and
  if no listed page matches well enough, the app answers "No listed service page matches"
  **without calling the model**: no source, no draft.
- Show `guard.ts`: a draft with no citation is withheld; a URL, phone number or e-mail address that is not in the
  sources is flagged for the clerk.

## 2:40 – How it is checked (20 s)

- [Evaluation](EVAL.md): 21 real reports labelled with the page that answers them, scored by hit@3 and MRR;
  once their embeddings are recorded, CI fails if either drops below its threshold.
  Five prompt-injection reports with canaries.
- CI builds and smoke-tests the same containers that are deployed ([`infra/README.md`](../infra/README.md)).

## Questions that usually come up

| Question | Short answer |
| --- | --- |
| Why not let the model answer freely? | The reply must match what the city says; citing passages makes that checkable. |
| What if a page changes? | Re-indexing replaces its chunks; each chunk keeps its fetch time, shown next to the draft. |
| Why rules before the LLM? | v0.2: urgency signals must be deterministic and testable. v0.1 passes reports through. |
| What does a draft cost? | Nothing: one Voyage embedding (free allowance) and one Gemini call (free tier) with up to five short chunks ([ADR 0007](decisions/0007-free-model-providers.md)). |

---

[← Evaluation](EVAL.md) · [Docs index](README.md)
