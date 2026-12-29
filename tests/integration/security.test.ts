import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  AesGcmCipher,
  PaymentSecurityAlertService,
  computeIdempotencyPayloadHash,
  createCheckoutTokenService,
  createPaymentLogger,
  isValidRedirectUrl,
  isValidWebhookTargetUrl,
  resolveSafeHttpTarget,
  sanitizeLogValue,
} from "@shaivik-upi/security";

test("checkout token rejects tampering, expiry, and scope mismatches", () => {
  const tokens = createCheckoutTokenService({ secret: "a".repeat(48) });
  const payment = {
    paymentId: "pay_test_123",
    applicationId: "app_test_123",
    environment: "TEST" as const,
  };
  const token = tokens.sign(payment);
  assert.equal(tokens.verify(token, payment), true);
  assert.equal(tokens.verify(`${token}tampered`, payment), false);
  assert.equal(tokens.verify(undefined, payment), false);
  assert.equal(tokens.verify("not-a-token", payment), false);
  assert.equal(tokens.verify(token, { ...payment, paymentId: "other" }), false);
  assert.equal(tokens.verify(token, { ...payment, applicationId: "other" }), false);
  assert.equal(tokens.verify(token, { ...payment, environment: "LIVE" }), false);
  const expired = tokens.sign({ ...payment, ttlSeconds: -1 });
  assert.equal(tokens.verify(expired, payment), false);
});

test("checkout token rejects weak signing secrets", () => {
  assert.throws(
    () => createCheckoutTokenService({ secret: "short" }),
    /at least 32 characters/i,
  );
});

test("safe HTTP target rejects private and metadata address literals", async () => {
  for (const address of [
    "127.0.0.1",
    "0.0.0.0",
    "10.0.0.1",
    "172.16.0.1",
    "192.168.0.1",
    "169.254.169.254",
    "::1",
  ]) {
    await assert.rejects(
      () =>
        resolveSafeHttpTarget(
          new URL(`http://${address.includes(":") ? `[${address}]` : address}/`),
        ),
      /private|loopback|restricted/i,
    );
  }
});

test("redirect and webhook URL validators block dangerous schemes and userinfo bypass", () => {
  assert.equal(
    isValidRedirectUrl("https://shop.example/return", ["https://shop.example"], {
      environment: "LIVE",
    }),
    true,
  );
  assert.equal(
    isValidRedirectUrl("https://shop.example@evil.test/return", ["https://shop.example"], {
      environment: "LIVE",
    }),
    false,
  );
  assert.equal(
    isValidRedirectUrl("javascript:alert(1)", ["https://shop.example"], {
      environment: "TEST",
    }),
    false,
  );
  assert.equal(
    isValidWebhookTargetUrl("http://127.0.0.1:4000/hook", { environment: "LIVE" }),
    false,
  );
  assert.equal(
    isValidWebhookTargetUrl("http://127.0.0.1:4000/hook", {
      environment: "TEST",
      allowLocalInTest: true,
    }),
    true,
  );
});

test("AesGcmCipher encrypts v2 payloads, supports key rotation, and disables legacy CBC by default", () => {
  const secretV1 = "1".repeat(40);
  const secretV2 = "2".repeat(40);

  const cipherV1 = new AesGcmCipher({ primarySecret: secretV1 });
  const encryptedV1 = cipherV1.encrypt("secret-value-123");
  assert.equal(cipherV1.isV2(encryptedV1), true);
  assert.equal(cipherV1.decrypt(encryptedV1), "secret-value-123");

  const cipherRotated = new AesGcmCipher({
    primarySecret: secretV2,
    legacySecret: secretV1,
  });
  assert.equal(cipherRotated.decrypt(encryptedV1), "secret-value-123");

  const fakeIv = crypto.randomBytes(16).toString("hex");
  const fakeCbc = crypto.randomBytes(16).toString("hex");
  assert.throws(
    () => cipherV1.decrypt(`${fakeIv}:${fakeCbc}`),
    /Legacy AES-CBC decryption is disabled/i,
  );
});

test("logger redacts secrets and masks email and phone PII", () => {
  const sanitized = sanitizeLogValue({
    keySecret: "super_secret_value",
    authorization: "Basic xyz",
    signature: "abc123",
    email: "alice@example.com",
    phone: "+919876543210",
    paymentId: "pay_123",
  }) as Record<string, unknown>;

  assert.equal(sanitized.keySecret, "[REDACTED]");
  assert.equal(sanitized.authorization, "[REDACTED]");
  assert.equal(sanitized.signature, "[REDACTED]");
  assert.equal(sanitized.email, "a***@example.com");
  assert.equal(sanitized.phone, "******3210");
  assert.equal(sanitized.paymentId, "pay_123");

  const captured: Array<Record<string, unknown>> = [];
  const logger = createPaymentLogger({ sink: (entry) => captured.push(entry) });
  const alerts = new PaymentSecurityAlertService({ logger });
  const result = alerts.record("amount_mismatch", { provider: "RAZORPAY" });
  assert.equal(result.alerted, true);
  assert.equal(captured.length, 1);
});

test("idempotency payload hash changes when amount or currency changes", () => {
  const h1 = computeIdempotencyPayloadHash({ amount: 100, currency: "INR" });
  const h2 = computeIdempotencyPayloadHash({ amount: 100.0, currency: "inr" });
  const h3 = computeIdempotencyPayloadHash({ amount: 101, currency: "INR" });
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});
