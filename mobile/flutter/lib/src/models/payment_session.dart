import '../configuration/redaction.dart';
import '../configuration/shaivik_upi_config.dart';
import '../exceptions/shaivik_upi_exception.dart';
import 'payment_status.dart';

const Set<String> _forbiddenBackendSecretFields = <String>{
  'keySecret',
  'key_secret',
  'webhookSecret',
  'webhook_secret',
  'encryptionKey',
  'encryption_key',
  'apiSecret',
  'api_secret',
  'databaseUrl',
  'database_url',
  'privateKey',
  'private_key',
};

/// Payment session returned by your merchant backend.
///
/// Contains only client-safe checkout/polling fields. If a backend response
/// mistakenly includes processor secrets or webhook secrets, deserialization
/// fails immediately with [ShaivikUpiErrorCode.invalidResponse].
class PaymentSession {
  PaymentSession({
    required this.paymentId,
    required this.status,
    required this.amountMinor,
    required this.currency,
    required this.environment,
    this.checkoutUrl,
    this.intentUrl,
    this.qrImageUrl,
    this.checkoutToken,
    this.provider,
    this.expiresAt,
    this.supportsUpiIntent = false,
    this.supportsDynamicQr = false,
  });

  final String paymentId;
  final PaymentStatus status;
  final int amountMinor;
  final String currency;
  final ShaivikUpiEnvironment environment;
  final Uri? checkoutUrl;
  final Uri? intentUrl;
  final Uri? qrImageUrl;
  final String? checkoutToken;
  final String? provider;
  final DateTime? expiresAt;
  final bool supportsUpiIntent;
  final bool supportsDynamicQr;

  factory PaymentSession.fromJson(
    Map<String, Object?> json, {
    bool allowInsecureLocalhostInTest = false,
  }) {
    for (final key in json.keys) {
      if (_forbiddenBackendSecretFields.contains(key)) {
        throw ShaivikUpiException(
          ShaivikUpiErrorCode.invalidResponse,
          'Merchant backend response unexpectedly included a privileged secret field ("$key").',
        );
      }
    }

    final paymentId = json['paymentId'];
    if (paymentId is! String || paymentId.trim().isEmpty) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidResponse,
        'Payment session response is missing a valid "paymentId".',
      );
    }

    final amountMinor = json['amountMinor'];
    if (amountMinor is! int || amountMinor < 100) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidResponse,
        'Payment session response contains an invalid "amountMinor".',
      );
    }

    final currency = json['currency'];
    if (currency is! String ||
        !RegExp(r'^[A-Z]{3}$').hasMatch(currency.trim().toUpperCase())) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidResponse,
        'Payment session response contains an invalid "currency".',
      );
    }

    final environment = ShaivikUpiEnvironment.fromWireValue(
      json['environment'] is String ? json['environment']! as String : 'TEST',
    );

    Uri? parseWebUrl(Object? raw, String field) {
      if (raw == null) return null;
      if (raw is! String || raw.trim().isEmpty) {
        throw ShaivikUpiException(
          ShaivikUpiErrorCode.invalidResponse,
          'Invalid URL in "$field".',
        );
      }
      final uri = Uri.tryParse(raw.trim());
      if (uri == null || !uri.hasAuthority) {
        throw ShaivikUpiException(
          ShaivikUpiErrorCode.invalidResponse,
          'Malformed URL in "$field".',
        );
      }
      if (uri.userInfo.isNotEmpty) {
        throw ShaivikUpiException(
          ShaivikUpiErrorCode.invalidResponse,
          'URL in "$field" must not contain embedded credentials.',
        );
      }
      final isHttps = uri.scheme == 'https';
      final isAllowedTestHttp = environment == ShaivikUpiEnvironment.test &&
          allowInsecureLocalhostInTest &&
          uri.scheme == 'http' &&
          (uri.host == 'localhost' || uri.host == '127.0.0.1');
      if (!isHttps && !isAllowedTestHttp) {
        throw ShaivikUpiException(
          ShaivikUpiErrorCode.invalidResponse,
          'URL in "$field" must use HTTPS.',
        );
      }
      return uri;
    }

    Uri? parseIntentUrl(Object? raw) {
      if (raw == null) return null;
      if (raw is! String || raw.trim().isEmpty) return null;
      final uri = Uri.tryParse(raw.trim());
      if (uri == null || uri.scheme.toLowerCase() != 'upi') {
        throw ShaivikUpiException(
          ShaivikUpiErrorCode.invalidResponse,
          'intentUrl must use the "upi" URI scheme.',
        );
      }
      return uri;
    }

    final rawExpires = json['expiresAt'];
    return PaymentSession(
      paymentId: paymentId.trim(),
      status: PaymentStatus.fromWireValue(json['status']),
      amountMinor: amountMinor,
      currency: currency.trim().toUpperCase(),
      environment: environment,
      checkoutUrl: parseWebUrl(json['checkoutUrl'], 'checkoutUrl'),
      intentUrl: parseIntentUrl(json['intentUrl']),
      qrImageUrl: parseWebUrl(json['qrImageUrl'], 'qrImageUrl'),
      checkoutToken: json['checkoutToken'] is String
          ? json['checkoutToken']! as String
          : null,
      provider: json['provider'] is String ? json['provider']! as String : null,
      expiresAt: rawExpires is String ? DateTime.tryParse(rawExpires) : null,
      supportsUpiIntent: json['supportsUpiIntent'] == true,
      supportsDynamicQr: json['supportsDynamicQr'] == true,
    );
  }

  Map<String, Object?> toSafeMap() => redactSensitiveData(<String, Object?>{
        'paymentId': paymentId,
        'status': status.wireValue,
        'amountMinor': amountMinor,
        'currency': currency,
        'environment': environment.wireValue,
        'checkoutUrl': checkoutUrl?.toString(),
        'hasIntentUrl': intentUrl != null,
        'hasQrImageUrl': qrImageUrl != null,
        'checkoutToken': checkoutToken,
        'provider': provider,
        'supportsUpiIntent': supportsUpiIntent,
        'supportsDynamicQr': supportsDynamicQr,
      })! as Map<String, Object?>;
}
