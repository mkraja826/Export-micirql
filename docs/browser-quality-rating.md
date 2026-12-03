# MiCirql quality rating v1 (provisional)

The browser current-tab workflow measures one already-loaded document at one viewport. The report is not a site-wide audit.

## Weight budget

| Dimension | Weight | Available scored weight |
| --- | ---: | ---: |
| SEO | 15 | 3 |
| UI | 10 | 0 |
| UX | 15 | 0 |
| Performance | 15 | 0 |
| Accessibility | 10 | 4 |
| Responsive | 10 | 1 |
| Technical | 10 | 0 |
| Security | 5 | 0 |
| Content | 5 | 0 |
| Conversion | 5 | 0 |

Weights total 100. They are provisional product choices, not statistical calibration. Measured coverage is measured weight divided by the fixed 100-point budget. Measured-criteria score is weighted achievement divided by measured weight. Missing, capped and not-applicable criteria receive no earned weight and are separately accounted for. A measured score of 100 with 8% coverage must never be presented as a website score of 100.

Current scored criteria: nonempty title (3), proportion of images with an alt attribute (3; no images is not applicable; capped image inventory is unverified), declared document language (1), viewport metadata presence (1). These are presence checks, not judgments of relevance, accessibility conformance or mobile usability.

Advisories, ambiguous structural observations and timing snapshots remain findings, not scores. The existing findings list remains independent of the measured score. No overall score, category score or grade is issued from the current-tab workflow.

## Before releasing comprehensive ratings

- Define evidence contracts and independently review a complete criterion inventory for each dimension.
- Collect multiple relevant pages and viewport observations, reproducible performance data, accessibility evidence, technical and security signals, and separately authorized visual/content evidence.
- Validate the rubric on representative reference sites with human review and repeatability tests.
- Define coverage gates, severity handling, calibration and version migration before enabling a site-wide numeric rating.
- Treat conversion design heuristics separately from measured conversion outcomes. No ranking or conversion guarantee.

## V2 technical evidence extension

Reports containing the technical evidence block use methodology micirql-quality-v2. Two points of the existing 10-point technical budget become measurable through the unique-DOM-ID criterion. The criterion is binary: all nonempty IDs observed in a complete main-document scan are unique, or duplicate IDs are present. An incomplete scan remains unverified. Maximum weighted coverage rises from 8% to 10% for the advanced collector. Older reports retain V1 behavior. Fragment resolution, image loading candidates and positive tabindex remain advisory observations, not scored quality criteria. The inspection does not fetch link destinations or certify accessibility, security or website quality.
