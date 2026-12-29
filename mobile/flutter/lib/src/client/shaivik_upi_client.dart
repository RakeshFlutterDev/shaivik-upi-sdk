import 'dart:async';

import '../backend/merchant_backend_client.dart';
import '../configuration/shaivik_upi_config.dart';
import '../exceptions/shaivik_upi_exception.dart';
import '../models/payment_failure.dart';
import '../models/payment_request.dart';
import '../models/payment_response.dart';
import '../models/payment_result.dart';
import '../models/payment_session.dart';
import '../models/payment_status.dart';
import '../models/upi_channel.dart';
import '../platform/platform_capabilities.dart';
import '../platform/shaivik_upi_platform_bridge.dart';

/// Client-only Flutter SDK entry point for server-authoritative UPI payments.
///
/// Security guarantees:
/// - Contains zero processor API keys, webhook secrets, or encryption keys.
/// - Never verifies signatures on the client.
/// - Never treats checkout launch/app-return callbacks as payment success.
/// - Returns [VerifiedPaymentSuccess] **only** when your merchant backend
///   reports `status == SUCCESS` and `serverVerified == true`.
class ShaivikUpiClient {
  ShaivikUpiClient({
    required this.backendClient,
    required this.platformBridge,
    ShaivikUpiConfig? config,
    Future<void> Function(Duration)? delayFn,
    DateTime Function()? clock,
  })  : config = config ?? ShaivikUpiConfig(),
        _delayFn = delayFn ?? Future<void>.delayed,
        _clock = clock ?? DateTime.now;

  final MerchantBackendClient backendClient;
  final ShaivikUpiPlatformBridge platformBridge;
  final ShaivikUpiConfig config;
  final Future<void> Function(Duration) _delayFn;
  final DateTime Function() _clock;

  final Set<String> _completedPaymentIds = <String>{};

  Future<PlatformCapabilities> detectCapabilities() =>
      platformBridge.detectCapabilities();

  Future<List<UpiChannel>> detectInstalledUpiChannels() =>
      platformBridge.detectInstalledUpiChannels();

  Future<PaymentSession> createSession(PaymentRequest request) =>
      backendClient.createPaymentSession(request);

  /// Guard helper for apps receiving asynchronous deep-link / app-return
  /// callbacks. Rejects duplicate completions for the same [paymentId].
  void registerExternalCompletion(String paymentId) {
    final normalized = paymentId.trim();
    if (normalized.isEmpty) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidRequest,
        'paymentId must not be empty.',
      );
    }
    if (_completedPaymentIds.contains(normalized)) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.duplicateCompletion,
        'Duplicate completion callback ignored for payment $normalized.',
      );
    }
    _completedPaymentIds.add(normalized);
  }

  /// Runs the end-to-end client flow:
  /// 1. Creates a payment session via [backendClient].
  /// 2. Launches a provider-approved Android UPI intent when requested and
  ///    permitted; otherwise falls back safely to hosted checkout.
  /// 3. Handles cancellation/unavailable apps cleanly.
  /// 4. Polls [backendClient.getPaymentStatus] until a server-verified
  ///    terminal outcome or timeout is reached.
  Future<PaymentResult> startPayment(
    PaymentRequest request, {
    bool preferUpiIntent = false,
    CancellationToken? cancellationToken,
  }) async {
    if (cancellationToken?.isCancelled == true) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.cancelled,
        'Payment was cancelled before starting.',
      );
    }

    final session = await backendClient.createPaymentSession(request);
    final capabilities = await platformBridge.detectCapabilities();

    CheckoutLaunchOutcome launchOutcome = CheckoutLaunchOutcome.unsupported;

    if (preferUpiIntent &&
        capabilities.supportsUpiIntent &&
        session.supportsUpiIntent &&
        session.intentUrl != null) {
      launchOutcome = await platformBridge.launchUpiIntent(session.intentUrl!);
      if (launchOutcome == CheckoutLaunchOutcome.appUnavailable ||
          launchOutcome == CheckoutLaunchOutcome.unsupported) {
        // Safely fall back to hosted checkout when available.
        if (capabilities.supportsHostedCheckout &&
            session.checkoutUrl != null) {
          launchOutcome =
              await platformBridge.launchHostedCheckout(session.checkoutUrl!);
        }
      }
    } else if (capabilities.supportsHostedCheckout &&
        session.checkoutUrl != null) {
      launchOutcome =
          await platformBridge.launchHostedCheckout(session.checkoutUrl!);
    }

    if (launchOutcome == CheckoutLaunchOutcome.cancelled) {
      await _notifyCancellationSafely(
        session.paymentId,
        checkoutToken: session.checkoutToken,
        reason: 'user_cancelled_checkout',
      );
      return PaymentCancelled(
        paymentId: session.paymentId,
        reason: 'Checkout was cancelled by the user.',
      );
    }

    if (launchOutcome == CheckoutLaunchOutcome.appUnavailable) {
      return PaymentFailed(
        paymentId: session.paymentId,
        failure: PaymentFailure(
          code: ShaivikUpiErrorCode.appUnavailable.name,
          message: 'No compatible UPI app is available on this device.',
        ),
      );
    }

    if (launchOutcome == CheckoutLaunchOutcome.unsupported) {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.unsupportedPlatform,
        'This device does not support the requested checkout flow.',
      );
    }

    // Never trust client-side launch completion — always verify on the backend.
    registerExternalCompletion(session.paymentId);
    return pollPaymentStatus(
      session.paymentId,
      checkoutToken: session.checkoutToken,
      cancellationToken: cancellationToken,
    );
  }

  /// Polls [backendClient.getPaymentStatus] until the backend returns a
  /// terminal status or polling limits expire.
  Future<PaymentResult> pollPaymentStatus(
    String paymentId, {
    String? checkoutToken,
    CancellationToken? cancellationToken,
  }) async {
    final startedAt = _clock();
    PaymentResponse? lastResponse;

    for (var attempt = 1;
        attempt <= config.pollingPolicy.maxAttempts;
        attempt++) {
      if (cancellationToken?.isCancelled == true) {
        return PaymentCancelled(
          paymentId: paymentId,
          reason: 'Status verification polling was cancelled.',
          response: lastResponse,
        );
      }

      if (_clock().difference(startedAt) >= config.pollingPolicy.timeout) {
        return PaymentPendingVerification(
          paymentId: paymentId,
          reason: 'Timed out waiting for server-verified payment status.',
          lastResponse: lastResponse,
        );
      }

      final response = await backendClient.getPaymentStatus(
        paymentId,
        checkoutToken: checkoutToken,
      );
      lastResponse = response;

      if (response.isServerVerifiedSuccess) {
        return VerifiedPaymentSuccess(
          paymentId: paymentId,
          response: response,
        );
      }

      if (response.status == PaymentStatus.cancelled) {
        return PaymentCancelled(
          paymentId: paymentId,
          reason: response.failure?.message ?? 'Payment was cancelled.',
          response: response,
        );
      }

      if (response.status == PaymentStatus.failed ||
          response.status == PaymentStatus.expired) {
        return PaymentFailed(
          paymentId: paymentId,
          failure: response.failure ??
              PaymentFailure(
                code: response.status.wireValue,
                message: 'Payment ${response.status.wireValue.toLowerCase()}.',
              ),
          response: response,
        );
      }

      if (attempt < config.pollingPolicy.maxAttempts) {
        await _delayFn(config.pollingPolicy.interval);
      }
    }

    return PaymentPendingVerification(
      paymentId: paymentId,
      reason:
          'Payment is still awaiting server verification after polling attempts.',
      lastResponse: lastResponse,
    );
  }

  Future<void> _notifyCancellationSafely(
    String paymentId, {
    String? checkoutToken,
    String? reason,
  }) async {
    try {
      await backendClient.notifyCancellation(
        paymentId,
        checkoutToken: checkoutToken,
        reason: reason,
      );
    } on Object {
      // Cancellation notification is best-effort; backend timeout/webhook handles final state.
    }
  }
}
