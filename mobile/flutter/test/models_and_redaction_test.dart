import 'package:flutter_test/flutter_test.dart';
import 'package:shaivik_upi/shaivik_upi.dart';

void main() {
  group('Models & Serialization', () {
    test('serializes and deserializes PaymentRequest with integer minor units',
        () {
      final request = PaymentRequest(
        amountMinor: 49900,
        currency: 'inr',
        referenceId: 'ord_demo_1',
        description: 'Demo purchase',
        preferredChannel: UpiChannel.gpay,
        customer: const PaymentCustomer(
          name: 'Alice',
          email: 'alice@example.com',
          phone: '+919876543210',
        ),
        idempotencyKey: 'idem_demo_1',
        metadata: const <String, Object?>{'cartId': 'c1'},
      );

      final json = request.toJson();
      expect(json['amountMinor'], 49900);
      expect(json['currency'], 'INR');
      expect(json['preferredChannel'], 'GPAY');

      final roundTripped = PaymentRequest.fromJson(json);
      expect(roundTripped.amountMinor, 49900);
      expect(roundTripped.amountMajor, 499.0);
      expect(roundTripped.preferredChannel, UpiChannel.gpay);
      expect(roundTripped.customer?.email, 'alice@example.com');
    });

    test(
        'rejects invalid PaymentRequest amounts, currencies, and sensitive metadata',
        () {
      expect(
        () => PaymentRequest(amountMinor: 50),
        throwsA(isA<ShaivikUpiException>()),
      );
      expect(
        () => PaymentRequest(amountMinor: 1000, currency: 'IN'),
        throwsA(isA<ShaivikUpiException>()),
      );
      expect(
        () => PaymentRequest(
          amountMinor: 1000,
          metadata: const <String, Object?>{'keySecret': 'should_fail'},
        ),
        throwsA(isA<ShaivikUpiException>()),
      );
    });

    test(
        'deserializes PaymentSession and rejects leaked secret fields or non-HTTPS URLs',
        () {
      final session = PaymentSession.fromJson(<String, Object?>{
        'paymentId': 'pay_demo_1',
        'status': 'INITIATED',
        'amountMinor': 50000,
        'currency': 'INR',
        'environment': 'TEST',
        'checkoutUrl': 'https://checkout.example.test/pay/pay_demo_1',
        'intentUrl': 'upi://pay?pa=merchant@bank&am=500.00',
        'supportsUpiIntent': true,
      });

      expect(session.paymentId, 'pay_demo_1');
      expect(session.checkoutUrl?.scheme, 'https');
      expect(session.intentUrl?.scheme, 'upi');

      expect(
        () => PaymentSession.fromJson(<String, Object?>{
          'paymentId': 'pay_leak',
          'status': 'INITIATED',
          'amountMinor': 50000,
          'currency': 'INR',
          'environment': 'TEST',
          'keySecret': 'leaked',
        }),
        throwsA(
          isA<ShaivikUpiException>().having(
            (e) => e.code,
            'code',
            ShaivikUpiErrorCode.invalidResponse,
          ),
        ),
      );

      expect(
        () => PaymentSession.fromJson(<String, Object?>{
          'paymentId': 'pay_http',
          'status': 'INITIATED',
          'amountMinor': 50000,
          'currency': 'INR',
          'environment': 'LIVE',
          'checkoutUrl': 'http://insecure.example.test/pay',
        }),
        throwsA(isA<ShaivikUpiException>()),
      );
    });

    test(
        'PaymentResponse only treats SUCCESS + serverVerified=true as verified',
        () {
      final unverified = PaymentResponse.fromJson(<String, Object?>{
        'paymentId': 'pay_1',
        'status': 'SUCCESS',
        'amountMinor': 50000,
        'currency': 'INR',
        'serverVerified': false,
      });
      expect(unverified.isServerVerifiedSuccess, isFalse);

      final verified = PaymentResponse.fromJson(<String, Object?>{
        'paymentId': 'pay_1',
        'status': 'SUCCESS',
        'amountMinor': 50000,
        'currency': 'INR',
        'paymentChannel': 'PHONEPE',
        'serverVerified': true,
      });
      expect(verified.isServerVerifiedSuccess, isTrue);
      expect(verified.paymentChannel, UpiChannel.phonepe);
    });
  });

  group('Redaction & Security', () {
    test(
        'redacts secrets, bearer tokens, razorpay-shaped keys, emails, and phones',
        () {
      final sanitized = redactSensitiveData(<String, Object?>{
        'apiSecret': 'hidden_val',
        'webhook_secret': 'hidden_wh',
        'authorization': 'Bearer abcdef123456',
        'email': 'alice@example.com',
        'phone': '+919876543210',
        'note': 'Key rzp_test_MockKey999 should vanish',
      })! as Map<String, Object?>;

      expect(sanitized['apiSecret'], '[REDACTED]');
      expect(sanitized['webhook_secret'], '[REDACTED]');
      expect(sanitized['authorization'], '[REDACTED]');
      expect(sanitized['email'], 'a***@example.com');
      expect(sanitized['phone'], '******3210');
      expect(sanitized['note'], isNot(contains('rzp_test_')));
      expect(sanitized['note'], contains('[REDACTED_KEY]'));

      final ex = ShaivikUpiException(
        ShaivikUpiErrorCode.backendError,
        'Failed with Bearer secretToken123 for alice@example.com',
      );
      expect(ex.toString(), isNot(contains('secretToken123')));
      expect(ex.toString(), isNot(contains('alice@example.com')));
    });

    test('UPI channel normalization and VPA inference stay channel-only', () {
      expect(UpiChannel.normalize('google_pay'), UpiChannel.gpay);
      expect(UpiChannel.normalize('qr'), UpiChannel.upiQr);
      expect(UpiChannel.inferFromVpa('u@okicici'), UpiChannel.gpay);
      expect(UpiChannel.inferFromVpa('u@ybl'), UpiChannel.phonepe);
      expect(UpiChannel.inferFromVpa('u@paytm'), UpiChannel.paytm);
      expect(UpiChannel.inferFromVpa('u@bhim'), UpiChannel.bhim);
      expect(UpiChannel.inferFromVpa('u@otherbank'), UpiChannel.otherUpi);
    });
  });
}
