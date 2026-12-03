# AI client acceptance — Build 49

Target remote endpoint: https://tools.micirql.com/mcp/browser (not the existing legacy /mcp). Commercial feature flags remain disabled. This document is a test plan, not proof of live connectivity.

## OAuth client configuration

Use the exact approved callback URLs, verified for the actual connector registration mode:
- ChatGPT stable callback: https://chatgpt.com/connector_platform_oauth_redirect (RFC 9207 issuer identification mode).
- Claude callback: https://claude.ai/api/mcp/auth_callback.

For a controlled preview, configure BROWSER_MCP_REGISTRATION_REDIRECTS with only these exact callbacks if applicable to the selected client registration mode. Enable restricted DCR only in the approved test environment. Do not wildcard redirect destinations. ChatGPT also supports client ID metadata documents (CIMD); MiCirql does not yet implement CIMD or private_key_jwt, and must use DCR/public PKCE clients where supported. Claude may use a predefined public client ID. Do not claim that either client has connected until independently verified.

The authorization metadata advertises S256, exact issuer and authorization-response issuer support. The server supports the tools-only stateless JSON response subset of MCP versions 2025-03-26, 2025-06-18 and 2025-11-25. It does not implement the 2026 protocol revision, SSE streams or protocol sessions. Tools advertise OAuth scopes and read/write annotations. Missing credentials are challenged at HTTP level. Full tool-level OAuth scope step-up, CIMD and modern protocol acceptance remain unverified.

## Acceptance sequence (run separately in both clients)

1. Confirm discovery and DCR or approved static client registration.
2. Authenticate via Google/GitHub and resume consent; verify exact callback, issuer, PKCE and scopes.
3. List tools and check that authorization does not exceed consent.
4. Pair extension in a separate Chrome profile; queue a public test page inspection.
5. Verify no automatic navigation, separate collection/sharing approvals, and expected recipient identity.
6. Retrieve partial report, multi-page/viewport samples and usage as authorized; test unauthorized access from a second connection.
7. Verify token refresh, revocation, expired sessions, wrong callback and replay rejection.
8. Collect sanitized test evidence, not tokens or private page content.

## References

- https://developers.openai.com/plugins/build/auth
- https://developers.openai.com/plugins/deploy/connect-chatgpt
- https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
- https://modelcontextprotocol.io/specification/2025-11-25/basic/transports

No preview or production flag change is authorized by this document. Build 48 dedicated Chromium acceptance passed with a simulated account transport. Live AI client acceptance requires an approved HTTPS test deployment, actual provider OAuth configuration and client-side connection authorization.
