import 'dart:async';
import 'dart:convert';
import 'dart:io';

import '../configuration/shaivik_upi_config.dart';
import '../exceptions/shaivik_upi_exception.dart';
import '../models/payment_request.dart';
import '../models/payment_response.dart';
import '../models/payment_session.dart';
import 'merchant_backend_client.dart';

/// Minimal HTTP response wrapper used by [HttpTransport].
class HttpResponseData {
  const HttpResponseData({
    required this.statusCode,
    required this.body,
  });

  final int statusCode;
  final String body;
}

/// Injectable HTTP transport so tests can mock backend calls without real I/O.
typedef HttpTransport = Future<HttpResponseData> Function({
  required String method,
  required Uri uri,
  required Map<String, String> headers,
  String? body,
  required Duration timeout,
});

const int _maxResponseBytes = 1024 * 1024;

/// Default `dart:io` HTTP transport with strict timeout and response-size cap.
///
/// Note: `dart:io` is supported on Android, iOS, macOS, Linux, and Windows.
/// For Flutter Web, supply a custom [HttpTransport].
Future<HttpResponseData> defaultIoHttpTransport({
  required String method,
  required Uri uri,
  required Map<String, String> headers,
  String? body,
  required Duration timeout,
}) async {
  final client = HttpClient()..connectionTimeout = timeout;
  try {
    final request = await client.openUrl(method, uri).timeout(timeout);
    for (final entry in headers.entries) {
      request.headers.set(entry.key, entry.value);
    }
    if (body != null) {
      request.write(body);
    }
    final response = await request.close().timeout(timeout);
    final bytes = <int>[];
    await for (final chunk in response.timeout(timeout)) {
      bytes.addAll(chunk);
      if (bytes.length > _maxResponseBytes) {
        throw ShaivikUpiException(
          ShaivikUpiErrorCode.invalidResponse,
          'Merchant backend response exceeded the maximum allowed size.',
        );
      }
    }
    return HttpResponseData(
      statusCode: response.statusCode,
      body: utf8.decode(bytes),
    );
  } on TimeoutException catch (err) {
    throw ShaivikUpiException(
      ShaivikUpiErrorCode.timeout,
      'Request to merchant backend timed out.',
      isRetryable: true,
      cause: err,
    );
  } on ShaivikUpiException {
    rethrow;
  } on SocketException catch (err) {
    throw ShaivikUpiException(
      ShaivikUpiErrorCode.networkError,
      'Failed to reach merchant backend.',
      isRetryable: true,
      cause: err,
    );
  } finally {
    client.close(force: true);
  }
}

/// Configurable REST implementation of [MerchantBackendClient].
///
/// Enforces HTTPS outside explicit `TEST` + `allowInsecureLocalhostInTest` mode
/// and retries only transient failures on idempotent `GET` status calls.
class HttpMerchantBackendClient implements MerchantBackendClient {
  HttpMerchantBackendClient({
    required this.baseUri,
    required this.config,
    this.createSessionPath = '/payments/sessions',
    this.statusPathTemplate = '/payments/{paymentId}/status',
    this.cancelPathTemplate = '/payments/{paymentId}/cancel',
    this.extraHeadersProvider,
    HttpTransport? transport,
    Future<void> Function(Duration)? delayFn,
  })  : _transport = transport ?? defaultIoHttpTransport,
        _delayFn = delayFn ?? Future<void>.delayed {
    _validateBaseUri(baseUri, config);
  }

  final Uri baseUri;
  final ShaivikUpiConfig config;
  final String createSessionPath;
  final String statusPathTemplate;
  final String cancelPathTemplate;
  final Future<Map<String, String>> Function()? extraHeadersProvider;
  final HttpTransport _transport;
  final Future<void> Function(Duration) _delayFn;

  static void _validateBaseUri(Uri uri, ShaivikUpiConfig config) {
    if (!uri.hasAuthority || (uri.scheme != 'https' && uri.scheme != 'http')) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidConfiguration,
        'Merchant backend baseUri must be a valid HTTP(S) URL.',
      );
    }
    if (uri.userInfo.isNotEmpty) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidConfiguration,
        'Merchant backend baseUri must not embed credentials.',
      );
    }
    final isLocalHttp = uri.scheme == 'http' &&
        (uri.host == 'localhost' ||
            uri.host == '127.0.0.1' ||
            uri.host == '10.0.2.2');
    final allowed = uri.scheme == 'https' ||
        (config.environment == ShaivikUpiEnvironment.test &&
            config.allowInsecureLocalhostInTest &&
            isLocalHttp);
    if (!allowed) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidConfiguration,
        'Merchant backend baseUri must use HTTPS.',
      );
    }
  }

  Uri _buildUri(String path, [Map<String, String>? query]) {
    final normalizedBase = baseUri.path.endsWith('/')
        ? baseUri.path.substring(0, baseUri.path.length - 1)
        : baseUri.path;
    final normalizedPath = path.startsWith('/') ? path : '/$path';
    return baseUri.replace(
      path: '$normalizedBase$normalizedPath',
      queryParameters: (query != null && query.isNotEmpty) ? query : null,
    );
  }

  Future<Map<String, String>> _buildHeaders({
    String? idempotencyKey,
    bool hasBody = false,
  }) async {
    final headers = <String, String>{
      'Accept': 'application/json',
      if (hasBody) 'Content-Type': 'application/json',
      if (idempotencyKey != null) 'Idempotency-Key': idempotencyKey,
    };
    if (extraHeadersProvider != null) {
      headers.addAll(await extraHeadersProvider!());
    }
    return headers;
  }

  Map<String, Object?> _decodeJsonObject(String rawBody) {
    try {
      final decoded = jsonDecode(rawBody);
      if (decoded is! Map<Object?, Object?>) {
        throw ShaivikUpiException(
          ShaivikUpiErrorCode.invalidResponse,
          'Expected a JSON object from merchant backend.',
        );
      }
      final map = decoded.map((k, v) => MapEntry(k.toString(), v));
      final data = map['data'];
      if (data is Map<Object?, Object?>) {
        return data.map((k, v) => MapEntry(k.toString(), v));
      }
      return map;
    } on ShaivikUpiException {
      rethrow;
    } catch (err) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidResponse,
        'Merchant backend returned malformed JSON.',
        cause: err,
      );
    }
  }

  @override
  Future<PaymentSession> createPaymentSession(PaymentRequest request) async {
    final uri = _buildUri(createSessionPath);
    final headers = await _buildHeaders(
      idempotencyKey: request.idempotencyKey,
      hasBody: true,
    );
    final response = await _transport(
      method: 'POST',
      uri: uri,
      headers: headers,
      body: jsonEncode(request.toJson()),
      timeout: config.requestTimeout,
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.backendError,
        'Failed to create payment session.',
        statusCode: response.statusCode,
        isRetryable: response.statusCode >= 500,
      );
    }
    final json = _decodeJsonObject(response.body);
    return PaymentSession.fromJson(
      json,
      allowInsecureLocalhostInTest: config.allowInsecureLocalhostInTest,
    );
  }

  @override
  Future<PaymentResponse> getPaymentStatus(
    String paymentId, {
    String? checkoutToken,
  }) async {
    if (paymentId.trim().isEmpty) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidRequest,
        'paymentId must not be empty.',
      );
    }
    final path = statusPathTemplate.replaceAll(
      '{paymentId}',
      Uri.encodeComponent(paymentId.trim()),
    );
    final uri = _buildUri(
      path,
      checkoutToken != null
          ? <String, String>{'access_token': checkoutToken}
          : null,
    );
    final headers = await _buildHeaders();

    Object? lastError;
    for (var attempt = 1;
        attempt <= config.retryPolicy.maxAttempts;
        attempt++) {
      try {
        final response = await _transport(
          method: 'GET',
          uri: uri,
          headers: headers,
          timeout: config.requestTimeout,
        );
        if (response.statusCode >= 500 &&
            attempt < config.retryPolicy.maxAttempts) {
          await _delayFn(config.retryPolicy.delayForAttempt(attempt));
          continue;
        }
        if (response.statusCode < 200 || response.statusCode >= 300) {
          throw ShaivikUpiException(
            ShaivikUpiErrorCode.backendError,
            'Failed to retrieve payment status.',
            statusCode: response.statusCode,
            isRetryable: response.statusCode >= 500,
          );
        }
        return PaymentResponse.fromJson(_decodeJsonObject(response.body));
      } on ShaivikUpiException catch (err) {
        lastError = err;
        if (!err.isRetryable || attempt >= config.retryPolicy.maxAttempts) {
          rethrow;
        }
        await _delayFn(config.retryPolicy.delayForAttempt(attempt));
      }
    }

    throw ShaivikUpiException(
      ShaivikUpiErrorCode.networkError,
      'Exhausted retries while fetching payment status.',
      cause: lastError,
    );
  }

  @override
  Future<void> notifyCancellation(
    String paymentId, {
    String? checkoutToken,
    String? reason,
  }) async {
    final path = cancelPathTemplate.replaceAll(
      '{paymentId}',
      Uri.encodeComponent(paymentId.trim()),
    );
    final uri = _buildUri(
      path,
      checkoutToken != null
          ? <String, String>{'access_token': checkoutToken}
          : null,
    );
    final headers = await _buildHeaders(hasBody: true);
    await _transport(
      method: 'POST',
      uri: uri,
      headers: headers,
      body: jsonEncode(<String, Object?>{
        if (reason != null) 'reason': reason,
      }),
      timeout: config.requestTimeout,
    );
  }
}
