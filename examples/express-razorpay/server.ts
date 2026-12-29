import express from "express";
import {
  InMemoryPaymentStore,
  PaymentOrchestrator,
  PaymentProviderRouter,
} from "@shaivik-upi/core";
import {
  createPaymentApiAuthMiddleware,
  createPaymentRouter,
  createRazorpayWebhookHandler,
  paymentErrorHandler,
} from "@shaivik-upi/express";
import { RazorpayPaymentProvider } from "@shaivik-upi/provider-razorpay";
import { createCheckoutTokenService, verifySecretHash } from "@shaivik-upi/security";

/**
 * TEST-MODE INTEGRATION EXAMPLE ONLY.
 * Supply your own Razorpay TEST credentials via environment variables.
 * Do not use real LIVE credentials with InMemoryPaymentStore.
 */
const keyId = process.env.RAZORPAY_KEY_ID ?? "rzp_test_placeholder";
const keySecret = process.env.RAZORPAY_KEY_SECRET ?? "placeholder_test_secret";
const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET ?? "placeholder_webhook_secret";
const checkoutTokenSecret =
  process.env.CHECKOUT_TOKEN_SECRET ?? "placeholder_checkout_token_secret_32b";

const demoApiKey = process.env.DEMO_API_KEY ?? "demo_test_api_key";
const demoApiSecretHash = process.env.DEMO_API_SECRET_HASH ?? "";

const store = new InMemoryPaymentStore();
const router = new PaymentProviderRouter().register(
  new RazorpayPaymentProvider({
    keyId,
    keySecret,
    webhookSecret,
    environment: "TEST",
    merchantName: process.env.MERCHANT_NAME ?? "Example Test Merchant",
  }),
);

const orchestrator = new PaymentOrchestrator({ store, router });
const checkoutTokens = createCheckoutTokenService({ secret: checkoutTokenSecret });

const apiAuthMiddleware = createPaymentApiAuthMiddleware({
  authenticate: async (apiKey, apiSecret) => {
    if (!demoApiSecretHash) {
      throw new Error("Configure DEMO_API_SECRET_HASH (SHA-256 hex) to protect write endpoints.");
    }
    if (apiKey !== demoApiKey || !verifySecretHash(apiSecret, demoApiSecretHash)) {
      throw new Error("Unauthorized");
    }
    return { appId: "example-test-app" };
  },
});

const app = express();

// 1. Mount Razorpay webhook with raw body BEFORE express.json()
app.post(
  "/webhooks/razorpay",
  express.raw({ type: "application/json" }),
  createRazorpayWebhookHandler({ orchestrator, environment: "TEST" }),
);

// 2. JSON body parsing for payment API routes
app.use(express.json());
app.use(
  "/payments",
  createPaymentRouter({
    orchestrator,
    defaultEnvironment: "TEST",
    apiAuthMiddleware,
    checkoutTokens,
    applicationId: "example-test-app",
  }),
);

// 3. Structured error handler (maps PaymentError cleanly without leaking internals)
app.use(paymentErrorHandler);

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`[TEST MODE] Example payment server listening on http://localhost:${port}`);
});
