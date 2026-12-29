export const UPI_CHANNELS = Object.freeze({
  GPAY: "GPAY",
  PHONEPE: "PHONEPE",
  PAYTM: "PAYTM",
  BHIM: "BHIM",
  OTHER_UPI: "OTHER_UPI",
  UPI_QR: "UPI_QR",
} as const);

export type UpiChannel = (typeof UPI_CHANNELS)[keyof typeof UPI_CHANNELS];

/**
 * Normalizes user/provider-supplied UPI channel strings into canonical UPI_CHANNELS.
 * Never treats UPI apps as payment processors.
 */
export function normalizeUpiChannel(value: unknown): UpiChannel | null {
  const s = String(value ?? "").trim().toUpperCase();
  if (!s) return null;
  if (s === "OTHER" || s === "OTHER_UPI") return UPI_CHANNELS.OTHER_UPI;
  if (s === "GPAY" || s === "GOOGLE_PAY" || s === "GOOGLEPAY") return UPI_CHANNELS.GPAY;
  if (s === "PHONEPE") return UPI_CHANNELS.PHONEPE;
  if (s === "PAYTM") return UPI_CHANNELS.PAYTM;
  if (s === "BHIM") return UPI_CHANNELS.BHIM;
  if (s === "UPI_QR" || s === "QR") return UPI_CHANNELS.UPI_QR;
  return null;
}

/**
 * Infers the likely UPI app channel from a payer VPA handle suffix.
 */
export function inferUpiChannelFromVpa(vpa: unknown): UpiChannel {
  if (!vpa) return UPI_CHANNELS.OTHER_UPI;
  const lower = String(vpa).toLowerCase();
  if (/@(okaxis|okhdfcbank|okicici|oksbi)$/.test(lower)) return UPI_CHANNELS.GPAY;
  if (/@(ybl|ibl|axl)$/.test(lower)) return UPI_CHANNELS.PHONEPE;
  if (/@(paytm|ptyes|ptaxis|pthdfc|ptsbi)$/.test(lower)) return UPI_CHANNELS.PAYTM;
  if (/@(upi|bhim)$/.test(lower)) return UPI_CHANNELS.BHIM;
  return UPI_CHANNELS.OTHER_UPI;
}
