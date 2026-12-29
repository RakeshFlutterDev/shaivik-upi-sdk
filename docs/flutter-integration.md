# Flutter Integration Guide (`shaivik_upi`)

## Responsibilities Split

| Layer | Responsibilities |
| --- | --- |
| **Merchant Backend** | Holds processor credentials, creates payment orders/sessions, verifies signatures & webhooks server-side, checks amount/currency/order ID, issues refunds, reconciles stuck payments, returns `serverVerified: true` **only** after authoritative verification. |
| **Flutter App (`shaivik_upi`)** | Collects payment request (`amountMinor` in integer minor units), requests a session from the merchant backend, launches hosted checkout or provider-approved Android UPI intent, handles cancellation/unavailable apps, guards duplicate callbacks, and polls backend status. |

## Connecting Your Backend

Implement `MerchantBackendClient` or use `HttpMerchantBackendClient`:

```dart
final config = ShaivikUpiConfig(
  environment: ShaivikUpiEnvironment.test,
  requestTimeout: const Duration(seconds: 15),
  retryPolicy: RetryPolicy(maxAttempts: 3),
  pollingPolicy: PollingPolicy(
    interval: const Duration(seconds: 2),
    timeout: const Duration(seconds: 60),
    maxAttempts: 15,
  ),
);

final backend = HttpMerchantBackendClient(
  baseUri: Uri.parse('https://payments.example.com'),
  config: config,
);

final client = ShaivikUpiClient(
  backendClient: backend,
  platformBridge: MethodChannelShaivikUpiBridge(),
  config: config,
);
```

## Native Host Bridge (`in.shaivik.upi/bridge`)

`MethodChannelShaivikUpiBridge` invokes three optional host methods and fails safely (`unsupported` / `[]`) when no native handler is attached:

- `detectInstalledUpiApps` (Android only) → `List<String>` of canonical channel names (`GPAY`, `PHONEPE`, `PAYTM`, `BHIM`, `OTHER_UPI`).
- `launchHostedCheckout` (`{ url: String }`) → `'returned' | 'cancelled' | 'unsupported'`.
- `launchUpiIntent` (`{ url: String }`, Android only) → `'returned' | 'cancelled' | 'app_unavailable' | 'unsupported'`.

## Test-Mode Setup & Production Checklist

**Test mode:**
- Use `ShaivikUpiEnvironment.test` and mock/sandbox backend endpoints.
- Keep `allowInsecureLocalhostInTest: false` unless testing against `http://localhost`, `127.0.0.1`, or `10.0.2.2`.
- Never ship real credentials in example apps or tests.

**Production checklist:**
- Switch backend and Flutter config to `LIVE` over HTTPS only.
- Ensure backend verifies signatures + fetches authoritative provider status before returning `serverVerified: true`.
- Configure Android package visibility (`<queries>`) only for approved UPI packages you actually support.
- Wire a production hosted-checkout browser/tab launcher (e.g., Custom Tabs / `SFSafariViewController`) on the native bridge.
- Monitor `PaymentPendingVerification` results via backend reconciliation and push/email receipts.
