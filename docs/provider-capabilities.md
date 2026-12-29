# Provider Capability Matrix

| Processor | Status | UPI Intent | Dynamic Single-Use QR | Refunds | Partial Refunds | Webhooks |
| --- | --- | --- | --- | --- | --- | --- |
| **Razorpay** (`@shaivik-upi/provider-razorpay`) | **Implemented (`v0.1.0`)** | Yes | Yes (LIVE) | Yes | Yes | Yes (HMAC-SHA256) |
| Cashfree PG | Planned | — | — | — | — | — |
| PhonePe PG | Planned | — | — | — | — | — |
| Paytm PG | Planned | — | — | — | — | — |

## Supported UPI Channels (via Processor)

| Channel Code | Description |
| --- | --- |
| `GPAY` | Google Pay |
| `PHONEPE` | PhonePe |
| `PAYTM` | Paytm |
| `BHIM` | BHIM |
| `OTHER_UPI` | Other UPI apps |
| `UPI_QR` | Dynamic payment-bound UPI QR |
