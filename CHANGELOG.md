# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - Unreleased

### Added
- `mobile/flutter/` (`shaivik_upi` `v0.1.0` foundation): client-only Flutter SDK with strongly typed models, `MerchantBackendClient`, `HttpMerchantBackendClient`, `MethodChannelShaivikUpiBridge`, `ShaivikUpiClient`, secret/PII redaction, mock-only example, and 14 unit/platform tests.
- Mobile documentation: `docs/flutter-integration.md`, `docs/mobile-security.md`, `docs/platform-limitations.md`, and `mobile/flutter/README.md`.
- Community & governance files: `.github/CODEOWNERS`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/{bug_report.yml,feature_request.yml,config.yml}`.
- Flutter CI verification job (`flutter pub get`, `dart format --set-exit-if-changed .`, `flutter analyze`, `flutter test`) in `.github/workflows/ci.yml`.
- Updated `README.md`, `ROADMAP.md`, and `SECURITY.md` for public release readiness.

## [0.1.0] - 2026-12-29

### Added
- `@shaivik-upi/core`: `PaymentError`, canonical payment statuses, state machine, `PaymentProvider` interface, `PaymentStore` interface, `InMemoryPaymentStore`, `PaymentProviderRouter`, `PaymentOrchestrator`.
- `@shaivik-upi/upi`: `UpiPaymentProvider` interface, `UPI_CHANNELS` normalization, VPA handle inference, checkout QR display policy.
- `@shaivik-upi/security`: timing-safe HMAC & secret hash utilities, idempotency payload hashing, URL/redirect/webhook validation, SSRF-hardened `safeHttpRequest` with DNS pinning, dedicated `CheckoutTokenService`, `AesGcmCipher` (HKDF `v2:`, legacy CBC disabled by default), redacted logger, `PaymentSecurityAlertService`.
- `@shaivik-upi/provider-razorpay`: `RazorpayPaymentProvider` (native `fetch` + `node:crypto`), dynamic single-use QR, UPI intent checkout config, server-authoritative `verifyPayment`, order/QR status polling, refunds, webhook verification, and `getRazorpayOrderOptions` helper.
- `@shaivik-upi/express`: optional Express adapter for API auth, raw-body webhook handling, and core payment/checkout/refund routes.
- TEST-mode integration example in `examples/express-razorpay` and HTTP integration test suite (`17` tests).
- Per-package `README.md`, Apache 2.0 `LICENSE`, and GitHub Actions CI workflow (lint, typecheck, build, tests, `npm audit`, Gitleaks).
