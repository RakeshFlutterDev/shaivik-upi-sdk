# Shaivik UPI SDK

A modular, strict-TypeScript & Flutter SDK ecosystem for **server-authoritative UPI payment verification**, **clean processor abstraction**, and **defense-in-depth security**.

- **Implemented payment processor:** Razorpay (`@shaivik-upi/provider-razorpay`)
- **UPI payment channels (not processors):** `GPAY`, `PHONEPE`, `PAYTM`, `BHIM`, `OTHER_UPI`, `UPI_QR`
- **Client SDK:** `shaivik_upi` (`mobile/flutter/`) — client-only, zero processor secrets on device
- **License:** [Apache License 2.0](./LICENSE)

> **Release status:** Pre-publication (`v0.1.0` backend tagged internally; `v0.2.0` Flutter foundation prepared). Packages are not yet published to `npm` or `pub.dev`.

## Packages

### Backend (Node.js `>= 22`, TypeScript ESM)

| Package | Purpose | Third-Party Runtime Deps |
| --- | --- | --- |
| `@shaivik-upi/core` | `PaymentError`, statuses, state machine, provider & store contracts, `PaymentProviderRouter`, `PaymentOrchestrator`, `InMemoryPaymentStore` | None |
| `@shaivik-upi/upi` | `UpiPaymentProvider` contract, `UPI_CHANNELS` normalization, VPA inference, checkout QR display policy | None |
| `@shaivik-upi/security` | Timing-safe HMAC & secret hashes, dedicated checkout tokens, AES-256-GCM cipher (HKDF `v2:`), SSRF-hardened `safeHttpRequest` (DNS pinning), redacted logger, security alerts | None |
| `@shaivik-upi/provider-razorpay` | Razorpay adapter (native `fetch` + `node:crypto`): orders, UPI intent config, single-use dynamic QR, server-authoritative verification, order/QR polling, refunds, webhooks | None |
| `@shaivik-upi/express` | Optional Express adapter: API auth middleware, raw-body Razorpay webhook handler, create/verify/refund/reconcile routes | Peer: `express >= 4.18 \|\| >= 5` |

### Mobile Client (`mobile/flutter/`)

| Package | Purpose | Third-Party Runtime Deps |
| --- | --- | --- |
| `shaivik_upi` | Client-only Flutter SDK foundation: typed models, `MerchantBackendClient`, `HttpMerchantBackendClient`, `MethodChannel` platform bridge, polling, redaction | None (`flutter` SDK only) |

## Implemented vs. Planned

### Implemented
- Order creation & validation, server-authoritative payment verification, raw-body webhook HMAC verification & replay protection, full/partial refunds, reconciliation, idempotency payload hashing, `TEST`/`LIVE` key-prefix isolation, SSRF protection, secret/PII redaction, AES-256-GCM encryption (legacy CBC disabled by default), dedicated checkout access tokens
- Razorpay processor adapter + optional Express adapter + mocked Express example (`examples/express-razorpay`)
- Client-only Flutter SDK foundation (`shaivik_upi`) with mock example (`mobile/flutter/example`)

### Planned (Not Implemented)
- Cashfree PG, PhonePe PG, and Paytm PG processor adapters
- Bundled Android/iOS native plugin binaries for `in.shaivik.upi/bridge`
- Kotlin Multiplatform mobile SDK
- Database-specific `PaymentStore` adapters (PostgreSQL / Prisma / TypeORM)

## Quick Start

```bash
# Backend packages
npm ci
npm run build
npm run lint
npm test

# Flutter client SDK
cd mobile/flutter
flutter pub get
dart format --set-exit-if-changed .
flutter analyze
flutter test
```

## Documentation

- [Architecture](./docs/architecture.md)
- [API Reference](./docs/api-reference.md)
- [Razorpay Setup Guide](./docs/razorpay-setup.md)
- [Payment Verification Guide](./docs/payment-verification.md)
- [Provider Capability Matrix](./docs/provider-capabilities.md)
- [Flutter Integration Guide](./docs/flutter-integration.md)
- [Mobile Security Model](./docs/mobile-security.md)
- [Platform Limitations (Android & iOS)](./docs/platform-limitations.md)
- [Roadmap](./ROADMAP.md) | [Security Policy](./SECURITY.md) | [Contributing](./CONTRIBUTING.md) | [Support](./SUPPORT.md)

## Security Principles

- **Zero implicit credential loading:** No `process.env.RAZORPAY_*` reads in backend packages; zero secrets in Flutter.
- **No hidden mocks:** Tests inject `httpFetch` / `HttpTransport` explicitly rather than switching on `NODE_ENV`.
- **Constant-time verification:** All HMAC signatures and secret hashes use `crypto.timingSafeEqual`.
- **Key separation:** Checkout access token signing secrets and encryption keys never fall back to one another.
- **Server-authoritative finality:** Client callbacks never determine payment success; only backend verification settles payments.

## License

Licensed under the [Apache License 2.0](./LICENSE).
