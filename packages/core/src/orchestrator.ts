import * as crypto from "node:crypto";
import { PaymentError } from "./errors.js";
import type { PaymentCustomer, PaymentProvider, VerifiedWebhookEvent } from "./provider.js";
import type { PaymentProviderRouter } from "./router.js";
import { assertValidPaymentTransition, canTransitionPaymentStatus } from "./state-machine.js";
import {
  PAYMENT_STATUSES,
  REFUND_STATUSES,
  SUPPORTED_CURRENCIES,
  type PaymentEnvironment,
  type PaymentMethod,
} from "./statuses.js";
import type { PaymentRecord, PaymentStore, RefundRecord } from "./store.js";

export interface OrchestratorCreatePaymentInput {
  paymentId?: string;
  provider: string;
  environment: PaymentEnvironment;
  amount: number;
  currency?: string;
  paymentMethod?: PaymentMethod | string;
  referenceId?: string;
  description?: string;
  customer?: PaymentCustomer;
  metadata?: Record<string, unknown>;
  idempotencyKey?: string;
}

export interface OrchestratorCreatePaymentOutput {
  payment: PaymentRecord;
  providerKeyId?: string;
  duplicate: boolean;
}

export interface OrchestratorRefundInput {
  paymentId: string;
  amount: number;
  reason?: string;
  idempotencyKey?: string;
}

export interface OrchestratorRefundOutput {
  refund: RefundRecord;
  payment: PaymentRecord;
  duplicate: boolean;
}

export interface OrchestratorWebhookOutput {
  duplicate: boolean;
  ignored: boolean;
  event: VerifiedWebhookEvent;
  payment?: PaymentRecord;
}

function roundMoney(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function computePayloadHash(input: {
  amount: number;
  currency: string;
  referenceId?: string;
  paymentMethod?: string;
}): string {
  const canonical = JSON.stringify({
    amount: roundMoney(input.amount),
    currency: input.currency.trim().toUpperCase(),
    referenceId: input.referenceId ? input.referenceId.trim() : null,
    paymentMethod: input.paymentMethod ? input.paymentMethod.trim().toUpperCase() : "UPI",
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

function defaultPaymentId(): string {
  return `pay_shv_${crypto.randomBytes(9).toString("hex")}`;
}

function defaultRefundId(): string {
  return `ref_shv_${crypto.randomBytes(8).toString("hex")}`;
}

export interface PaymentOrchestratorOptions {
  store: PaymentStore;
  router: PaymentProviderRouter;
}

/**
 * Coordinates payment creation, verification, webhooks, refunds, and reconciliation
 * across any registered PaymentProvider and PaymentStore implementation.
 */
export class PaymentOrchestrator {
  readonly #store: PaymentStore;
  readonly #router: PaymentProviderRouter;
  readonly #refundLocks = new Map<string, Promise<unknown>>();

  constructor(options: PaymentOrchestratorOptions) {
    this.#store = options.store;
    this.#router = options.router;
  }

  #getProvider(providerName: string, environment: PaymentEnvironment): PaymentProvider {
    return this.#router.getLockedProvider(providerName, environment);
  }

  async #withRefundLock<T>(paymentId: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.#refundLocks.get(paymentId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = previous.then(() => gate);
    this.#refundLocks.set(paymentId, chained);
    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (this.#refundLocks.get(paymentId) === chained) {
        this.#refundLocks.delete(paymentId);
      }
    }
  }

  async createPayment(
    input: OrchestratorCreatePaymentInput,
  ): Promise<OrchestratorCreatePaymentOutput> {
    const currency = (input.currency ?? "INR").trim().toUpperCase();
    if (!(SUPPORTED_CURRENCIES as readonly string[]).includes(currency)) {
      throw new PaymentError(`Unsupported currency: ${currency}.`, {
        statusCode: 400,
        code: "INVALID_CURRENCY",
      });
    }

    const amount = roundMoney(input.amount);
    if (!Number.isFinite(amount) || amount < 1) {
      throw new PaymentError("Amount must be at least 1.00.", {
        statusCode: 400,
        code: "INVALID_AMOUNT",
      });
    }

    const idempotencyHash = computePayloadHash({
      amount,
      currency,
      referenceId: input.referenceId,
      paymentMethod: input.paymentMethod,
    });

    if (input.idempotencyKey) {
      const existing = await this.#store.findPaymentByIdempotencyKey(input.idempotencyKey);
      if (existing) {
        if (existing.idempotencyHash && existing.idempotencyHash !== idempotencyHash) {
          throw new PaymentError(
            "Idempotency key was already used with a different payment payload.",
            { statusCode: 409, code: "IDEMPOTENCY_KEY_REUSED" },
          );
        }
        return { payment: existing, duplicate: true };
      }
    }

    const provider = this.#getProvider(input.provider, input.environment);
    const paymentId = input.paymentId ?? defaultPaymentId();

    const created = await provider.createPayment({
      paymentId,
      amount,
      currency,
      referenceId: input.referenceId,
      description: input.description,
      customer: input.customer,
      metadata: input.metadata,
    });

    const now = new Date();
    const record: PaymentRecord = {
      paymentId,
      provider: provider.providerName,
      environment: provider.environment,
      providerOrderId: created.providerOrderId,
      amount,
      refundedAmount: 0,
      currency,
      status: created.status,
      paymentMethod: input.paymentMethod ?? "UPI",
      referenceId: input.referenceId ?? null,
      description: input.description ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
      idempotencyHash,
      metadata: input.metadata ?? null,
      createdAt: now,
      updatedAt: now,
    };

    const saved = await this.#store.createPayment(record);
    return {
      payment: saved,
      providerKeyId: created.providerKeyId,
      duplicate: false,
    };
  }

  async verifyPayment(input: {
    paymentId: string;
    providerOrderId: string;
    providerPaymentId: string;
    signature: string;
  }): Promise<PaymentRecord> {
    const payment = await this.#store.findPaymentById(input.paymentId);
    if (!payment) {
      throw new PaymentError("Payment not found.", {
        statusCode: 404,
        code: "PAYMENT_NOT_FOUND",
      });
    }

    if (payment.status === PAYMENT_STATUSES.SUCCESS) {
      return payment;
    }

    if (payment.providerOrderId && payment.providerOrderId !== input.providerOrderId) {
      throw new PaymentError("Provider order ID does not match this payment.", {
        statusCode: 409,
        code: "ORDER_ID_MISMATCH",
      });
    }

    const provider = this.#getProvider(payment.provider, payment.environment);
    const verification = await provider.verifyPayment({
      providerOrderId: input.providerOrderId,
      providerPaymentId: input.providerPaymentId,
      signature: input.signature,
      expectedAmount: payment.amount,
      expectedCurrency: payment.currency,
    });

    assertValidPaymentTransition(payment.status, verification.status);

    return this.#store.updatePayment(payment.paymentId, {
      status: verification.status,
      providerPaymentId: verification.providerPaymentId,
      paymentMethod: verification.method ?? payment.paymentMethod,
      paymentChannel: verification.paymentChannel ?? payment.paymentChannel,
      failureReason: verification.failureReason ?? null,
      paidAt:
        verification.status === PAYMENT_STATUSES.SUCCESS ? new Date() : payment.paidAt ?? null,
    });
  }

  async handleWebhook(input: {
    provider: string;
    environment: PaymentEnvironment;
    rawBody: Buffer | string;
    signature: string;
  }): Promise<OrchestratorWebhookOutput> {
    const provider = this.#getProvider(input.provider, input.environment);
    const event = await provider.verifyWebhook(input.rawBody, input.signature);

    const alreadyProcessed = await this.#store.hasWebhookEvent(
      provider.providerName,
      event.eventId,
    );
    if (alreadyProcessed) {
      const existingPayment = event.providerOrderId
        ? await this.#store.findPaymentByProviderOrderId(event.providerOrderId)
        : null;
      return {
        duplicate: true,
        ignored: true,
        event,
        ...(existingPayment ? { payment: existingPayment } : {}),
      };
    }

    await this.#store.recordWebhookEvent({
      eventId: event.eventId,
      provider: provider.providerName,
      eventType: event.eventType,
      processedAt: new Date(),
    });

    if (!event.providerOrderId || !event.status) {
      return { duplicate: false, ignored: true, event };
    }

    const payment = await this.#store.findPaymentByProviderOrderId(event.providerOrderId);
    if (!payment) {
      return { duplicate: false, ignored: true, event };
    }

    if (
      event.amount !== undefined &&
      roundMoney(event.amount) !== roundMoney(payment.amount)
    ) {
      throw new PaymentError("Webhook amount does not match payment order.", {
        statusCode: 409,
        code: "PAYMENT_MISMATCH",
      });
    }

    if (
      event.currency &&
      event.currency.toUpperCase() !== payment.currency.toUpperCase()
    ) {
      throw new PaymentError("Webhook currency does not match payment order.", {
        statusCode: 409,
        code: "PAYMENT_MISMATCH",
      });
    }

    if (!canTransitionPaymentStatus(payment.status, event.status)) {
      return { duplicate: false, ignored: true, event, payment };
    }

    const updated = await this.#store.updatePayment(payment.paymentId, {
      status: event.status,
      providerPaymentId: event.providerPaymentId ?? payment.providerPaymentId,
      paymentMethod: event.method ?? payment.paymentMethod,
      paymentChannel: event.paymentChannel ?? payment.paymentChannel,
      failureReason: event.failureReason ?? payment.failureReason,
      paidAt:
        event.status === PAYMENT_STATUSES.SUCCESS
          ? payment.paidAt ?? new Date()
          : payment.paidAt ?? null,
    });

    return { duplicate: false, ignored: false, event, payment: updated };
  }

  async refundPayment(input: OrchestratorRefundInput): Promise<OrchestratorRefundOutput> {
    return this.#withRefundLock(input.paymentId, async () => {
      if (input.idempotencyKey) {
        const existingRefund = await this.#store.findRefundByIdempotencyKey(
          input.idempotencyKey,
        );
        if (existingRefund) {
          const payment = await this.#store.findPaymentById(existingRefund.paymentId);
          if (!payment) {
            throw new PaymentError("Payment not found for existing refund.", {
              statusCode: 404,
              code: "PAYMENT_NOT_FOUND",
            });
          }
          return { refund: existingRefund, payment, duplicate: true };
        }
      }

      const payment = await this.#store.findPaymentById(input.paymentId);
      if (!payment) {
        throw new PaymentError("Payment not found.", {
          statusCode: 404,
          code: "PAYMENT_NOT_FOUND",
        });
      }

      if (
        payment.status !== PAYMENT_STATUSES.SUCCESS &&
        payment.status !== PAYMENT_STATUSES.PARTIALLY_REFUNDED
      ) {
        throw new PaymentError("Only succeeded or partially refunded payments can be refunded.", {
          statusCode: 409,
          code: "PAYMENT_NOT_REFUNDABLE",
        });
      }

      if (!payment.providerPaymentId) {
        throw new PaymentError("Payment has no provider payment ID to refund.", {
          statusCode: 409,
          code: "MISSING_PROVIDER_PAYMENT_ID",
        });
      }

      const amount = roundMoney(input.amount);
      const remaining = roundMoney(payment.amount - payment.refundedAmount);
      if (!Number.isFinite(amount) || amount < 1) {
        throw new PaymentError("Refund amount must be at least 1.00.", {
          statusCode: 400,
          code: "INVALID_REFUND_AMOUNT",
        });
      }
      if (amount > remaining) {
        throw new PaymentError("Refund amount exceeds remaining refundable balance.", {
          statusCode: 409,
          code: "REFUND_EXCEEDS_BALANCE",
        });
      }

      const provider = this.#getProvider(payment.provider, payment.environment);
      const result = await provider.refund({
        providerPaymentId: payment.providerPaymentId,
        amount,
        currency: payment.currency,
        reason: input.reason,
      });

      const now = new Date();
      const refundRecord = await this.#store.createRefund({
        refundId: defaultRefundId(),
        paymentId: payment.paymentId,
        providerRefundId: result.providerRefundId,
        amount: result.amount,
        currency: result.currency,
        status: result.status,
        reason: input.reason ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        createdAt: now,
        updatedAt: now,
      });

      const newRefundedTotal =
        result.status === REFUND_STATUSES.FAILED
          ? payment.refundedAmount
          : roundMoney(payment.refundedAmount + result.amount);
      const nextStatus =
        newRefundedTotal >= roundMoney(payment.amount)
          ? PAYMENT_STATUSES.REFUNDED
          : newRefundedTotal > 0
            ? PAYMENT_STATUSES.PARTIALLY_REFUNDED
            : payment.status;

      const updatedPayment = await this.#store.updatePayment(payment.paymentId, {
        refundedAmount: newRefundedTotal,
        status: nextStatus,
      });

      return { refund: refundRecord, payment: updatedPayment, duplicate: false };
    });
  }

  async reconcilePayment(paymentId: string): Promise<PaymentRecord> {
    const payment = await this.#store.findPaymentById(paymentId);
    if (!payment) {
      throw new PaymentError("Payment not found.", {
        statusCode: 404,
        code: "PAYMENT_NOT_FOUND",
      });
    }

    const provider = this.#getProvider(payment.provider, payment.environment);
    let latest = null;
    if (payment.providerPaymentId) {
      latest = await provider.getPaymentStatus(payment.providerPaymentId);
    } else if (payment.providerOrderId && provider.getOrderPayments) {
      latest = await provider.getOrderPayments(payment.providerOrderId);
    }

    if (!latest) return payment;

    if (!canTransitionPaymentStatus(payment.status, latest.status)) {
      return payment;
    }

    return this.#store.updatePayment(payment.paymentId, {
      status: latest.status,
      providerPaymentId: latest.providerPaymentId ?? payment.providerPaymentId,
      paymentMethod: latest.method ?? payment.paymentMethod,
      paymentChannel: latest.paymentChannel ?? payment.paymentChannel,
      failureReason: latest.failureReason ?? payment.failureReason,
      paidAt:
        latest.status === PAYMENT_STATUSES.SUCCESS
          ? payment.paidAt ?? new Date()
          : payment.paidAt ?? null,
    });
  }
}
