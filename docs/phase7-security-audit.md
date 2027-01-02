# Phase 7 — Security Audit and Data Safety (Wathaeqi)

Date: 2027-01-02 · Branch: `feat/phases6-10-aggregate` · Scope: authentication,
sessions, XSS/CSRF/injection, API authorization, uploads, CORS/CSP, secrets,
dependencies, permissions, database integrity, storage, audit log.
Dangerous-change rule honored: **no** live login mechanism, session secret, or
database schema was changed in this phase. Fixes below are code-level and
backward compatible; live changes were limited to removing one verified-stale
API key (see SEC-05).

## Findings

### SEC-01 — Session token in localStorage (P1, accepted risk, documented)
`client/src/lib/sessionToken.ts` stores the session token in `localStorage`
(with in-memory + sessionStorage fallbacks). Any XSS would expose it.
Mitigations already in place: strict production CSP on the API surface
(`script-src 'self'` + Google Maps allowlist), no `eval`/inline-script sinks
found, the only `dangerouslySetInnerHTML` is the chart style block (hardened
in SEC-03), same-origin POST guard in `server/app.ts`, and the token is
length-capped (16,384). Moving to `HttpOnly` cookies would require a login
flow change across the Appwrite function boundary (cross-site cookie with
`SameSite=None; Secure` + CSRF token), which is exactly the "dangerous change"
the phase rules forbid without a tested plan. **Decision:** keep the current
mechanism, record the residual risk, and schedule the cookie migration as a
dedicated, separately tested change (Phase 8 candidate). No active session
secret was rotated.

### SEC-02 — Static site served without CSP (P1 → fixed in code)
The Express app sets a strict CSP, but the live site is served by Appwrite as
static files; `curl -sI https://wathaeqi.appwrite.network/` showed **no**
`Content-Security-Policy` header (only Appwrite's HSTS/nosniff). **Fix:**
`vite.config.ts` now injects the same production policy as a `<meta>` tag at
build time (`siteSecurityHeaders`, `apply: "build"` so dev is unaffected).
Verified in `dist/public/index.html` after `pnpm build`. Note: `frame-ancestors`
is not valid in meta form and is omitted there; the API still sends the full
header policy including `frame-ancestors 'none'` and `X-Frame-Options: DENY`.

### SEC-03 — Chart style injection surface (P2 → fixed)
`client/src/components/ui/chart.tsx` interpolated chart-config colors into a
`<style>` block via `dangerouslySetInnerHTML`. Values come from developer
config, not users, but a value containing `}`/`;`/`url(` could break out.
**Fix:** `safeCssColor()` allowlist (hex, named colors, `rgb()/hsl()`,
`var(--…)`) drops anything else. No behavior change for valid configs.

### SEC-04 — `window.prompt/confirm` remains (P2, UX not security)
13 call sites remain (OwnerUserManagement, DocumentStudioPage,
WorkspacePage, FilePreview). They are not an injection risk, but they block
the mobile-first UX and are inconsistent with the design system. Recorded
for Phase 8 (replace with in-app dialogs); not changed here to avoid
regression risk in security-sensitive owner flows during the audit phase.

### SEC-05 — Stale Appwrite project key (P2 → removed live)
Live inventory (2027-01-02): exactly one project key existed —
`wathaeqi-netlify-fn-6` ("Wathaeqi Netlify Functions", created 2026-11-17,
**last accessed 2026-11-18**, no expiry). The codebase has zero Netlify
references (CI actively forbids them), and the function authenticates with
its own execution key. **Action taken:** key deleted via the Appwrite MCP
write tool; verified afterward: project key list = 0, site returns 200, API
function responds normally. This touches no active session or secret.

### SEC-06 — Anonymous auth enabled but unused (P3, no change)
Appwrite project settings enable `anonymous` login. No client, server, or
Flutter code creates anonymous sessions (grep: only `crossOrigin="anonymous"`
for images). Because the phase rule forbids disabling login methods without
verification, it was **left as-is** and recorded here. Recommended follow-up:
disable `anonymous` in project settings after confirming no external client
relies on it (none found in this repo).

### SEC-07 — CORS and CSRF posture (verified sound)
Function CORS (`appwrite/functions/wathaeqi-api/src/main.ts`) reflects only
origins in `APPWRITE_WEB_ORIGINS`, never reflects unapproved origins, sends
`Vary: Origin`, `Cache-Control: no-store`, `nosniff`, `Referrer-Policy:
no-referrer`, and caps preflight at 600s. The Express layer additionally
rejects cross-origin state-changing `/api/` requests that are neither
same-origin nor from a configured origin (403). Auth is by `Authorization`
Bearer token (not ambient cookies), so classic CSRF does not apply; the
same-origin guard is defense in depth. No wildcard origin anywhere.

### SEC-08 — Authorization model (verified sound)
`tRPC` procedures are `publicProcedure` only for `me`, `ownerSetupStatus`,
`createInitialOwner`, `login`, `logout`. `createInitialOwner` requires a
32+ char setup secret compared with `timingSafeEqual`, is rate-limited, and
is gated by `isInitialOwnerSetupAvailable()`. Everything else uses
`authenticatedProcedure` (401 without a valid session) and
`platformOwnerProcedure` (403 unless platform owner) where required.
Document/workspace routers scope queries by `ctx.user` ownership.

### SEC-09 — Upload validation (verified sound)
`documentUploadValidation.ts` allowlists extensions → canonical MIME types,
rejects extension/MIME mismatches (including Appwrite metadata checks in the
router), and validates PDF/PNG/JPEG/WebP/DOCX byte signatures before storage.
Bucket `document-attachments` is private (`create("users")`, file security,
encryption, antivirus, metadata stripping, 25 MB cap — verified in the
earlier live inventory). Image inserts in the editor are capped at 2 MB
client-side and 3,000,000 chars server-side.

### SEC-10 — Secrets and dependencies (verified sound)
- `git grep` over tracked files found no private keys, tokens, or API keys.
- `.env.example` lists names only. Live function secrets
  (`AUTH_SESSION_SECRET`, `OWNER_SETUP_SECRET`) remain server-side, were not
  revealed, rotated, or logged.
- `pnpm audit --prod`: **No known vulnerabilities found.**
- Workflows present: `secret-scan` (gitleaks, full history), `codeql`,
  `supply-chain-security`, `security-quality`, `dependency-review`, `ci`.

### SEC-11 — Database integrity (verified, no changes)
19 tables in `wathaeqi-db`. User-owned tables (`documents`, `templates`,
`contacts`, `attachments`) use `rowSecurity=true` with `create("users")`;
the remaining 15 are server-only (`[]` permissions, function access only).
Unique indexes protect `app_records(recordType, recordKey)`,
`organizations(id/code)`, `users(id/authUserId)`. All columns `available`,
no errors. `users.passwordHashCiphertext` holds application-encrypted scrypt
hashes only. No schema change was needed or made.

### SEC-12 — Audit log (verified sound, Phase 2 behavior intact)
`recordAuditEvent` swallows `writeAuditLog` failures and returns
`auditLogRecorded` so a logging outage never fails the primary operation or
misreports a successful save as failed (Phase 2 fix, regression-tested).
Audit rows live in server-only `app_records`; no client write path exists.
Entries contain operation metadata only — no tokens, passwords, or document
bodies.

## Data-safety statement
No data was deleted, migrated, or re-permissioned in this phase. The single
live change (SEC-05) removed an unused credential and was verified
non-disruptive within the same minute. Backups/restore procedures remain the
Appwrite platform responsibility; a documented export/restore drill is
recommended as a Phase 8/10 item (not executed here — no production data
change was authorized for drill purposes).

## Gates run for this phase
`pnpm check` ✓ · `pnpm lint` ✓ · `pnpm test` 842/842 ✓ · `pnpm build` ✓
(CSP meta verified in output) · editor touch browser test at 412px ✓ ·
`pnpm audit --prod` clean ✓ · live site/API smoke after key deletion ✓.
