import { PaymentError } from "./errors.js";
import { PAYMENT_STATUSES as S, type PaymentStatus } from "./statuses.js";

const ALLOWED_TRANSITIONS: Readonly<Record<PaymentStatus, ReadonlySet<PaymentStatus>>> = Object.freeze({
  [S.CREATED]: new Set<PaymentStatus>([
    S.INITIATED,
    S.PROCESSING,
    S.SUCCESS,
    S.FAILED,
    S.CANCELLED,
    S.EXPIRED,
  ]),
  [S.INITIATED]: new Set<PaymentStatus>([
    S.PROCESSING,
    S.SUCCESS,
    S.FAILED,
    S.CANCELLED,
    S.EXPIRED,
  ]),
  [S.PROCESSING]: new Set<PaymentStatus>([S.SUCCESS, S.FAILED, S.CANCELLED, S.EXPIRED]),
  [S.SUCCESS]: new Set<PaymentStatus>([S.PARTIALLY_REFUNDED, S.REFUNDED]),
  [S.FAILED]: new Set<PaymentStatus>([S.INITIATED, S.PROCESSING, S.SUCCESS]),
  [S.CANCELLED]: new Set<PaymentStatus>([S.INITIATED]),
  [S.EXPIRED]: new Set<PaymentStatus>([]),
  [S.PARTIALLY_REFUNDED]: new Set<PaymentStatus>([S.PARTIALLY_REFUNDED, S.REFUNDED]),
  [S.REFUNDED]: new Set<PaymentStatus>([]),
});

export function canTransitionPaymentStatus(
  fromStatus: PaymentStatus | null | undefined,
  toStatus: PaymentStatus | null | undefined,
): boolean {
  if (!fromStatus || !toStatus) return false;
  if (fromStatus === toStatus) return true;
  const allowed = ALLOWED_TRANSITIONS[fromStatus];
  return Boolean(allowed && allowed.has(toStatus));
}

export function assertValidPaymentTransition(
  fromStatus: PaymentStatus,
  toStatus: PaymentStatus,
): void {
  if (!canTransitionPaymentStatus(fromStatus, toStatus)) {
    throw new PaymentError(
      `Invalid payment status transition from ${fromStatus} to ${toStatus}.`,
      { statusCode: 409, code: "INVALID_STATUS_TRANSITION" },
    );
  }
}

export function isTerminalPaymentStatus(status: PaymentStatus): boolean {
  return (
    status === S.SUCCESS ||
    status === S.FAILED ||
    status === S.CANCELLED ||
    status === S.EXPIRED ||
    status === S.REFUNDED
  );
}
