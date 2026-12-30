## Summary

<!-- Briefly describe the purpose and scope of this pull request. -->

## Affected Packages

- [ ] `@shaivik-upi/core`
- [ ] `@shaivik-upi/upi`
- [ ] `@shaivik-upi/security`
- [ ] `@shaivik-upi/provider-razorpay`
- [ ] `@shaivik-upi/express`
- [ ] `shaivik_upi` (`mobile/flutter/`)
- [ ] Docs / Examples / CI

## Security & Quality Checklist

- [ ] No API keys, webhook secrets, encryption keys, customer PII, or live payment IDs added
- [ ] No implicit `process.env` reads or `NODE_ENV` mock branches introduced in SDK packages
- [ ] Tests use mocked responses only (no real financial transactions)
- [ ] Docs updated where public API or platform limitations changed
- [ ] `npm run build && npm run lint && npm test` passed (if Node packages changed)
- [ ] `dart format --set-exit-if-changed . && flutter analyze && flutter test` passed (if Flutter changed)
- [ ] `gitleaks detect --no-git` reported no leaks
