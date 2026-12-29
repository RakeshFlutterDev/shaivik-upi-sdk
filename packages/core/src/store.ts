import type {
  PaymentEnvironment,
  PaymentMethod,
  PaymentStatus,
  RefundStatus,
} from "./statuses.js";

export interface PaymentRecord {
  paymentId: string;
  provider: string;
  environment: PaymentEnvironment;
  providerOrderId?: string | null;
  providerPaymentId?: string | null;
  providerQrId?: string | null;
  amount: number;
  refundedAmount: number;
  currency: string;
  status: PaymentStatus;
  paymentMethod?: PaymentMethod | string | null;
  paymentChannel?: string | null;
  referenceId?: string | null;
  description?: string | null;
  idempotencyKey?: string | null;
  idempotencyHash?: string | null;
  failureReason?: string | null;
  metadata?: Record<string, unknown> | null;
  paidAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RefundRecord {
  refundId: string;
  paymentId: string;
  providerRefundId?: string | null;
  amount: number;
  currency: string;
  status: RefundStatus;
  reason?: string | null;
  idempotencyKey?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface WebhookEventRecord {
  eventId: string;
  provider: string;
  eventType: string;
  processedAt: Date;
}

/**
 * Persistence contract for payments, refunds, and webhook deduplication.
 * Consumers can plug in PostgreSQL, Prisma, TypeORM, MongoDB, or InMemoryPaymentStore.
 */
export interface PaymentStore {
  createPayment(record: PaymentRecord): Promise<PaymentRecord>;
  findPaymentById(paymentId: string): Promise<PaymentRecord | null>;
  findPaymentByProviderOrderId(providerOrderId: string): Promise<PaymentRecord | null>;
  findPaymentByIdempotencyKey(key: string): Promise<PaymentRecord | null>;
  updatePayment(
    paymentId: string,
    patch: Partial<PaymentRecord>,
  ): Promise<PaymentRecord>;

  createRefund(record: RefundRecord): Promise<RefundRecord>;
  findRefundByIdempotencyKey(key: string): Promise<RefundRecord | null>;
  listRefundsByPaymentId(paymentId: string): Promise<RefundRecord[]>;

  hasWebhookEvent(provider: string, eventId: string): Promise<boolean>;
  recordWebhookEvent(record: WebhookEventRecord): Promise<void>;
}

/**
 * Reference in-memory store for development, examples, and automated tests.
 * Not intended for multi-instance production deployments.
 */
export class InMemoryPaymentStore implements PaymentStore {
  #payments = new Map<string, PaymentRecord>();
  #orderIndex = new Map<string, string>();
  #idempotencyIndex = new Map<string, string>();
  #refunds = new Map<string, RefundRecord>();
  #refundIdempotencyIndex = new Map<string, string>();
  #webhookEvents = new Set<string>();

  async createPayment(record: PaymentRecord): Promise<PaymentRecord> {
    const copy = { ...record };
    this.#payments.set(copy.paymentId, copy);
    if (copy.providerOrderId) {
      this.#orderIndex.set(copy.providerOrderId, copy.paymentId);
    }
    if (copy.idempotencyKey) {
      this.#idempotencyIndex.set(copy.idempotencyKey, copy.paymentId);
    }
    return { ...copy };
  }

  async findPaymentById(paymentId: string): Promise<PaymentRecord | null> {
    const p = this.#payments.get(paymentId);
    return p ? { ...p } : null;
  }

  async findPaymentByProviderOrderId(providerOrderId: string): Promise<PaymentRecord | null> {
    const id = this.#orderIndex.get(providerOrderId);
    if (!id) return null;
    return this.findPaymentById(id);
  }

  async findPaymentByIdempotencyKey(key: string): Promise<PaymentRecord | null> {
    const id = this.#idempotencyIndex.get(key);
    if (!id) return null;
    return this.findPaymentById(id);
  }

  async updatePayment(
    paymentId: string,
    patch: Partial<PaymentRecord>,
  ): Promise<PaymentRecord> {
    const existing = this.#payments.get(paymentId);
    if (!existing) {
      throw new Error(`Payment not found: ${paymentId}`);
    }
    const updated: PaymentRecord = {
      ...existing,
      ...patch,
      updatedAt: new Date(),
    };
    this.#payments.set(paymentId, updated);
    if (updated.providerOrderId) {
      this.#orderIndex.set(updated.providerOrderId, paymentId);
    }
    return { ...updated };
  }

  async createRefund(record: RefundRecord): Promise<RefundRecord> {
    const copy = { ...record };
    this.#refunds.set(copy.refundId, copy);
    if (copy.idempotencyKey) {
      this.#refundIdempotencyIndex.set(copy.idempotencyKey, copy.refundId);
    }
    return { ...copy };
  }

  async findRefundByIdempotencyKey(key: string): Promise<RefundRecord | null> {
    const id = this.#refundIdempotencyIndex.get(key);
    if (!id) return null;
    const r = this.#refunds.get(id);
    return r ? { ...r } : null;
  }

  async listRefundsByPaymentId(paymentId: string): Promise<RefundRecord[]> {
    return [...this.#refunds.values()]
      .filter((r) => r.paymentId === paymentId)
      .map((r) => ({ ...r }));
  }

  async hasWebhookEvent(provider: string, eventId: string): Promise<boolean> {
    return this.#webhookEvents.has(`${provider.toUpperCase()}:${eventId}`);
  }

  async recordWebhookEvent(record: WebhookEventRecord): Promise<void> {
    this.#webhookEvents.add(`${record.provider.toUpperCase()}:${record.eventId}`);
  }
}
