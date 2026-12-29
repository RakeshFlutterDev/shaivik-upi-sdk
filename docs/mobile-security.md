# Mobile Security Model

## Core Rules

1. **Zero secrets on device:** Never bundle Razorpay API keys/secrets, webhook secrets, encryption keys, or database credentials inside Flutter/Android/iOS builds.
2. **Server-authoritative finality:** Client app-switch returns and checkout dismiss events **never** prove payment succeeded. Only `VerifiedPaymentSuccess` (returned strictly when your backend responds with `status: "SUCCESS"` and `serverVerified: true`) represents settled payment.
3. **Fail-closed secret guard:** `PaymentSession.fromJson` immediately throws `ShaivikUpiException(invalidResponse)` if a misconfigured backend returns fields such as `keySecret`, `webhookSecret`, `encryptionKey`, or `apiSecret`.
4. **HTTPS enforcement:** Both `HttpMerchantBackendClient` and `PaymentSession` reject non-HTTPS URLs (except explicit `TEST` + `allowInsecureLocalhostInTest` loopback hosts) and reject URLs containing embedded userinfo credentials.
5. **Credential & PII redaction:** `ShaivikUpiException` messages and `redactSensitiveData()` automatically redact secret keys, `Bearer`/`Basic` tokens, Razorpay-shaped key prefixes, emails, and phone numbers.
6. **Duplicate callback protection:** `ShaivikUpiClient.registerExternalCompletion` rejects duplicate completion callbacks for the same `paymentId`.
7. **Idempotent retries only:** `HttpMerchantBackendClient` retries transient failures only on idempotent `GET` status checks — never blindly retrying `POST` session creation.
