import type { PaymentLogger } from "./logger.js";

const DEFAULT_WINDOW_MS = 10 * 60 * 1000;

export const DEFAULT_ALERT_THRESHOLDS: Readonly<Record<string, number>> = Object.freeze({
  invalid_webhook_signature: 5,
  invalid_api_credentials: 5,
  credential_rotation: 3,
  provider_auth_failed: 2,
  amount_mismatch: 1,
  webhook_replay: 3,
  reconciliation_mismatch: 1,
  unusual_refund_volume: 1,
  failed_attempts_burst: 10,
});

export class PaymentSecurityAlertService {
  readonly #buckets = new Map<string, number[]>();
  readonly #windowMs: number;
  readonly #thresholds: Readonly<Record<string, number>>;
  readonly #logger?: PaymentLogger;

  constructor(options: {
    windowMs?: number;
    thresholds?: Readonly<Record<string, number>>;
    logger?: PaymentLogger;
  } = {}) {
    this.#windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;
    this.#thresholds = options.thresholds ?? DEFAULT_ALERT_THRESHOLDS;
    this.#logger = options.logger;
  }

  record(
    eventType: string,
    context: Record<string, unknown> = {},
  ): { alerted: boolean; occurrences: number; eventType: string } {
    const now = Date.now();
    const scope = String(context.applicationId ?? context.provider ?? "global");
    const bucketKey = `${eventType}:${scope}`;
    const list = (this.#buckets.get(bucketKey) ?? []).filter(
      (ts) => now - ts <= this.#windowMs,
    );
    list.push(now);
    this.#buckets.set(bucketKey, list);

    const threshold = this.#thresholds[eventType] ?? 5;
    if (list.length >= threshold) {
      this.#logger?.log(
        `security.alert.${eventType}`,
        {
          ...context,
          occurrences: list.length,
          windowSeconds: this.#windowMs / 1000,
          severity: threshold === 1 ? "critical" : "high",
        },
        "warn",
      );
      return { alerted: true, occurrences: list.length, eventType };
    }
    return { alerted: false, occurrences: list.length, eventType };
  }

  getSummary(): Record<string, number> {
    const summary: Record<string, number> = {};
    const now = Date.now();
    for (const [key, list] of this.#buckets.entries()) {
      const recent = list.filter((ts) => now - ts <= this.#windowMs);
      if (recent.length > 0) {
        const eventType = key.split(":")[0]!;
        summary[eventType] = (summary[eventType] ?? 0) + recent.length;
      }
    }
    return summary;
  }
}
