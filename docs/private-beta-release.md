# Private beta release readiness — Build 50

Status: preparation only. Do not deploy, merge, enable flags, or enroll accounts without explicit approval. Production account/OAuth routes and extension transport use tools.micirql.com. Build 51 added isolated staging source configuration and packaging for the proposed beta.micirql.com hostname; no actual staging deployment or DNS provisioning has occurred. See docs/staging-environment.md.

## Required release evidence

- All checks on the exact candidate SHA green, including chromium-commercial, full regression, Export validation, dependency audit and Cloudflare build.
- Build 48 Chromium acceptance passed; Build 49 fixed two version assertions. Browser tests use fixture transport, not real provider OAuth or real Durable Object storage.
- The production and CI archive now use scripts/package-extension.mjs, including all twelve extension files, and verify exact source bytes.
- Review dependency vulnerabilities, extension permission justification, data handling, edge bot/rate controls and actual Durable Object maintenance alarms. Do not label the release security-certified.
- Confirm rollback version, data compatibility and access to Cloudflare deployment controls. Never delete account storage as a rollback step.

## Proposed private beta settings (not active)

After explicit test-only deployment approval, enable BROWSER_ACCOUNTS_ENABLED, BROWSER_MCP_ENABLED, BROWSER_MCP_OAUTH_ENABLED, BROWSER_CURRENT_TAB_ENABLED, BROWSER_USAGE_ENABLED, BROWSER_INFRASTRUCTURE_GUARD_ENABLED, BROWSER_SESSION_SECURITY_ENABLED, and BROWSER_PRIVATE_BETA_ENABLED only in an approved test environment. Configure BROWSER_PRIVATE_BETA_OWNERS with exact verified provider-derived identifiers for the small test cohort (maximum 100; start with 1–5). Empty/invalid allowlist denies all accounts. Do not add emails or guess owner identifiers. Obtain stable IDs from verified provider identity in an approved operator onboarding process; no self-enrollment endpoint. Re-login is required for session registration and known-owner enrollment. DCR stays disabled unless exact approved callbacks and registration mode have been confirmed. No payment endpoints are active, no real subscriptions should be created, and beta reports use provisional free quota.

Secrets: separate randomly generated BROWSER_SESSION_SECRET, configured Google and/or GitHub OAuth credentials and exact callback URLs. Store in Cloudflare secret storage, never in Git or chat. Confirm test deployment origin strategy before registering OAuth callbacks.

## Acceptance and rollback

1. Run source-verified ZIP and disabled-flag dry-run; record candidate SHA.
2. Approve a restricted deployment plan including hostname, secret provisioning, test cohort and rollback version. Use the separate staging configuration and staging extension archive; never reuse production credentials or storage.
3. Validate legacy pages and extension download remain unaffected, anonymous commercial operations denied, non-cohort login denied, and real provider login works.
4. Test ChatGPT and Claude separately using docs/ai-client-acceptance.md. Confirm report, consent, usage, revocation and retention behavior against the actual deployed storage.
5. Validate no unexpected cloud browser rendering or paid services from the commercial path; measure request/storage load and review privacy evidence.
6. If acceptance fails, disable commercial flags or roll back the approved Worker version. Keep private admission enabled until the other commercial flags are disabled. Do not treat checkout sandbox code as live payment readiness.

Public beta and commercial launch require additional approval, successful real client tests, provider sandbox/payment completion (or an explicitly free-only release), privacy/terms, extension store review and measured security/capacity acceptance.

## Build 55 automated preflight

Run `node scripts/private-beta-readiness.mjs` from the candidate checkout. It checks strict disabled source configuration, empty staging cohort, dedicated Worker identity and route, isolated SQLite binding shape, and disabled production/preview flags. Unknown staging config or variable keys fail closed. This deliberately checks the unactivated source baseline, not an enabled staging overlay. Source validation is required by the existing validate CI job.

After CI finishes, run `node scripts/private-beta-readiness.mjs --candidate FULL_SHA` on the exact clean tracked checkout. The command reads the fixed repository's GitHub check-runs endpoint (optional GITHUB_TOKEN from the environment), requiring all five named checks from the expected GitHub/Cloudflare app IDs on the exact SHA. Missing, ambiguous, stale, incomplete or failed checks block candidate verification. No token is printed; errors are generic. This is read-only, does not create a deployment or verify deployed configuration, and does not certify workflow provenance beyond the returned app IDs and names. The operator must still inspect workflow changes and trusted GitHub review controls.

Even with source and candidate verified, the report always sets stagingDeploymentApproved and productionReady to false. DNS, provider secret separation, actual storage namespace isolation, live client acceptance, operational tests and explicit approval remain separate release gates. No credentials or owner IDs belong in the repository. The strict source allowlist is intentional; legitimate future config schema changes require a reviewed update to the preflight and tests.

## AI discovery and distribution gate

The approved roadmap addendum in [AI discovery and automatic tool selection](ai-discovery-roadmap.md) inserts milestone 59A before broad AI client acceptance and milestone 71A before directory distribution. Task-specific MCP tools, controlled extension-free quick SEO audits, actual natural-language routing tests and transparent customer acquisition are required before advertising these capabilities. Keep the existing commercial flags disabled in source. Unrestricted public fetching, public listing and live billing are not authorized by this roadmap. The existing private beta may proceed with only the verified browser workflow if the quick-audit path remains disabled and is not advertised.

## Build 72 — candidate freeze and release-critical correction

Build 70's full regression and validate jobs failed the browser/server SEO inspector byte-parity check: the updated server module had not been synchronized to the public browser module. Build 72 keeps the shared inspector self-contained for browser delivery, synchronizes the browser copy exactly, and imports its canonical meta directive helper in the new regression tests. No tests are disabled or relaxed. The complete new candidate must pass all five CI checks before staging deployment; earlier successful checks are not a substitute.

Freeze optional features. The first deployment target is the **disabled, free-only staging baseline**, not a paid production release. The next operator decision is explicit approval of an exact green SHA for export-micirql-staging at beta.micirql.com, in the verified Cloudflare account. Confirm domain ownership, route conflicts, separate namespace, deployment access, costs and rollback baseline before deployment. Use the existing inventory, commissioning and manifest tooling. Obtain separate activation approval only after disabled smoke checks and independent production baseline verification. Provision independent credentials and a verified 1–5 owner cohort through protected provider/Cloudflare interfaces; do not send secrets in chat.

For initial customer beta, the paired browser inspection workflow is the release scope. Keep the synthetic quick fixture off, arbitrary website fetching unavailable, and billing disabled. Verify actual client authorization, explicit browser consent, report retrieval, revocation, quota enforcement, mobile UI, storage isolation and measured operational behavior. Independent SEO accuracy review is mandatory for accuracy claims. Real payment sandbox acceptance, cross-store payment orchestration, secure live quick-audit egress, public marketplace distribution and production rollout remain separate milestones. No deployment, merge, secret provisioning, provider call or live test is performed by this build.
