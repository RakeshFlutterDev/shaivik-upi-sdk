# Payment Verification Guide

Never trust client-side checkout callbacks alone. Shaivik UPI SDK enforces a three-layer verification pipeline:

1. **Constant-Time HMAC Signature Check:** Verifies `HMAC-SHA256(keySecret, `${orderId}|${paymentId}`)` using `crypto.timingSafeEqual`.
2. **Server-Authoritative Status Fetch:** Queries Razorpay `GET /v1/payments/{paymentId}` from your server.
3. **Strict Field Matching:** Confirms `order_id`, minor-unit `amount`, and ISO `currency` all match the stored payment order before transitioning to `SUCCESS`.

## Webhooks & Reconciliation

- Incoming webhooks are verified against the **raw body bytes** with `crypto.timingSafeEqual`.
- Each webhook carries a deterministic `eventId` stored in `PaymentStore.hasWebhookEvent()` / `recordWebhookEvent()` to prevent replay/duplicate processing.
- For payments stuck in `INITIATED` or `PROCESSING`, call `orchestrator.reconcilePayment(paymentId)` to fetch the authoritative provider state.
