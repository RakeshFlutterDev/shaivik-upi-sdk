final RegExp _sensitiveKeyPattern = RegExp(
  r'(secret|password|pin|cvv|cvc|pan|card|authorization|signature|apikey|api_key|keysecret|key_secret|clientsecret|client_secret|merchantkey|merchant_key|webhooksecret|webhook_secret|token|private_key|encryption_key)',
  caseSensitive: false,
);

final RegExp _razorpayKeyPattern = RegExp(r'rzp_(live|test)_[A-Za-z0-9]+');
final RegExp _bearerHeaderPattern = RegExp(
  r'(Bearer|Basic)\s+[A-Za-z0-9\-._~+/=]+',
  caseSensitive: false,
);
final RegExp _emailPattern = RegExp(
  r'([A-Za-z0-9._%+\-])[A-Za-z0-9._%+\-]*(@[A-Za-z0-9.\-]+\.[A-Za-z]{2,})',
);

/// Redacts common credential patterns and masks email addresses inside text.
String redactSensitiveText(String input) {
  return input
      .replaceAll(_razorpayKeyPattern, '[REDACTED_KEY]')
      .replaceAllMapped(
        _bearerHeaderPattern,
        (match) => '${match.group(1)} [REDACTED]',
      )
      .replaceAllMapped(
        _emailPattern,
        (match) => '${match.group(1)}***${match.group(2)}',
      );
}

/// Masks a phone number while keeping only the last four digits when available.
String maskPhoneNumber(String phone) {
  final digits = phone.replaceAll(RegExp(r'\D'), '');
  if (digits.length < 4) return '[REDACTED]';
  return '******${digits.substring(digits.length - 4)}';
}

/// Masks an email address preserving only the first character and domain.
String maskEmailAddress(String email) {
  final atIndex = email.indexOf('@');
  if (atIndex <= 1) return '[REDACTED]';
  return '${email[0]}***${email.substring(atIndex)}';
}

/// Returns true if a JSON field name represents a secret that must never be
/// sent to or logged by a mobile client SDK.
bool isSensitiveKeyName(String key) => _sensitiveKeyPattern.hasMatch(key);

/// Deeply sanitizes a value for safe diagnostic logging.
Object? redactSensitiveData(Object? value, {int depth = 0}) {
  if (depth > 4 || value == null) return value;
  if (value is String) return redactSensitiveText(value);
  if (value is num || value is bool) return value;
  if (value is List<Object?>) {
    return value
        .take(20)
        .map((item) => redactSensitiveData(item, depth: depth + 1))
        .toList(growable: false);
  }
  if (value is Map<Object?, Object?>) {
    final result = <String, Object?>{};
    for (final entry in value.entries) {
      final key = entry.key.toString();
      if (_sensitiveKeyPattern.hasMatch(key)) {
        result[key] = '[REDACTED]';
      } else if (key.toLowerCase().contains('email') && entry.value is String) {
        result[key] = maskEmailAddress(entry.value! as String);
      } else if ((key.toLowerCase().contains('phone') ||
              key.toLowerCase().contains('mobile')) &&
          entry.value is String) {
        result[key] = maskPhoneNumber(entry.value! as String);
      } else {
        result[key] = redactSensitiveData(entry.value, depth: depth + 1);
      }
    }
    return result;
  }
  return redactSensitiveText(value.toString());
}
