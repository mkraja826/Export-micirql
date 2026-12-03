# Commercial subscription lifecycle (provider-neutral, disabled)

The subscription store accepts authoritative snapshots only from a future trusted server-side payment adapter. It does not accept browser callbacks, client price claims, or raw webhook data. No checkout or webhook endpoint is enabled.

The existing usage feature flag remains false. Pricing and quota limits are provisional. Paid access requires a mapped provider price, an account-bound subscription, and a current paid-through date. Cancellation scheduled for period end preserves paid access until expiry; past due, refund, dispute, or immediate cancellation removes paid entitlement. Usage counters are not reset by plan changes.

## Provider integration acceptance requirements

1. Select a provider after confirming supported merchant jurisdiction, settlement, recurring payments, taxes, fees, and refund requirements.
2. Create checkout server-side from approved prices; bind the provider subscription to the authenticated account using server-owned records. Never trust customer-provided metadata as proof of ownership.
3. Verify the provider's raw-body webhook signature before parsing, enforce replay/freshness protections according to provider documentation, and reconcile the event against the provider API. Verify merchant account, payment state, exact price, currency, and paid-through date.
4. Serialize reconciliations per subscription and issue monotonic revisions from trusted durable state. Raw event timestamps are not sufficient ordering evidence.
5. Apply verified snapshots atomically with entitlement updates. Duplicate and stale revisions must not create or renew access.
6. Provide a secure replacement-subscription workflow, handling old subscription events without allowing stale events to restore access. The current store supports one bound subscription per account and does not implement replacement.
7. Test provider sandbox renewals, failures, cancellation, refunds, disputes, concurrent events, and account isolation before enabling checkout. Add reconciliation for missed webhooks and operational alerts.
8. Do not collect card details directly. Keep secrets in deployment secret storage and logs free of payment credentials.

The current revision includes only internal lifecycle methods and read-only status. It is not payment processing or actual provider signature verification.

## Razorpay candidate adapter (Build 42)

Razorpay is the first candidate, subject to merchant approval, fee confirmation and recurring-payment eligibility. The adapter uses Web Crypto to verify the signature over bounded raw notification bytes, verifies the configured merchant account, and returns only reconciliation hints and a body digest. The event ID header is not itself authenticated by the body signature; durable deduplication is still required. The payment lookup is restricted to test keys and a fixed provider host, exact expected invoice, amount and currency, captured status and absence of refunds. No entitlement is granted, no webhook route is exposed, and no live keys are accepted by this component.

Official references:
- https://razorpay.com/docs/webhooks/validate-test/
- https://razorpay.com/docs/api/payments/fetch-with-id/
- https://razorpay.com/subscriptions/

Next: merchant sandbox setup, server-owned checkout/subscription and invoice binding, authoritative paid-period reconciliation, durable replay handling, dispute reconciliation, and complete test-mode lifecycle acceptance. Do not expose the notification handler as a payment activation endpoint. Payment capture alone does not prove a particular subscription period is paid. Keep production billing disabled until approval and live integration review.

## Checkout registry and event queue (Build 43)

Internal sandbox components only. CheckoutBindings must use a single trusted registry namespace to enforce cross-account uniqueness. Its server-owned catalog maps approved SKUs to provider plan IDs and fixed minor-unit amounts/currencies. Intents last 15 minutes; pending retries reuse their intent. Bind only the actual server-created provider subscription response. Invoice bindings reject amount/currency conflicts and cross-subscription reuse. No provider checkout creation, invoice lookup, or entitlement activation is performed. Registry capacity is provisionally 1,000 accounts and 24 invoices per subscription; expired intents, replacement subscriptions, long-lived invoice retention, and orphaned provider subscriptions need an operational recovery policy.

PaymentEventQueue keys notifications by the authenticated body digest rather than the unsigned event ID header. The provisional intake/retention window is 30 days, capacity 1,000 events, lease 60 seconds, maximum five attempts with backoff. Completed records may be swept; unresolved events remain for manual review. There is not yet a queue consumer, alarm, or webhook endpoint. A lease prevents stale queue completion but does not by itself fence external entitlement mutations. The future reconciler must ensure serialized authoritative state fetches and revision-fenced entitlement application, including crash recovery across the registry and account stores. Do not derive paid-through dates from webhook timestamps, client input or payment capture alone.

## Sandbox reconciliation (Build 44)

The test-mode reader fetches the bound subscription, checks its active period and plan, and finds exactly one matching fully paid invoice on a bounded first page of the subscription's invoice collection. It checks the captured payment against that invoice, amount and currency. Missing or ambiguous current-period evidence, nonactive subscriptions and refunds require manual review. The worker records only sandbox evidence and uses the queue lease to fence completion. The invoice registry write is idempotent across retries; it is not atomic with the queue write, and a crash requires re-reading provider state. No production entitlement key is written. Disputes, historical refunds, pagination, scheduled changes, provider state races, subscription replacement and real sandbox acceptance are still unresolved. There is no public webhook route or automatic worker scheduling.

API references: https://razorpay.com/docs/api/payments/subscriptions/fetch-subscription-id and https://razorpay.com/docs/api/payments/subscriptions/fetch-invoices .

## Sandbox checkout creation (Build 65)

The internal createRazorpaySandboxCheckout factory now performs a read-only provider plan check against a trusted catalog, then reserves exactly one creation attempt in the shared checkout registry before calling the subscription creation API. It requires test-mode key syntax, an explicitly injected transport, a trusted operator invocation and confirmTestCreation=true. The flag is an internal guard, not proof of operator identity. There is no public route, UI, SDK payment collection, provider credential provisioning or automatic invocation. The implementation uses one monthly billing interval and three sandbox cycles, quantity one, customer notifications off, and a random checkout-intent note for later reconciliation. These are provisional test choices, not approved customer pricing or commercial terms.

Only a matching newly created, unpaid subscription response can be bound. A timeout, malformed response, provider error or storage failure after reserving creation requires manual review; the creating/manual_review states block automatic retries even after intent expiry. This avoids blind duplicate POSTs but deliberately sacrifices automatic recovery. Provider-side exactly-once creation is not guaranteed. A trusted operator recovery procedure must verify the actual test merchant subscription and note before clearing or resolving an uncertain reservation. The response does not expose a payment link or authorize an entitlement.

The injected transport and catalog must be trusted; key syntax alone does not prove merchant identity or real sandbox isolation. Tests use fixture responses and transactional in-memory storage, including concurrency, wrong amount, live-key rejection and ambiguous outcomes. Real Razorpay sandbox setup and acceptance, merchant approval, checkout UI, provider-state reconciliation for refunds/disputes, secure orphan recovery, replacement subscription lifecycle and live entitlement application remain pending. No new production billing flag or endpoint has been enabled.

Official API references:
- https://razorpay.com/docs/api/payments/subscriptions/create-subscription/
- https://razorpay.com/docs/api/payments/subscriptions/create-plan/

## Sandbox interrupted-checkout recovery (Build 66)

The operator-only recovery adapter can adopt a known existing unpaid test subscription after a lost creation response or interrupted local write. It requires the original owner and random intent ID, a separately identified provider subscription ID and explicit test recovery confirmation. At least 60 seconds must have elapsed since reservation. It reads the provider plan and subscription using fixed GET endpoints and test credentials, verifies the exact catalog, subscription ID, intent note, creation time, three monthly cycles, unpaid created state and notification setting, then atomically binds the original intent and reverse index. Concurrent recovery cannot reassign the subscription across accounts. The original creation reservation cannot be cleared by failed lookup, missing evidence or mere expiry. No new subscription is created and no entitlement is granted.

This is deliberately narrow recovery, not a provider-side uniqueness proof or an automatic orphan search. An operator must independently identify the correct sandbox merchant and subscription; a provider note alone is not proof of identity. Paid, active, cancelled or ambiguous subscriptions remain manual review. If a provider response changes between lookup and binding, later payment reconciliation must independently verify authoritative state. There is no automatic clearing of a reservation if the subscription was never created. The 60-second minimum is provisional and is not a guarantee that a stalled transport has stopped.

Tests use fixture provider responses, transactional storage and real binding logic. Live sandbox merchant acceptance, verified orphan discovery, operator authentication, subscription replacement, refund/dispute processing and checkout UI are still pending. No production changes or provider calls were made.

## Refund and dispute safeguards (Build 67)

The signature verifier now recognizes payment.dispute.* events in addition to existing two-segment event names. It extracts only bounded refund/dispute IDs and payment references from the authenticated body, with conflicting payment references rejected for routing. The durable event queue retains those hints. Refund and dispute events go to manual review even when a subscription ID is present; they cannot complete the normal paid-period reconciliation path or be marked positively reconciled. Missing references remain review items, not evidence of a successful payment.

The internal read-only test-mode adverse reader verifies the payment against trusted existing subscription and invoice bindings and fetches the exact refund or dispute by ID. It checks entity IDs, payment association, amounts and currency. Only bounded normalized evidence is returned. It never creates a refund, accepts a dispute, clears risk, changes an entitlement or closes a queue item. A closed, won or failed provider event alone is insufficient to clear all risk. The operator must obtain registry records independently; neither arbitrary client data nor a signed event by itself proves ownership.

Fixtures cover authenticated three-segment dispute events, conflicts, manual-review enforcement, provider mismatches and read-only lookup. The reader is not wired to automatic payment-to-invoice discovery or a durable operator workflow, and does not scan for historical or unreported adverse events. Real sandbox acceptance, full refund/dispute history reconciliation, live entitlement suspension/restoration policy and replacement subscriptions remain pending. No live credentials or provider requests were used.

Provider references:
- https://razorpay.com/docs/api/refunds/fetch-with-id/
- https://razorpay.com/docs/api/disputes/
- https://razorpay.com/docs/webhooks/disputes/

## Terminal cancellation and replacement (Build 68)

The provider-neutral account subscription store now supports atomic replacement of an authoritatively cancelled subscription only after its recorded paid-through date has expired. The trusted caller must verify new subscription ownership independently and present the exact old revision and identifier. The previous identifier is tombstoned, the new subscription starts pending/free, and usage counters are preserved. Cancelled subscriptions cannot transition back to active via a later revision. A bounded lifetime history of 24 replacements per account prevents unbounded tombstone growth; reaching the cap requires an operator policy, not silent removal.

The separate sandbox checkout registry can retire a verified cancelled subscription while retaining its historical binding and reverse index. Retired subscriptions cannot be used for renewal or rebound to another account. The operator-only cancellation reader uses test credentials, a trusted injected transport and read-only provider lookup to check the exact subscription, plan, intent note, ended_at, absence of scheduled changes and absence of a future reported period end. It does not initiate a provider cancellation. A null provider current_end is not proof that no independently recorded paid period remains, so this registry-only step must not be treated as permission to discard an account entitlement or launch an automatic replacement. The existing account replacement primitive independently requires expiration of the recorded paid-through date.

These are separate internal primitives, not an integrated cross-store replacement coordinator. Real sandbox acceptance, coordinated crash recovery, provider-side cancellation/update requests, outstanding paid-period/refund/dispute review, proration and commercial upgrade/downgrade UI remain pending. Tests use transactional fixture storage and mocked provider responses. No live provider calls or production activation.

Reference: https://razorpay.com/docs/api/payments/subscriptions/fetch-subscription-id/

## Customer subscription overview (Build 69)

The existing authenticated account dashboard now shows a responsive, read-only subscription panel with current plan, subscription state, accepted and remaining reports, request usage, UTC reset date, allowance progress and recorded paid-through date when applicable. The panel uses an allowlisted presentation schema and rejects malformed or inconsistent usage/subscription responses instead of displaying misleading plan information. A failed usage lookup displays an unavailable state without disabling the rest of the dashboard. The existing login/session checks and no-store response policy are preserved. No third-party scripts, payment links, checkout forms, provider secrets or billing actions are introduced.

The current gateway obtains usage and subscription status in separate reads; if an intervening lifecycle change produces a mismatch, the panel asks for a refresh rather than claiming a consistent entitlement. The new display is not a transactional billing snapshot. Unit and authenticated-route tests cover free usage, exhausted allowances, cancellation scheduling, injected data, anonymous access and degraded usage lookup. Real mobile visual/accessibility acceptance and live sandbox checkout are pending. No production flags changed. The integrated payment/replacement coordinator and payment activation remain release blockers.
