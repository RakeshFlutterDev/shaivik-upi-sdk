import '../models/payment_request.dart';
import '../models/payment_response.dart';
import '../models/payment_session.dart';

/// Contract connecting the Flutter client SDK to **your** merchant backend.
///
/// The backend is strictly responsible for processor credentials, order
/// creation, signature verification, webhooks, refunds, and reconciliation.
abstract interface class MerchantBackendClient {
  /// Requests a new client-safe payment session from your merchant backend.
  Future<PaymentSession> createPaymentSession(PaymentRequest request);

  /// Queries the server-authoritative payment status for [paymentId].
  Future<PaymentResponse> getPaymentStatus(
    String paymentId, {
    String? checkoutToken,
  });

  /// Optionally notifies your merchant backend that the user cancelled checkout.
  Future<void> notifyCancellation(
    String paymentId, {
    String? checkoutToken,
    String? reason,
  });
}
