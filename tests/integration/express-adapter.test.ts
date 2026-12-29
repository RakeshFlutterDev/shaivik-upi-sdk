import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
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
import { createCheckoutTokenService, hashSecret, verifySecretHash } from "@shaivik-upi/security";

const KEY_ID = "rzp_test_express123";
const KEY_SECRET = "express_test_secret_not_real";
const WEBHOOK_SECRET = "express_webhook_secret_not_real";
const API_KEY = "test_app_key";
const API_SECRET = "test_app_secret";
const API_SECRET_HASH = hashSecret(API_SECRET);

function signPayment(orderId: string, paymentId: string): string {
  return crypto.createHmac("sha256", KEY_SECRET).update(`${orderId}|${paymentId}`).digest("hex");
}

function signWebhook(body: string): string {
  return crypto.createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex");
}

test("Express adapter handles create order, verify, webhook, and refund end-to-end with mocked Razorpay", async () => {
  const mockFetch: typeof globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith("/orders") && init?.method === "POST") {
      return new Response(JSON.stringify({ id: "order_exp_1", amount: 50000, currency: "INR" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (u.endsWith("/payments/pay_exp_1")) {
      return new Response(
        JSON.stringify({
          id: "pay_exp_1",
          order_id: "order_exp_1",
          amount: 50000,
          currency: "INR",
          status: "captured",
          method: "upi",
          vpa: "user@okaxis",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (u.endsWith("/payments/pay_exp_1/refund")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as { amount: number };
      return new Response(
        JSON.stringify({
          id: "rfnd_exp_1",
          amount: body.amount,
          currency: "INR",
          status: "processed",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response("{}", { status: 404 });
  };

  const store = new InMemoryPaymentStore();
  const router = new PaymentProviderRouter().register(
    new RazorpayPaymentProvider({
      keyId: KEY_ID,
      keySecret: KEY_SECRET,
      webhookSecret: WEBHOOK_SECRET,
      environment: "TEST",
      merchantName: "Express Test",
      httpFetch: mockFetch,
    }),
  );
  const orchestrator = new PaymentOrchestrator({ store, router });
  const checkoutTokens = createCheckoutTokenService({ secret: "c".repeat(40) });

  const app = express();
  app.post(
    "/webhooks/razorpay",
    express.raw({ type: "application/json" }),
    createRazorpayWebhookHandler({ orchestrator, environment: "TEST" }),
  );
  app.use(express.json());
  app.use(
    "/payments",
    createPaymentRouter({
      orchestrator,
      defaultEnvironment: "TEST",
      checkoutTokens,
      applicationId: "test-app",
      apiAuthMiddleware: createPaymentApiAuthMiddleware({
        authenticate: async (key, secret) => {
          if (key !== API_KEY || !verifySecretHash(secret, API_SECRET_HASH)) {
            throw new Error("Unauthorized");
          }
          return { key };
        },
      }),
    }),
  );
  app.use(paymentErrorHandler);

  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Missing auth fails with 401
    const unauth = await fetch(`${baseUrl}/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: 500, currency: "INR" }),
    });
    assert.equal(unauth.status, 401);

    // 2. Create order
    const createRes = await fetch(`${baseUrl}/payments`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Api-Key": API_KEY,
        "X-Api-Secret": API_SECRET,
        "Idempotency-Key": "exp-idem-1",
      },
      body: JSON.stringify({ amount: 500, currency: "INR", referenceId: "exp-ref-1" }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as {
      data: { paymentId: string; providerOrderId: string; checkoutToken?: string };
    };
    assert.equal(created.data.providerOrderId, "order_exp_1");
    assert.ok(created.data.checkoutToken);

    // 3. Invalid signature rejected with 400
    const badVerify = await fetch(`${baseUrl}/payments/${created.data.paymentId}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        providerOrderId: "order_exp_1",
        providerPaymentId: "pay_exp_1",
        signature: "0".repeat(64),
      }),
    });
    assert.equal(badVerify.status, 400);

    // 4. Valid verification succeeds
    const verifyRes = await fetch(`${baseUrl}/payments/${created.data.paymentId}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        providerOrderId: "order_exp_1",
        providerPaymentId: "pay_exp_1",
        signature: signPayment("order_exp_1", "pay_exp_1"),
      }),
    });
    assert.equal(verifyRes.status, 200);
    const verified = (await verifyRes.json()) as { data: { status: string; paymentChannel: string } };
    assert.equal(verified.data.status, "SUCCESS");
    assert.equal(verified.data.paymentChannel, "GPAY");

    // 5. Raw-body webhook verification + duplicate replay check
    const rawWebhook = JSON.stringify({
      id: "evt_exp_1",
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_exp_1",
            order_id: "order_exp_1",
            amount: 50000,
            currency: "INR",
            status: "captured",
            method: "upi",
          },
        },
      },
    });
    const wh1 = await fetch(`${baseUrl}/webhooks/razorpay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Razorpay-Signature": signWebhook(rawWebhook),
      },
      body: rawWebhook,
    });
    assert.equal(wh1.status, 200);
    const wh1Json = (await wh1.json()) as { duplicate: boolean };
    assert.equal(wh1Json.duplicate, false);

    const wh2 = await fetch(`${baseUrl}/webhooks/razorpay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Razorpay-Signature": signWebhook(rawWebhook),
      },
      body: rawWebhook,
    });
    assert.equal(wh2.status, 200);
    const wh2Json = (await wh2.json()) as { duplicate: boolean };
    assert.equal(wh2Json.duplicate, true);

    // 6. Refund request
    const refundRes = await fetch(`${baseUrl}/payments/${created.data.paymentId}/refunds`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Api-Key": API_KEY,
        "X-Api-Secret": API_SECRET,
        "Idempotency-Key": "exp-refund-1",
      },
      body: JSON.stringify({ amount: 250, reason: "Partial refund test" }),
    });
    assert.equal(refundRes.status, 201);
    const refunded = (await refundRes.json()) as {
      data: { paymentStatus: string; refundedAmount: number };
    };
    assert.equal(refunded.data.paymentStatus, "PARTIALLY_REFUNDED");
    assert.equal(refunded.data.refundedAmount, 250);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
