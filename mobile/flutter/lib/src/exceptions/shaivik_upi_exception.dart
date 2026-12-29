import '../configuration/redaction.dart';

/// Machine-readable error codes emitted by [ShaivikUpiException].
enum ShaivikUpiErrorCode {
  invalidRequest,
  invalidConfiguration,
  invalidResponse,
  backendError,
  networkError,
  timeout,
  cancelled,
  unsupportedPlatform,
  appUnavailable,
  duplicateCompletion,
  verificationPending,
  paymentFailed,
}

/// Typed exception thrown by the Shaivik UPI Flutter client SDK.
///
/// Messages are automatically sanitized via [redactSensitiveText] so accidental
/// secrets or credentials are never exposed in logs or crash reports.
class ShaivikUpiException implements Exception {
  ShaivikUpiException(
    this.code,
    String message, {
    this.isRetryable = false,
    this.statusCode,
    this.cause,
  }) : message = redactSensitiveText(message);

  final ShaivikUpiErrorCode code;
  final String message;
  final bool isRetryable;
  final int? statusCode;
  final Object? cause;

  @override
  String toString() {
    final statusSuffix = statusCode != null ? ' (HTTP $statusCode)' : '';
    return 'ShaivikUpiException[${code.name}]$statusSuffix: $message';
  }
}
