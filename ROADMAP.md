# Roadmap

## Implemented (`v0.1.0`)

- Core payment contracts, state machine, routing, orchestration, and in-memory store
- UPI channel model (`GPAY`, `PHONEPE`, `PAYTM`, `BHIM`, `OTHER_UPI`, `UPI_QR`)
- Security toolkit (SSRF guard, AES-256-GCM cipher, checkout tokens, redacted logger, constant-time crypto)
- Razorpay payment processor adapter (`@shaivik-upi/provider-razorpay`)
- Optional Express adapter (`@shaivik-upi/express`)

## Planned (Post-`v0.1.0`)

- **Additional Payment Processors** (only shipped after sandbox verification against official APIs):
  - Cashfree Payments PG adapter
  - PhonePe PG adapter
  - Paytm PG adapter
- **Persistence Adapters:** Optional PostgreSQL / Prisma / TypeORM implementations of `PaymentStore`.
- **Mobile SDKs:** Flutter and Kotlin Multiplatform client helpers (`mobile/`).
- **Observability:** OpenTelemetry tracing hooks and structured webhook retry scheduler package.
