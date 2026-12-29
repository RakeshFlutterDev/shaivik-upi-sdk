import {
  PAYMENT_PROVIDERS,
  PaymentError,
  type PaymentEnvironment,
  type PaymentOrchestrator,
} from "@shaivik-upi/core";
import type { CheckoutTokenService } from "@shaivik-upi/security";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Router } from "express";

export interface AuthenticatedPaymentRequest extends Request {
  paymentPrincipal?: unknown;
}

/**
 * Authenticates incoming API requests using X-Api-Key / X-Api-Secret headers
 * or `Authorization: Bearer <key>:<secret>`.
 */
export function createPaymentApiAuthMiddleware(options: {
  authenticate: (
    apiKey: string,
    apiSecret: string,
    req: Request,
  ) => Promise<unknown>;
  keyHeader?: string;
  secretHeader?: string;
}): RequestHandler {
  const keyHeader = (options.keyHeader ?? "x-api-key").toLowerCase();
  const secretHeader = (options.secretHeader ?? "x-api-secret").toLowerCase();

  return async (req: AuthenticatedPaymentRequest, _res: Response, next: NextFunction) => {
    try {
      let apiKey = String(req.headers[keyHeader] ?? "");
      let apiSecret = String(req.headers[secretHeader] ?? "");

      const authHeader = String(req.headers.authorization ?? "");
      if ((!apiKey || !apiSecret) && authHeader.startsWith("Bearer ")) {
        const token = authHeader.slice(7).trim();
        const sep = token.indexOf(":");
        if (sep > 0) {
          apiKey = token.slice(0, sep);
          apiSecret = token.slice(sep + 1);
        }
      }

      if (!apiKey || !apiSecret) {
        throw new PaymentError("Missing API key or secret credentials.", {
          statusCode: 401,
          code: "INVALID_API_CREDENTIALS",
        });
      }

      req.paymentPrincipal = await options.authenticate(apiKey, apiSecret, req);
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Creates a raw-body Razorpay webhook handler.
 * Mount with `express.raw({ type: "application/json" })`.
 */
export function createRazorpayWebhookHandler(options: {
  orchestrator: PaymentOrchestrator;
  environment: PaymentEnvironment;
  signatureHeader?: string;
}): RequestHandler {
  const sigHeader = (options.signatureHeader ?? "x-razorpay-signature").toLowerCase();

  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const signature = String(req.headers[sigHeader] ?? "");
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : typeof req.body === "string"
          ? Buffer.from(req.body, "utf8")
          : Buffer.from(JSON.stringify(req.body ?? {}), "utf8");

      const result = await options.orchestrator.handleWebhook({
        provider: PAYMENT_PROVIDERS.RAZORPAY,
        environment: options.environment,
        rawBody,
        signature,
      });

      res.status(200).json({
        success: true,
        duplicate: result.duplicate,
        ignored: result.ignored,
        eventId: result.event.eventId,
      });
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Creates an Express router for core payment operations.
 */
export function createPaymentRouter(options: {
  orchestrator: PaymentOrchestrator;
  defaultProvider?: string;
  defaultEnvironment?: PaymentEnvironment;
  apiAuthMiddleware?: RequestHandler;
  checkoutTokens?: CheckoutTokenService;
  applicationId?: string;
}): Router {
  const router = Router();
  const defaultProvider = options.defaultProvider ?? PAYMENT_PROVIDERS.RAZORPAY;
  const defaultEnvironment: PaymentEnvironment = options.defaultEnvironment ?? "TEST";

  const authGuards: RequestHandler[] = options.apiAuthMiddleware
    ? [options.apiAuthMiddleware]
    : [];

  router.post("/", ...authGuards, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const idempotencyKey =
        String(req.headers["idempotency-key"] ?? req.headers["x-idempotency-key"] ?? "") ||
        undefined;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const result = await options.orchestrator.createPayment({
        provider: String(body.provider ?? defaultProvider),
        environment:
          body.environment === "LIVE" || body.environment === "TEST"
            ? body.environment
            : defaultEnvironment,
        amount: Number(body.amount),
        currency: body.currency ? String(body.currency) : undefined,
        referenceId: body.referenceId ? String(body.referenceId) : undefined,
        description: body.description ? String(body.description) : undefined,
        idempotencyKey,
      });

      const checkoutToken =
        options.checkoutTokens && options.applicationId
          ? options.checkoutTokens.sign({
              paymentId: result.payment.paymentId,
              applicationId: options.applicationId,
              environment: result.payment.environment,
            })
          : undefined;

      res.status(result.duplicate ? 200 : 201).json({
        success: true,
        duplicate: result.duplicate,
        data: {
          paymentId: result.payment.paymentId,
          providerOrderId: result.payment.providerOrderId,
          providerKeyId: result.providerKeyId,
          amount: result.payment.amount,
          currency: result.payment.currency,
          status: result.payment.status,
          ...(checkoutToken ? { checkoutToken } : {}),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/:paymentId/verify",
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const paymentId = String(req.params.paymentId ?? "");
        const body = (req.body ?? {}) as Record<string, unknown>;
        const updated = await options.orchestrator.verifyPayment({
          paymentId,
          providerOrderId: String(body.providerOrderId ?? body.razorpay_order_id ?? ""),
          providerPaymentId: String(body.providerPaymentId ?? body.razorpay_payment_id ?? ""),
          signature: String(body.signature ?? body.razorpay_signature ?? ""),
        });

        res.json({
          success: true,
          data: {
            paymentId: updated.paymentId,
            status: updated.status,
            amount: updated.amount,
            currency: updated.currency,
            paymentMethod: updated.paymentMethod,
            paymentChannel: updated.paymentChannel,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/:paymentId/refunds",
    ...authGuards,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const paymentId = String(req.params.paymentId ?? "");
        const body = (req.body ?? {}) as Record<string, unknown>;
        const idempotencyKey =
          String(req.headers["idempotency-key"] ?? req.headers["x-idempotency-key"] ?? "") ||
          undefined;
        const result = await options.orchestrator.refundPayment({
          paymentId,
          amount: Number(body.amount),
          reason: body.reason ? String(body.reason) : undefined,
          idempotencyKey,
        });

        res.status(result.duplicate ? 200 : 201).json({
          success: true,
          duplicate: result.duplicate,
          data: {
            refund: result.refund,
            paymentStatus: result.payment.status,
            refundedAmount: result.payment.refundedAmount,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/:paymentId/reconcile",
    ...authGuards,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const paymentId = String(req.params.paymentId ?? "");
        const updated = await options.orchestrator.reconcilePayment(paymentId);
        res.json({
          success: true,
          data: {
            paymentId: updated.paymentId,
            status: updated.status,
            refundedAmount: updated.refundedAmount,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

/**
 * Error-handling middleware mapping PaymentError to JSON responses without leaking internals.
 */
export function paymentErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof PaymentError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected payment error occurred.",
    },
  });
}
