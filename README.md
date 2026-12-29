# Shaivik UPI SDK

An independent, strict-TypeScript, ES-module payment SDK for Node.js (`>= 22`) focused on **server-authoritative UPI payment verification**, **clean provider abstraction**, and **defense-in-depth security**.

> **Status:** `v0.1.0` (Pre-publication — awaiting final ownership/license approval and release review).  
> **Implemented processor:** Razorpay (`@shaivik-upi/provider-razorpay`).  
> **UPI payment channels (not processors):** Google Pay (`GPAY`), PhonePe (`PHONEPE`), Paytm (`PAYTM`), BHIM (`BHIM`), Other UPI (`OTHER_UPI`), and Dynamic UPI QR (`UPI_QR`).

---

## Packages

| Package | Purpose | Runtime Dependencies |
| --- | --- | --- |
| `@shaivik-upi/core` | Domain statuses, `PaymentError`, state machine, provider & store interfaces, `PaymentProviderRouter`, `PaymentOrchestrator`, `InMemoryPaymentStore` | None (Node built-ins only) |
| `@shaivik-upi/upi` | `UpiPaymentProvider` contract, `UPI_CHANNELS`, normalization, VPA channel inference, checkout QR display policy | `@shaivik-upi/core` |
| `@shaivik-upi/security` | Timing-safe HMAC helpers, dedicated checkout access tokens, AES-256-GCM cipher, SSRF-hardened HTTP helper (DNS pinning), redacted logger, security alerts, URL/redirect/webhook validators, idempotency hash | `@shaivik-upi/core` |
| `@shaivik-upi/provider-razorpay` | Razorpay processor adapter (native `fetch` + `node:crypto`): orders, UPI intent checkout config, single-use dynamic QR, payment verification, order/QR status polling, refunds, webhook signature verification, client checkout options helper | `@shaivik-upi/core`, `@shaivik-upi/upi`, `@shaivik-upi/security` |
| `@shaivik-upi/express` | Optional Express adapter: API credential auth middleware, raw-body webhook handler, payment/checkout/status/confirm/refund routes | `@shaivik-upi/*`, peerDep `express >= 4.18 \|\| >= 5` |

## Feature Matrix

### Implemented (`v0.1.0`)
- Payment order creation & validation
- Server-authoritative payment signature + status/amount/currency verification
- Razorpay webhook HMAC-SHA256 verification (constant-time) & duplicate event protection
- Single-use dynamic UPI QR & UPI intent checkout config generation (Razorpay)
- Full and partial refund operations with in-memory concurrency guard
- Payment reconciliation (`reconcilePayment`)
- Idempotency key payload hashing
- Strict `TEST` / `LIVE` environment isolation (including Razorpay key prefix check)
- SSRF-hardened outbound HTTP helper with DNS pinning
- Secret & PII log redaction
- AES-256-GCM encryption at rest (legacy CBC disabled by default)
- Dedicated HMAC checkout access tokens (no cross-key fallback)

### Planned (Not Implemented in `v0.1.0`)
- Cashfree Payments PG adapter
- PhonePe PG adapter
- Paytm PG adapter
- Bundled Android/iOS native plugin binaries for `mobile/flutter` (the pure Flutter client foundation `shaivik_upi` is implemented with an injectable `MethodChannel` bridge)
- Kotlin Multiplatform mobile SDK (`mobile/`)
- Database-specific store adapters (PostgreSQL / TypeORM / Prisma)

### Mobile Client Foundation (`mobile/flutter/`)
- `shaivik_upi` (`v0.1.0` foundation, not published to `pub.dev`) — client-only Flutter SDK enforcing server-verified payment outcomes via your merchant backend. See [mobile/flutter/README.md](./mobile/flutter/README.md).

## Quick Start

```bash
npm install
npm run build
npm run lint
npm test
```

See [examples/express-razorpay](./examples/express-razorpay) for a minimal runnable integration using explicit configuration and an in-memory store.

## Documentation

- [Architecture](./docs/architecture.md)
- [API Reference](./docs/api-reference.md)
- [Razorpay Setup Guide](./docs/razorpay-setup.md)
- [Payment Verification Guide](./docs/payment-verification.md)
- [Provider Capability Matrix](./docs/provider-capabilities.md)
- [Security Policy](./SECURITY.md)
- [Roadmap](./ROADMAP.md)

## Security Principles

- **Explicit configuration only:** No implicit `process.env.RAZORPAY_*` reads inside SDK packages.
- **No hidden test mocks:** Production adapters never switch to mock responses based on `NODE_ENV`.
- **Constant-time verification:** All signature and secret-hash checks use `crypto.timingSafeEqual`.
- **Separate cryptographic keys:** Checkout access tokens and at-rest encryption never share fallback secrets.

## License

Licensed under the [Apache License 2.0](./LICENSE).
