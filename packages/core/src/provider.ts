import type {
  PaymentEnvironment,
  PaymentMethod,
  PaymentStatus,
  RefundStatus,
} from "./statuses.js";

export interface ProviderCapabilities {
  upiIntent: boolean;
  dynamicQr: boolean;
  refunds: boolean;
  partialRefunds: boolean;
  webhooks: boolean;
}

export interface PaymentCustomer {
  name?: string;
  email?: string;
  phone?: string;
}

export interface CreatePaymentInput {
  paymentId: string;
  /** Amount in major currency units (e.g., 499.50 INR). */
  amount: number;
  currency?: string;
  referenceId?: string;
  description?: string;
  customer?: PaymentCustomer;
  metadata?: Record<string, unknown>;
}

export interface CreatePaymentResult {
  providerOrderId: string;
  providerKeyId?: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  raw?: unknown;
}

export interface CreateIntentContext {
  providerOrderId?: string;
  amount?: number;
  currency?: string;
  merchantName?: string;
  description?: string;
  customer?: PaymentCustomer;
  referenceId?: string;
}

export interface CreateIntentResult {
  channel: string;
  paymentMethod: PaymentMethod;
  paymentChannel: string;
  provider: string;
  providerOrderId: string;
  mode: string;
  preferredAppScheme?: string;
  intentUrl?: string | null;
  checkoutConfig?: Record<string, unknown>;
  qrSupported: boolean;
  raw?: unknown;
}

export interface VerifyPaymentInput {
  providerOrderId: string;
  providerPaymentId: string;
  signature: string;
  expectedAmount?: number;
  expectedCurrency?: string;
}

export interface PaymentStatusResult {
  status: PaymentStatus;
  providerPaymentId?: string;
  amount?: number;
  currency?: string;
  method?: PaymentMethod | string | null;
  paymentChannel?: string | null;
  failureReason?: string;
  raw?: unknown;
}

export interface VerifyPaymentResult extends PaymentStatusResult {
  verified: boolean;
  providerPaymentId: string;
}

export interface RefundInput {
  providerPaymentId: string;
  amount: number;
  currency?: string;
  reason?: string;
  notes?: Record<string, unknown>;
}

export interface RefundResult {
  providerRefundId: string;
  status: RefundStatus;
  amount: number;
  currency: string;
  raw?: unknown;
}

export interface VerifiedWebhookEvent {
  eventId: string;
  eventType: string;
  status: PaymentStatus | null;
  providerOrderId?: string;
  providerPaymentId?: string;
  providerRefundId?: string;
  amount?: number;
  currency?: string;
  method?: PaymentMethod | string | null;
  paymentChannel?: string | null;
  failureReason?: string;
  raw: unknown;
}

/**
 * Provider-independent payment processor contract.
 */
export interface PaymentProvider {
  readonly providerName: string;
  readonly environment: PaymentEnvironment;
  readonly capabilities: ProviderCapabilities;

  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  createIntent(
    paymentId: string,
    channel: string,
    context?: CreateIntentContext,
  ): Promise<CreateIntentResult>;
  verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult>;
  getPaymentStatus(providerPaymentId: string): Promise<PaymentStatusResult>;
  getOrderPayments?(providerOrderId: string): Promise<PaymentStatusResult | null>;
  refund(input: RefundInput): Promise<RefundResult>;
  verifyWebhook(
    payload: Buffer | string,
    signature: string,
  ): Promise<VerifiedWebhookEvent>;
}
