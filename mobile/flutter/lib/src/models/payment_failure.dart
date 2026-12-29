import '../configuration/redaction.dart';
import '../exceptions/shaivik_upi_exception.dart';

/// Structured representation of a failed payment or session error.
class PaymentFailure {
  PaymentFailure({
    required this.code,
    required String message,
    this.isRetryable = false,
    this.providerCode,
    this.failedAt,
  }) : message = redactSensitiveText(message);

  final String code;
  final String message;
  final bool isRetryable;
  final String? providerCode;
  final DateTime? failedAt;

  factory PaymentFailure.fromJson(Map<String, Object?> json) {
    final rawCode = json['code'];
    final rawMessage = json['message'];
    if (rawCode is! String || rawCode.trim().isEmpty) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidResponse,
        'PaymentFailure JSON is missing a valid "code" field.',
      );
    }
    final rawFailedAt = json['failedAt'];
    return PaymentFailure(
      code: rawCode.trim(),
      message: rawMessage is String && rawMessage.trim().isNotEmpty
          ? rawMessage.trim()
          : 'Payment failed.',
      isRetryable: json['isRetryable'] == true,
      providerCode: json['providerCode'] is String
          ? json['providerCode']! as String
          : null,
      failedAt: rawFailedAt is String ? DateTime.tryParse(rawFailedAt) : null,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
        'code': code,
        'message': message,
        'isRetryable': isRetryable,
        if (providerCode != null) 'providerCode': providerCode,
        if (failedAt != null) 'failedAt': failedAt!.toUtc().toIso8601String(),
      };

  @override
  String toString() => 'PaymentFailure(code: $code, message: $message)';
}
