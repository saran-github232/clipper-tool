# Security Audit — Clipper Studio (Two-Agent & Instagram Integration)

**Date:** 27 December 2026  
**Scope:** Local Node/Express server (`server/`), React frontend (`src/`), Instagram Graph API client (`server/instagram.mjs`), AES-256-GCM token vault (`server/security/vault.mjs`), append-only audit log (`server/security/audit-log.mjs`), Agent 1 (`server/agents/analyst.mjs`), Agent 2 (`server/agents/publisher.mjs`, `server/agents/orchestrator.mjs`, `server/agents/render-part.mjs`).

---

## Controls Implemented & Verified

| Control | Implementation | Verification |
| :--- | :--- | :--- |
| **Official Meta API Only** | Facebook Login for Business (`graph.facebook.com`) + direct resumable Reels upload (`rupload.facebook.com`). Zero password collection, scraping, cookies, or unofficial private APIs. | Code review + mocked OAuth/upload flow in `tests/instagram-security.test.mjs`. |
| **Encrypted Token Storage** | Optional AES-256-GCM vault (`server/security/vault.mjs`) with random 12-byte IV, 16-byte auth tag, and 32-byte hex `CLIPPER_VAULT_KEY`. Falls back to server-memory-only when unset. Never stored in browser storage or returned via API JSON. | Round-trip, random IV, and ciphertext-tamper rejection tests passed (`tests/instagram-security.test.mjs`). |
| **OAuth CSRF & Session Hygiene** | 32-byte cryptographic `state` stored in a TTL-pruned `Map` (10-min expiry, single-use). Minimal scopes (`instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement`). Local disconnect and remote `/me/permissions` revoke supported. | Forged/invalid `state` rejected in `tests/instagram-security.test.mjs`. |
| **Outbound SSRF Allowlist** | `assertAllowedMetaUrl()` restricts all outbound Meta API and resumable `upload_uri` calls to `https://` on `graph.facebook.com`, `rupload.facebook.com`, or `graph.instagram.com`. | Blocks `http://`, `evil.example`, `169.254.169.254`, and `127.0.0.1` (`tests/instagram-security.test.mjs`). |
| **Secret Redaction & Audit Log** | `redactSecrets()` scrubs `Bearer`/`OAuth` headers, `access_token=`, `EAA...`, `IG...`, `AIza...`, `nvapi-...`, and active runtime secrets from errors and audit entries. Append-only JSONL log at `.clipper-data/audit/events.jsonl` (excluded from Git via `.gitignore`). | Verified token/secret fields are masked as `[REDACTED]` and CSV export works (`tests/instagram-security.test.mjs`). |
| **Local Loopback Server Hardening** | Binds to `127.0.0.1`; enforces `Host` (`127.0.0.1`/`localhost`), `Origin`, `Sec-Fetch-Site`, `HttpOnly; SameSite=Strict` `clipper_session` cookie, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`. | `tests/server.test.mjs` verified 401/403 rejections. |
| **Publishing Safety & Idempotency** | SHA-256 idempotency key (`mediaId + start + end + headerLabel + igUserId`) prevents duplicate posts on retry/restart. Pre-publish Reels spec validation (`validateReelsSpec`), caption sanitization (≤ 2,200 chars, ≤ 30 hashtags, control chars stripped), live quota check (`content_publishing_limit`), Dry-Run mode default, and explicit rights confirmation checkbox for live auto-publish. | Verified dry-run makes 0 external requests and duplicate retry is skipped (`tests/instagram-security.test.mjs`). |
| **Input & Media Bounds** | Strict UUID checks on pipeline/media/job IDs, 3-hour max source duration, 15–900 s clip length, 300 MB Reels upload cap, HDR rejection for SDR FFmpeg pipeline, ≥ 512 MB free-space checks on both `data` and `previews`, atomic JSON saves (`saveJson`). | Verified across `tests/agents.test.mjs` and `tests/server.test.mjs`. |

---

## Dependency Audit (`npm audit --omit=dev`, 27 Dec 2026)

Non-breaking `npm audit` reported **7 advisories (4 moderate, 3 high)** in transitive/existing dependencies:

- `body-parser` (2.0.0–2.3.0, high — `GHSA-27r3-jxmh-p828`): non-breaking `npm audit fix` available.
- `qs` (6.7.0–6.16.0, moderate — `GHSA-6pq8-jhm2-2vcw`): non-breaking `npm audit fix` available.
- `react-router` / `react-router-dom` (7.0.0–7.18.4, high — `GHSA-2rq8-3rm6-2w8f`, `GHSA-qhgm-jj2j-75wj`): non-breaking `npm audit fix` available (note: SSR DoS does not apply directly to this client-only SPA, still recommended to update).
- `minimatch` → `readdir-glob` → `archiver@8` (moderate — `GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`): upstream fix currently suggests downgrading `archiver@7.0.1` (breaking change); deferred until `archiver` publishes an updated `readdir-glob`/`minimatch`.

---

## External Requirements Before Live Instagram Publishing

1. **Meta Developer App & App Review:** Configure `META_APP_ID`, `META_APP_SECRET`, and `META_GRAPH_VERSION` in `.env`. Development mode works for app testers/admins; public users require Meta App Review for `instagram_content_publish`.
2. **Instagram Professional Account:** Personal Instagram accounts cannot publish via the Graph API. Link an Instagram Business or Creator account to a Facebook Page.
3. **HTTPS Redirect URI:** Meta requires `https://` for `INSTAGRAM_REDIRECT_URI` (e.g., trusted local cert via `mkcert` configured with `CLIPPER_TLS_CERT` and `CLIPPER_TLS_KEY` in `.env`; keep `certs/` untracked).
4. **Copyright & Terms Compliance:** Only auto-publish footage you own or are licensed to redistribute. Keep Review-First mode enabled for any third-party or sensitive content.
5. **Key Management:** Back up `CLIPPER_VAULT_KEY` securely if you enable persistent token storage; rotating/losing it invalidates stored encrypted tokens (simply reconnect Instagram to re-issue).
