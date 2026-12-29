import '../configuration/redaction.dart';
import '../exceptions/shaivik_upi_exception.dart';
import 'upi_channel.dart';

/// Optional customer details forwarded to the merchant backend.
class PaymentCustomer {
  const PaymentCustomer({
    this.name,
    this.email,
    this.phone,
  });

  final String? name;
  final String? email;
  final String? phone;

  factory PaymentCustomer.fromJson(Map<String, Object?> json) =>
      PaymentCustomer(
        name: json['name'] is String ? json['name']! as String : null,
        email: json['email'] is String ? json['email']! as String : null,
        phone: json['phone'] is String ? json['phone']! as String : null,
      );

  Map<String, Object?> toJson() => <String, Object?>{
        if (name != null) 'name': name,
        if (email != null) 'email': email,
        if (phone != null) 'phone': phone,
      };

  Map<String, Object?> toSafeMap() => <String, Object?>{
        if (name != null) 'name': name,
        if (email != null) 'email': maskEmailAddress(email!),
        if (phone != null) 'phone': maskPhoneNumber(phone!),
      };
}

/// Client payment request sent strictly to your merchant backend.
///
/// Uses integer minor units ([amountMinor], e.g., `50000` for INR 500.00) to
/// prevent floating-point rounding defects.
class PaymentRequest {
  PaymentRequest({
    required this.amountMinor,
    String currency = 'INR',
    this.referenceId,
    this.description,
    this.preferredChannel,
    this.customer,
    this.idempotencyKey,
    Map<String, Object?>? metadata,
  })  : currency = currency.trim().toUpperCase(),
        metadata = metadata == null
            ? null
            : Map<String, Object?>.unmodifiable(metadata) {
    if (amountMinor < 100) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidRequest,
        'amountMinor must be at least 100 (1.00 in major currency units).',
      );
    }
    if (!RegExp(r'^[A-Z]{3}$').hasMatch(this.currency)) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidRequest,
        'currency must be a 3-letter ISO currency code.',
      );
    }
    if (idempotencyKey != null && idempotencyKey!.trim().isEmpty) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidRequest,
        'idempotencyKey must not be blank when provided.',
      );
    }
    if (this.metadata != null) {
      for (final key in this.metadata!.keys) {
        if (isSensitiveKeyName(key)) {
          throw ShaivikUpiException(
            ShaivikUpiErrorCode.invalidRequest,
            'metadata must not contain sensitive credential fields.',
          );
        }
      }
    }
  }

  final int amountMinor;
  final String currency;
  final String? referenceId;
  final String? description;
  final UpiChannel? preferredChannel;
  final PaymentCustomer? customer;
  final String? idempotencyKey;
  final Map<String, Object?>? metadata;

  double get amountMajor => amountMinor / 100.0;

  Map<String, Object?> toJson() => <String, Object?>{
        'amountMinor': amountMinor,
        'currency': currency,
        if (referenceId != null) 'referenceId': referenceId,
        if (description != null) 'description': description,
        if (preferredChannel != null)
          'preferredChannel': preferredChannel!.wireValue,
        if (customer != null) 'customer': customer!.toJson(),
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
        if (metadata != null) 'metadata': metadata,
      };

  factory PaymentRequest.fromJson(Map<String, Object?> json) {
    final rawAmount = json['amountMinor'];
    if (rawAmount is! int) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidRequest,
        'PaymentRequest.amountMinor must be an integer.',
      );
    }
    final rawCustomer = json['customer'];
    final rawMetadata = json['metadata'];
    return PaymentRequest(
      amountMinor: rawAmount,
      currency:
          (json['currency'] is String ? json['currency']! as String : 'INR'),
      referenceId:
          json['referenceId'] is String ? json['referenceId']! as String : null,
      description:
          json['description'] is String ? json['description']! as String : null,
      preferredChannel: UpiChannel.normalize(json['preferredChannel']),
      customer: rawCustomer is Map<String, Object?>
          ? PaymentCustomer.fromJson(rawCustomer)
          : null,
      idempotencyKey: json['idempotencyKey'] is String
          ? json['idempotencyKey']! as String
          : null,
      metadata: rawMetadata is Map<String, Object?> ? rawMetadata : null,
    );
  }
}
