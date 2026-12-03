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
