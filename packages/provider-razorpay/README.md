# @shaivik-upi/provider-razorpay

Razorpay payment processor adapter for Shaivik UPI SDK using native `fetch` and `node:crypto`.

Features:
- Order creation & validation
- UPI intent checkout config & single-use dynamic UPI QR
- Server-authoritative signature + status/amount/currency verification
- Order & QR status polling
- Full & partial refunds
- Raw-body HMAC-SHA256 webhook verification
- Client `getRazorpayOrderOptions` helper

Zero implicit `process.env` reads and zero `NODE_ENV` mock branches.

See the [root repository README](https://github.com/RakeshFlutterDev/shaivik-upi-sdk#readme) for full documentation.
