# Public Roadmap

Features listed under **Planned** are not implemented and should not be assumed available until released and verified against official provider specifications.

## Released / Tagged

### `v0.1.0` — Backend Core & Razorpay Adapter (Tagged `v0.1.0`)
- `@shaivik-upi/core`: domain contracts, state machine, routing, orchestration, and `InMemoryPaymentStore`
- `@shaivik-upi/upi`: canonical UPI channel model (`GPAY`, `PHONEPE`, `PAYTM`, `BHIM`, `OTHER_UPI`, `UPI_QR`) and QR display policy
- `@shaivik-upi/security`: timing-safe crypto helpers, dedicated checkout tokens, AES-256-GCM cipher (HKDF `v2:`, legacy CBC disabled by default), SSRF-hardened HTTP helper, redacted logger, security alerts
- `@shaivik-upi/provider-razorpay`: native `fetch` + `node:crypto` Razorpay adapter + `getRazorpayOrderOptions`
- `@shaivik-upi/express`: optional Express 4/5 adapter
- `examples/express-razorpay`: TEST-mode integration example

### `v0.2.0` — Flutter Client SDK Foundation (Release Candidate — Pre-publication)
- `mobile/flutter/` (`shaivik_upi`): client-only Flutter SDK foundation with zero third-party runtime dependencies
- Server-authoritative status polling, sealed `PaymentResult` outcomes, duplicate-callback guard, backend secret-leak rejection, and credential/PII redaction
- `MethodChannel` bridge contract (`in.shaivik.upi/bridge`) with conservative iOS hosted-checkout-only defaults
- Mock-only Flutter example, documentation, GitHub templates, `CODEOWNERS`, and Flutter CI verification

## Planned (Not Yet Implemented)

### `v0.3.0` — Persistence & Native Mobile Bridges (Target)
- Optional PostgreSQL / Prisma / TypeORM implementations of `PaymentStore`
- Bundled Android (Kotlin) & iOS (Swift) host bridge plugin implementations for `in.shaivik.upi/bridge`
- Custom pinned TLS `HttpTransport` example for mobile apps

### Future Milestones
- **Additional Payment Processors** (only after live sandbox verification against official APIs):
  - Cashfree Payments PG adapter
  - PhonePe PG adapter
  - Paytm PG adapter
- **Kotlin Multiplatform SDK:** Shared models and backend client under `mobile/kotlin-multiplatform/`
- **Observability:** OpenTelemetry tracing hooks and standalone webhook retry scheduler package
