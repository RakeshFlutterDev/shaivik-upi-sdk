import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shaivik_upi/shaivik_upi.dart';

class _FakeBackend implements MerchantBackendClient {
  _FakeBackend({
    required this.session,
    required this.responses,
  });

  final PaymentSession session;
  final List<PaymentResponse> responses;
  int _index = 0;
  bool cancellationNotified = false;

  @override
  Future<PaymentSession> createPaymentSession(PaymentRequest request) async =>
      session;

  @override
  Future<PaymentResponse> getPaymentStatus(
    String paymentId, {
    String? checkoutToken,
  }) async {
    final idx = _index < responses.length ? _index : responses.length - 1;
    _index++;
    return responses[idx];
  }

  @override
  Future<void> notifyCancellation(
    String paymentId, {
    String? checkoutToken,
    String? reason,
  }) async {
    cancellationNotified = true;
  }
}

class _FakeBridge implements ShaivikUpiPlatformBridge {
  _FakeBridge({
    this.capabilities = PlatformCapabilities.androidDefault,
    this.hostedOutcome = CheckoutLaunchOutcome.returned,
    this.intentOutcome = CheckoutLaunchOutcome.returned,
  });

  final PlatformCapabilities capabilities;
  final CheckoutLaunchOutcome hostedOutcome;
  final CheckoutLaunchOutcome intentOutcome;
  int hostedCalls = 0;
  int intentCalls = 0;

  @override
  Future<PlatformCapabilities> detectCapabilities() async => capabilities;

  @override
  Future<List<UpiChannel>> detectInstalledUpiChannels() async =>
      capabilities.supportsUpiAppDetection
          ? const <UpiChannel>[UpiChannel.gpay]
          : const <UpiChannel>[];

  @override
  Future<CheckoutLaunchOutcome> launchHostedCheckout(Uri checkoutUri) async {
    hostedCalls++;
    return hostedOutcome;
  }

  @override
  Future<CheckoutLaunchOutcome> launchUpiIntent(Uri intentUri) async {
    intentCalls++;
    return intentOutcome;
  }
}

PaymentSession _sampleSession({bool supportsIntent = true}) => PaymentSession(
      paymentId: 'pay_mock_1',
      status: PaymentStatus.initiated,
      amountMinor: 50000,
      currency: 'INR',
      environment: ShaivikUpiEnvironment.test,
      checkoutUrl: Uri.parse('https://checkout.example.test/pay/pay_mock_1'),
      intentUrl: Uri.parse('upi://pay?pa=demo@bank&am=500.00'),
      supportsUpiIntent: supportsIntent,
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('ShaivikUpiClient Flows', () {
    test(
        'returns VerifiedPaymentSuccess only after backend confirms serverVerified=true',
        () async {
      final client = ShaivikUpiClient(
        backendClient: _FakeBackend(
          session: _sampleSession(),
          responses: const <PaymentResponse>[
            PaymentResponse(
              paymentId: 'pay_mock_1',
              status: PaymentStatus.processing,
              amountMinor: 50000,
              currency: 'INR',
            ),
            PaymentResponse(
              paymentId: 'pay_mock_1',
              status: PaymentStatus.success,
              amountMinor: 50000,
              currency: 'INR',
              paymentChannel: UpiChannel.gpay,
              serverVerified: true,
            ),
          ],
        ),
        platformBridge: _FakeBridge(),
        delayFn: (_) async {},
      );

      final result =
          await client.startPayment(PaymentRequest(amountMinor: 50000));
      expect(result, isA<VerifiedPaymentSuccess>());
      final success = result as VerifiedPaymentSuccess;
      expect(success.response.paymentChannel, UpiChannel.gpay);
    });

    test('does not treat unverified SUCCESS as VerifiedPaymentSuccess',
        () async {
      final client = ShaivikUpiClient(
        backendClient: _FakeBackend(
          session: _sampleSession(),
          responses: const <PaymentResponse>[
            PaymentResponse(
              paymentId: 'pay_mock_1',
              status: PaymentStatus.success,
              amountMinor: 50000,
              currency: 'INR',
              serverVerified: false,
            ),
          ],
        ),
        platformBridge: _FakeBridge(),
        config: ShaivikUpiConfig(
          pollingPolicy: PollingPolicy(
            interval: Duration.zero,
            timeout: const Duration(seconds: 10),
            maxAttempts: 2,
          ),
        ),
        delayFn: (_) async {},
      );

      final result =
          await client.startPayment(PaymentRequest(amountMinor: 50000));
      expect(result, isA<PaymentPendingVerification>());
    });

    test('handles failed and cancelled payments cleanly', () async {
      final failedClient = ShaivikUpiClient(
        backendClient: _FakeBackend(
          session: _sampleSession(),
          responses: <PaymentResponse>[
            PaymentResponse(
              paymentId: 'pay_mock_1',
              status: PaymentStatus.failed,
              amountMinor: 50000,
              currency: 'INR',
              failure:
                  PaymentFailure(code: 'BANK_DECLINED', message: 'Declined'),
            ),
          ],
        ),
        platformBridge: _FakeBridge(),
        delayFn: (_) async {},
      );

      final failResult =
          await failedClient.startPayment(PaymentRequest(amountMinor: 50000));
      expect(failResult, isA<PaymentFailed>());

      final cancelBackend = _FakeBackend(
        session: _sampleSession(),
        responses: const <PaymentResponse>[],
      );
      final cancelClient = ShaivikUpiClient(
        backendClient: cancelBackend,
        platformBridge:
            _FakeBridge(hostedOutcome: CheckoutLaunchOutcome.cancelled),
        delayFn: (_) async {},
      );

      final cancelResult =
          await cancelClient.startPayment(PaymentRequest(amountMinor: 50000));
      expect(cancelResult, isA<PaymentCancelled>());
      expect(cancelBackend.cancellationNotified, isTrue);
    });

    test('handles polling timeout and duplicate completion callback', () async {
      var now = DateTime(2026, 12, 29, 12, 0, 0);
      final client = ShaivikUpiClient(
        backendClient: _FakeBackend(
          session: _sampleSession(),
          responses: const <PaymentResponse>[
            PaymentResponse(
              paymentId: 'pay_mock_1',
              status: PaymentStatus.processing,
              amountMinor: 50000,
              currency: 'INR',
            ),
          ],
        ),
        platformBridge: _FakeBridge(),
        config: ShaivikUpiConfig(
          pollingPolicy: PollingPolicy(
            interval: Duration.zero,
            timeout: const Duration(seconds: 5),
            maxAttempts: 5,
          ),
        ),
        clock: () => now,
        delayFn: (_) async {
          now = now.add(const Duration(seconds: 6));
        },
      );

      final result =
          await client.startPayment(PaymentRequest(amountMinor: 50000));
      expect(result, isA<PaymentPendingVerification>());

      expect(
        () => client.registerExternalCompletion('pay_mock_1'),
        throwsA(
          isA<ShaivikUpiException>().having(
            (e) => e.code,
            'code',
            ShaivikUpiErrorCode.duplicateCompletion,
          ),
        ),
      );
    });

    test(
        'falls back to hosted checkout on iOS or unavailable UPI app, and throws on unsupported platform',
        () async {
      final iosBridge =
          _FakeBridge(capabilities: PlatformCapabilities.iosDefault);
      final iosClient = ShaivikUpiClient(
        backendClient: _FakeBackend(
          session: _sampleSession(),
          responses: const <PaymentResponse>[
            PaymentResponse(
              paymentId: 'pay_mock_1',
              status: PaymentStatus.success,
              amountMinor: 50000,
              currency: 'INR',
              serverVerified: true,
            ),
          ],
        ),
        platformBridge: iosBridge,
        delayFn: (_) async {},
      );
      await iosClient.startPayment(
        PaymentRequest(amountMinor: 50000),
        preferUpiIntent: true,
      );
      expect(iosBridge.intentCalls, 0);
      expect(iosBridge.hostedCalls, 1);

      final androidFallbackBridge = _FakeBridge(
        capabilities: PlatformCapabilities.androidDefault,
        intentOutcome: CheckoutLaunchOutcome.appUnavailable,
      );
      final androidFallbackClient = ShaivikUpiClient(
        backendClient: _FakeBackend(
          session: _sampleSession(),
          responses: const <PaymentResponse>[
            PaymentResponse(
              paymentId: 'pay_mock_1',
              status: PaymentStatus.success,
              amountMinor: 50000,
              currency: 'INR',
              serverVerified: true,
            ),
          ],
        ),
        platformBridge: androidFallbackBridge,
        delayFn: (_) async {},
      );
      final fallbackResult = await androidFallbackClient.startPayment(
        PaymentRequest(amountMinor: 50000),
        preferUpiIntent: true,
      );
      expect(fallbackResult, isA<VerifiedPaymentSuccess>());
      expect(androidFallbackBridge.intentCalls, 1);
      expect(androidFallbackBridge.hostedCalls, 1);

      final unsupportedClient = ShaivikUpiClient(
        backendClient: _FakeBackend(
          session: _sampleSession(),
          responses: const <PaymentResponse>[],
        ),
        platformBridge: _FakeBridge(
          capabilities: PlatformCapabilities.unsupportedDefault,
        ),
      );
      await expectLater(
        () =>
            unsupportedClient.startPayment(PaymentRequest(amountMinor: 50000)),
        throwsA(
          isA<ShaivikUpiException>().having(
            (e) => e.code,
            'code',
            ShaivikUpiErrorCode.unsupportedPlatform,
          ),
        ),
      );
    });
  });

  group('HttpMerchantBackendClient Retry & Validation', () {
    test('retries transient 503 on GET status and rejects malformed JSON',
        () async {
      var calls = 0;
      final delays = <Duration>[];
      final client = HttpMerchantBackendClient(
        baseUri: Uri.parse('https://api.example.test'),
        config: ShaivikUpiConfig(
          retryPolicy: RetryPolicy(
            maxAttempts: 3,
            initialDelay: const Duration(milliseconds: 100),
            backoffMultiplier: 2,
          ),
        ),
        delayFn: (d) async => delays.add(d),
        transport: (
            {required method,
            required uri,
            required headers,
            body,
            required timeout}) async {
          calls++;
          if (calls == 1) {
            return const HttpResponseData(statusCode: 503, body: '{}');
          }
          return HttpResponseData(
            statusCode: 200,
            body: jsonEncode(<String, Object?>{
              'data': <String, Object?>{
                'paymentId': 'pay_retry_1',
                'status': 'SUCCESS',
                'amountMinor': 10000,
                'currency': 'INR',
                'serverVerified': true,
              },
            }),
          );
        },
      );

      final response = await client.getPaymentStatus('pay_retry_1');
      expect(calls, 2);
      expect(delays, <Duration>[const Duration(milliseconds: 100)]);
      expect(response.isServerVerifiedSuccess, isTrue);

      final badClient = HttpMerchantBackendClient(
        baseUri: Uri.parse('https://api.example.test'),
        config: ShaivikUpiConfig(),
        transport: (
                {required method,
                required uri,
                required headers,
                body,
                required timeout}) async =>
            const HttpResponseData(statusCode: 200, body: '{not-json'),
      );
      await expectLater(
        () => badClient.getPaymentStatus('pay_bad'),
        throwsA(
          isA<ShaivikUpiException>().having(
            (e) => e.code,
            'code',
            ShaivikUpiErrorCode.invalidResponse,
          ),
        ),
      );
    });

    test('enforces HTTPS in LIVE mode and propagates timeout error', () async {
      expect(
        () => HttpMerchantBackendClient(
          baseUri: Uri.parse('http://api.example.test'),
          config: ShaivikUpiConfig(environment: ShaivikUpiEnvironment.live),
        ),
        throwsA(isA<ShaivikUpiException>()),
      );

      final timeoutClient = HttpMerchantBackendClient(
        baseUri: Uri.parse('https://api.example.test'),
        config: ShaivikUpiConfig(
          retryPolicy: RetryPolicy(maxAttempts: 1),
        ),
        transport: (
            {required method,
            required uri,
            required headers,
            body,
            required timeout}) async {
          throw ShaivikUpiException(
            ShaivikUpiErrorCode.timeout,
            'Timed out',
            isRetryable: true,
          );
        },
      );
      await expectLater(
        () => timeoutClient.getPaymentStatus('pay_timeout'),
        throwsA(
          isA<ShaivikUpiException>().having(
            (e) => e.code,
            'code',
            ShaivikUpiErrorCode.timeout,
          ),
        ),
      );
    });
  });

  group('MethodChannelShaivikUpiBridge', () {
    const channel = MethodChannel('in.shaivik.upi/bridge');

    tearDown(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, null);
    });

    test(
        'detects Android UPI channels via method channel and returns empty on iOS',
        () async {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (call) async {
        if (call.method == 'detectInstalledUpiApps') {
          return <String>['GPAY', 'phonepe', 'unknown_app'];
        }
        if (call.method == 'launchUpiIntent') {
          throw PlatformException(code: 'APP_UNAVAILABLE');
        }
        return 'returned';
      });

      final androidBridge = MethodChannelShaivikUpiBridge(
        channel: channel,
        platformOverride: TargetPlatform.android,
      );
      final apps = await androidBridge.detectInstalledUpiChannels();
      expect(apps, <UpiChannel>[UpiChannel.gpay, UpiChannel.phonepe]);

      final unavailable = await androidBridge
          .launchUpiIntent(Uri.parse('upi://pay?pa=demo@bank&am=100'));
      expect(unavailable, CheckoutLaunchOutcome.appUnavailable);

      final iosBridge = MethodChannelShaivikUpiBridge(
        channel: channel,
        platformOverride: TargetPlatform.iOS,
      );
      expect(await iosBridge.detectInstalledUpiChannels(), isEmpty);
      expect(
        await iosBridge.launchUpiIntent(Uri.parse('upi://pay?pa=demo@bank')),
        CheckoutLaunchOutcome.unsupported,
      );
    });
  });
}
