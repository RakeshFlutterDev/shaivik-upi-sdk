# Security Policy

## Supported Versions

| Version | Component | Status |
| --- | --- | --- |
| `0.1.x` | Backend npm packages (`@shaivik-upi/*`) | Active (pre-publication) |
| `0.2.x` | Flutter client SDK (`shaivik_upi`) + Backend | Active (pre-publication) |

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Instead, report suspected vulnerabilities privately using **GitHub Security Advisories** for this repository:
`https://github.com/RakeshFlutterDev/shaivik-upi-sdk/security/advisories/new`

Please include:
- A clear description of the vulnerability and potential impact
- Affected package(s) and version(s)
- Minimal reproduction steps using **mock or synthetic test data only**
- Suggested remediation, if known

**Never** attach real API keys, webhook secrets, encryption keys, customer PII, or live transaction IDs to a vulnerability report.

### Response Process

- Maintainers aim to acknowledge valid private reports within **72 hours**.
- Confirmed vulnerabilities will be tracked privately until a fix and advisory are prepared.
- Please allow reasonable time for remediation before any public disclosure.

## Security Design Guarantees

- **Zero implicit credential loading:** Backend providers require explicit credentials passed at construction time; the Flutter SDK accepts no processor credentials at all.
- **No `NODE_ENV` mock bypass:** Mocked HTTP responses must be injected explicitly via `httpFetch` / `HttpTransport` in tests.
- **Timing-safe comparisons:** All HMAC signatures and secret hashes use `crypto.timingSafeEqual`.
- **Key separation:** Checkout token signing secrets and at-rest encryption keys never fall back to one another.
- **Server-authoritative verification:** Payment finality requires server-to-server provider lookup verifying `order_id`, `amount`, and `currency`.
- **SSRF defense:** `resolveSafeHttpTarget` / `safeHttpRequest` validate protocols, block private/loopback/link-local/metadata IP ranges, pin DNS resolution, and enforce response byte caps.
- **Fail-closed mobile checks:** `PaymentSession.fromJson` rejects leaked backend secret fields, and both client and server loggers redact sensitive keys, emails, and phone numbers.
