# Razorpay Setup Guide

## 1. Environment Isolation

`RazorpayPaymentProvider` strictly enforces environment-to-key matching:

- `environment: "TEST"` rejects keys starting with `rzp_live_`.
- `environment: "LIVE"` rejects keys starting with `rzp_test_`.

Always pass credentials explicitly from your application's secret manager or configuration loader. The SDK never reads `process.env.RAZORPAY_*` directly.

```ts
import { RazorpayPaymentProvider } from "@shaivik-upi/provider-razorpay";

const provider = new RazorpayPaymentProvider({
  keyId: config.razorpayKeyId,
  keySecret: config.razorpayKeySecret,
  webhookSecret: config.razorpayWebhookSecret,
  environment: "TEST",
  merchantName: "Your Merchant Name",
  timeoutMs: 8000,
});
```

## 2. Dynamic UPI QR Notes

- `createQr()` creates a **single-use, fixed-amount** Razorpay UPI QR (`type: "upi_qr"`, `usage: "single_use"`, `fixed_amount: true`).
- Real UPI QR scanning is **unavailable** in Razorpay Test Mode; use `getCheckoutDisplayMode()` from `@shaivik-upi/upi` to render the appropriate test-mode notice.

## 3. Webhooks

Mount your webhook route with `express.raw({ type: "application/json" })` so the exact raw request body `Buffer` is passed into HMAC-SHA256 verification.
