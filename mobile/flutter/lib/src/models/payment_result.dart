import 'payment_failure.dart';
import 'payment_response.dart';

/// Exhaustive final outcome returned by [ShaivikUpiClient.startPayment].
///
/// Using a sealed hierarchy prevents callers from confusing a pending or
/// client-returned flow with a server-verified payment settlement.
sealed class PaymentResult {
  const PaymentResult({required this.paymentId});

  final String paymentId;
}

/// Returned **only** when the merchant backend explicitly confirms
/// `status == SUCCESS` and `serverVerified == true`.
final class VerifiedPaymentSuccess extends PaymentResult {
  const VerifiedPaymentSuccess({
    required super.paymentId,
    required this.response,
  });

  final PaymentResponse response;
}

/// Returned when the merchant backend confirms a failed or expired payment.
final class PaymentFailed extends PaymentResult {
  const PaymentFailed({
    required super.paymentId,
    required this.failure,
    this.response,
  });

  final PaymentFailure failure;
  final PaymentResponse? response;
}

/// Returned when the user cancels checkout or the backend confirms cancellation.
final class PaymentCancelled extends PaymentResult {
  const PaymentCancelled({
    required super.paymentId,
    this.reason,
    this.response,
  });

  final String? reason;
  final PaymentResponse? response;
}

/// Returned when checkout finished on the device or timed out before the
/// merchant backend could confirm a terminal server-verified state.
final class PaymentPendingVerification extends PaymentResult {
  const PaymentPendingVerification({
    required super.paymentId,
    required this.reason,
    this.lastResponse,
  });

  final String reason;
  final PaymentResponse? lastResponse;
}
