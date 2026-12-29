const REDACTED_KEY_PATTERN =
  /(secret|password|pin|cvv|cvc|pan|card|authorization|signature|apikey|api_key|keysecret|key_secret|clientsecret|client_secret|merchantkey|merchant_key|webhooksecret|webhook_secret|webhookusername|webhookpassword|token)/i;

function maskEmail(val: string): string {
  const s = String(val ?? "");
  const at = s.indexOf("@");
  if (at <= 1) return "[REDACTED]";
  return `${s[0]}***${s.slice(at)}`;
}

function maskPhone(val: string): string {
  const digits = String(val ?? "").replace(/\D/g, "");
  if (digits.length < 4) return "[REDACTED]";
  return `******${digits.slice(-4)}`;
}

export function sanitizeLogValue(value: unknown, depth = 0): unknown {
  if (depth > 3 || value === null || value === undefined) return value;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => sanitizeLogValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
      } else if (/email/i.test(k) && typeof v === "string") {
        out[k] = maskEmail(v);
      } else if (/phone|mobile/i.test(k) && typeof v === "string") {
        out[k] = maskPhone(v);
      } else {
        out[k] = sanitizeLogValue(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export type PaymentLogLevel = "info" | "warn" | "error";

export interface PaymentLogger {
  log(event: string, context?: Record<string, unknown>, level?: PaymentLogLevel): void;
}

export function createPaymentLogger(options: {
  component?: string;
  silent?: boolean;
  sink?: (entry: Record<string, unknown>, level: PaymentLogLevel) => void;
} = {}): PaymentLogger {
  const component = options.component ?? "shaivik-upi-sdk";
  const silent = Boolean(options.silent);

  return {
    log(event, context = {}, level = "info") {
      if (silent) return;
      const sanitized = sanitizeLogValue(context) as Record<string, unknown>;
      const entry = {
        timestamp: new Date().toISOString(),
        component,
        level,
        event,
        ...sanitized,
      };
      if (options.sink) {
        options.sink(entry, level);
        return;
      }
      const line = JSON.stringify(entry);
      if (level === "error") console.error(line);
      else if (level === "warn") console.warn(line);
      else console.log(line);
    },
  };
}
