export interface PaymentErrorOptions {
  statusCode?: number;
  code?: string;
  cause?: unknown;
}

/**
 * Operational error type thrown across all @shaivik-upi packages.
 * Never attach raw secrets or credentials to `message`.
 */
export class PaymentError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly isOperational = true;

  constructor(message: string, options: PaymentErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "PaymentError";
    this.statusCode = options.statusCode ?? 500;
    this.code = options.code ?? "PAYMENT_ERROR";
    Error.captureStackTrace?.(this, this.constructor);
  }
}
