import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../exceptions/shaivik_upi_exception.dart';
import '../models/upi_channel.dart';
import 'platform_capabilities.dart';

/// Result of handing control to hosted checkout or an approved UPI intent app.
///
/// NOTE: [returned] does **NOT** mean payment succeeded! Always poll the
/// merchant backend for the authoritative payment status.
enum CheckoutLaunchOutcome {
  returned,
  cancelled,
  appUnavailable,
  unsupported,
}

/// Platform bridge contract for launching hosted checkout, provider-approved
/// Android UPI intents, and querying available UPI apps through supported APIs.
abstract interface class ShaivikUpiPlatformBridge {
  Future<PlatformCapabilities> detectCapabilities();

  Future<List<UpiChannel>> detectInstalledUpiChannels();

  Future<CheckoutLaunchOutcome> launchHostedCheckout(Uri checkoutUri);

  Future<CheckoutLaunchOutcome> launchUpiIntent(Uri intentUri);
}

/// Default `MethodChannel` bridge (`in.shaivik.upi/bridge`).
///
/// Gracefully handles hosts that have not registered a native implementation
/// (returning [CheckoutLaunchOutcome.unsupported] or an empty app list rather
/// than crashing). Never invokes undocumented private APIs.
class MethodChannelShaivikUpiBridge implements ShaivikUpiPlatformBridge {
  MethodChannelShaivikUpiBridge({
    MethodChannel? channel,
    TargetPlatform? platformOverride,
  })  : _channel = channel ?? const MethodChannel('in.shaivik.upi/bridge'),
        _platformOverride = platformOverride;

  final MethodChannel _channel;
  final TargetPlatform? _platformOverride;

  TargetPlatform get _targetPlatform =>
      _platformOverride ?? defaultTargetPlatform;

  @override
  Future<PlatformCapabilities> detectCapabilities() async {
    if (_targetPlatform == TargetPlatform.iOS) {
      return PlatformCapabilities.iosDefault;
    }
    if (_targetPlatform == TargetPlatform.android) {
      return PlatformCapabilities.androidDefault;
    }
    return PlatformCapabilities.unsupportedDefault;
  }

  @override
  Future<List<UpiChannel>> detectInstalledUpiChannels() async {
    if (_targetPlatform != TargetPlatform.android) {
      return const <UpiChannel>[];
    }
    try {
      final raw =
          await _channel.invokeListMethod<String>('detectInstalledUpiApps');
      if (raw == null) return const <UpiChannel>[];
      return raw
          .map(UpiChannel.normalize)
          .whereType<UpiChannel>()
          .toSet()
          .toList(growable: false);
    } on MissingPluginException {
      return const <UpiChannel>[];
    } on PlatformException {
      return const <UpiChannel>[];
    }
  }

  @override
  Future<CheckoutLaunchOutcome> launchHostedCheckout(Uri checkoutUri) async {
    if (checkoutUri.scheme != 'https' && checkoutUri.scheme != 'http') {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidRequest,
        'Hosted checkout URI must use HTTP(S).',
      );
    }
    try {
      final result = await _channel.invokeMethod<String>(
        'launchHostedCheckout',
        <String, Object?>{'url': checkoutUri.toString()},
      );
      return _parseOutcome(result);
    } on MissingPluginException {
      return CheckoutLaunchOutcome.unsupported;
    } on PlatformException {
      return CheckoutLaunchOutcome.unsupported;
    }
  }

  @override
  Future<CheckoutLaunchOutcome> launchUpiIntent(Uri intentUri) async {
    if (_targetPlatform != TargetPlatform.android) {
      return CheckoutLaunchOutcome.unsupported;
    }
    if (intentUri.scheme.toLowerCase() != 'upi') {
      throw ShaivikUpiException(
        ShaivikUpiErrorCode.invalidRequest,
        'UPI intent URI must use the "upi" scheme.',
      );
    }
    try {
      final result = await _channel.invokeMethod<String>(
        'launchUpiIntent',
        <String, Object?>{'url': intentUri.toString()},
      );
      return _parseOutcome(result);
    } on MissingPluginException {
      return CheckoutLaunchOutcome.unsupported;
    } on PlatformException catch (err) {
      if (err.code == 'APP_UNAVAILABLE') {
        return CheckoutLaunchOutcome.appUnavailable;
      }
      return CheckoutLaunchOutcome.unsupported;
    }
  }

  CheckoutLaunchOutcome _parseOutcome(String? raw) {
    switch ((raw ?? '').trim().toLowerCase()) {
      case 'returned':
      case 'completed':
        return CheckoutLaunchOutcome.returned;
      case 'cancelled':
      case 'canceled':
        return CheckoutLaunchOutcome.cancelled;
      case 'app_unavailable':
        return CheckoutLaunchOutcome.appUnavailable;
      default:
        return CheckoutLaunchOutcome.unsupported;
    }
  }
}
