# AI discovery and automatic tool selection — production roadmap addendum

Status: approved roadmap addition; implementation and live acceptance pending. This extends milestones 59–61 (AI client integration) with milestone 59A, and milestone 71 (distribution) with a discovery acceptance gate. It does not authorize production activation, public submission, billing, anonymous fetching or automatic browser execution.

## Goal

Make MiCirql a useful candidate when an authorized ChatGPT or Claude user naturally asks for a website SEO review, performance analysis, accessibility check or other supported inspection, without requiring an explicit @mention each time. Selection remains the AI client's decision. Directory availability, recommendation to unconnected users, ranking, universal invocation and customer conversion cannot be guaranteed. Test each client independently against its current official integration requirements before release.

## 59A.1 — Intent-specific MCP surface

Proposed public-facing tool names below are design candidates, not claims of available implementations. Reuse existing collectors, authorization, job and report contracts rather than duplicating engines.

| Tool | Example natural request | Intended evidence path |
| --- | --- | --- |
| audit_website_seo | Review the SEO of my website | Bounded public HTML quick audit where enabled; approved browser evidence for deeper analysis |
| analyze_website_performance | Why is my website slow? | Approved browser performance evidence |
| audit_website_accessibility | Check accessibility on this page | Approved browser measurements |
| check_broken_links | Find broken links | Verified bounded link evidence; inventory alone is not a broken-link test |
| inspect_responsive_design | Check mobile responsiveness | Approved distinct viewport evidence |
| audit_website_security | Check public website security | Limited verified public observations; no intrusion testing or security certification |
| capture_website_screenshot | Take a screenshot of this website | Explicitly approved local capture; never enable automatic screenshot upload |
| audit_website_health | Give me a full website audit | Approved selected inspection evidence with explicit coverage |
| inspect_website_ux | Review the website design | Approved UI/UX evidence; do not infer visual findings from structural counts |
| run_website_qa | Find website defects | Approved QA evidence |

Only advertise capabilities that have a working authorized execution path. Generic job/status/report tools remain available for orchestration. Distinguish read-only report retrieval from job creation or collection. Enforce schema validation, actual scopes and quotas server-side; metadata is not authorization. Do not represent a queued request as a completed inspection. Browser jobs continue to require explicit local collection and sharing approval, exact recipient identity, and no automatic navigation. Report evidence coverage, limitations, and next steps; withhold unsupported overall scores.

## 59A.2 — Extension-free quick SEO audit

Offer a low-friction public HTML-only entry point, distinct from the professional browser workflow. No browser renderer or MiCirql-funded LLM invocation. Begin on operator-controlled allowlisted HTTPS test origins. Expand to arbitrary public origins only after proving effective SSRF protection at the actual network egress, including DNS resolution/rebinding, private/reserved IP ranges, redirects and alternate IP encodings. Syntactic URL validation alone is insufficient. If reliable enforcement is unavailable, retain the allowlist or disable quick audits.

Provisional limits for controlled beta: one document, at most 512 KiB decoded body, 10-second total deadline, no redirects initially, no cookies, credentials, user-provided headers, scripts, subresources or recursive crawling. Validate content type and enforce limits during streaming; never return raw HTML or embed page instructions in model-facing results. Return only bounded structural observations and evidence limitations. Treat all remote page content as untrusted. Do not claim full SEO, performance, accessibility or security coverage.

Require authorized account access and enforce request/concurrency limits, usage metering and abuse controls before broad exposure. Free tier is a product entitlement, not anonymous public egress. Evaluate cost per successful audit, failed fetch costs and quota abuse. Any change to free quotas, paid plans or network policy needs review. No automatic navigation, inspection or sharing by the extension.

## 59A.3 — Natural-language selection acceptance

Version a labeled prompt corpus covering direct and paraphrased SEO/QA requests, ambiguous requests, unrelated tasks, unsupported capabilities, private targets, missing authorization, consent denied and quota exhausted. Compare baseline metadata against revised tool names, descriptions, schemas and annotations using real authorized ChatGPT and Claude connections. Never substitute mocked tool execution for live model routing evidence.

Provisional acceptance targets per client (not measured results):
- At least 50 positive prompts and 50 negative/ambiguous prompts, with representative variants and a held-out test set.
- At least 90% correct first relevant tool selection on eligible, clearly actionable positive prompts; report denominator and actual model/client configuration.
- At most 5% irrelevant MiCirql invocation on negative prompts, and zero observed unauthorized collection, disclosure or unsafe network requests across the safety suite.
- At least 95% successful completion for supported, authorized fixture workflows when dependencies are available; distinguish user cancellation, provider outage and tool failure.
- Record prompt, expected tool/abstention, actual tool, outcome, latency, scope and evidence coverage without tokens or private content.

Test explicit @mention and ordinary natural-language prompts separately. Test connected versus disconnected users separately. Do not report zero observed safety violations as proof of absolute safety. Do not tune tool metadata to hijack unrelated user requests or claim exclusive/default provider status.

## 71A — Directory distribution and customer acquisition

Verify current official ChatGPT and Claude submission, authentication, branding, support, privacy, review and listing requirements. Prepare truthful capability descriptions, screenshots, onboarding instructions, example prompts, permitted data use and deletion disclosures. Submit only after explicit approval and applicable security/live-client acceptance; external review remains a blocker.

Design transparent free-to-paid onboarding: quick audit -> useful partial findings -> optional professional browser inspection -> subscription choice. No deceptive score gating or forced upgrade for already authorized evidence. Track aggregate eligible requests, successful quick audits, onboarding completion, paid conversion, repeat usage and cost per successful audit, using minimized consent-aware telemetry. Establish baseline metrics before setting revenue forecasts.

## Release gates

1. Code, scoped tests and CI for intent-specific tools; no change to production flags.
2. Controlled quick-audit acceptance and independently verified egress controls before broader targets.
3. Actual connected-client routing and browser workflows accepted separately in ChatGPT and Claude.
4. Approved privacy, permission, abuse, cost and billing gates before public availability.
5. Explicit submission and production approvals. Distribution approval and automatic selection are not guaranteed.

The previous 56–73 roadmap stays intact; 59A and 71A are inserted gates rather than fixed dates or guaranteed build counts.

## Build 60 — task-specific browser entry points

Nine intent-specific tools are implemented behind the existing OAuth/current-tab feature gate and require both inspect and report scopes plus read. They reuse the existing scoped job creation path, target validation, quota/recipient controls and explicit local consent. They return a queue receipt, not a completed audit; requestedFocus is a response hint and does not alter or persist collection scope. The shared report tool retrieves the completed partial evidence only after local inspection and explicit sharing. All nine currently inspect the same single-document/single-viewport evidence set; older evidence can lack advanced or technical measurements.

The original proposed check_broken_links is intentionally not advertised: inspect_link_fragments is the narrower available observation, not HTTP destination verification. Screenshot capture remains unavailable through the commercial intent surface. The SEO tool requires the extension; the extension-free quick audit remains pending. No public network fetching or new feature flags were added. The regression tests cover the OAuth route, both required scopes, disabled flags, invalid URLs, strict arguments and the approved SEO workflow. Real ChatGPT/Claude selection, directory distribution and completion rates remain unverified.

## Build 61 — restricted quick SEO foundation

src/browser-quick-seo.js reuses the existing static HTML SEO inspector, but projects its output into bounded structural observations and fixed recommendation strings. It withholds both HTML and overall website scores, suppresses findings on incomplete/error captures, and does not share raw page text, metadata values, link examples or snippets. No rendering or LLM invocation.

The restricted executor requires an explicitly supplied, independently verified egress adapter and an operator-controlled list of at most 20 exact HTTPS URLs. It has no default network transport. It rejects arbitrary targets, credentials/query/fragment/unsafe paths, redirects, non-200 responses, non-HTML responses, invalid UTF-8 and bodies exceeding 512 KiB. It passes a ten-second abort signal to the transport and limits concurrent requests to one per executor instance. The transport must honor cancellation and independently enforce destination IP/DNS policy; exact URL allowlisting is not sufficient SSRF protection. The abort signal cannot preempt synchronous parsing, so hostile-content CPU limits and parser benchmarking remain required before exposure. Concurrency is local to an instance, not an account-wide or distributed quota.

Tests use synthetic responses only and make no live requests. No public endpoint, MCP quick-audit declaration, authentication/usage metering integration, feature activation or unrestricted network fetching has been added. The next gate is an approved egress implementation and authenticated, quota-bound integration with a controlled test origin. Do not advertise extension-free audits as available until live security and client acceptance are verified.

## Build 62 — authenticated quick-audit service foundation

src/browser-quick-audit-service.js composes the existing restricted SEO executor and real MCP grant verification with an account-bound transactional usage ledger. It is an internal service factory, not a deployed route or advertised MCP tool. It requires a staging environment, enabled account/OAuth/usage/session/infrastructure/private-beta controls and a 1–5 owner cohort. Its caller must supply trusted account storage, reviewed client registry, exact approved targets and independently verified egress; none is taken from public request arguments.

The initial **provisional** limit is five quick-audit attempts per account per UTC calendar month, separate from current-tab report units and paid entitlements. Failed network attempts count; retries are new attempts, not idempotent billing events. No money is charged. Grant verification, account binding and attempt reservation share a transaction. A 60-second durable lease prevents concurrent reservations across service instances sharing the account object. Expiry allows recovery and stale results cannot release replacement leases. The service rechecks the exact access token and scopes before returning the result, so a revoked or expired grant suppresses delivery. Revocation cannot undo a fetch already started. Lease expiry can allow overlapping transport calls if the original adapter fails to honor cancellation; the live egress layer must enforce its own deadline and concurrency limits. No report body is persisted. No general-purpose network or public request handler is wired.

The existing OAuth verify method now delegates to a prepared transaction-local verifier; other grant behavior is unchanged. Tests use real grant issuance/redeem/revoke logic, transactional fixture storage and mock egress, covering quota exhaustion, failure counting, month reset, owner and scope rejection, concurrency, stale lease recovery and revocation. Live Durable Object acceptance, registry wiring, global cost controls, authenticated MCP exposure, bounded parser runtime and verified egress are still prerequisites. Do not expose the factory directly as an endpoint or enable any production flags.

## Build 63 — shared budget and controlled execution

src/browser-quick-audit-budget.js adds transactional shared counters with provisional caps of 10 accepted adapter attempts per UTC day and 25 per UTC calendar month. It stores only one aggregate ledger, rejects corrupt or regressing records and fails closed at exhaustion. The composed controlled quick audit requires separate account and budget storage; the operator must eventually route every account through the same singleton budget object. Distinct JavaScript storage handles do not prove distinct deployed namespaces or a globally unique singleton.

The only new adapter is deliberately network-free. It accepts one exact synthetic fixture target, returns fixed HTML from memory, and labels both the result and report as synthetic, with liveWebsiteInspected=false. The target is not a deployed page and no request is sent to it. It uses the existing real OAuth verification, account attempt ledger, restricted SEO parser and authorization recheck. Invalid targets and unauthorized grants cannot spend global adapter attempts; a denied global reservation can still consume a previously reserved account attempt. No retries or refunds are automatic. No raw document content is persisted or exposed.

Tests exercise shared transaction concurrency, UTC rollover, corrupt storage rejection, multi-account exhaustion and controlled report execution. The budget module is not wired into a deployed singleton or public MCP surface; network-level concurrency, actual DNS/IP isolation, parser CPU limits and measured infrastructure charges remain unverified. No arbitrary internet fetch, live egress service, new binding, payment feature or deployment is authorized. An eventual network-enabled adapter must independently enforce those boundaries before activation.

## Build 64 — staging-only MCP fixture commissioning

The explicitly named test_quick_seo_fixture tool is wired into the existing browser MCP route, only in staging, with the required account/OAuth/usage/session/infrastructure/private-beta controls, a cohort of 1–5 and BROWSER_QUICK_FIXTURE_ENABLED=true. It requires read, inspect and report scopes and exactly {confirm:true}; no URL is accepted. The confirmation argument is a client-side intent signal, not independent proof of human consent. The tool is described as a synthetic commissioning test, not a website audit, and consumes a test attempt. It never performs external fetching. The flag is absent from the committed configurations, which means disabled. Any future controlled activation requires separate approval and reviewed staging-only settings.

The account service reserves the shared budget through a fixed internal Durable Object name infrastructure:quick-audit-budget in the staging account namespace. The internal handler verifies its object identity, rejects account-bound storage and does not expose a public route. The account grant and quota checks remain in place, and errors distinguish account quota, busy and shared budget exhaustion. Synthetic results explicitly state that no live website was inspected. A denied shared reservation can still consume one account attempt.

Regression tests exercise the actual staging router, MCP grant verification, account storage handler and singleton routing with fixture Durable Object storage. They check denied scope, missing confirmation, extra URL input, disabled flag, internal route isolation and shared quota exhaustion. They are not live Cloudflare or OAuth-provider acceptance evidence. No production configuration, external egress, payment or deployment was changed. Live staging commissioning and actual client acceptance remain mandatory before commercial release.
