import 'package:flutter/material.dart';
import 'package:shaivik_upi/shaivik_upi.dart';

/// Mock merchant backend for local demo ONLY.
/// Replace with [HttpMerchantBackendClient] pointing to your real HTTPS server.
class _MockMerchantBackend implements MerchantBackendClient {
  _MockMerchantBackend({required this.shouldCancel});

  final bool shouldCancel;
  int _pollCount = 0;

  @override
  Future<PaymentSession> createPaymentSession(PaymentRequest request) async {
    _pollCount = 0;
    return PaymentSession(
      paymentId: 'pay_mock_demo_001',
      status: PaymentStatus.initiated,
      amountMinor: request.amountMinor,
      currency: request.currency,
      environment: ShaivikUpiEnvironment.test,
      checkoutUrl:
          Uri.parse('https://checkout.example.test/pay/pay_mock_demo_001'),
      checkoutToken: 'mock_session_token',
      provider: 'RAZORPAY',
    );
  }

  @override
  Future<PaymentResponse> getPaymentStatus(
    String paymentId, {
    String? checkoutToken,
  }) async {
    _pollCount++;
    if (shouldCancel) {
      return PaymentResponse(
        paymentId: paymentId,
        status: PaymentStatus.cancelled,
        amountMinor: 50000,
        currency: 'INR',
        serverVerified: false,
      );
    }
    if (_pollCount < 2) {
      return PaymentResponse(
        paymentId: paymentId,
        status: PaymentStatus.processing,
        amountMinor: 50000,
        currency: 'INR',
        serverVerified: false,
      );
    }
    return const PaymentResponse(
      paymentId: 'pay_mock_demo_001',
      status: PaymentStatus.success,
      amountMinor: 50000,
      currency: 'INR',
      paymentMethod: 'UPI',
      paymentChannel: UpiChannel.gpay,
      serverVerified: true,
    );
  }

  @override
  Future<void> notifyCancellation(
    String paymentId, {
    String? checkoutToken,
    String? reason,
  }) async {}
}

class _MockPlatformBridge implements ShaivikUpiPlatformBridge {
  _MockPlatformBridge({required this.simulateCancel});

  final bool simulateCancel;

  @override
  Future<PlatformCapabilities> detectCapabilities() async =>
      PlatformCapabilities.androidDefault;

  @override
  Future<List<UpiChannel>> detectInstalledUpiChannels() async =>
      const <UpiChannel>[UpiChannel.gpay, UpiChannel.phonepe];

  @override
  Future<CheckoutLaunchOutcome> launchHostedCheckout(Uri checkoutUri) async =>
      simulateCancel
          ? CheckoutLaunchOutcome.cancelled
          : CheckoutLaunchOutcome.returned;

  @override
  Future<CheckoutLaunchOutcome> launchUpiIntent(Uri intentUri) async =>
      simulateCancel
          ? CheckoutLaunchOutcome.cancelled
          : CheckoutLaunchOutcome.returned;
}

void main() => runApp(const ShaivikUpiExampleApp());

class ShaivikUpiExampleApp extends StatelessWidget {
  const ShaivikUpiExampleApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Shaivik UPI SDK Demo (Mock)',
      theme: ThemeData(colorSchemeSeed: Colors.blue, useMaterial3: true),
      home: const _DemoHomePage(),
    );
  }
}

class _DemoHomePage extends StatefulWidget {
  const _DemoHomePage();

  @override
  State<_DemoHomePage> createState() => _DemoHomePageState();
}

class _DemoHomePageState extends State<_DemoHomePage> {
  String _statusText = 'Idle (TEST mock mode — no real payments)';
  bool _busy = false;

  Future<void> _runDemo({required bool simulateCancel}) async {
    setState(() {
      _busy = true;
      _statusText = '1. Requesting session from mock backend...';
    });

    final client = ShaivikUpiClient(
      backendClient: _MockMerchantBackend(shouldCancel: simulateCancel),
      platformBridge: _MockPlatformBridge(simulateCancel: simulateCancel),
      config: ShaivikUpiConfig(
        environment: ShaivikUpiEnvironment.test,
        pollingPolicy: PollingPolicy(
          interval: const Duration(milliseconds: 250),
          timeout: const Duration(seconds: 5),
          maxAttempts: 5,
        ),
      ),
    );

    try {
      final result = await client.startPayment(
        PaymentRequest(
          amountMinor: 50000,
          currency: 'INR',
          referenceId: 'demo-order-001',
          description: 'Mock demo checkout',
          preferredChannel: UpiChannel.gpay,
          idempotencyKey: 'demo-idem-001',
        ),
      );
      if (!mounted) return;
      setState(() {
        _statusText = switch (result) {
          VerifiedPaymentSuccess(:final paymentId, :final response) =>
            'Server-verified SUCCESS: $paymentId (${response.paymentChannel?.wireValue ?? 'UPI'})',
          PaymentFailed(:final paymentId, :final failure) =>
            'FAILED: $paymentId (${failure.message})',
          PaymentCancelled(:final paymentId, :final reason) =>
            'CANCELLED: $paymentId (${reason ?? 'user cancelled'})',
          PaymentPendingVerification(:final paymentId, :final reason) =>
            'PENDING VERIFICATION: $paymentId ($reason)',
        };
      });
    } on ShaivikUpiException catch (err) {
      if (!mounted) return;
      setState(() => _statusText = err.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Shaivik UPI SDK Demo (Mock)')),
      body: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text(_statusText, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 24),
            FilledButton(
              onPressed: _busy ? null : () => _runDemo(simulateCancel: false),
              child: const Text('Simulate Verified Payment'),
            ),
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: _busy ? null : () => _runDemo(simulateCancel: true),
              child: const Text('Simulate Cancellation'),
            ),
          ],
        ),
      ),
    );
  }
}
