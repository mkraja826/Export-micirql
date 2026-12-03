# Private beta release readiness — Build 50

Status: preparation only. Do not deploy, merge, enable flags, or enroll accounts without explicit approval. Current account/OAuth routes and extension transport use tools.micirql.com. A separate staging hostname requires coordinated origin/redirect/extension changes; no isolated staging host has been configured.

## Required release evidence

- All checks on the exact candidate SHA green, including chromium-commercial, full regression, Export validation and Cloudflare build.
- Build 48 Chromium acceptance passed; Build 49 fixed two version assertions. Browser tests use fixture transport, not real provider OAuth or real Durable Object storage.
- The production and CI archive now use scripts/package-extension.mjs, including all twelve extension files, and verify exact source bytes.
- Review dependency vulnerabilities, extension permission justification, data handling, edge bot/rate controls and actual Durable Object maintenance alarms. Do not label the release security-certified.
- Confirm rollback version, data compatibility and access to Cloudflare deployment controls. Never delete account storage as a rollback step.

## Proposed private beta settings (not active)

Enable BROWSER_ACCOUNTS_ENABLED, BROWSER_MCP_ENABLED, BROWSER_MCP_OAUTH_ENABLED, BROWSER_CURRENT_TAB_ENABLED, BROWSER_USAGE_ENABLED, BROWSER_INFRASTRUCTURE_GUARD_ENABLED, BROWSER_SESSION_SECURITY_ENABLED, and BROWSER_PRIVATE_BETA_ENABLED only in an approved test environment. Configure BROWSER_PRIVATE_BETA_OWNERS with exact verified provider-derived identifiers for the small test cohort (maximum 100; start with 1–5). Empty/invalid allowlist denies all accounts. Do not add emails or guess owner identifiers. Obtain stable IDs from verified provider identity in an approved operator onboarding process; no self-enrollment endpoint. Re-login is required for session registration and known-owner enrollment. DCR stays disabled unless exact approved callbacks and registration mode have been confirmed. No payment endpoints are active, no real subscriptions should be created, and beta reports use provisional free quota.

Secrets: separate randomly generated BROWSER_SESSION_SECRET, configured Google and/or GitHub OAuth credentials and exact callback URLs. Store in Cloudflare secret storage, never in Git or chat. Confirm test deployment origin strategy before registering OAuth callbacks.

## Acceptance and rollback

1. Run source-verified ZIP and disabled-flag dry-run; record candidate SHA.
2. Approve a restricted deployment plan including hostname, secret provisioning, test cohort and rollback version. Current fixed-host implementation does not support isolated staging without further changes.
3. Validate legacy pages and extension download remain unaffected, anonymous commercial operations denied, non-cohort login denied, and real provider login works.
4. Test ChatGPT and Claude separately using docs/ai-client-acceptance.md. Confirm report, consent, usage, revocation and retention behavior against the actual deployed storage.
5. Validate no unexpected cloud browser rendering or paid services from the commercial path; measure request/storage load and review privacy evidence.
6. If acceptance fails, disable commercial flags or roll back the approved Worker version. Keep private admission enabled until the other commercial flags are disabled. Do not treat checkout sandbox code as live payment readiness.

Public beta and commercial launch require additional approval, successful real client tests, provider sandbox/payment completion (or an explicitly free-only release), privacy/terms, extension store review and measured security/capacity acceptance.
