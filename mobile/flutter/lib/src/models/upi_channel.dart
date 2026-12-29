/// Supported UPI payment channels.
///
/// UPI apps are modeled strictly as payment channels — never as independent
/// payment processors.
enum UpiChannel {
  gpay('GPAY'),
  phonepe('PHONEPE'),
  paytm('PAYTM'),
  bhim('BHIM'),
  otherUpi('OTHER_UPI'),
  upiQr('UPI_QR');

  const UpiChannel(this.wireValue);
  final String wireValue;

  /// Normalizes a raw backend/user channel string to [UpiChannel], or returns
  /// null if unrecognized.
  static UpiChannel? normalize(Object? raw) {
    final normalized = (raw ?? '').toString().trim().toUpperCase();
    switch (normalized) {
      case 'GPAY':
      case 'GOOGLE_PAY':
      case 'GOOGLEPAY':
        return UpiChannel.gpay;
      case 'PHONEPE':
        return UpiChannel.phonepe;
      case 'PAYTM':
        return UpiChannel.paytm;
      case 'BHIM':
        return UpiChannel.bhim;
      case 'UPI_QR':
      case 'QR':
        return UpiChannel.upiQr;
      case 'OTHER':
      case 'OTHER_UPI':
        return UpiChannel.otherUpi;
      default:
        return null;
    }
  }

  /// Infers the likely UPI app channel from a payer VPA handle suffix.
  static UpiChannel inferFromVpa(String? vpa) {
    if (vpa == null || vpa.trim().isEmpty) return UpiChannel.otherUpi;
    final lower = vpa.trim().toLowerCase();
    if (RegExp(r'@(okaxis|okhdfcbank|okicici|oksbi)$').hasMatch(lower)) {
      return UpiChannel.gpay;
    }
    if (RegExp(r'@(ybl|ibl|axl)$').hasMatch(lower)) {
      return UpiChannel.phonepe;
    }
    if (RegExp(r'@(paytm|ptyes|ptaxis|pthdfc|ptsbi)$').hasMatch(lower)) {
      return UpiChannel.paytm;
    }
    if (RegExp(r'@(upi|bhim)$').hasMatch(lower)) {
      return UpiChannel.bhim;
    }
    return UpiChannel.otherUpi;
  }
}
