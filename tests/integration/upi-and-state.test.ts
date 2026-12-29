import assert from "node:assert/strict";
import test from "node:test";
import {
  PAYMENT_STATUSES,
  assertValidPaymentTransition,
  canTransitionPaymentStatus,
} from "@shaivik-upi/core";
import { getRazorpayOrderOptions } from "@shaivik-upi/provider-razorpay";
import {
  UPI_CHANNELS,
  getCheckoutDisplayMode,
  inferUpiChannelFromVpa,
  normalizeUpiChannel,
} from "@shaivik-upi/upi";

test("UPI channel normalization and VPA inference map apps as channels", () => {
  assert.equal(normalizeUpiChannel("google_pay"), UPI_CHANNELS.GPAY);
  assert.equal(normalizeUpiChannel("PHONEPE"), UPI_CHANNELS.PHONEPE);
  assert.equal(normalizeUpiChannel("paytm"), UPI_CHANNELS.PAYTM);
  assert.equal(normalizeUpiChannel("bhim"), UPI_CHANNELS.BHIM);
  assert.equal(normalizeUpiChannel("qr"), UPI_CHANNELS.UPI_QR);
  assert.equal(normalizeUpiChannel("other"), UPI_CHANNELS.OTHER_UPI);

  assert.equal(inferUpiChannelFromVpa("user@okaxis"), UPI_CHANNELS.GPAY);
  assert.equal(inferUpiChannelFromVpa("user@ybl"), UPI_CHANNELS.PHONEPE);
  assert.equal(inferUpiChannelFromVpa("user@paytm"), UPI_CHANNELS.PAYTM);
  assert.equal(inferUpiChannelFromVpa("user@upi"), UPI_CHANNELS.BHIM);
  assert.equal(inferUpiChannelFromVpa("user@unknownbank"), UPI_CHANNELS.OTHER_UPI);
});

test("checkout QR display policy distinguishes test simulation from real QR", () => {
  const testMode = getCheckoutDisplayMode({
    environment: "TEST",
    capabilities: { testSimulationAvailable: true },
  });
  assert.equal(testMode.isTestMode, true);
  assert.equal(testMode.showTestSimulation, true);
  assert.equal(testMode.showRealQr, false);
  assert.ok(testMode.testModeMessage);

  const liveMode = getCheckoutDisplayMode({
    environment: "LIVE",
    capabilities: { dynamicQrAvailable: true, realQrScanAvailable: true },
  });
  assert.equal(liveMode.isTestMode, false);
  assert.equal(liveMode.showRealQr, true);
  assert.equal(liveMode.testModeMessage, null);
});

test("payment state machine rejects invalid transitions", () => {
  assert.equal(
    canTransitionPaymentStatus(PAYMENT_STATUSES.INITIATED, PAYMENT_STATUSES.SUCCESS),
    true,
  );
  assert.equal(
    canTransitionPaymentStatus(PAYMENT_STATUSES.EXPIRED, PAYMENT_STATUSES.SUCCESS),
    false,
  );
  assert.throws(
    () => assertValidPaymentTransition(PAYMENT_STATUSES.REFUNDED, PAYMENT_STATUSES.SUCCESS),
    /Invalid payment status transition/i,
  );
});

test("getRazorpayOrderOptions validates keys and integer minor units", () => {
  assert.deepEqual(
    getRazorpayOrderOptions({
      data: {
        key_id: "rzp_test_order_account",
        order_id: "order_subscription",
        amount: 134700,
        currency: "INR",
      },
    }),
    {
      key: "rzp_test_order_account",
      order_id: "order_subscription",
      amount: 134700,
      currency: "INR",
    },
  );

  assert.deepEqual(
    getRazorpayOrderOptions({
      keyId: "rzp_test_legacy",
      razorpayOrderId: "order_legacy",
      amount: 49900,
      currency: "INR",
    }),
    {
      key: "rzp_test_legacy",
      order_id: "order_legacy",
      amount: 49900,
      currency: "INR",
    },
  );

  for (const key_id of [undefined, "", "   "]) {
    assert.throws(
      () =>
        getRazorpayOrderOptions({
          data: { key_id, order_id: "order_1", amount: 49900, currency: "INR" },
        }),
      /server did not return a Razorpay key/,
    );
  }

  const base = { key_id: "rzp_test_valid", order_id: "order_valid", amount: 49900, currency: "INR" };
  for (const invalid of [{ order_id: "" }, { amount: 0 }, { amount: 1.5 }, { currency: "" }]) {
    assert.throws(() => getRazorpayOrderOptions({ ...base, ...invalid }), /incomplete order/);
  }
});
