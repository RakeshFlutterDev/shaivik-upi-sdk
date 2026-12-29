import * as crypto from "node:crypto";
import { PaymentError, type PaymentEnvironment } from "@shaivik-upi/core";

export interface CheckoutTokenPayload {
  paymentId: string;
  applicationId: string;
  environment: PaymentEnvironment;
  ttlSeconds?: number;
}

export interface CheckoutTokenService {
  sign(payload: CheckoutTokenPayload): string;
  verify(
    token: unknown,
    expected: Omit<CheckoutTokenPayload, "ttlSeconds">,
  ): boolean;
}

const encodePart = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

const decodePart = (value: string): Record<string, unknown> =>
  JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Record<string, unknown>;

/**
 * Dedicated HMAC-SHA256 checkout access token service.
 * Enforces explicit signing secret (>= 32 chars) with zero cross-key fallback.
 */
export function createCheckoutTokenService(options: {
  secret: string;
}): CheckoutTokenService {
  const secret = String(options?.secret ?? "").trim();
  if (secret.length < 32) {
    throw new PaymentError(
      "Checkout token signing secret must be at least 32 characters.",
      { statusCode: 500, code: "CHECKOUT_TOKEN_SECRET_INVALID" },
    );
  }

  return {
    sign({ paymentId, applicationId, environment, ttlSeconds = 30 * 60 }) {
      const payload = encodePart({
        paymentId: String(paymentId),
        applicationId: String(applicationId),
        environment,
        action: "checkout",
        exp: Math.floor(Date.now() / 1000) + ttlSeconds,
      });
      const signature = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
      return `${payload}.${signature}`;
    },

    verify(token, { paymentId, applicationId, environment }) {
      if (typeof token !== "string") return false;
      const parts = token.split(".");
      if (parts.length !== 2) return false;
      const [payloadPart, signaturePart] = parts;
      if (!payloadPart || !signaturePart) return false;

      const expected = crypto.createHmac("sha256", secret).update(payloadPart).digest();
      const supplied = Buffer.from(signaturePart, "base64url");
      if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
        return false;
      }

      try {
        const payload = decodePart(payloadPart);
        return (
          payload.action === "checkout" &&
          typeof payload.exp === "number" &&
          payload.exp > Math.floor(Date.now() / 1000) &&
          String(payload.paymentId) === String(paymentId) &&
          String(payload.applicationId) === String(applicationId) &&
          String(payload.environment).toUpperCase() === environment.toUpperCase()
        );
      } catch {
        return false;
      }
    },
  };
}
