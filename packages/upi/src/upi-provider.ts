import type { CreateIntentContext, PaymentProvider, PaymentStatusResult } from "@shaivik-upi/core";
import type { UpiChannel } from "./channels.js";

export interface CreateQrResult {
  providerQrId: string;
  paymentMethod: "UPI";
  paymentChannel: UpiChannel;
  provider: string;
  qrImageUrl: string | null;
  qrPayload: string | null;
  status: string;
  expiresAt: string | null;
  raw?: unknown;
}

/**
 * Processor-independent UPI payment provider contract extending PaymentProvider.
 * Dynamic QR codes must always be payment-bound and single-use.
 */
export interface UpiPaymentProvider extends PaymentProvider {
  createQr(paymentId: string, context?: CreateIntentContext): Promise<CreateQrResult>;
  getQrPayments?(providerQrId: string): Promise<PaymentStatusResult | null>;
}
