export interface RazorpayOrderApiResponse {
  data?: RazorpayOrderApiResponse;
  key_id?: string;
  keyId?: string;
  order_id?: string;
  razorpayOrderId?: string;
  amount?: number;
  currency?: string;
}

export interface RazorpayCheckoutOptions {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
}

/**
 * Validates and extracts Razorpay Checkout options from a server order response.
 * Ensures the key returned with the order is used alongside an integer minor-unit amount.
 */
export function getRazorpayOrderOptions(
  response: RazorpayOrderApiResponse | null | undefined,
): RazorpayCheckoutOptions {
  const order = response?.data ?? response;
  const key = order?.key_id?.trim() || order?.keyId?.trim();
  const orderId = order?.order_id?.trim() || order?.razorpayOrderId?.trim();
  const amount = order?.amount;
  const currency = order?.currency?.trim();

  if (!key) {
    throw new Error(
      "Payment configuration is incomplete: the server did not return a Razorpay key. Please contact support.",
    );
  }

  if (
    !orderId ||
    typeof amount !== "number" ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    !currency
  ) {
    throw new Error("The payment server returned an incomplete order. Please try again.");
  }

  return {
    key,
    order_id: orderId,
    amount,
    currency,
  };
}
