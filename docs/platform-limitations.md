# Platform Limitations (Android & iOS)

## Android

- **Hosted checkout:** Supported once the host app attaches a native handler for `in.shaivik.upi/bridge` (`launchHostedCheckout`, e.g., Chrome Custom Tabs or provider-approved checkout).
- **UPI intent:** Supported only when the payment processor provides an approved `upi://` URI and the host app handles `launchUpiIntent` safely (returning control on completion or cancellation).
- **Installed UPI app detection:** Android 11+ restricts package visibility; host apps must declare supported `<queries>` entries in `AndroidManifest.xml`. If no UPI app is available, the SDK falls back to hosted checkout when available.

## iOS

- **Hosted checkout:** Primary supported flow via provider-approved browser / hosted checkout (`SFSafariViewController` or approved SDK).
- **Direct UPI intent:** **Not promised** and disabled by default in `PlatformCapabilities.iosDefault`. iOS restricts arbitrary UPI intent launching and app enumeration (`LSApplicationQueriesSchemes` limits).
- **Installed UPI app detection:** Disabled on iOS; `detectInstalledUpiChannels()` always returns an empty list.

## Unsupported Flows in `v0.1.0`

- Direct PhonePe PG, Google Pay, Paytm PG, or BHIM processor integrations.
- Client-side HMAC signature verification.
- Bundled native Kotlin/Swift plugin binaries (host apps wire the documented `MethodChannel` contract; Kotlin Multiplatform remains planned post-`v0.1.0`).
- Web (`dart:io` HTTP transport requires a custom `HttpTransport` on Flutter Web).
