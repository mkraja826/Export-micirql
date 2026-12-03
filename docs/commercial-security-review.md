# Commercial security review — Build 52

Build 51 all four checks passed (including staging dry-run and package creation). Build 52 source changes and tests are not a penetration test or certification.

## Findings addressed

- Staging session signatures now use a distinct HMAC payload domain even if an operator accidentally reuses a production signing secret. Independent secrets and namespaces remain mandatory.
- When staging accounts are enabled the Worker requires private admission, session security, infrastructure guard, MCP OAuth and usage limits. Legacy job/create, claim and update paths are blocked on staging; local current-tab evidence requires explicit consent.
- Device credential validity is rechecked within the evidence acceptance transaction, along with existing recipient authorization and quota consumption. Revocation before that transaction rejects evidence; revocation after acceptance cannot retract previously disclosed data.
- New dependency-audit workflow resolves the current npm dependency tree without lifecycle scripts, runs npm audit with high severity as its failure threshold, and retains the resolved lock and audit JSON. Findings and workflow status must be inspected before beta. A lockfile is not yet committed; resolving dependencies independently is not reproducible. Establish a reviewed committed lockfile and npm ci before a production release.

## Remaining security gates

- Verify exact candidate CI and dependency findings, remediate material advisories, and review moderate advisories as well.
- Validate actual staging Cloudflare namespace separation and independently provisioned credentials. Verify exact DNS and OAuth redirect registration.
- Confirm beta cohort membership through verified provider identities; do not enable self-enrollment.
- Run actual deployed OAuth/device/AI-client acceptance and revoke tests. Perform edge abuse/load review, alarms, retention and costs.
- Broad legacy extension permissions remain; staged extension has no website content script but still contains legacy local capture code. Dedicated test profile only; no store submission until permission/privacy review.
- Build 54 moves hardened allow-consent consumption and authorization code creation into the same account storage transaction, rechecking registered session validity, exact grant binding and one-use consent before the write. A failed transaction leaves consent available until expiry; a successful write consumes it. Denial consumes consent without creating a code. Regression tests cover simulated write rollback, concurrent reuse, revocation and direct internal issue without consent. Actual deployed storage acceptance and exact candidate CI remain required. A response lost after commit still requires fresh consent. Session and device revocation do not terminate already completed disclosures. Payment pipeline remains sandbox-only, unconnected.
- No live billing, deployment, DNS changes, production merges, or feature activation authorized by this review.

Private beta approval must include hostname, independent secrets, cohort, exact candidate, rollback and explicit test-only scope. Do not deploy until the dependency audit and candidate CI are reviewed.
