import * as crypto from "node:crypto";

export function generatePaymentId(): string {
  return `pay_shv_${crypto.randomBytes(9).toString("hex")}`;
}

export function generateRefundId(): string {
  return `ref_shv_${crypto.randomBytes(8).toString("hex")}`;
}

export function generateApiKey(environment: "TEST" | "LIVE" = "TEST"): string {
  const prefix = environment === "LIVE" ? "shv_live" : "shv_test";
  return `${prefix}_${crypto.randomBytes(12).toString("hex")}`;
}

export function generateSecret(prefix = "shv_sec"): string {
  return `${prefix}_${crypto.randomBytes(24).toString("hex")}`;
}

export function generateDeliveryId(): string {
  return `dlv_shv_${crypto.randomBytes(10).toString("hex")}`;
}

export function hashSecret(secret: string): string {
  return crypto.createHash("sha256").update(String(secret ?? "")).digest("hex");
}

export function hashIp(ip: string): string | null {
  const cleaned = String(ip ?? "").trim();
  if (!cleaned) return null;
  return crypto.createHash("sha256").update(cleaned).digest("hex");
}

export function roundMoney(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return NaN;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function toMinorUnits(amount: number): number {
  const rounded = roundMoney(amount);
  if (!Number.isFinite(rounded)) return NaN;
  return Math.round(rounded * 100);
}

export function computeIdempotencyPayloadHash(input: {
  amount: number;
  currency?: string;
  referenceId?: string | null;
  paymentMethod?: string | null;
}): string {
  const canonical = JSON.stringify({
    amount: roundMoney(input.amount),
    currency: String(input.currency ?? "INR").trim().toUpperCase(),
    referenceId: input.referenceId ? String(input.referenceId).trim() : null,
    paymentMethod: input.paymentMethod ? String(input.paymentMethod).trim().toUpperCase() : "UPI",
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

export function validateTimestampSkew(
  timestamp: string | number | null | undefined,
  maxSkewSeconds = 300,
): boolean {
  if (timestamp === null || timestamp === undefined || timestamp === "") return false;
  const num = Number(timestamp);
  const parsedMs = Number.isFinite(num)
    ? num > 1e12
      ? num
      : num * 1000
    : Date.parse(String(timestamp));
  if (!Number.isFinite(parsedMs)) return false;
  return Math.abs(Date.now() - parsedMs) <= maxSkewSeconds * 1000;
}

export function validatePaymentAmountPrecision(amount: unknown): boolean {
  const str = String(amount ?? "").trim();
  if (!str) return false;
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return false;
    return Math.abs(num * 100 - Math.round(num * 100)) < 1e-6;
  }
  return Number(str) > 0;
}

export function validateMetadataPayload(
  metadata: unknown,
  { maxBytes = 4096, maxDepth = 4 }: { maxBytes?: number; maxDepth?: number } = {},
): boolean {
  if (metadata === undefined || metadata === null) return true;
  if (typeof metadata !== "object" || Array.isArray(metadata)) return false;
  let bytes: number;
  try {
    bytes = Buffer.byteLength(JSON.stringify(metadata), "utf8");
  } catch {
    return false;
  }
  if (bytes > maxBytes) return false;

  const checkDepth = (val: unknown, depth: number): boolean => {
    if (depth > maxDepth) return false;
    if (val && typeof val === "object") {
      for (const v of Object.values(val as Record<string, unknown>)) {
        if (!checkDepth(v, depth + 1)) return false;
      }
    }
    return true;
  };
  return checkDepth(metadata, 1);
}

export function verifySecretHash(secret: string, expectedHash: string): boolean {
  if (!secret || !expectedHash) return false;
  const actual = Buffer.from(hashSecret(secret), "hex");
  const expected = /^[a-f\d]{64}$/i.test(String(expectedHash))
    ? Buffer.from(String(expectedHash), "hex")
    : Buffer.alloc(0);
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function verifyHmacHexSignature(
  secret: string,
  payload: Buffer | string,
  receivedSignatureHex: string,
): boolean {
  if (!secret || !receivedSignatureHex) return false;
  const sigText = String(receivedSignatureHex).trim();
  if (!/^[a-f\d]{64}$/i.test(sigText)) return false;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest();
  const received = Buffer.from(sigText, "hex");
  if (expected.length !== received.length) return false;
  return crypto.timingSafeEqual(expected, received);
}

export function signWebhookPayload(
  secret: string,
  timestamp: string | number,
  payloadString: string,
): string {
  return crypto
    .createHmac("sha256", String(secret))
    .update(`${timestamp}.${payloadString}`)
    .digest("hex");
}

export function maskSecret(value: string): string {
  const str = String(value ?? "");
  if (!str) return "";
  if (str.length <= 6) return "••••••";
  return `${str.slice(0, 4)}••••••${str.slice(-4)}`;
}

export function isLocalOrPrivateHost(hostname: string): boolean {
  let host = String(hostname ?? "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (host.startsWith("::ffff:")) host = host.slice(7);
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "::" ||
    host === "metadata.google.internal" ||
    host === "metadata.goog" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost")
  ) {
    return true;
  }
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/.test(host)) return true;
  if (/^(fc|fd|fe[89ab])[0-9a-f:]*:/i.test(host)) return true;
  if (/^127\./.test(host)) return true;
  if (/^0\./.test(host)) return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  if (/^169\.254\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)) return true;
  return false;
}

export function normalizeOrigin(urlOrOrigin: string): string | null {
  try {
    const parsed = new URL(String(urlOrOrigin).trim());
    if (!["http:", "https:"].includes(parsed.protocol)) return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

export function isValidRedirectUrl(
  url: string,
  allowedOrigins: string[] = [],
  { environment = "TEST" }: { environment?: "TEST" | "LIVE" } = {},
): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (/^(javascript|data|file|ftp|vbscript):/i.test(trimmed)) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (!["http:", "https:"].includes(parsed.protocol)) return false;
  if (parsed.username || parsed.password) return false;
  const isLive = environment === "LIVE";
  if (isLive && (isLocalOrPrivateHost(parsed.hostname) || parsed.protocol !== "https:")) {
    return false;
  }
  const list = allowedOrigins.map((o) => normalizeOrigin(o)).filter((o): o is string => Boolean(o));
  if (list.length === 0) return false;
  return list.includes(parsed.origin.toLowerCase());
}

export function isValidWebhookTargetUrl(
  url: string,
  {
    environment = "TEST",
    allowLocalInTest = false,
  }: { environment?: "TEST" | "LIVE"; allowLocalInTest?: boolean } = {},
): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (/^(javascript|data|file|ftp|vbscript):/i.test(trimmed)) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (!["http:", "https:"].includes(parsed.protocol)) return false;
  if (parsed.username || parsed.password) return false;
  const isLive = environment === "LIVE";
  if (isLive && parsed.protocol !== "https:") return false;
  if (!(allowLocalInTest && !isLive) && isLocalOrPrivateHost(parsed.hostname)) {
    return false;
  }
  return true;
}

export function appendPaymentIdToUrl(baseUrl: string, paymentId: string): string {
  const parsed = new URL(baseUrl);
  parsed.searchParams.set("paymentId", paymentId);
  return parsed.toString();
}
