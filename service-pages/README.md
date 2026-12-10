[Project](../README.md) › Service pages

# Service pages

The reply drafter answers only from the public pages listed in [`sources.yaml`](sources.yaml). Each entry names the page URL, the report categories it applies to and the responsible department. Köln is the only city ([ADR 0002](../docs/decisions/0002-koeln-only-data-model.md)).

The indexing script (`npm run index-service-pages`) fetches each listed page, extracts the main text, splits it into chunks and stores the chunks with their embeddings, the source URL and the fetch time in Postgres. Fetched pages are cached under `data/pages/` and are not committed. A page that cannot be fetched keeps its last stored version.

Every reply draft lists the chunks it used, with a link to the original page, so a draft can be checked against its source.

## Fields

| Field | Required | Meaning |
| --- | --- | --- |
| `url` | yes | `https` page to index; each page once |
| `categories` | yes | Köln service names (`service_name`) the page answers; retrieval filters chunks by them |
| `department` | yes | Responsible body named on the page |
| `licence` | no | Defaults to "© Stadt Köln; quoted with a link to the page" |

The file is validated with zod before anything is fetched. Only the main text inside `<main>` is indexed; navigation, scripts and the footer are dropped. A page that answers with anything other than 2xx (for example 410 Gone) is reported as failed and keeps the chunks stored from its last good fetch. Chunks of a page removed from the list are deleted.

## Coverage

Reports from 26 Oct to 25 Nov 2026 (2,133), by category, and the pages listed for them. Every category with 1% or more of the reports has at least one page; the Sag's uns category page covers all of them.

| Category | Reports | Share | Pages besides the Sag's uns category page |
| --- | ---: | ---: | --- |
| Wilder Müll | 598 | 28.0% | Sauberes Köln; press release "Wilder Müll" |
| Defekte Oberfläche | 233 | 10.9% | Schlagloch-Hotline; Sag's uns road damage release |
| Schrott-Kfz | 182 | 8.5% | Schrottfahrzeuge müssen weg |
| Schrottfahrräder | 180 | 8.4% | Schrottfahrräder |
| Leuchtmittel defekt | 170 | 8.0% | Defekte Straßenlaterne melden; lighting FAQ |
| Straßenbaustellen | 137 | 6.4% | Schlagloch-Hotline |
| Kölner Grün | 94 | 4.4% | Amt für Landschaftspflege und Grünflächen |
| Gully verstopft | 77 | 3.6% | none (StEB has no public page that was found) |
| Defekte Verkehrszeichen | 61 | 2.9% | none |
| Kfz-Ampel defekt | 52 | 2.4% | Ampel-Hotline; traffic light FAQ |
| Fußgängerampel defekt | 51 | 2.4% | Ampel-Hotline; traffic light FAQ |
| Lichtmast defekt | 43 | 2.0% | Defekte Straßenlaterne melden; lighting FAQ |
| Altkleidercontainer-Standort vermüllt | 39 | 1.8% | Sauberes Köln |
| Graffiti | 33 | 1.5% | Sauberes Köln |
| Straßenmarkierung | 28 | 1.3% | none |
| Spiel- und Bolzplätze | 26 | 1.2% | Amt für Landschaftspflege und Grünflächen |
| Umlaufsperren / Drängelgitter | 25 | 1.2% | none |

The 13 smaller categories (0.9% and below, 105 reports together) are covered by the Sag's uns category page.

Checked on 10 Dec 2026: the former entry `service/onlinedienste/anregungen-beschwerden/` and its successor answer **410 Gone**, so they were removed.

The entries in `sources.yaml` are a starting set. Entries are added when a report category has no matching page.

---

[← Project README](../README.md) · [Docs index](../docs/README.md)
