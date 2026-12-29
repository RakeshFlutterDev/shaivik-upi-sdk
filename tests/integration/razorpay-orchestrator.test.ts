import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  InMemoryPaymentStore,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  PaymentError,
  PaymentOrchestrator,
  PaymentProviderRouter,
} from "@shaivik-upi/core";
import { RazorpayPaymentProvider } from "@shaivik-upi/provider-razorpay";

const KEY_ID = "rzp_test_unitkey123";
const KEY_SECRET = "unit_test_key_secret_not_real";
const WEBHOOK_SECRET = "unit_test_webhook_secret_not_real";

function signPayment(orderId: string, paymentId: string): string {
  return crypto.createHmac("sha256", KEY_SECRET).update(`${orderId}|${paymentId}`).digest("hex");
}

function signWebhook(body: string): string {
  return crypto.createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex");
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function setup(mockFetch: typeof globalThis.fetch) {
  const store = new InMemoryPaymentStore();
  const provider = new RazorpayPaymentProvider({
    keyId: KEY_ID,
    keySecret: KEY_SECRET,
    webhookSecret: WEBHOOK_SECRET,
    environment: "TEST",
    merchantName: "Test Store",
    httpFetch: mockFetch,
  });
  const router = new PaymentProviderRouter().register(provider);
  const orchestrator = new PaymentOrchestrator({ store, router });
  return { store, provider, router, orchestrator };
}

test("rejects TEST/LIVE key prefix mismatch and missing credentials", () => {
  assert.throws(
    () =>
      new RazorpayPaymentProvider({
        keyId: "rzp_live_abc",
        keySecret: "secret",
        environment: "TEST",
      }),
    /TEST key|LIVE key/i,
  );
  assert.throws(
    () =>
      new RazorpayPaymentProvider({
        keyId: "rzp_test_abc",
        keySecret: "secret",
        environment: "LIVE",
      }),
    /TEST key|LIVE key/i,
  );
  assert.throws(
    () =>
      new RazorpayPaymentProvider({
        keyId: "",
        keySecret: "",
        environment: "TEST",
      }),
    /required/i,
  );
});

test("creates order, verifies payment server-side, handles idempotency and refunds", async () => {
  const mockFetch: typeof globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith("/orders") && init?.method === "POST") {
      return jsonResponse({ id: "order_rzp_1", amount: 50000, currency: "INR" });
    }
    if (u.endsWith("/payments/pay_rzp_1")) {
      return jsonResponse({
        id: "pay_rzp_1",
        order_id: "order_rzp_1",
        amount: 50000,
        currency: "INR",
        status: "captured",
        method: "upi",
        vpa: "alice@okhdfcbank",
      });
    }
    if (u.endsWith("/payments/pay_rzp_1/refund")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as { amount: number };
      return jsonResponse({
        id: "rfnd_1",
        amount: body.amount,
        currency: "INR",
        status: "processed",
      });
    }
    return jsonResponse({ error: { description: "Unexpected route" } }, 404);
  };

  const { orchestrator } = setup(mockFetch);

  const created = await orchestrator.createPayment({
    provider: PAYMENT_PROVIDERS.RAZORPAY,
    environment: "TEST",
    amount: 500,
    currency: "INR",
    idempotencyKey: "idem-order-1",
    referenceId: "ref-1",
  });
  assert.equal(created.duplicate, false);
  assert.equal(created.payment.status, PAYMENT_STATUSES.INITIATED);
  assert.equal(created.payment.providerOrderId, "order_rzp_1");

  // Same idempotency key + same payload returns duplicate
  const dup = await orchestrator.createPayment({
    provider: PAYMENT_PROVIDERS.RAZORPAY,
    environment: "TEST",
    amount: 500,
    currency: "INR",
    idempotencyKey: "idem-order-1",
    referenceId: "ref-1",
  });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.payment.paymentId, created.payment.paymentId);

  // Same idempotency key + different amount rejected
  await assert.rejects(
    () =>
      orchestrator.createPayment({
        provider: PAYMENT_PROVIDERS.RAZORPAY,
        environment: "TEST",
        amount: 600,
        currency: "INR",
        idempotencyKey: "idem-order-1",
        referenceId: "ref-1",
      }),
    (err: unknown) => err instanceof PaymentError && err.code === "IDEMPOTENCY_KEY_REUSED",
  );

  // Verify payment with valid HMAC + matching server record
  const verified = await orchestrator.verifyPayment({
    paymentId: created.payment.paymentId,
    providerOrderId: "order_rzp_1",
    providerPaymentId: "pay_rzp_1",
    signature: signPayment("order_rzp_1", "pay_rzp_1"),
  });
  assert.equal(verified.status, PAYMENT_STATUSES.SUCCESS);
  assert.equal(verified.paymentChannel, "GPAY");

  // Partial refund
  const partial = await orchestrator.refundPayment({
    paymentId: created.payment.paymentId,
    amount: 200,
    reason: "Partial",
    idempotencyKey: "idem-refund-1",
  });
  assert.equal(partial.payment.status, PAYMENT_STATUSES.PARTIALLY_REFUNDED);
  assert.equal(partial.payment.refundedAmount, 200);

  // Over-refund rejected
  await assert.rejects(
    () =>
      orchestrator.refundPayment({
        paymentId: created.payment.paymentId,
        amount: 400,
      }),
    (err: unknown) => err instanceof PaymentError && err.code === "REFUND_EXCEEDS_BALANCE",
  );

  // Remaining refund transitions to REFUNDED
  const full = await orchestrator.refundPayment({
    paymentId: created.payment.paymentId,
    amount: 300,
  });
  assert.equal(full.payment.status, PAYMENT_STATUSES.REFUNDED);
  assert.equal(full.payment.refundedAmount, 500);
});

test("rejects invalid signature, amount mismatch, currency mismatch, and order ID mismatch", async () => {
  let serverPayment = {
    id: "pay_rzp_2",
    order_id: "order_rzp_2",
    amount: 25000,
    currency: "INR",
    status: "captured",
    method: "upi",
  };

  const { orchestrator } = setup(async (url) => {
    if (String(url).endsWith("/orders")) {
      return jsonResponse({ id: "order_rzp_2", amount: 25000, currency: "INR" });
    }
    return jsonResponse(serverPayment);
  });

  const { payment } = await orchestrator.createPayment({
    provider: PAYMENT_PROVIDERS.RAZORPAY,
    environment: "TEST",
    amount: 250,
    currency: "INR",
  });

  // Invalid signature
  await assert.rejects(
    () =>
      orchestrator.verifyPayment({
        paymentId: payment.paymentId,
        providerOrderId: "order_rzp_2",
        providerPaymentId: "pay_rzp_2",
        signature: "0".repeat(64),
      }),
    (err: unknown) => err instanceof PaymentError && err.code === "INVALID_SIGNATURE",
  );

  // Order ID mismatch (orchestrator check)
  await assert.rejects(
    () =>
      orchestrator.verifyPayment({
        paymentId: payment.paymentId,
        providerOrderId: "order_wrong",
        providerPaymentId: "pay_rzp_2",
        signature: signPayment("order_wrong", "pay_rzp_2"),
      }),
    (err: unknown) => err instanceof PaymentError && err.code === "ORDER_ID_MISMATCH",
  );

  // Amount mismatch from server
  serverPayment = { ...serverPayment, amount: 10000 };
  await assert.rejects(
    () =>
      orchestrator.verifyPayment({
        paymentId: payment.paymentId,
        providerOrderId: "order_rzp_2",
        providerPaymentId: "pay_rzp_2",
        signature: signPayment("order_rzp_2", "pay_rzp_2"),
      }),
    (err: unknown) => err instanceof PaymentError && err.code === "PAYMENT_MISMATCH",
  );

  // Currency mismatch from server
  serverPayment = { ...serverPayment, amount: 25000, currency: "USD" };
  await assert.rejects(
    () =>
      orchestrator.verifyPayment({
        paymentId: payment.paymentId,
        providerOrderId: "order_rzp_2",
        providerPaymentId: "pay_rzp_2",
        signature: signPayment("order_rzp_2", "pay_rzp_2"),
      }),
    (err: unknown) => err instanceof PaymentError && err.code === "PAYMENT_MISMATCH",
  );
});

test("handles webhook verification, duplicate webhook replay, failed payment, and reconciliation", async () => {
  const { orchestrator } = setup(async (url) => {
    const u = String(url);
    if (u.endsWith("/orders")) {
      return jsonResponse({ id: "order_rzp_3", amount: 10000, currency: "INR" });
    }
    if (u.endsWith("/payments/pay_rzp_3")) {
      return jsonResponse({
        id: "pay_rzp_3",
        order_id: "order_rzp_3",
        amount: 10000,
        currency: "INR",
        status: "failed",
        method: "upi",
        error_description: "Payment declined by bank",
      });
    }
    if (u.endsWith("/orders/order_rzp_3/payments")) {
      return jsonResponse({
        items: [
          {
            id: "pay_rzp_3",
            order_id: "order_rzp_3",
            amount: 10000,
            currency: "INR",
            status: "failed",
            method: "upi",
            error_description: "Payment declined by bank",
          },
        ],
      });
    }
    return jsonResponse({}, 404);
  });

  const { payment } = await orchestrator.createPayment({
    provider: PAYMENT_PROVIDERS.RAZORPAY,
    environment: "TEST",
    amount: 100,
    currency: "INR",
  });

  const rawBody = JSON.stringify({
    id: "evt_rzp_1",
    event: "payment.captured",
    payload: {
      payment: {
        entity: {
          id: "pay_rzp_3",
          order_id: "order_rzp_3",
          amount: 10000,
          currency: "INR",
          status: "captured",
          method: "upi",
          vpa: "bob@ybl",
        },
      },
    },
  });

  const first = await orchestrator.handleWebhook({
    provider: PAYMENT_PROVIDERS.RAZORPAY,
    environment: "TEST",
    rawBody,
    signature: signWebhook(rawBody),
  });
  assert.equal(first.duplicate, false);
  assert.equal(first.ignored, false);
  assert.equal(first.payment?.status, PAYMENT_STATUSES.SUCCESS);
  assert.equal(first.payment?.paymentChannel, "PHONEPE");

  const dup = await orchestrator.handleWebhook({
    provider: PAYMENT_PROVIDERS.RAZORPAY,
    environment: "TEST",
    rawBody,
    signature: signWebhook(rawBody),
  });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.ignored, true);

  // Invalid webhook signature rejected
  await assert.rejects(
    () =>
      orchestrator.handleWebhook({
        provider: PAYMENT_PROVIDERS.RAZORPAY,
        environment: "TEST",
        rawBody,
        signature: "f".repeat(64),
      }),
    (err: unknown) => err instanceof PaymentError && err.code === "INVALID_WEBHOOK_SIGNATURE",
  );

  // Reconciliation keeps SUCCESS terminal over stale failed attempt
  const reconciled = await orchestrator.reconcilePayment(payment.paymentId);
  assert.equal(reconciled.status, PAYMENT_STATUSES.SUCCESS);
});

test("maps provider timeout to PROVIDER_TIMEOUT", async () => {
  const { provider } = setup(async () => {
    const err = new Error("Request aborted");
    err.name = "TimeoutError";
    throw err;
  });

  await assert.rejects(
    () => provider.createPayment({ paymentId: "pay_timeout", amount: 100, currency: "INR" }),
    (err: unknown) => err instanceof PaymentError && err.code === "PROVIDER_TIMEOUT",
  );
});
