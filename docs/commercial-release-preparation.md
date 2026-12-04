# Commercial release preparation — 2026-12-04

Status: controlled beta preparation. This is an operator handoff and draft commercial material, not publication, deployment permission, legal approval or a production readiness certificate. Continue the paired-browser, free-only release scope in [private-beta-release.md](private-beta-release.md). Optional product features remain frozen.

## 1. Repository and evidence baseline

Repository: mkraja826/Export-micirql, branch commercial-browser-first, draft PR #1. Initial verified baseline: 5e48af4f62bfd122fd42f9143855922f8e807bad. GitHub returned five completed successful checks on that exact SHA, and the existing candidate preflight passed locally. Subsequent commits require their own exact-SHA checks; these results cannot be inherited.

Existing implementations already cover local inspection, consent, connection isolation, account OAuth, MCP PKCE, metering, internal sandbox billing primitives, packaging, staging source isolation and fixture concurrency. Do not rebuild them. The legacy rendering path still exists, but the commercial staging Worker has no browser rendering binding. No MiCirql-funded LLM inference is introduced.

Local verification after the parser/packaging corrections: 822/822 regression tests passed, 18/18 legacy MCP tests passed, commercial Chromium pairing/collection/sharing/rejection/credential acceptance passed against fixture transport, both ZIPs passed independent Python zipfile verification, the dependency audit returned zero findings, and the staging source preflight/dry-run passed. The last full local regression took 18.62 seconds after replacing a real two-minute test-only Blob cleanup wait with a controlled timer. The test explicitly verifies the 120-second schedule, revocation callback and stored screenshot CRCs; production cleanup timing is unchanged. CI is verified separately on the exact published candidate and must not be inferred from these local results.

Another remote branch, staging-deployment-control, contains a separate pinned disabled-deployment workflow (9e2c26d). Run 47202517495 failed in its candidate verification step and its deploy job was skipped. That is a failed historical attempt, not evidence of a deployed environment. Do not retry, cherry-pick or update that workflow without separate deployment authorization. Review the Cloudflare Git integration's branch/build/deploy settings independently before any release; repository source alone cannot prove external automation settings.

## 2. Staging preparation and external configuration

Use the existing scripts in this order on an exact clean candidate; these preparation commands do not deploy:

```sh
node scripts/private-beta-readiness.mjs --candidate FULL_SHA
node scripts/staging-commissioning.mjs --plan FULL_SHA
npx --no-install wrangler deploy --config wrangler.staging.jsonc --dry-run --outdir dist-staging-worker
node scripts/package-staging-extension.mjs
node scripts/staging-release-manifest.mjs
```

The manifest uses exclusive creation. Preserve each reviewed artifact outside the checkout; use a fresh build directory/checkout for a subsequent candidate instead of overwriting reviewed evidence. Local Windows source bytes may differ from Linux checkout bytes due to Git line-ending conversion; record the checkout, platform and artifact hashes together. Do not substitute a local ZIP for a different CI artifact hash.

| Requirement | Protected configuration or evidence | Current gate |
| --- | --- | --- |
| Deployment authority | Exact SHA, target account, beta.micirql.com ownership, route conflict review, rollback version and cost allowance | Explicit approval required |
| Cloudflare access | Narrow separate read token; staging deployment token and account selected through protected interfaces | Not verified in this session |
| Storage | Staging Worker binding and actual SQLite namespace ID distinct from production | Source verified; deployed state unverified |
| Google login | Separate GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET, callback https://beta.micirql.com/api/browser/login/callback | Operator provisioning required |
| GitHub login | Separate GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET, callback https://beta.micirql.com/api/browser/login/github/callback | Operator provisioning required |
| Sessions | Independent BROWSER_SESSION_SECRET with 64 lowercase hex characters and adequate random generation | Never store in repository or evidence |
| Cohort | BROWSER_PRIVATE_BETA_OWNERS containing 1–5 independently verified provider-derived IDs | Source cohort remains empty |
| MCP registration | Reviewed BROWSER_MCP_CLIENTS or restricted DCR policy and exact BROWSER_MCP_REGISTRATION_REDIRECTS | Verify current client registration first |
| Activation | Separate approval for required beta/security flags after disabled smoke acceptance | All commercial source flags remain off |
| Billing | Test merchant, protected test keys/webhook secret, trusted plan catalog and operator identity | Separate sandbox approval/setup; no live keys |
| Operations | Edge abuse rules, alert recipient, retention/alarm evidence, recovery owner and support contact | Operator decisions required |

Run staging-auth-preflight only with the intended protected activation environment; passing it proves local parameter checks, not secret independence, provider acceptance or cohort identity. Run the inventory/probe commands only at the appropriate approved commissioning stage. Never place provider IDs, cohort identifiers, tokens, payment details or customer documents into release evidence.

## 3. Isolation verification

| Boundary | Code/source evidence | Additional deployed proof |
| --- | --- | --- |
| Worker | Separate entry point and export-micirql-staging identity | Active version, actual bindings, account and routes |
| Storage | Local class binding with no external production script reference | Namespace IDs and binding selection, not just class names |
| OAuth | beta.micirql.com issuer/resource; production audience rejected by regression tests | Real provider apps and exact callback registration |
| Sessions | Separate HMAC domain and staging credential storage key | Independent secrets and revocation acceptance |
| Extension | Staging ZIP removes content scripts and changes account origin, credential key and job-client allowlist | Separate profile; verify pairing reaches only staging |
| Billing/quick audit | No public payment route, live entitlement adapter or arbitrary quick-fetch route activated | Verify deployed flags and absence of payment secrets |

The staging extension retains legacy local inspection/capture code and broad HTTP(S) permissions. Its account transport isolation does not make it a least-permission commercial-only package. Legacy browser navigation may use the user's existing site sessions. Keep a dedicated test profile and use only controlled public targets.

## 4. ChatGPT and Claude acceptance

Use [ai-client-acceptance.md](ai-client-acceptance.md) separately for each client after approved staging activation. Initial endpoint: https://beta.micirql.com/mcp/browser. Record client version/model, registration mode, server SHA/version, timestamp, environment, case, expected behavior, observed behavior and sanitized evidence location. Every case starts NOT RUN; no fixture result is a real client pass.

Required cases: discovery; provider sign-in; exact issuer/audience/PKCE; consent; tool listing; scope rejection; pairing; explicit collection; separate sharing to the displayed recipient; partial report retrieval; second-connection denial; quota exhaustion; refresh rotation; revocation before collection and before sharing; replay and expired credentials; user denial/cancellation; mobile account UI. Previously disclosed evidence may remain with the AI provider after revocation.

Run the routing corpus and held-out positive/negative prompts specified in [ai-discovery-roadmap.md](ai-discovery-roadmap.md). Do not advertise automatic selection, extension-free audits, screenshots over the commercial MCP surface, site-wide scores or unsupported protocol versions. These need independent acceptance. Current public registration requirements must be reconciled with the static/DCR implementation; CIMD and private_key_jwt are not implemented.

## 5. Performance, scalability and cost validation

Run `node scripts/browser-performance-benchmark.mjs` to measure the actual quick-SEO projection/parser on ordinary, dense 512 KiB and malformed 512 KiB synthetic documents. Each isolated child process has one warmup, five measured samples and a 30-second process deadline. It reports median/max duration and peak process RSS. A timeout fails the diagnostic. The deadline does not preempt production synchronous parsing, and these samples do not prove adversarial-input safety or Worker CPU suitability. The quick-audit feature remains unavailable for arbitrary live targets.

Actual local diagnostic: Node v24.16.0, AMD Ryzen 7 5700U. The first malformed case exceeded the 30-second process deadline. Repeated unmatched starts caused whole-document regex rescans. The correction uses forward scans for paired/inert regions, comments, headings, anchors and JSON-LD, synchronizes the standalone browser inspector byte-for-byte, and bounds tag patterns against nested opening delimiters. No tests were removed. Six malformed-input subprocess regressions use the 512 KiB quick-audit limit and a ten-second failure deadline.

After correction, all seven diagnostic cases completed. Median durations: ordinary 0.38 ms, dense 1,343.17 ms, unmatched anchor 37.31 ms, unmatched heading 94.81 ms, unmatched tag 44.20 ms, unmatched comment 14.94 ms, mixed malformed 22.32 ms. Dense maximum was 1,628.85 ms; peak process RSS across cases reached 166,961,152 bytes (includes warmup/runtime). These measurements expose substantial CPU/memory needs for dense inputs; they do not establish affordable edge execution. Keep quick audits disabled pending Worker-specific CPU/memory budgets, broader hostile-input review and approved egress. Browser-first local inspection remains the beta path.

Existing guard tests validate 1,000 concurrent fixture admissions and explicit backpressure, not 1,000 live users. The configured 600 MCP admissions/minute permits 864,000 admissions/day if sustained. That already exceeds the documented 100,000/day free Durable Object request allowance before considering storage fan-out, denied traffic, other routes and alarms. A minute limiter is not a daily cost limit. Production activation needs measured traffic budgets and reviewed platform spending controls.

Cloudflare's current SQLite-backed DO pricing separates requests, duration, rows read/written and storage. Free allowances include 100,000 requests/day, 13,000 GB-s/day, 5 million rows read/day, 100,000 rows written/day and 5 GB stored. Free-limit exhaustion causes operations to fail. KV-style APIs on SQLite still incur row operations; alarm writes and deletes count. Review the account's actual plan, existing usage and [official pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) before approval; these allowances are shared infrastructure constraints, not reserved MiCirql capacity.

Authorized live validation: start with 1–5 cohort owners, then controlled 1/5/10 request concurrency below configured limits. Measure successful end-to-end workflows, p50/p95/p99 latency, 429/5xx rates, DO request fan-out, CPU/duration, row operations, stored bytes, alarm execution and cleanup. Include denied requests and idle polling. Stop on unexpected production writes, consent/isolation failure, sustained 5xx or the approved spend/traffic limit. No public stress traffic is authorized.

Calculate incremental daily and monthly expense from actual account metering, included allowance remaining after other workloads, billing rounding and current official rates. Divide total incremental infrastructure expense by successful accepted reports, including failed/retried attempts in the numerator. Report fixed plan cost separately. Browser rendering and MiCirql inference expense for the intended commercial path should be zero; verify actual bindings and outbound activity. Legacy rendering consumption must be measured separately. No measured Cloudflare cost, throughput SLA or profitable price is established by local benchmarks.

## 6. Razorpay sandbox acceptance

The existing create/recover/reconcile/adverse/cancel adapters are internal components tested with provider fixtures. They are not a complete checkout UI, webhook worker, cross-store entitlement coordinator or live billing system. Preserve this boundary rather than exposing an unfinished payment route.

Prepare an isolated test merchant/catalog and authenticated operator context. Confirm Test Mode in the provider dashboard and use only test keys. The [official sandbox guide](https://razorpay.com/docs/payments/subscriptions/test/) documents authentication, charges, retries and cancellation simulations; use the actual available merchant methods rather than assuming every production payment method can be simulated.

Record NOT RUN until actual acceptance: plan mismatch rejection; account-owned intent; one subscription on duplicate creation; lost-response recovery without a second POST; authenticated checkout; captured payment bound to the exact current invoice/period; webhook raw signature rejection; duplicates and out-of-order delivery; missed-event reconciliation; refund/dispute manual review; cancellation and paid-through expiry; replacement with old events unable to restore access; quota preservation; crash recovery between stores; cross-account binding denial. Record sanitized outcome and identifiers only in protected operator records. Payment capture alone does not establish paid subscription entitlement.

Unimplemented orchestration remains a paid-launch blocker. Initial free-only beta does not require enabling checkout. Do not create provider subscriptions, simulate charges, register webhooks or use live credentials without the relevant explicit authorization.

## 7. Chrome extension permission/privacy review

| Permission | Existing purpose | Review finding |
| --- | --- | --- |
| debugger | CDP viewport emulation and screenshots | Powerful; keep explicit user capture and detach cleanup; justify to reviewer |
| tabs | Read selected target; create/update/close inspection tabs | Do not imply absence of tab metadata access |
| downloads | Save locally generated captures/archives and observe completion | Disclose download behavior |
| activeTab, scripting | User-selected DOM collection and legacy inspection tabs | ActiveTab alone cannot cover all existing background multi-page workflows |
| offscreen | Generate local screenshot ZIP Blob URLs | Explain local-only archive generation |
| storage | Progress, trusted session pairing credentials and local reports | Distinguish session storage from IndexedDB/report retention |
| webRequest | Read selected-tab response headers for HTTP evidence | It is observational; no webRequestBlocking permission |
| webNavigation | Observe navigation errors during inspection | Confirm listeners are removed on completion/error |
| http://*/*, https://*/* | User-directed arbitrary-site local inspection and legacy fetches | Broad access remains; minimization and store review unresolved |

Source review found no cookies permission or new permission expansion. That does not prove no sensitive information can be observed: DOM, URLs and response headers can contain it. The browser collector minimizes commercial shared evidence; review complete exported report fields and legacy tools independently. A broad permission cannot be removed safely without retesting background page navigation, discovery, header observation and capture. Do not disable working tools to obtain a cleaner permission list.

Chrome requires accurate user-data disclosures, least necessary permissions, a public privacy policy and consistency between behavior and store declarations. See [program policies](https://developer.chrome.com/docs/webstore/program-policies/policies) and [user-data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq). Store security/privacy review, complete permission minimization and the manual capture matrix remain pending. Do not assert certification or compliance solely from this audit.

## 8. Draft privacy notice, terms and pricing

These drafts require the operator's legal entity, address, support/privacy contact, jurisdiction, customer regions, subprocessors, actual logging/backup retention and legal review before publication. No placeholder page is published by this change.

### Privacy notice draft

MiCirql Tools provides user-directed browser inspection and optional sharing of selected structural website evidence with an authorized AI connection. Google or GitHub authenticates the account; MiCirql uses a provider-derived account identifier. Login scopes are Google openid or GitHub read:user. The service maintains authentication, paired-device, connection/consent, job, usage and subscription state needed for those features.

Local screenshot capture runs in the user's Chrome and saves files to their device. The paired commercial workflow requires collection approval and separate sharing approval, showing the target and recipient connection. It shares bounded structural observations rather than raw page text, form values or screenshots. Website URLs and structural findings may still reveal sensitive information; inspect only pages you are authorized to share. Legacy local tool data flows differ and must be disclosed with the chosen release package.

Server job/report availability is bounded by the implemented retention checks (currently 24 hours after terminal update for completed jobs). Physical cleanup depends on successful maintenance alarms and may lag; this is not a promise that all account data is deleted after 24 hours. Account, usage, subscription, grant and operational records have separate lifecycles. The local report store defaults to 50 reports with a 2 MB per-report limit and removes older reports when capacity is reached; it has no automatic time-based deletion. Downloaded reports remain under the user's control.

Revoking a device or connection prevents future authorized operations subject to the operation's transaction boundary. It cannot retract data already shared with ChatGPT, Claude or a downloaded report. Those providers apply their own terms and retention. Cloudflare hosts the service; identity providers handle login. A future payment provider handles checkout rather than MiCirql collecting card details. No MiCirql-funded model inference is part of this workflow.

Before release, replace this paragraph with a functioning access/deletion contact and verified procedure, legal basis/rights applicable to served regions, actual provider/log/backup retention, international transfer information and security incident contact. Account-wide erasure and inactive-owner registry cleanup are not implemented; do not promise self-service deletion. Verify advertising, analytics, training and data-sale disclosures against actual operator practices before asserting them. Include a truthful Chrome Limited Use statement only after that policy review is complete.

### Service terms draft

Use MiCirql only on websites and accounts you are authorized to inspect, and obtain permission before sharing third-party or confidential information. You control local browser collection and the AI recipient. Reports cover the stated documents/viewports and bounded evidence; they are not a security penetration test, accessibility certification, legal opinion, guaranteed search ranking or conversion prediction. Missing evidence is unverified, not a pass.

The restricted beta is free, invitation-only, quota-limited and experimental. No uptime, throughput or comprehensive quality-score commitment is offered. Do not rely on a queued receipt as a completed inspection. Protect your account and revoke lost devices/connections. Abuse and attempts to bypass access controls may lead to suspension. Previously exported or shared evidence remains outside MiCirql's control.

Before paid availability, publish approved prices, currencies, taxes, billing cadence, renewal/cancellation behavior, refund/dispute handling, notice of price changes and support response expectations. The operator and counsel must settle legal identity, governing law, liability, consumer rights, termination, data rights and enforceability for the actual customer regions. This draft does not activate or bind commercial charges.

### Pricing proposal for owner review

| Plan | Existing provisional monthly report cap | Proposed commercial status |
| --- | ---: | --- |
| Free beta | 5 | No charge, restricted cohort |
| Basic | 50 | Price TBD after measured cost and merchant/tax review |
| Pro | 300 | Price TBD; no live entitlement sales |
| Agency | 1,500 | Price TBD; no unverified team/SLA promise |

The metered unit is an accepted current-tab report, not a site-wide audit. Request allowance is four times the report cap; failed attempts can consume requests. Reset is UTC calendar month. Provisional caps are code defaults, not approved customer offers. Price floor must cover measured infrastructure, payment fees/tax, support and refunds with an owner-approved margin; no invented fee or profitability estimate is used. ChatGPT/Claude access is the customer's own arrangement and is not included model inference.

### Marketplace preparation

Prepare truthful listing copy: “Inspect a page in your own Chrome, review structural website findings, and explicitly share partial evidence with your connected AI assistant.” List extension setup and consent as prerequisites. Avoid certification, complete-site rating, guaranteed discovery or extension-free claims.

For ChatGPT, current [submission documentation](https://developers.openai.com/plugins/deploy/submission) requires a suitable package/listing, product/support/privacy/terms URLs, verified publisher/domain, MCP connection/authentication and successful tool scans. Provide actual positive/negative test cases and reviewer access through the secure dashboard, never credentials in a package. Recheck the portal when submitting; callbacks and platform requirements can change.

For Claude, first establish the independently tested [remote custom connector](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) workflow. A successful custom connector is not directory approval; verify current directory process and eligibility separately. For Chrome, prepare icons/screenshots, single-purpose description, exact permission explanations, privacy/data declarations, support URL and the signed release review record. No marketplace submission or external listing change is authorized here.

## 9. Consolidated production assessment

Disposition: HOLD for public/paid production. Controlled disabled staging preparation is technically reproducible locally; exact new CI, explicit staging approval and deployed proof are still required. A numerical 9.2/10 software quality rating is not substantiated by the available evidence.

Release-critical external gates: approved exact SHA; domain/account/namespace/bindings and rollback verification; separate provider credentials and cohort; actual ChatGPT and Claude acceptance; edge abuse and measured cost/capacity/retention acceptance; independent SEO accuracy review; approved identity/privacy/terms/support and marketplace review. Paid release additionally requires real sandbox lifecycle acceptance, secure payment orchestration and explicit billing authorization. Group these decisions into one operator commissioning review rather than repeatedly requesting minor approvals.

Next milestone: verify all CI on the new branch head, preserve exact artifacts, then present the disabled staging commissioning package for a separate operator decision. No merge, deployment, DNS, payment activation or commercial flag change follows automatically.
