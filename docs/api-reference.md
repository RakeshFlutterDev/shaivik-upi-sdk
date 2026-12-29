# API Reference (v0.1.0)

## `@shaivik-upi/core`

- `PaymentError(message, { statusCode?, code?, cause? })`
- `PAYMENT_STATUSES`, `PAYMENT_PROVIDERS`, `PAYMENT_ENVIRONMENTS`, `PAYMENT_METHODS`, `REFUND_STATUSES`, `WEBHOOK_DELIVERY_STATUSES`, `SUPPORTED_CURRENCIES`
- `normalizePaymentMethod(value)`
- `canTransitionPaymentStatus(from, to)`, `assertValidPaymentTransition(from, to)`, `isTerminalPaymentStatus(status)`
- `PaymentProvider` (interface)
- `PaymentStore`, `PaymentRecord`, `RefundRecord`, `WebhookEventRecord` (interfaces)
- `InMemoryPaymentStore` (dev/test reference implementation)
- `PaymentProviderRouter`, `SAFE_PRE_INITIATION_FALLBACK_CODES`, `isSafePreInitiationError(err)`
- `PaymentOrchestrator` (`createPayment`, `verifyPayment`, `handleWebhook`, `refundPayment`, `reconcilePayment`)

## `@shaivik-upi/upi`

- `UPI_CHANNELS`, `normalizeUpiChannel(value)`, `inferUpiChannelFromVpa(vpa)`
- `UpiPaymentProvider` (interface extending `PaymentProvider`)
- `getCheckoutDisplayMode({ environment, capabilities })`

## `@shaivik-upi/security`

- `generatePaymentId()`, `generateRefundId()`, `generateApiKey(env)`, `generateSecret(prefix)`, `generateDeliveryId()`
- `hashSecret(secret)`, `hashIp(ip)`, `verifySecretHash(secret, expectedHash)` (timing-safe)
- `computeIdempotencyPayloadHash({ amount, currency, referenceId, paymentMethod })`
- `validateTimestampSkew(ts, maxSkewSeconds?)`, `validatePaymentAmountPrecision(amount)`, `validateMetadataPayload(metadata, options?)`
- `roundMoney(value)`, `toMinorUnits(amount)`, `maskSecret(value)`
- `isLocalOrPrivateHost(hostname)`, `normalizeOrigin(url)`, `isValidRedirectUrl(url, allowedOrigins, options)`, `isValidWebhookTargetUrl(url, options)`, `appendPaymentIdToUrl(baseUrl, paymentId)`
- `signWebhookPayload(secret, timestamp, payloadString)`
- `createCheckoutTokenService({ secret })` → `{ sign, verify }`
- `AesGcmCipher({ primarySecret, legacySecret?, allowLegacyCbc? })` → `{ encrypt, decrypt, isV2 }`
- `resolveSafeHttpTarget(targetUrl)`, `safeHttpRequest(targetUrl, init, options)`
- `createPaymentLogger({ component?, silent?, sink? })`
- `PaymentSecurityAlertService`

## `@shaivik-upi/provider-razorpay`

- `RAZORPAY_CAPABILITIES`
- `RazorpayPaymentProvider({ keyId, keySecret, webhookSecret?, environment?, merchantName?, timeoutMs?, httpFetch? })`
- `getRazorpayOrderOptions(response)` (client checkout payload validator)

## `@shaivik-upi/express`

- `createPaymentApiAuthMiddleware({ authenticate })`
- `createPaymentRouter({ orchestrator, checkoutTokens?, apiAuthMiddleware? })`
- `createRazorpayWebhookHandler({ orchestrator, signatureHeader? })`
