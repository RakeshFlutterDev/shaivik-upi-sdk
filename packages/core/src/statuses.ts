export const PAYMENT_STATUSES = Object.freeze({
  CREATED: "CREATED",
  INITIATED: "INITIATED",
  PROCESSING: "PROCESSING",
  SUCCESS: "SUCCESS",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
  EXPIRED: "EXPIRED",
  PARTIALLY_REFUNDED: "PARTIALLY_REFUNDED",
  REFUNDED: "REFUNDED",
} as const);

export type PaymentStatus = (typeof PAYMENT_STATUSES)[keyof typeof PAYMENT_STATUSES];

export const PAYMENT_PROVIDERS = Object.freeze({
  RAZORPAY: "RAZORPAY",
  CASHFREE: "CASHFREE",
  PHONEPE_PG: "PHONEPE_PG",
  PAYTM_PG: "PAYTM_PG",
} as const);

export type PaymentProviderName = (typeof PAYMENT_PROVIDERS)[keyof typeof PAYMENT_PROVIDERS];

export const PAYMENT_ENVIRONMENTS = Object.freeze({
  TEST: "TEST",
  LIVE: "LIVE",
} as const);

export type PaymentEnvironment = (typeof PAYMENT_ENVIRONMENTS)[keyof typeof PAYMENT_ENVIRONMENTS];

export const PAYMENT_METHODS = Object.freeze({
  UPI: "UPI",
  CARD: "CARD",
  NET_BANKING: "NET_BANKING",
  WALLET: "WALLET",
} as const);

export type PaymentMethod = (typeof PAYMENT_METHODS)[keyof typeof PAYMENT_METHODS];

export const REFUND_STATUSES = Object.freeze({
  PENDING: "PENDING",
  PROCESSING: "PROCESSING",
  SUCCESS: "SUCCESS",
  FAILED: "FAILED",
} as const);

export type RefundStatus = (typeof REFUND_STATUSES)[keyof typeof REFUND_STATUSES];

export const WEBHOOK_DELIVERY_STATUSES = Object.freeze({
  PENDING: "PENDING",
  DELIVERED: "DELIVERED",
  FAILED: "FAILED",
} as const);

export type WebhookDeliveryStatus =
  (typeof WEBHOOK_DELIVERY_STATUSES)[keyof typeof WEBHOOK_DELIVERY_STATUSES];

export const SUPPORTED_CURRENCIES = Object.freeze(["INR", "USD", "EUR", "GBP", "AED"] as const);

export function normalizePaymentMethod(value: unknown): PaymentMethod | string | null {
  const s = String(value ?? "").trim().toUpperCase();
  if (!s) return null;
  if (s === "NETBANKING" || s === "NET_BANKING") return PAYMENT_METHODS.NET_BANKING;
  if (s === "UPI") return PAYMENT_METHODS.UPI;
  if (s === "CARD") return PAYMENT_METHODS.CARD;
  if (s === "WALLET") return PAYMENT_METHODS.WALLET;
  return s;
}

export function normalizeProviderName(value: unknown): string {
  const upper = String(value ?? "").trim().toUpperCase();
  if (upper === "PHONEPE") return PAYMENT_PROVIDERS.PHONEPE_PG;
  if (upper === "PAYTM") return PAYMENT_PROVIDERS.PAYTM_PG;
  return upper;
}
