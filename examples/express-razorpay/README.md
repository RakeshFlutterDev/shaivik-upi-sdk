# Express + Razorpay Example (TEST Mode Only)

Minimal runnable example demonstrating:
1. **Order creation:** `POST /payments` (authenticated via `X-Api-Key` / `X-Api-Secret`, supports `Idempotency-Key`)
2. **Server-side payment verification:** `POST /payments/:paymentId/verify`
3. **Raw-body webhook verification:** `POST /webhooks/razorpay` (mounted with `express.raw({ type: "application/json" })`)
4. **Refund handling:** `POST /payments/:paymentId/refunds` (authenticated, supports `Idempotency-Key`)

> **Warning:** This example uses `InMemoryPaymentStore` and **TEST mode** placeholder configuration. Do not run with LIVE credentials or make real financial transactions in this example.

## Usage

```bash
cp ../../.env.example .env
# Populate TEST credentials and DEMO_API_SECRET_HASH (SHA-256 hex of your demo API secret)
npm run start
```

## Example Requests (Placeholder Values)

```bash
# 1. Create order (TEST mode)
curl -X POST http://localhost:3000/payments \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: <your-demo-api-key>" \
  -H "X-Api-Secret: <your-demo-secret>" \
  -H "Idempotency-Key: order-demo-001" \
  -d '{"amount": 500, "currency": "INR", "referenceId": "inv-001"}'

# 2. Verify payment server-side
curl -X POST http://localhost:3000/payments/<paymentId>/verify \
  -H "Content-Type: application/json" \
  -d '{"providerOrderId": "<orderId>", "providerPaymentId": "<rzpPaymentId>", "signature": "<hmacHex>"}'

# 3. Issue partial refund
curl -X POST http://localhost:3000/payments/<paymentId>/refunds \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: <your-demo-api-key>" \
  -H "X-Api-Secret: <your-demo-secret>" \
  -H "Idempotency-Key: refund-demo-001" \
  -d '{"amount": 200, "reason": "Customer requested partial refund"}'
```
