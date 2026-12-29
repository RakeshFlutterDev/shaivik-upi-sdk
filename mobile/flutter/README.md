# shaivik_upi (Flutter Client SDK)

Client-only Flutter SDK foundation for **server-authoritative UPI payment flows**.

> **Status:** `v0.1.0` foundation (not published to `pub.dev`).  
> **Dependencies:** Flutter SDK only (zero third-party runtime dependencies).

## Security Boundary

- **Flutter SDK (`shaivik_upi`):** Requests sessions from your merchant backend, launches provider-approved checkout/UPI intent flows, handles cancellation and duplicate callbacks, polls payment status, and surfaces `VerifiedPaymentSuccess` **only** when your backend explicitly reports `status == SUCCESS` and `serverVerified == true`.
- **Your Merchant Backend (e.g., `@shaivik-upi/*`):** Holds all processor API keys, webhook secrets, encryption keys, and database credentials; creates orders; verifies signatures and webhooks; issues refunds; and performs reconciliation.

Never embed Razorpay secrets, webhook secrets, encryption keys, or database credentials in a Flutter app.

## Platform Behavior Summary

| Platform | Hosted Checkout | Direct UPI Intent | UPI App Detection |
| --- | --- | --- | --- |
| **Android** | Supported (host bridge required) | Supported only via provider-approved `upi://` URI & host bridge | Supported only through approved Android APIs & host bridge |
| **iOS** | Supported (host bridge / approved browser flow) | **Not promised / restricted** | **Not supported** |
| **Other** | Not configured | Not supported | Not supported |

No direct PhonePe, Google Pay, Paytm, or BHIM processor integrations are included.

## Usage

See [docs/flutter-integration.md](../../docs/flutter-integration.md), [docs/mobile-security.md](../../docs/mobile-security.md), [docs/platform-limitations.md](../../docs/platform-limitations.md), and [example/lib/main.dart](./example/lib/main.dart).

```bash
flutter pub get
dart format --set-exit-if-changed .
flutter analyze
flutter test
```
