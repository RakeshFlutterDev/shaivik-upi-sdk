# Changelog

All notable changes to `shaivik_upi` will be documented in this file.

## 0.1.0 - Unreleased

### Added
- Initial client-only Flutter SDK foundation (`shaivik_upi`).
- Strongly typed, null-safe models (`PaymentRequest`, `PaymentSession`, `PaymentResponse`, `PaymentStatus`, `PaymentFailure`, `PaymentResult`, `UpiChannel`).
- Merchant backend contract (`MerchantBackendClient`) and `HttpMerchantBackendClient` with injectable transport, HTTPS enforcement, timeout, response-size cap, and retry policy.
- Platform capability detection & `MethodChannelShaivikUpiBridge` with safe handling for Android UPI intent availability and iOS hosted-checkout-only restrictions.
- `ShaivikUpiClient` enforcing server-verified final payment results via backend status polling and duplicate-callback protection.
- Secret/PII redaction utility and defensive session check rejecting leaked backend secret fields.
- Zero third-party runtime dependencies (only the Flutter SDK).
- Example app using a mock backend and unit/platform-mock tests.
