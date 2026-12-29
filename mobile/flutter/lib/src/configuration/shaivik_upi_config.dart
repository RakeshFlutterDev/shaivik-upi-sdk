import '../exceptions/shaivik_upi_exception.dart';

/// Environment selector for the Flutter client SDK.
enum ShaivikUpiEnvironment {
  test('TEST'),
  live('LIVE');

  const ShaivikUpiEnvironment(this.wireValue);
  final String wireValue;

  static ShaivikUpiEnvironment fromWireValue(String? raw) {
    final normalized = (raw ?? '').trim().toUpperCase();
    if (normalized == 'LIVE') return ShaivikUpiEnvironment.live;
    if (normalized == 'TEST') return ShaivikUpiEnvironment.test;
    throw ShaivikUpiException(
      ShaivikUpiErrorCode.invalidResponse,
      'Unsupported payment environment value: $raw',
    );
  }
}

/// Configurable retry policy for transient, idempotent operations
/// (such as status polling).
class RetryPolicy {
  RetryPolicy({
    this.maxAttempts = 3,
    this.initialDelay = const Duration(milliseconds: 500),
    this.backoffMultiplier = 2.0,
    this.maxDelay = const Duration(seconds: 5),
  }) {
    if (maxAttempts < 1 || maxAttempts > 10) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidConfiguration,
        'RetryPolicy.maxAttempts must be between 1 and 10.',
      );
    }
    if (initialDelay.isNegative || maxDelay.isNegative) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidConfiguration,
        'RetryPolicy delays must not be negative.',
      );
    }
    if (backoffMultiplier < 1.0) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidConfiguration,
        'RetryPolicy.backoffMultiplier must be at least 1.0.',
      );
    }
  }

  final int maxAttempts;
  final Duration initialDelay;
  final double backoffMultiplier;
  final Duration maxDelay;

  /// Computes the backoff delay after a failed 1-indexed [attempt].
  Duration delayForAttempt(int attempt) {
    if (attempt <= 1) return initialDelay;
    var millis = initialDelay.inMilliseconds.toDouble();
    for (var i = 1; i < attempt; i++) {
      millis *= backoffMultiplier;
      if (millis >= maxDelay.inMilliseconds) {
        return maxDelay;
      }
    }
    final clamped = millis.round().clamp(0, maxDelay.inMilliseconds);
    return Duration(milliseconds: clamped);
  }
}

/// Controls how [ShaivikUpiClient] polls the merchant backend for the
/// authoritative payment status.
class PollingPolicy {
  PollingPolicy({
    this.interval = const Duration(seconds: 2),
    this.timeout = const Duration(seconds: 60),
    this.maxAttempts = 15,
  }) {
    if (interval.inMilliseconds < 0) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidConfiguration,
        'PollingPolicy.interval must not be negative.',
      );
    }
    if (timeout.inMilliseconds <= 0) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidConfiguration,
        'PollingPolicy.timeout must be greater than zero.',
      );
    }
    if (maxAttempts < 1 || maxAttempts > 120) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidConfiguration,
        'PollingPolicy.maxAttempts must be between 1 and 120.',
      );
    }
  }

  final Duration interval;
  final Duration timeout;
  final int maxAttempts;
}

/// Client-only configuration for [ShaivikUpiClient].
///
/// This configuration deliberately accepts **no** processor API keys, webhook
/// secrets, encryption keys, or database credentials. All privileged operations
/// belong on your merchant backend.
class ShaivikUpiConfig {
  ShaivikUpiConfig({
    this.environment = ShaivikUpiEnvironment.test,
    this.requestTimeout = const Duration(seconds: 15),
    RetryPolicy? retryPolicy,
    PollingPolicy? pollingPolicy,
    this.merchantDisplayName,
    this.allowInsecureLocalhostInTest = false,
  })  : retryPolicy = retryPolicy ?? RetryPolicy(),
        pollingPolicy = pollingPolicy ?? PollingPolicy() {
    if (requestTimeout.inMilliseconds <= 0) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidConfiguration,
        'ShaivikUpiConfig.requestTimeout must be greater than zero.',
      );
    }
    if (environment == ShaivikUpiEnvironment.live &&
        allowInsecureLocalhostInTest) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidConfiguration,
        'Insecure localhost URLs are strictly prohibited in LIVE mode.',
      );
    }
  }

  final ShaivikUpiEnvironment environment;
  final Duration requestTimeout;
  final RetryPolicy retryPolicy;
  final PollingPolicy pollingPolicy;
  final String? merchantDisplayName;
  final bool allowInsecureLocalhostInTest;

  Map<String, Object?> toSafeMap() => <String, Object?>{
        'environment': environment.wireValue,
        'requestTimeoutMs': requestTimeout.inMilliseconds,
        'retryMaxAttempts': retryPolicy.maxAttempts,
        'pollingIntervalMs': pollingPolicy.interval.inMilliseconds,
        'pollingTimeoutMs': pollingPolicy.timeout.inMilliseconds,
        'pollingMaxAttempts': pollingPolicy.maxAttempts,
        'merchantDisplayName': merchantDisplayName,
        'allowInsecureLocalhostInTest': allowInsecureLocalhostInTest,
      };
}

/// Simple cooperative cancellation token for checkout & polling operations.
class CancellationToken {
  bool _isCancelled = false;

  bool get isCancelled => _isCancelled;

  void cancel() {
    _isCancelled = true;
  }
}
