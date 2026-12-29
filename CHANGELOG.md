# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - Unreleased

### Added
- `@shaivik-upi/core`: `PaymentError`, canonical payment statuses, state machine, `PaymentProvider` interface, `PaymentStore` interface, `InMemoryPaymentStore`, `PaymentProviderRouter`, `PaymentOrchestrator`.
- `@shaivik-upi/upi`: `UpiPaymentProvider` interface, `UPI_CHANNELS` normalization, VPA handle inference, checkout QR display policy.
- `@shaivik-upi/security`: timing-safe HMAC & secret hash utilities, idempotency payload hashing, URL/redirect/webhook validation, SSRF-hardened `safeHttpRequest` with DNS pinning, dedicated `CheckoutTokenService`, `AesGcmCipher` (legacy CBC disabled by default), redacted logger, `PaymentSecurityAlertService`.
- `@shaivik-upi/provider-razorpay`: `RazorpayPaymentProvider` (native `fetch` + `node:crypto`), dynamic single-use QR, UPI intent checkout config, server-authoritative `verifyPayment`, order/QR status polling, refunds, webhook verification, and `getRazorpayOrderOptions` helper.
- `@shaivik-upi/express`: optional Express adapter for API auth, raw-body webhook handling, and core payment/checkout/refund routes.
- Minimal runnable example in `examples/express-razorpay`.
- GitHub Actions CI workflow (lint, typecheck, build, tests, `npm audit`, Gitleaks).
