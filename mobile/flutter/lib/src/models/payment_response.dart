import '../exceptions/shaivik_upi_exception.dart';
import 'payment_failure.dart';
import 'payment_status.dart';
import 'upi_channel.dart';

/// Server-authoritative payment status response from your merchant backend.
///
/// [serverVerified] is `true` **only** when the backend explicitly returns
/// `"serverVerified": true` together with status `SUCCESS`.
class PaymentResponse {
  const PaymentResponse({
    required this.paymentId,
    required this.status,
    required this.amountMinor,
    required this.currency,
    this.paymentMethod,
    this.paymentChannel,
    this.serverVerified = false,
    this.failure,
    this.paidAt,
    this.updatedAt,
  });

  final String paymentId;
  final PaymentStatus status;
  final int amountMinor;
  final String currency;
  final String? paymentMethod;
  final UpiChannel? paymentChannel;
  final bool serverVerified;
  final PaymentFailure? failure;
  final DateTime? paidAt;
  final DateTime? updatedAt;

  /// True only when the merchant backend explicitly verified settlement.
  bool get isServerVerifiedSuccess =>
      status == PaymentStatus.success && serverVerified;

  factory PaymentResponse.fromJson(Map<String, Object?> json) {
    final paymentId = json['paymentId'];
    if (paymentId is! String || paymentId.trim().isEmpty) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidResponse,
        'Payment response is missing a valid "paymentId".',
      );
    }

    final amountMinor = json['amountMinor'];
    if (amountMinor is! int || amountMinor < 100) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidResponse,
        'Payment response contains an invalid "amountMinor".',
      );
    }

    final currency = json['currency'];
    if (currency is! String ||
        !RegExp(r'^[A-Z]{3}$').hasMatch(currency.trim().toUpperCase())) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidResponse,
        'Payment response contains an invalid "currency".',
      );
    }

    final status = PaymentStatus.fromWireValue(json['status']);
    final rawFailure = json['failure'];
    final rawPaidAt = json['paidAt'];
    final rawUpdatedAt = json['updatedAt'];

    return PaymentResponse(
      paymentId: paymentId.trim(),
      status: status,
      amountMinor: amountMinor,
      currency: currency.trim().toUpperCase(),
      paymentMethod: json['paymentMethod'] is String
          ? json['paymentMethod']! as String
          : null,
      paymentChannel: UpiChannel.normalize(json['paymentChannel']),
      serverVerified:
          status == PaymentStatus.success && json['serverVerified'] == true,
      failure: rawFailure is Map<String, Object?>
          ? PaymentFailure.fromJson(rawFailure)
          : null,
      paidAt: rawPaidAt is String ? DateTime.tryParse(rawPaidAt) : null,
      updatedAt:
          rawUpdatedAt is String ? DateTime.tryParse(rawUpdatedAt) : null,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
        'paymentId': paymentId,
        'status': status.wireValue,
        'amountMinor': amountMinor,
        'currency': currency,
        if (paymentMethod != null) 'paymentMethod': paymentMethod,
        if (paymentChannel != null) 'paymentChannel': paymentChannel!.wireValue,
        'serverVerified': serverVerified,
        if (failure != null) 'failure': failure!.toJson(),
        if (paidAt != null) 'paidAt': paidAt!.toUtc().toIso8601String(),
        if (updatedAt != null)
          'updatedAt': updatedAt!.toUtc().toIso8601String(),
      };
}
