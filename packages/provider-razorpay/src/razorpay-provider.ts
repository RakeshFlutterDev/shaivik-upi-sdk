import * as crypto from "node:crypto";
import {
  PAYMENT_METHODS,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  PaymentError,
  REFUND_STATUSES,
  normalizePaymentMethod,
  type CreateIntentContext,
  type CreateIntentResult,
  type CreatePaymentInput,
  type CreatePaymentResult,
  type PaymentEnvironment,
  type PaymentStatus,
  type PaymentStatusResult,
  type ProviderCapabilities,
  type RefundInput,
  type RefundResult,
  type VerifiedWebhookEvent,
  type VerifyPaymentInput,
  type VerifyPaymentResult,
} from "@shaivik-upi/core";
import { toMinorUnits, verifyHmacHexSignature } from "@shaivik-upi/security";
import {
  UPI_CHANNELS,
  inferUpiChannelFromVpa,
  normalizeUpiChannel,
  type CreateQrResult,
  type UpiPaymentProvider,
} from "@shaivik-upi/upi";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";

export const RAZORPAY_CAPABILITIES: Readonly<ProviderCapabilities> = Object.freeze({
  upiIntent: true,
  dynamicQr: true,
  refunds: true,
  partialRefunds: true,
  webhooks: true,
});

const RAZORPAY_STATUS_MAP: Readonly<Record<string, PaymentStatus>> = Object.freeze({
  created: PAYMENT_STATUSES.INITIATED,
  authorized: PAYMENT_STATUSES.PROCESSING,
  captured: PAYMENT_STATUSES.SUCCESS,
  paid: PAYMENT_STATUSES.SUCCESS,
  failed: PAYMENT_STATUSES.FAILED,
  refunded: PAYMENT_STATUSES.REFUNDED,
});

const RAZORPAY_EVENT_STATUS_MAP: Readonly<Record<string, PaymentStatus>> = Object.freeze({
  "payment.authorized": PAYMENT_STATUSES.PROCESSING,
  "payment.captured": PAYMENT_STATUSES.SUCCESS,
  "order.paid": PAYMENT_STATUSES.SUCCESS,
  "payment.failed": PAYMENT_STATUSES.FAILED,
  "refund.processed": PAYMENT_STATUSES.REFUNDED,
  "refund.created": PAYMENT_STATUSES.PROCESSING,
});

const UPI_APP_PACKAGE_MAP: Readonly<Record<string, string>> = Object.freeze({
  [UPI_CHANNELS.GPAY]: "tez",
  [UPI_CHANNELS.PHONEPE]: "phonepe",
  [UPI_CHANNELS.PAYTM]: "paytmmp",
  [UPI_CHANNELS.BHIM]: "bhim",
  [UPI_CHANNELS.OTHER_UPI]: "upi",
});

export interface RazorpayProviderOptions {
  keyId: string;
  keySecret: string;
  webhookSecret?: string;
  environment?: PaymentEnvironment;
  merchantName?: string;
  timeoutMs?: number;
  httpFetch?: typeof globalThis.fetch;
}

interface RazorpayEntity {
  id?: string;
  order_id?: string;
  payment_id?: string;
  amount?: number;
  amount_paid?: number;
  currency?: string;
  status?: string;
  method?: string;
  vpa?: string;
  error_description?: string;
  image_url?: string;
  close_by?: number;
  items?: RazorpayEntity[];
  error?: { description?: string };
}

interface RazorpayWebhookBody {
  id?: string;
  event?: string;
  payload?: {
    payment?: { entity?: RazorpayEntity };
    order?: { entity?: RazorpayEntity };
    refund?: { entity?: RazorpayEntity };
  };
}

/**
 * Razorpay payment processor adapter using native fetch and node:crypto.
 * - Zero implicit process.env reads.
 * - Zero NODE_ENV mock fallbacks (inject `httpFetch` for tests).
 * - Strict TEST/LIVE key-prefix isolation.
 */
export class RazorpayPaymentProvider implements UpiPaymentProvider {
  public readonly providerName = PAYMENT_PROVIDERS.RAZORPAY;
  public readonly environment: PaymentEnvironment;
  public readonly capabilities: ProviderCapabilities = { ...RAZORPAY_CAPABILITIES };

  readonly #keyId: string;
  readonly #keySecret: string;
  readonly #webhookSecret: string;
  readonly #merchantName: string;
  readonly #timeoutMs: number;
  readonly #httpFetch: typeof globalThis.fetch;

  constructor(options: RazorpayProviderOptions) {
    this.#keyId = String(options?.keyId ?? "").trim();
    this.#keySecret = String(options?.keySecret ?? "").trim();
    this.#webhookSecret = String(options?.webhookSecret ?? "").trim();
    this.environment = options?.environment === "LIVE" ? "LIVE" : "TEST";
    this.#merchantName = String(options?.merchantName ?? "Merchant").trim() || "Merchant";
    this.#timeoutMs = options?.timeoutMs ?? 8000;
    this.#httpFetch = options?.httpFetch ?? globalThis.fetch;

    if (!this.#keyId || !this.#keySecret) {
      throw new PaymentError("Razorpay keyId and keySecret are required.", {
        statusCode: 500,
        code: "PROVIDER_CREDENTIALS_MISSING",
      });
    }

    if (this.environment === "LIVE" && this.#keyId.startsWith("rzp_test_")) {
      throw new PaymentError(
        "Cannot initialize LIVE Razorpay provider with a TEST key (rzp_test_*).",
        { statusCode: 400, code: "PROVIDER_CREDENTIAL_ENVIRONMENT_MISMATCH" },
      );
    }

    if (this.environment === "TEST" && this.#keyId.startsWith("rzp_live_")) {
      throw new PaymentError(
        "Cannot initialize TEST Razorpay provider with a LIVE key (rzp_live_*).",
        { statusCode: 400, code: "PROVIDER_CREDENTIAL_ENVIRONMENT_MISMATCH" },
      );
    }
  }

  #getAuthHeader(): string {
    return `Basic ${Buffer.from(`${this.#keyId}:${this.#keySecret}`).toString("base64")}`;
  }

  async #request<T = RazorpayEntity>(path: string, options: RequestInit = {}): Promise<T> {
    let response: Response;
    try {
      const headers = new Headers(options.headers);
      headers.set("Authorization", this.#getAuthHeader());
      headers.set("Accept", "application/json");
      if (options.body) {
        headers.set("Content-Type", "application/json");
      }

      response = await this.#httpFetch(`${RAZORPAY_API_BASE}${path}`, {
        ...options,
        headers,
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
    } catch (err) {
      const name = err && typeof err === "object" && "name" in err ? String(err.name) : "";
      const isTimeout = name === "TimeoutError" || name === "AbortError";
      throw new PaymentError(
        isTimeout
          ? "Razorpay API request timed out. Please retry shortly."
          : "Failed to communicate with Razorpay API.",
        {
          statusCode: 503,
          code: isTimeout ? "PROVIDER_TIMEOUT" : "PROVIDER_NETWORK_ERROR",
          cause: err,
        },
      );
    }

    let data: T | null = null;
    try {
      const rawText = await response.text();
      if (rawText) {
        data = JSON.parse(rawText) as T;
      }
    } catch {
      if (response.ok) {
        throw new PaymentError("Razorpay returned a malformed response.", {
          statusCode: 502,
          code: "PROVIDER_MALFORMED_RESPONSE",
        });
      }
    }

    if (response.ok && (data === null || typeof data !== "object")) {
      throw new PaymentError("Razorpay returned an empty or invalid response.", {
        statusCode: 502,
        code: "PROVIDER_MALFORMED_RESPONSE",
      });
    }

    if (response.status === 401) {
      const errMsg = (data as RazorpayEntity | null)?.error?.description;
      throw new PaymentError(errMsg || "Authentication failed with Razorpay API.", {
        statusCode: 401,
        code: "PROVIDER_AUTH_FAILED",
      });
    }

    if (!response.ok) {
      const errMsg = (data as RazorpayEntity | null)?.error?.description;
      throw new PaymentError(errMsg || `Razorpay API error (${response.status}).`, {
        statusCode: response.status >= 500 ? 502 : 400,
        code: "PROVIDER_API_ERROR",
      });
    }

    return data as T;
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    const currency = String(input.currency ?? "INR").toUpperCase();
    const amountInMinorUnits = toMinorUnits(input.amount);
    if (!Number.isSafeInteger(amountInMinorUnits) || amountInMinorUnits < 100) {
      throw new PaymentError("Amount must be at least 1.00 (100 minor units).", {
        statusCode: 400,
        code: "INVALID_AMOUNT",
      });
    }

    const orderData = await this.#request<RazorpayEntity>("/orders", {
      method: "POST",
      body: JSON.stringify({
        amount: amountInMinorUnits,
        currency,
        receipt: String(input.referenceId ?? input.paymentId).slice(0, 40),
        notes: {
          paymentId: input.paymentId,
          referenceId: input.referenceId ?? "",
          description: input.description ?? "",
          customerName: input.customer?.name ?? "",
          ...(input.metadata ?? {}),
        },
      }),
    });

    if (!orderData.id) {
      throw new PaymentError("Razorpay did not return an order ID.", {
        statusCode: 502,
        code: "PROVIDER_ORDER_ID_MISSING",
      });
    }

    return {
      providerOrderId: orderData.id,
      providerKeyId: this.#keyId,
      amount: Number(input.amount),
      currency,
      status: PAYMENT_STATUSES.INITIATED,
      raw: orderData,
    };
  }

  async createIntent(
    paymentId: string,
    channel: string = UPI_CHANNELS.OTHER_UPI,
    context: CreateIntentContext = {},
  ): Promise<CreateIntentResult> {
    const normalizedChannel = normalizeUpiChannel(channel) ?? UPI_CHANNELS.OTHER_UPI;
    const appScheme = UPI_APP_PACKAGE_MAP[normalizedChannel] ?? "upi";
    const providerOrderId = context.providerOrderId ?? "";
    const amountInPaise = toMinorUnits(context.amount ?? 0);
    const currency = String(context.currency ?? "INR").toUpperCase();

    return {
      channel: normalizedChannel,
      paymentMethod: PAYMENT_METHODS.UPI,
      paymentChannel: normalizedChannel,
      provider: this.providerName,
      providerOrderId,
      mode: "CHECKOUT_SDK",
      preferredAppScheme: appScheme,
      checkoutConfig: {
        key: this.#keyId,
        order_id: providerOrderId,
        amount: amountInPaise,
        currency,
        name: context.merchantName ?? this.#merchantName,
        description: context.description ?? `Payment ${paymentId}`,
        prefill: {
          name: context.customer?.name ?? "",
          email: context.customer?.email ?? "",
          contact: context.customer?.phone ?? "",
        },
        method: {
          upi: true,
          card: false,
          netbanking: false,
          wallet: false,
        },
      },
      qrSupported: true,
    };
  }

  async createQr(
    paymentId: string,
    context: CreateIntentContext = {},
  ): Promise<CreateQrResult> {
    const amountInPaise = toMinorUnits(context.amount ?? 0);
    if (!Number.isSafeInteger(amountInPaise) || amountInPaise < 100) {
      throw new PaymentError("Amount must be at least 1.00 (100 paise) to generate a QR code.", {
        statusCode: 400,
        code: "INVALID_AMOUNT",
      });
    }

    let customerId: string | null = null;
    const cust = context.customer ?? {};
    const custName = String(cust.name ?? context.merchantName ?? this.#merchantName).trim();
    const custEmail = String(cust.email ?? "").trim();
    const custPhone = String(cust.phone ?? "").trim();

    if (custEmail || custPhone) {
      try {
        const custRes = await this.#request<RazorpayEntity>("/customers", {
          method: "POST",
          body: JSON.stringify({
            name: custName || "Customer",
            fail_existing: "0",
            ...(custEmail ? { email: custEmail } : {}),
            ...(custPhone ? { contact: custPhone } : {}),
          }),
        });
        if (custRes.id) customerId = custRes.id;
      } catch {
        // Non-blocking: proceed with QR creation even if customer lookup fails
      }
    }

    const closeBy = Math.floor(Date.now() / 1000) + 15 * 60;
    const qrData = await this.#request<RazorpayEntity>("/payments/qr_codes", {
      method: "POST",
      body: JSON.stringify({
        type: "upi_qr",
        name: String(context.merchantName ?? this.#merchantName).slice(0, 60),
        usage: "single_use",
        fixed_amount: true,
        payment_amount: amountInPaise,
        description: String(context.description ?? `Payment ${paymentId}`).slice(0, 200),
        close_by: closeBy,
        ...(customerId ? { customer_id: customerId } : {}),
        notes: {
          paymentId,
          providerOrderId: context.providerOrderId ?? "",
          referenceId: context.referenceId ?? "",
        },
      }),
    });

    return {
      providerQrId: qrData.id ?? "",
      paymentMethod: PAYMENT_METHODS.UPI,
      paymentChannel: UPI_CHANNELS.UPI_QR,
      provider: this.providerName,
      qrImageUrl: qrData.image_url ?? null,
      qrPayload: null,
      status: qrData.status ?? "active",
      expiresAt: qrData.close_by
        ? new Date(Number(qrData.close_by) * 1000).toISOString()
        : null,
      raw: qrData,
    };
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    if (!input.providerOrderId || !input.providerPaymentId || !input.signature) {
      throw new PaymentError("Missing payment verification fields.", {
        statusCode: 400,
        code: "MISSING_VERIFICATION_FIELDS",
      });
    }

    const validSignature = verifyHmacHexSignature(
      this.#keySecret,
      `${input.providerOrderId}|${input.providerPaymentId}`,
      input.signature,
    );

    if (!validSignature) {
      throw new PaymentError("Payment signature verification failed.", {
        statusCode: 400,
        code: "INVALID_SIGNATURE",
      });
    }

    const statusInfo = await this.getPaymentStatus(input.providerPaymentId);
    const raw = statusInfo.raw as RazorpayEntity | undefined;
    const rawOrderId = raw?.order_id;
    const rawAmountMinor = raw?.amount !== undefined ? Number(raw.amount) : NaN;
    const expectedMinor =
      input.expectedAmount !== undefined ? toMinorUnits(input.expectedAmount) : NaN;
    const rawCurrency = String(raw?.currency ?? "").toUpperCase();
    const expectedCurrency = (input.expectedCurrency ?? "INR").toUpperCase();

    if (rawOrderId && rawOrderId !== input.providerOrderId) {
      throw new PaymentError("Razorpay payment does not match the expected order ID.", {
        statusCode: 409,
        code: "ORDER_ID_MISMATCH",
      });
    }

    if (
      Number.isFinite(expectedMinor) &&
      expectedMinor > 0 &&
      Number.isFinite(rawAmountMinor) &&
      rawAmountMinor !== expectedMinor
    ) {
      throw new PaymentError("Razorpay payment amount does not match the expected order amount.", {
        statusCode: 409,
        code: "PAYMENT_MISMATCH",
      });
    }

    if (rawCurrency && rawCurrency !== expectedCurrency) {
      throw new PaymentError("Razorpay payment currency does not match the expected currency.", {
        statusCode: 409,
        code: "PAYMENT_MISMATCH",
      });
    }

    return {
      verified: statusInfo.status === PAYMENT_STATUSES.SUCCESS,
      ...statusInfo,
      providerPaymentId: input.providerPaymentId,
    };
  }

  async getPaymentStatus(providerPaymentId: string): Promise<PaymentStatusResult> {
    if (!providerPaymentId) {
      throw new PaymentError("Provider payment ID is required.", {
        statusCode: 400,
        code: "MISSING_PAYMENT_ID",
      });
    }

    const payment = await this.#request<RazorpayEntity>(
      `/payments/${encodeURIComponent(providerPaymentId)}`,
      { method: "GET" },
    );

    const statusKey = String(payment.status ?? "").toLowerCase();
    const mappedStatus = RAZORPAY_STATUS_MAP[statusKey] ?? PAYMENT_STATUSES.PROCESSING;
    const method = normalizePaymentMethod(payment.method);
    const paymentChannel =
      method === PAYMENT_METHODS.UPI ? inferUpiChannelFromVpa(payment.vpa) : null;

    return {
      status: mappedStatus,
      providerPaymentId: payment.id ?? providerPaymentId,
      amount: payment.amount !== undefined ? Number(payment.amount) / 100 : undefined,
      currency: payment.currency ? String(payment.currency).toUpperCase() : undefined,
      method,
      paymentChannel,
      failureReason: payment.error_description,
      raw: payment,
    };
  }

  async getOrderPayments(providerOrderId: string): Promise<PaymentStatusResult | null> {
    if (!providerOrderId) {
      throw new PaymentError("Provider order ID is required.", {
        statusCode: 400,
        code: "MISSING_ORDER_ID",
      });
    }

    const data = await this.#request<RazorpayEntity>(
      `/orders/${encodeURIComponent(providerOrderId)}/payments`,
      { method: "GET" },
    );
    const items = Array.isArray(data.items) ? data.items : [];
    const mapped: PaymentStatusResult[] = items.map((p) => ({
      providerPaymentId: p.id,
      status:
        RAZORPAY_STATUS_MAP[String(p.status ?? "").toLowerCase()] ??
        PAYMENT_STATUSES.PROCESSING,
      amount: p.amount !== undefined ? Number(p.amount) / 100 : undefined,
      currency: p.currency ? String(p.currency).toUpperCase() : undefined,
      method: normalizePaymentMethod(p.method),
      paymentChannel:
        normalizePaymentMethod(p.method) === PAYMENT_METHODS.UPI
          ? inferUpiChannelFromVpa(p.vpa)
          : null,
      failureReason: p.error_description,
      raw: p,
    }));

    return (
      mapped.find((p) => p.status === PAYMENT_STATUSES.SUCCESS) ??
      mapped.find((p) => p.status === PAYMENT_STATUSES.PROCESSING) ??
      mapped[0] ??
      null
    );
  }

  async getQrPayments(providerQrId: string): Promise<PaymentStatusResult | null> {
    if (!providerQrId) return null;
    const data = await this.#request<RazorpayEntity>(
      `/payments/qr_codes/${encodeURIComponent(providerQrId)}/payments`,
      { method: "GET" },
    );
    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length === 0) return null;

    const mapped: PaymentStatusResult[] = items.map((p) => ({
      providerPaymentId: p.id,
      status:
        RAZORPAY_STATUS_MAP[String(p.status ?? "").toLowerCase()] ??
        PAYMENT_STATUSES.PROCESSING,
      amount: p.amount !== undefined ? Number(p.amount) / 100 : undefined,
      currency: p.currency ? String(p.currency).toUpperCase() : undefined,
      method: normalizePaymentMethod(p.method) ?? PAYMENT_METHODS.UPI,
      paymentChannel: UPI_CHANNELS.UPI_QR,
      failureReason: p.error_description,
      raw: p,
    }));

    return (
      mapped.find((p) => p.status === PAYMENT_STATUSES.SUCCESS) ??
      mapped.find((p) => p.status === PAYMENT_STATUSES.PROCESSING) ??
      mapped[0] ??
      null
    );
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    if (!input.providerPaymentId) {
      throw new PaymentError("Provider payment ID is required to issue a refund.", {
        statusCode: 400,
        code: "MISSING_PROVIDER_PAYMENT_ID",
      });
    }

    const currency = String(input.currency ?? "INR").toUpperCase();
    const amountInPaise = toMinorUnits(input.amount);
    if (!Number.isSafeInteger(amountInPaise) || amountInPaise < 100) {
      throw new PaymentError("Refund amount must be at least 1.00 (100 minor units).", {
        statusCode: 400,
        code: "INVALID_REFUND_AMOUNT",
      });
    }

    const data = await this.#request<RazorpayEntity>(
      `/payments/${encodeURIComponent(input.providerPaymentId)}/refund`,
      {
        method: "POST",
        body: JSON.stringify({
          amount: amountInPaise,
          notes: {
            reason: input.reason ?? "Customer requested refund",
            ...(input.notes ?? {}),
          },
        }),
      },
    );

    const status =
      String(data.status ?? "").toLowerCase() === "processed"
        ? REFUND_STATUSES.SUCCESS
        : REFUND_STATUSES.PROCESSING;

    return {
      providerRefundId: data.id ?? "",
      status,
      amount: data.amount !== undefined ? Number(data.amount) / 100 : Number(input.amount),
      currency: data.currency ? String(data.currency).toUpperCase() : currency,
      raw: data,
    };
  }

  async verifyWebhook(
    payloadBuffer: Buffer | string,
    signature: string,
  ): Promise<VerifiedWebhookEvent> {
    if (!this.#webhookSecret) {
      throw new PaymentError("Razorpay webhook secret is not configured.", {
        statusCode: 503,
        code: "PROVIDER_WEBHOOK_SECRET_MISSING",
      });
    }

    const rawBuffer = Buffer.isBuffer(payloadBuffer)
      ? payloadBuffer
      : Buffer.from(String(payloadBuffer ?? ""), "utf8");

    if (!verifyHmacHexSignature(this.#webhookSecret, rawBuffer, signature)) {
      throw new PaymentError("Invalid Razorpay webhook signature.", {
        statusCode: 401,
        code: "INVALID_WEBHOOK_SIGNATURE",
      });
    }

    let parsed: RazorpayWebhookBody;
    try {
      parsed = JSON.parse(rawBuffer.toString("utf8")) as RazorpayWebhookBody;
    } catch {
      throw new PaymentError("Invalid webhook JSON payload.", {
        statusCode: 400,
        code: "INVALID_WEBHOOK_PAYLOAD",
      });
    }

    const eventType = String(parsed.event ?? "unknown");
    const paymentEntity = parsed.payload?.payment?.entity;
    const orderEntity = parsed.payload?.order?.entity;
    const refundEntity = parsed.payload?.refund?.entity;

    const digestPrefix = crypto.createHash("sha256").update(rawBuffer).digest("hex").slice(0, 16);
    const eventId =
      parsed.id ??
      `${eventType}:${paymentEntity?.id ?? orderEntity?.id ?? refundEntity?.id ?? digestPrefix}`;

    const providerOrderId = paymentEntity?.order_id ?? orderEntity?.id;
    const providerPaymentId = paymentEntity?.id ?? refundEntity?.payment_id;
    const providerRefundId = refundEntity?.id;
    const minorAmount =
      paymentEntity?.amount ?? orderEntity?.amount_paid ?? refundEntity?.amount;
    const method = normalizePaymentMethod(paymentEntity?.method);
    const paymentChannel =
      method === PAYMENT_METHODS.UPI ? inferUpiChannelFromVpa(paymentEntity?.vpa) : null;

    return {
      eventId,
      eventType,
      status: RAZORPAY_EVENT_STATUS_MAP[eventType] ?? null,
      providerOrderId,
      providerPaymentId,
      providerRefundId,
      amount: minorAmount !== undefined ? Number(minorAmount) / 100 : undefined,
      currency: String(
        paymentEntity?.currency ?? orderEntity?.currency ?? refundEntity?.currency ?? "INR",
      ).toUpperCase(),
      method,
      paymentChannel,
      failureReason: paymentEntity?.error_description,
      raw: parsed,
    };
  }
}
