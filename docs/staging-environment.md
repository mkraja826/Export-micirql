# Isolated commercial staging — Build 51

Proposed hostname: beta.micirql.com. No DNS, Worker deployment, provider app registration or secret provisioning has been performed.

## Live commissioning update — 2026-12-04

The historical preparation status above is superseded by actual isolated staging commissioning: approved source 9b99470c8f1f46629c67a6b39cc9117f53aa59c4 was deployed to export-micirql-staging at beta.micirql.com, its uploaded JavaScript independently matched the local bundle, and its namespace was verified distinct from all existing namespaces. The conflicting sooperadmin wildcard route was removed with user authorization; the Worker and other routes were preserved. The existing inventory script remains incompatible with live metadata; independent bounded completeness/binding verification was used without fabricating fields. Correct the repository inventory tooling before relying on that script for later releases.

Separate GitHub credentials and a random staging session secret were subsequently provisioned. With user approval, a one-owner GitHub/MCP beta activation passed 13 HTTP/configuration checks, but the first actual browser sign-in POST failed closed: the HTML page's Referrer-Policy:no-referrer caused Chromium to submit Origin:null, which the server rejected. No successful provider login or AI-client acceptance is claimed. Staging was restored to disabled commercial flags and an empty cohort, preserving secrets and storage; all eleven disabled probes passed again.

The correction applies Referrer-Policy:origin only to HTML form responses in the account and MCP authorization routers. Redirect and JSON responses retain no-referrer. CSRF Origin checks are unchanged; null/missing/foreign Origin is not admitted. Origin-only Referer omits paths, OAuth codes and query parameters. The new auth-form-browser-acceptance.mjs runs actual Chromium form navigation into the real login and OAuth handlers with fixture storage. It verifies accepted same-origin login/consent POSTs, origin-only Referer, and rejection of null/foreign origins. No provider requests or real credentials are used by that test. The Chromium CI job runs it alongside extension acceptance.

The changed code requires all five exact-candidate CI checks and separate approval before replacing the originally approved staging source or reactivating it. Production, billing, optional quick audits and remote rendering remain outside this change.

### Provider/client redirect acceptance correction

Candidate 34afcf2 passed all five checks and was separately approved and deployed. Independent code readback and 13 live configuration/HTTP checks passed. The next real Chromium sign-in POST was accepted (303), but navigation was blocked by the page's form-action 'self' CSP. The first browser regression had stopped before following that redirect, so it did not cover this failure. Staging was again restored to disabled flags and an empty cohort; all eleven disabled probes passed. No provider-token exchange or completed login is claimed.

Form CSP now admits only configured identity-provider origins on the sign-in page and the validated registered callback origin on a particular MCP consent page. All other account/error pages remain self-only. No wildcard destination is introduced, unconfigured providers are excluded, and missing/null/foreign Origin checks are unchanged. The form policy helper rejects non-HTTPS, credential-bearing and wildcard hosts and does not include callback paths, query data or codes in policy headers.

The expanded Chromium test follows real 303 navigations for GitHub, Google, MCP approval and MCP denial. CDP intercepts every request, including redirects, to return fixture provider/client documents without transmitting requests to the providers. Four browser form submissions must reach exactly their expected destinations. Existing transactional account/router code handles the POSTs with fixture storage. This verifies redirect behavior, not live provider credentials or actual AI clients. New policy tests cover restrictions, callback-origin normalization and configured-provider selection. The corrected release still requires exact-SHA CI and deployment approval; the installed credentials are retained for that retry.

## Local preparation portability (2026-12-04)

Both extension packagers use the existing locked Archiver dependency instead of system zip/unzip. The bounded Node ZIP32 verifier checks the twelve-file inventory, local/central filename agreement, decompression limits, CRC32 and exact source bytes without filesystem extraction. It accepts only STORE/DEFLATE flat release artifacts, not arbitrary user archives. Run on the CI Node 22 runtime or newer. No new runtime dependency or extension permission is added. Staging substitutions and the separate credential key remain unchanged.

On Windows, the full 820-test regression suite and 18 legacy MCP tests passed; both generated ZIPs also passed independent Python zipfile CRC checks. The staging Wrangler dry-run succeeded with only the isolated account binding, disabled commercial flags and empty cohort (218.81 KiB, gzip 54.72 KiB). These local results do not replace CI on the new commit or live acceptance. The regression harness now handles CRLF and file URLs correctly; the Windows symlink rejection test uses a directory junction, preserving rejection coverage without requiring symlink privileges.

The separate Wrangler configuration names export-micirql-staging and uses its own SQLite Durable Object namespace (no external production script binding), separate staging entry point, no assets or cloud browser binding, no workers.dev or preview URL. Only commercial routes are exposed. It rejects non-staging hostnames and requires private-beta admission. The cohort is empty and all commercial features are off. The staging package changes popup account origin, credential key and job-client allowlist, and disables website content scripts. Install unpacked in a separate directory and dedicated browser profile. Legacy local popup actions remain available and retain broad permissions; staging account transport does not use production. MCP issuer, resource audience and Google/GitHub callbacks match the explicit environment.

Before deployment: obtain approval for the hostname, verify domain ownership and billing/quota implications, register separate Google/GitHub OAuth apps with staging callbacks, provision a distinct random session secret and an approved cohort in staging only. Never reuse production credentials. Set all security controls before opening commercial routes. Do not use production payment keys or enable billing. CI performs dry-run only, not deployment. Actual Cloudflare namespace isolation, staging extension end-to-end workflow and live OAuth/provider testing require an approved deployment. Production config and feature flags are unchanged.

The previous packaging workflow's stale string assertion was updated to check the delegated packager and verifier instead. Build 50 passed Cloudflare and Chromium but failed full regression and validation due to the outdated ZIP assertion. The new candidate requires all checks to pass.

## Build 56 — disabled staging commissioning

First deploy the disabled source baseline, not an activated beta overlay. The new read-only commissioning planner requires the exact clean tracked candidate checkout and all five successful candidate checks. Run:

```sh
node scripts/staging-commissioning.mjs --plan FULL_SHA
```

Optional GITHUB_TOKEN is read only for GitHub check lookup; never paste it into chat or log it. A verified plan lists staging-only local preparation commands, including the existing Wrangler dry-run and staging ZIP packager. It never calls Wrangler, writes configuration or issues a deployment. Review workflow provenance and the candidate before approving a deployment.

### Operator commissioning sequence (approval required)

1. Confirm control of beta.micirql.com, target Cloudflare account, anticipated free-tier/quota implications, exact candidate SHA and the disabled staging configuration. Record current production Worker version and routes independently; record existing staging version if present.
2. Verify the planned Worker name is export-micirql-staging and the sole custom domain is beta.micirql.com. Confirm no route conflict and no external production Durable Object binding. Run the dry-run and package verification on the approved checkout.
3. Obtain explicit approval for the disabled staging deployment, then use only the staging Wrangler configuration. Do not run the production deploy workflow. Review actual Worker deployment ID, domain, namespace and binding configuration through Cloudflare. A same-named class alone does not prove namespace isolation.
4. After deployment, run `node scripts/staging-commissioning.mjs --probe-disabled`. The probe makes eleven fixed-origin unauthenticated GET requests, rejects redirects, requires no-store and expected status/content (bounded JSON for structured endpoints), and prints only check names, status and pass/fail. It checks the staging identity response, disabled account/login/MCP/OAuth routes, absent legacy rendering/discovery and blocked remote job routes. It does not test enabled POST behavior or prove the deployed version, namespace or production health. Verify those separately.
5. Keep commercial flags off, private admission on and the cohort empty. Independently verify unchanged production routes and baseline smoke behavior. Only after separate activation approval provision distinct provider OAuth credentials and a random staging session secret through Cloudflare's secret interface. Register exact staging provider callbacks; never use production secrets. Use an operator-verified test cohort and reviewed client configuration. No payment secrets, billing or unrestricted quick-audit fetching.
6. Record sanitized evidence of each gate. If disabled smoke or isolation fails, halt commissioning. Restore the recorded previous staging version if one exists; for a first deployment keep accounts disabled and remove the staging route only with operator approval if necessary. Do not delete Durable Object data, rotate production secrets, or switch production routes as a staging rollback step. Re-probe after any approved rollback.

Tests execute the actual disabled staging router using an in-process fixture, with failure cases for wrong responses, activation, caching, redirects, oversized JSON and transport errors. This adds a source-level commissioning harness, not a live deployment acceptance record. No DNS, secrets, Cloudflare operations, or live probe has been performed by Build 56.

## Build 57 — release evidence package

The existing chromium-commercial job now produces the staging-only ZIP and the Wrangler staging dry-run bundle, followed by a checksum manifest (scripts/staging-release-manifest.mjs). Download the micirql-staging-extension workflow artifact; it contains the ZIP, manifest and Worker dry-run directory. The manifest records the actual Git checkout SHA, isolated disabled target and SHA-256/byte counts for the generated files, source staging config and npm lockfile. Obtain the latter two from the same checkout. The generator rejects changed tracked files, an activated source configuration, symlinks and missing Worker output.

This is evidence for operator review, not a deployment-ready signature or a deployment authorization. The manifest intentionally leaves candidateCIComplete, deploymentApproved and deployed false. PR checks may build a synthetic merge checkout; compare the recorded SHA against the exact approved checkout and regenerate from that SHA if they differ. Verify the full five-check release gate independently. The deployed version, target Cloudflare account, route and storage namespace must still be verified by an authorized operator.

No staging deployment workflow has been added: do not use the production workflow to deploy staging. Actual disabled staging commissioning remains blocked by explicit operator approval, Cloudflare access and domain/namespace verification. No new feature flags, credentials or paid services are enabled.

## Build 58 — read-only Cloudflare inventory

An authorized operator can now check the account's custom-domain and Durable Object namespace records before and after disabled staging deployment using scripts/cloudflare-staging-inventory.mjs. Supply CLOUDFLARE_ACCOUNT_ID and a separate account-scoped CLOUDFLARE_READ_TOKEN through the local environment or an approved secret interface; never commit credentials or send them in chat. Use the narrow read-only Workers permission accepted by both list endpoints, not the production deploy token.

```sh
node scripts/cloudflare-staging-inventory.mjs before
# Only after separately approved disabled deployment:
node scripts/cloudflare-staging-inventory.mjs after
```

The script performs only fixed HTTPS GET calls to the official Cloudflare custom-domain and Durable Object namespace list APIs, rejects redirects and oversized or incomplete responses, and emits sanitized check outcomes rather than account IDs, tokens or namespace IDs. It requires the expected two production custom domains and detects conflicting staging Worker domains. Before deployment, absent staging records are acceptable. After deployment, the staging domain must be mapped to the staging Worker with previews disabled, and the staging SQLite namespace must have an ID distinct from the production namespace. The script fails closed on ambiguity and pagination rather than claiming completeness from partial results.

References:
- https://developers.cloudflare.com/api/resources/workers/subresources/domains/methods/list/
- https://developers.cloudflare.com/api/resources/durable_objects/subresources/namespaces/methods/list/

Inventory alone cannot verify all DNS/route conflicts, actual active Worker bindings, version identity, provider credentials, costs or approval. An account that does not match the assumed production custom-domain/namespace layout requires operator review, not a forced deployment. Review those remaining gates manually. No live inventory query, credential provisioning, deployment or DNS change was performed in Build 58; the test suite uses fixture API responses.

## Build 59 — staging authentication preflight

Before any separate activation approval, prepare the intended staging settings in a protected local environment and run:

```sh
node scripts/staging-auth-preflight.mjs
```

The script does not edit Wrangler config, access Cloudflare, contact providers, or enroll accounts. It validates the intended staging environment, eight required beta/security flags, a 64-character lowercase hexadecimal session secret (plus a basic character-diversity sanity check, not an entropy test), a 1–5 account cohort with valid provider-derived identifiers, at least one configured identity provider and coverage of each cohort member's provider. It runs the actual provider authorization URL constructors offline and checks staging callbacks, minimal identity scopes and S256. Partial provider configuration is rejected. The report contains no client IDs, secrets, raw state/verifier values or cohort identifiers.

Register separate provider applications with exactly:
- Google: https://beta.micirql.com/api/browser/login/callback
- GitHub: https://beta.micirql.com/api/browser/login/github/callback

Use the provider account consoles and Cloudflare secret storage; do not put credentials into repository files or chat. Verify that staging applications and session secrets differ from production. Obtain cohort identifiers only from independently verified provider identities, never from an asserted email/username. The runtime derives owner IDs from provider-authenticated Google sub or GitHub numeric id; the preflight checks only shape and provider coverage, not ownership. A verified operator onboarding procedure is still required.

For initial MCP commissioning, the preflight restricts callbacks to the previously documented ChatGPT and Claude callback choices and supports restricted DCR or a configured static public client. This is a provisional test policy, not proof that current platform registration supports those callbacks. Review the actual client registration requirements before using them. A different verified callback requires reviewed policy changes. Keep activation and directory submission separate.

Passing the offline preflight does not establish valid provider credentials, real sign-in, independent secrets, valid live registration or cohort identity. Those require actual operator verification and staging acceptance. The committed disabled staging configuration is intentionally unchanged.

## Callback acceptance blocker — 5 December 2026

The in-app browser completed the GitHub authorization redirect against staging candidate `949616262dfc80438b4411b4c7f5c3842cbff2af`, but the callback displayed “Sign-in could not be completed.” No authenticated session, pairing, or real AI-client acceptance is established by this result. The generic error alone does not identify the underlying failure. Do not rotate credentials or weaken callback validation based on this observation.

Callback failures emit only a fixed event name and boundary category (validation, state consumption, provider exchange, account registration, session issuance or registration). GitHub failures additionally distinguish request, HTTP, JSON, token rejection, token validation and profile validation boundaries. They exclude exception text, provider bodies, URLs, codes, cookies, identities and tokens. The public error stays generic.

The separately approved diagnostic candidate `adec6f2560b19decb9cc11511821599703c33454` was deployed at 100% to staging version `62e08a7b-8a02-432b-b426-4e5a1bd318af`. Source readback matched the approved bundle, all 13 restricted activation probes passed, storage/secrets were preserved, billing remained off, and production settings and deployment were unchanged. Repeating real GitHub login produced only `{event:"browser_login_failed",phase:"provider_exchange",reason:"token_request"}` in sanitized capture. No authenticated session was established.

An independent local workerd reproduction with the configured compatibility date rejected `redirect:'error'` with `TypeError: Invalid redirect value`. Both identity providers now request `redirect:'manual'` and reject every non-success response before reading its body, retaining the no-follow security boundary. `scripts/provider-worker-acceptance.mjs` executes the actual GitHub exchange module in workerd with intercepted, synthetic provider responses: success requires exactly two requests; a token redirect is rejected after exactly one request. It makes no external provider requests and uses no real credentials. This runtime acceptance runs in CI alongside browser form acceptance. Real provider exchange, session revocation and AI-client acceptance must still pass on the corrected, separately approved staging candidate.
