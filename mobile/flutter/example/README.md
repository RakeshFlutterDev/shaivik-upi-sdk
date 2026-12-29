# shaivik_upi Example (Mock Mode Only)

Demonstrates the full client flow with a mock merchant backend (zero real credentials or payments):

1. Request payment session from merchant backend
2. Launch hosted checkout or supported UPI flow
3. Handle user cancellation safely
4. Poll backend for payment status
5. Display only the server-verified final outcome (`VerifiedPaymentSuccess`)
