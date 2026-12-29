import express from "express";
import {
  InMemoryPaymentStore,
  PaymentOrchestrator,
  PaymentProviderRouter,
} from "@shaivik-upi/core";
import {
  createPaymentRouter,
  createRazorpayWebhookHandler,
  paymentErrorHandler,
} from "@shaivik-upi/express";
import { RazorpayPaymentProvider } from "@shaivik-upi/provider-razorpay";
import { createCheckoutTokenService } from "@shaivik-upi/security";

const keyId = process.env.RAZORPAY_KEY_ID ?? "";
const keySecret = process.env.RAZORPAY_KEY_SECRET ?? "";
const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET ?? "";
const checkoutTokenSecret = process.env.CHECKOUT_TOKEN_SECRET ?? "";
const environment = process.env.PAYMENT_ENVIRONMENT === "LIVE" ? "LIVE" : "TEST";

const store = new InMemoryPaymentStore();
const router = new PaymentProviderRouter().register(
  new RazorpayPaymentProvider({
    keyId,
    keySecret,
    webhookSecret,
    environment,
    merchantName: process.env.MERCHANT_NAME ?? "Example Merchant",
  }),
);

const orchestrator = new PaymentOrchestrator({ store, router });
const checkoutTokens = createCheckoutTokenService({ secret: checkoutTokenSecret });

const app = express();

// Mount webhook with raw body BEFORE express.json()
app.post(
  "/webhooks/razorpay",
  express.raw({ type: "application/json" }),
  createRazorpayWebhookHandler({ orchestrator, environment }),
);

app.use(express.json());
app.use(
  "/payments",
  createPaymentRouter({
    orchestrator,
    defaultEnvironment: environment,
    checkoutTokens,
    applicationId: "example-app",
  }),
);

app.use(paymentErrorHandler);

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`Example payment server listening on http://localhost:${port}`);
});
