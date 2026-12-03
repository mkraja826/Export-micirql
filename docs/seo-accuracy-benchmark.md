# MiCirql SEO Studio — Independent accuracy benchmark

This tool evaluates **detection accuracy** on independently adjudicated URL + issue-code examples. It does **not** calculate a new website-health score, compare arbitrary Semrush percentages, or measure Google rankings. The synthetic CI gate protects software behavior; it is **not** evidence of real-world accuracy.

## Evidence collection

1. Export a normal MiCirql SEO audit JSON for a website. Retain `website`, `reports[]` and `issueCenter[]`. Preserve unscored HTTP error, partial and failed captures.
2. **Capture timing is mandatory:** the MiCirql audit JSON must have a timezone-qualified `generatedAt`, and independent evidence must be observed within 24 hours before or after the audit snapshot. Older reports cannot be used for current truth: the evaluator will abstain with `staleEvidence` or `auditTimeMissing` rather than claim false positives or false negatives. Never change timestamps merely to make a comparison pass.
3. An independent reviewer checks specific URLs for a specific finding. Record the original inspected URL, issue code, expected result and timestamp. Use real browser response/header evidence for HTTP checks; inspected page HTML for HTML checks; independently checked destination responses for link checks. Do not infer URL-level truth from a site-level summary.
4. Store a separate ground-truth JSON alongside the audit. Never edit the MiCirql audit to make it agree with the reviewer.
5. Repeat across sites of different industries and technical stacks, including both positive and negative cases. Record site selection and reviewer notes outside the evaluator.
6. Re-run the benchmark after releases. Review every false positive and false negative before changing detection code. Keep a held-out set that was not used to tune the rules.

## Example independently labeled input

Create `labels.json` from **actual observed evidence** — replace all sample values below; they are illustrative, not adjudicated results:

```json
{
  "schemaVersion": "micirql-seo-ground-truth-v1",
  "website": "https://example.com/",
  "reviewer": "Independent reviewer or team",
  "labels": [
    {
      "url": "https://example.com/",
      "code": "http_noindex",
      "expected": "present",
      "evidence": {
        "type": "independent-http",
        "observedAt": "2026-11-02T12:00:00Z",
        "detail": "Reviewer inspected main-document HTTP response and recorded X-Robots-Tag: noindex"
      }
    },
    {
      "url": "https://example.com/contact",
      "code": "http_noindex",
      "expected": "absent",
      "evidence": {
        "type": "independent-http",
        "observedAt": "2026-11-02T12:00:00Z",
        "detail": "Reviewer inspected main-document response headers; no noindex directive present"
      }
    }
  ]
}
```

The audit must contain an original `generatedAt` ISO 8601 timestamp with explicit timezone (`Z` or `±hh:mm`). Labels with valid evidence more than 24 hours away from that snapshot are excluded; missing audit timestamps also exclude all positive/negative labels. This protects the benchmark from comparing a changed website to an old scan, but does not eliminate changes within the window.

Supported `expected` values are `present`, `absent`, and `unknown`. Evidence types are `independent-http`, `independent-html` and `independent-link`. For known positive and negative labels, a timestamped, nonblank evidence explanation is required. Labels without a complete MiCirql inspection (or a verified HTTP error for an HTTP issue) are reported as **abstentions**, not false negatives or true negatives. An unknown label does not contribute to precision or recall.

## Run locally, offline

```bash
node scripts/evaluate-seo-accuracy.mjs --pair audit-jvdental.json labels-jvdental.json --pair audit-badseo.json labels-badseo.json --output results.json --coverage-output coverage.md
```

**Issue-code coverage report:** Add `--coverage-output coverage.md` to generate an internal Markdown report alongside the machine-readable JSON. The JSON also includes `coverageReport` with per-issue evaluable case counts, positive/negative labels, false positives, false negatives, precision, recall, abstentions, sites and recommended investigation order. It covers only issue codes present in supplied ground-truth labels; an absent code does **not** mean a check passed or that the tool has no issue. The Markdown deliberately excludes individual URL-level examples.

A **preliminary per-code review screen** requires at least 20 evaluable labels, five independently labeled positives, five independently labeled negatives, two websites and no more than 10% abstentions. Passing this limited coverage screen is not statistical accuracy certification and does not override the five-site, 100-label overall benchmark or the independent human sign-off requirement. False positives and false negatives are reviewer-labeled disagreements until supporting evidence is authenticated. The report prioritizes missed findings, then false alarms, then missing evidence; no production scoring changes are made.

`--enforce` exits unsuccessfully if the proposed numeric benchmark target is not met. It is intended for a deliberately curated, independent benchmark suite and should **not** be enabled as a release gate while the dataset is incomplete.

Reported metrics: true positives, false positives, true negatives, false negatives, precision, recall, false-positive rate, specificity, eligible label count, excluded label count, issue-code coverage/diversity checks, and up to 25 disagreement examples. Pages explicitly marked non-public, such as private/login pages, are excluded from evaluable labels.

**Proposed preliminary sample screening:** at least 100 evaluable URL-level labels, at least 30 positives and 30 negatives, at least five sites with ten evaluable labels per site, and no more than 10% abstentions. The sample must also contain **at least five distinct SEO issue codes**, each independently assessed on **at least two websites**, **at least three issue codes with both present and absent labels**, and **no single code may account for over 40% of evaluable labels**. These diversity gates prevent one reliable SEO check from being presented as broad detection accuracy. **Proposed performance screening:** at least 95% precision and at least 95% recall. These are development targets, not evidence of achieved accuracy. Stronger, larger and held-out cross-industry validation is required for a credible external claim.

Even when all numeric thresholds pass, `readyForReleaseClaim` remains `false`: the script cannot authenticate an evidence screenshot, verify reviewer independence, detect selection bias or certify that ground-truth labels are correct. Human review and separate approval are required.

## Semrush JV Dental overview (November 2, 2026)

The uploaded Semrush overview reports Site Health 89%, 41 pages, two errors, 82 warnings, 35 broken external-link instances and two blocked pages. **It does not include the individual affected URLs or corresponding response evidence.** It is a useful discovery checklist, **not** a ground-truth dataset. Do not convert its percentages or counts into review labels or assign verified HTTP status without further inspection.

## Scope limitations

This evaluates labeled finding detection for pages actually inspected. It does not independently certify site-risk severity, importance of a landing page, crawl completeness beyond selected URLs, search indexing, rankings, traffic, or AI-bot accessibility. Site-risk classification is covered by separate synthetic rules until independently adjudicated site-risk scenarios are collected. Do not add real user data, private credentials or proprietary customer HTML to repository fixtures.

## Gather an actual browser audit from public test websites

A separate GitHub Actions workflow, **Capture SEO Real-Site Evidence (Informational)**, uses the shipped SEO Studio page and installed Chrome extension to inspect a small, read-only public test site. It requests at most 10 pages per scan and downloads the **real, non-demo** MiCirql site-audit JSON. It then creates an explicitly **unreviewed** issue-code review queue. The workflow does not independently verify any detected or undetected finding.

To run it on GitHub, open **Actions → Capture SEO Real-Site Evidence (Informational) → Run workflow** on `main`. Download the `seo-live-review-candidates` artifact from the completed run. The ZIP includes `summary.json`, and, **only if capture actually succeeded**, an `*-audit.json` plus `*-unreviewed-queue.json`. A green informational workflow alone is not evidence of successful capture; inspect `summary.status` and require `captured_unreviewed`.

The workflow only targets `httpbin.org` or `httpbingo.org` public link demos and retains artifacts for two days. This is a **first live collection smoke test**, not a five-site representative accuracy benchmark. A separate independent reviewer must assess selected URL/code pairs while the audit and independent evidence are within 24 hours of each other. Older artifacts are not eligible for current-truth evaluation. Do not invent timestamps or use self-reported detection results as ground truth.

## Prepare independent-review cases from an existing MiCirql audit

Run the read-only draft generator:

```bash
node scripts/prepare-seo-review.mjs audit-jvdental.json --output review-draft.json --max 60
```

This prepares a bounded, deterministic queue of detected findings and undetected controls for reviewers. Sampling alternates these two candidate categories and **round-robins across detected SEO issue codes**, so a high-volume issue type does not dominate a limited queue. The draft's `sampling` section reports which codes actually entered the selected sample, including per-code detected-candidate and undetected-control counts. **All labels are set to `unknown` and contain no fabricated verification evidence.** The generated `micirql-seo-review-queue-v1` file is a working draft, **not** directly accepted as `micirql-seo-ground-truth-v1`.

A reviewer must open each URL, independently inspect the relevant HTML/headers/link target, record whether the finding is `present` or `absent`, and record timestamped evidence using the ground-truth format above. Leave inaccessible or uncertain URLs as `unknown` and retain abstentions. Use additional sampling to cover issue codes that never appear in the source audit; the queue generator cannot automatically invent negative controls for checks it did not observe. Reviewer queues are intended to broaden coverage, **not** constitute random sampling or guarantee an unbiased accuracy estimate. Record how sites and URLs were chosen, keep a held-out sample and independently inspect both reported and unreported findings.

### Finalize independently reviewed evidence

1. Keep `review-draft.json` unchanged as the original case manifest.
2. Copy it to `reviewed-copy.json`. In that copy, set `reviewer` to the actual reviewer identity. Independently check each URL and issue code; edit only the `expected` and `evidence` fields within each label.
3. For each `present` or `absent` decision, supply `evidence.type` (`independent-html`, `independent-http`, or `independent-link`), `evidence.observedAt` with a timezone, and a descriptive `evidence.detail`. No measurement may be more than 24 hours from the original audit's `generatedAt`.
4. Leave cases that could not be independently verified at `unknown`, with `evidence: null`.

```bash
node scripts/finalize-seo-review.mjs --original review-draft.json --reviewed reviewed-copy.json --output labels.json
node scripts/evaluate-seo-accuracy.mjs --pair audit-jvdental.json labels.json --output benchmark.json
```

The finalization command rejects changed case URLs or codes, missing reviewer names, unsupported decisions, missing evidence, stale timestamps and accidental overwrite of the source/annotated files. This is **format and evidence-completeness validation**, not proof that evidence is authentic. The output explicitly remains `self_reported_unverified`; no release claim is permitted without independent human sign-off. Avoid committing real customer data or identifying reviewer details to the public repository.

For JV Dental, the provided Semrush overview has no affected URL list, so this process requires an actual MiCirql audit JSON and independent inspection. The Semrush overview is useful for selecting investigation topics but cannot supply verified URL-level labels.

## Historical audit caution

The earlier MiCirql JV Dental JSON audit was captured on 24 October 2026. It **must not** be compared directly with live November 2026 website evidence for a quantitative accuracy claim; a fresh capture and near-simultaneous independent review are required. The Semrush report summary remains discovery context, not URL-level ground truth.

## Build 70 — robots directive regression benchmark

The static SEO inspector now checks all non-inert source robots and Googlebot meta tags (including body placement), recognizes the exact comma-delimited noindex and none directives, and avoids treating max-image-preview:none as a page exclusion. Quick-audit HTTP detection distinguishes simple generic and Googlebot directives from directives explicitly targeting other crawlers. Combined headers with ambiguous scope can produce null (unverified), with a review recommendation rather than a confirmed indexing finding. This is a deliberately narrow parser: it is not a full implementation of Google's interpretation of malformed HTML, whitespace-only directive lists, combined HTTP headers, time-dependent directives or crawler behavior. The existing legacy HTTP-evidence path is not changed by this quick-audit header fix. Scoring weights are unchanged; historical comparisons can still differ because finding detection changed.

The new regression file contains 13 HTML cases and 13 HTTP cases, with expected positive, negative and unverified outcomes. Tests exercise the actual inspector and restricted quick-audit executor using synthetic HTML and response headers. These are authored fixtures, not independent ground truth. No real website accuracy percentage, indexing status or ranking prediction is established. The independent five-site/100-label benchmark, actual browser acceptance and human adjudication remain required.

Reference: https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag
