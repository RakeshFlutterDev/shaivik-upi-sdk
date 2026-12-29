# @shaivik-upi/express

Optional Express (`>= 4.18 || >= 5`) adapter for Shaivik UPI SDK:
- `createPaymentApiAuthMiddleware`
- `createRazorpayWebhookHandler` (mount with `express.raw({ type: "application/json" })`)
- `createPaymentRouter` (create, verify, refund, reconcile)
- `paymentErrorHandler`

See the [root repository README](https://github.com/RakeshFlutterDev/shaivik-upi-sdk#readme) for full documentation.
