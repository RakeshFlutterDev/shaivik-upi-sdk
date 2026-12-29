# Security Policy

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Instead, report security issues privately through GitHub Security Advisories for this repository (or contact the maintainer privately). Include:

- A clear description of the vulnerability
- Affected package(s) and version
- Minimal reproduction steps (never include real API keys, customer data, or live transaction IDs)
- Potential impact and suggested remediation, if known

## Security Design Guarantees

- **Zero implicit credential loading:** Providers require explicit credentials passed at construction time.
- **No `NODE_ENV` mock bypass:** Mocked HTTP responses must be injected explicitly via the `httpFetch` option in tests.
- **Timing-safe comparisons:** All HMAC signatures and secret hashes use `crypto.timingSafeEqual`.
- **Key separation:** Checkout token signing secrets and at-rest encryption keys are separate and never fall back to one another.
- **Server-authoritative verification:** Signature verification is paired with a server-to-server provider status lookup verifying `order_id`, `amount`, and `currency`.
- **SSRF defense:** `resolveSafeHttpTarget` / `safeHttpRequest` validate protocols, block private/loopback/link-local/metadata IP ranges, pin DNS resolution, and enforce response byte limits.
- **Safe logging:** The SDK logger redacts sensitive keys (`secret`, `token`, `password`, `signature`, `authorization`, card fields) and masks emails and phone numbers.
