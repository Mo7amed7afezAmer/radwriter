# Security notes & accepted advisories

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
