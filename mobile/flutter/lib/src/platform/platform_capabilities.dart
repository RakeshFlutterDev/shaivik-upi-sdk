/// Coarse platform classification for capability checks.
enum TargetPlatformKind {
  android,
  ios,
  other,
}

/// Describes what payment launch capabilities are safely supported on the
/// current device platform.
class PlatformCapabilities {
  const PlatformCapabilities({
    required this.platform,
    required this.supportsHostedCheckout,
    required this.supportsUpiIntent,
    required this.supportsUpiAppDetection,
    required this.limitationNotes,
  });

  final TargetPlatformKind platform;
  final bool supportsHostedCheckout;
  final bool supportsUpiIntent;
  final bool supportsUpiAppDetection;
  final List<String> limitationNotes;

  /// Conservative iOS defaults reflecting platform restrictions on arbitrary
  /// UPI intent launching and app enumeration.
  static const PlatformCapabilities iosDefault = PlatformCapabilities(
    platform: TargetPlatformKind.ios,
    supportsHostedCheckout: true,
    supportsUpiIntent: false,
    supportsUpiAppDetection: false,
    limitationNotes: <String>[
      'Direct UPI intent flows and arbitrary UPI app discovery are restricted on iOS.',
      'Use provider-approved hosted checkout or approved browser/app-switch flows only.',
    ],
  );

  /// Conservative Android defaults (host app must wire approved native APIs).
  static const PlatformCapabilities androidDefault = PlatformCapabilities(
    platform: TargetPlatformKind.android,
    supportsHostedCheckout: true,
    supportsUpiIntent: true,
    supportsUpiAppDetection: true,
    limitationNotes: <String>[
      'UPI intent requires an approved payment provider URI and Android package visibility declarations.',
      'Final payment success must always be confirmed by your merchant backend.',
    ],
  );

  static const PlatformCapabilities unsupportedDefault = PlatformCapabilities(
    platform: TargetPlatformKind.other,
    supportsHostedCheckout: false,
    supportsUpiIntent: false,
    supportsUpiAppDetection: false,
    limitationNotes: <String>[
      'No native UPI or hosted checkout bridge is configured for this platform.',
    ],
  );
}
