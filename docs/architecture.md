# Architecture

Shaivik UPI SDK uses strict TypeScript, ES modules, and dependency inversion so your payment logic never depends on a specific database, web framework, or payment processor.

## Package Dependency Graph

```mermaid
flowchart TB
  EXPRESS["@shaivik-upi/express\n(optional peer: express)"]
  RZP["@shaivik-upi/provider-razorpay\n(native fetch + node:crypto)"]
  UPI["@shaivik-upi/upi\n(UPI channels & QR policy)"]
  SEC["@shaivik-upi/security\n(HMAC, AES-GCM, SSRF, logger)"]
  CORE["@shaivik-upi/core\n(contracts, state machine, orchestrator)"]

  EXPRESS --> CORE
  EXPRESS --> SEC
  RZP --> CORE
  RZP --> UPI
  RZP --> SEC
  UPI --> CORE
  SEC --> CORE
```

## Processor vs. UPI Channel Model

- **Payment Processors** actually process funds, issue dynamic QRs, verify payments, and send webhooks. In `v0.1.0`, **Razorpay** is the only implemented processor.
- **UPI Channels** (`GPAY`, `PHONEPE`, `PAYTM`, `BHIM`, `OTHER_UPI`, `UPI_QR`) represent the customer's chosen UPI app or scan flow — they are **not** independent processors.

## Safe Fallback Policy

`PaymentProviderRouter` enforces that automatic fallback to a secondary provider is **only** allowed for pre-initiation error codes (`PROVIDER_CREDENTIALS_MISSING`, `PROVIDER_AUTH_FAILED`, `PROVIDER_UNAVAILABLE`, `PROVIDER_NOT_IMPLEMENTED`, `UNSUPPORTED_PROVIDER`). Timeouts (`PROVIDER_TIMEOUT`) and post-initiation errors never auto-fallback, preventing duplicate charges.
