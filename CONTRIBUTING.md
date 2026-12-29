# Contributing to Shaivik UPI SDK

Thank you for your interest in contributing!

## Development Setup

Requirements:
- Node.js `>= 22`
- npm `>= 10`

```bash
npm install
npm run build
npm run lint
npm test
```

## Contribution Rules

1. **No secrets or real credentials:** Never commit `.env` files, API keys, webhook secrets, customer data, or live payment payloads.
2. **Strict TypeScript & ESM:** All packages compile cleanly with `strict: true` and `verbatimModuleSyntax: true`.
3. **Zero unnecessary runtime deps:** Avoid adding runtime dependencies to `core`, `upi`, `security`, or `provider-razorpay`.
4. **Tests required:** Every bug fix or feature must include unit or integration tests using mocked HTTP (`httpFetch`). Never initiate real financial transactions in tests.
5. **Security checks:** Run `gitleaks detect` locally before opening a pull request.
