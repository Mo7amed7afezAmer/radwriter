# Security notes & accepted advisories

## Posture summary (production stack, `deploy/`)

- Single origin behind Caddy (TLS + HSTS + nosniff/frame/referrer headers);
  MySQL on an internal-only docker network, no published ports; Swagger off in
  production; request bodies never logged (PHI); pino JSON logs with request ids.
- Auth: bcrypt(12), 15m access + rotating hashed refresh tokens, server-side
  revocation on logout/password change/deactivation/admin reset, login throttle
  10/min, forced password rotation for new/reset accounts, RBAC guard
  (`manage:users` admin-only), per-user data scoping in every service.
- Validation: global whitelist + `forbidNonWhitelisted`; `.docx` extract capped
  at 15 MB and magic-byte checked; AI routes body-limited (50 MB) and throttled
  30/min; everything else 1 MB.
- Integration credentials encrypted at rest with AES-256-GCM
  (`CREDENTIALS_KEY`), never returned in plaintext (masked placeholders).
- Audit log rows: login/logout/password change, user CRUD, template CRUD,
  integration CRUD, report sign.

## Known limitations (documented, not yet mitigated)

- **CSP**: no Content-Security-Policy header — Next.js inline runtime scripts
  need nonce plumbing; revisit with `next.config` CSP support.
- **Tokens in localStorage**: standard SPA trade-off; XSS in the app would
  expose tokens. Mitigated by short access TTL + rotation + revocation.
- **Gemini / PHI**: dictation audio and report text transit Google's
  Generative Language API. A BAA with Google (or a Vertex AI deployment) is the
  operator's responsibility before storing real PHI.

## Accepted (documented) advisories

### postcss < 8.5.10 via `next@16.2.x` (GHSA-qx2v-qp2m-jg93, moderate)
- `next` exact-pins `postcss@8.4.31` internally; npm overrides do not take effect
  against it, and the bump only lands in Next 16.3.
- **Why accepted:** the advisory is an XSS in postcss's CSS *stringify* output,
  exploitable only when compiling untrusted CSS. RadScribe compiles only its own
  authored stylesheets at **build time**; no user-supplied CSS is ever processed.
- **Action:** re-run `npm audit` after upgrading to Next 16.3+ and remove this
  entry once clean.

## Fixed
- `multer` DoS advisories (GHSA-72gw-mp4g-v24j, GHSA-3p4h-7m6x-2hcm): forced
  `multer@^2.2.0` via `overrides` in `backend/package.json` (Nest 11 still pins
  2.1.1). Remove the override when `@nestjs/platform-express` bumps it.
- `js-yaml` merge-key DoS (GHSA-h67p-54hq-rp68): resolved by `npm audit fix`.
