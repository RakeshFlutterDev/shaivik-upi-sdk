/// Canonical payment statuses aligned with the backend Shaivik UPI SDK.
enum PaymentStatus {
  created('CREATED'),
  initiated('INITIATED'),
  processing('PROCESSING'),
  success('SUCCESS'),
  failed('FAILED'),
  cancelled('CANCELLED'),
  expired('EXPIRED'),
  partiallyRefunded('PARTIALLY_REFUNDED'),
  refunded('REFUNDED'),
  unknown('UNKNOWN');

  const PaymentStatus(this.wireValue);
  final String wireValue;

  static PaymentStatus fromWireValue(Object? raw) {
    final value = (raw ?? '').toString().trim().toUpperCase();
    for (final status in PaymentStatus.values) {
      if (status.wireValue == value) return status;
    }
    return PaymentStatus.unknown;
  }

  bool get isTerminal =>
      this == PaymentStatus.success ||
      this == PaymentStatus.failed ||
      this == PaymentStatus.cancelled ||
      this == PaymentStatus.expired ||
      this == PaymentStatus.partiallyRefunded ||
      this == PaymentStatus.refunded;
}
