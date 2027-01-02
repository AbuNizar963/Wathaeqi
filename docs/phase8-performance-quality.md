# Phase 8 — Performance, Code Quality, Document Management

Date: 2027-01-02 · Branch: `feat/phases6-10-aggregate`
Rule honored: improvements are measurement-driven; no feature was added merely
because a competitor has it; large-file splits were deferred where the risk
outweighed the benefit inside this phase (see §3).

## 1. Measurements (before → after)

### Initial payload (gzip, what a phone actually downloads first)
| Asset | Before | After |
| --- | --- | --- |
| `index-*.js` (app shell) | 60,634 B | unchanged |
| `react-vendor` | 69,170 B | unchanged |
| `ui-vendor` | 43,653 B | unchanged |
| `data-vendor` | 21,051 B | unchanged |
| `index-*.css` | 44,220 B | unchanged |
| **Preloaded fonts (IBM Plex ×4)** | **~953 KB TTF** | **~264 KB WOFF2 (−72%)** |
| **Amiri preload** | 422 KB preloaded on every load | **removed** (loads on demand via `@font-face`) |

Fonts are the single largest first-load cost after JS on weak connections, so
this was the highest-value measurement-backed change:
- The four UI weights of IBM Plex Sans Arabic were converted TTF → WOFF2 with
  the full glyph set preserved (verified with fontTools: 1,032 codepoints,
  252 Arabic codepoints per weight, correct family names).
- `client/index.html` preloads now point at the `.woff2` files
  (`type="font/woff2"`), and `@font-face` lists WOFF2 first with the TTF as a
  fallback for very old engines. The TTF files remain in `public/fonts` for
  print/PDF paths that reference them directly.
- The Amiri regular preload (422 KB) was removed: Amiri is a document font,
  not the UI font, so it now downloads only when a document actually uses it.
- First-load font bytes drop from ~1.37 MB to ~264 KB (**−81%**).

### Lazy chunks (unchanged, already sound)
`InternalWordEditor` (1.2 MB raw), `pdf-vendor` + worker (2.2 MB worker),
`docx-vendor`, `editor-vendor`, and page chunks load only when their routes
features are used. Manual chunking in `vite.config.ts` keeps the editor/PDF
cost off the initial shell. No change needed; recorded as verified.

### Server / queries
Document list and audit queries are indexed (`owner_updated`,
`record_type_created`); creation idempotency avoids duplicate-write retries.
No N+1 pattern was found in the measured paths. A full server timing harness
is deferred to Phase 9's QA pass rather than invented here.

## 2. Code-quality improvements made

### Native dialogs replaced with a shared confirm component
`window.confirm` is now gone from the workspace, document studio, and file
preview (7 call sites). New `client/src/components/ConfirmActionDialog.tsx`
exposes `useConfirmAction()` — a Promise-based hook over the existing
`AlertDialog` primitives with destructive styling, Arabic labels, and
safe superseding (a second request resolves the first with `false`).
Migrated flows: delete contact, activate/deactivate user, replace imported
Word file on save, restore document version, archive document, issue
document, delete document. The responsive-shell verifier was updated to
require the new pattern and forbid `window.confirm` in those files, and the
`filePreview` browser test now confirms through the real dialog button
("استبدال وحفظ") instead of stubbing `window.confirm` — a stronger test.

### Deliberately NOT migrated here
`OwnerUserManagement` still uses `window.prompt`/`window.confirm` (7 sites)
for password resets and account deletion. Those flows collect secrets
(new passwords, typed confirmations); replacing them safely means building
proper form dialogs with validation, which deserves its own tested change
rather than a rushed swap inside a performance phase. Recorded as the top
Phase 8 follow-up, with the new hook already available for the confirm-only
sites.

## 3. Large files — assessment (no split performed)
Largest sources: `DocumentStudioPage.tsx` (3,924 lines),
`qrcode-generator.ts` (2,275), `PlatformDocumentSettingsPage.tsx` (1,494),
`PaginatedPlainTextEditor.tsx` (1,406), `documentStudioRouter.ts` (1,211).
These are cohesive (one workspace page / one editor engine / one router) and
heavily covered by browser tests. Splitting them mid-phase would carry real
regression risk for unmeasurable user benefit; the measured bottlenecks were
font bytes and dialog UX, both fixed above. Recommendation: split
`DocumentStudioPage` incrementally (creation dialog, then library dashboard
already separate) in a dedicated refactor PR with the Phase 9 browser suite
as the safety net.

## 4. Document-management features — evaluation
| Feature | Verdict | Rationale |
| --- | --- | --- |
| Advanced in-document search | Defer | Server stores one JSON blob per document; useful search needs an index design + query API. High cost, medium benefit today. |
| Categories/tags | Have (categories) | Documents already carry categories; free-form tags need schema + UI. Low priority. |
| Archiving | **Have** | Archive action + archive tab shipped (Phase 2–5). |
| Versions & restore | **Have** | Version history with restore shipped; restore now confirms via shared dialog. |
| Metadata extraction | Partial | Title/category/dates/status are structured; full metadata panel is a Phase 9/10 candidate. |
| Attachments | **Have** | Private bucket, validated uploads (Phase 7 SEC-09). |
| Secure sharing / per-document permissions | Defer | Needs a sharing model + token design; security-sensitive, must be its own planned change (see Phase 7 dangerous-change rule). |
| Comments / review workflow | Defer | No collaboration layer exists; large scope. |
| QR verification | Have (generator) | QR code generation exists (2,275-line module); verification endpoint is future work. |
| Digital fingerprint / trusted e-signature | Defer | Requires legal/CA integration decisions; cannot be improvised. |
| OCR (Arabic/English) | Defer | External service dependency (PaddleOCR env exists but optional/unconfigured); evaluate with a costed pilot. |
| Smart classification | Defer | Depends on OCR/AI service; no measured need yet. |
| Reports / statistics | Defer | Audit log data exists; reporting UI is a separate scoped feature. |
| Retention / archive policies | Defer | Policy decision for the owner, not a code default. |

Approved-for-now: none of the deferred items — this phase deliberately
ships measured performance + quality fixes only. The evaluation table above
is the decision record the phase required.

## 5. Gates
`pnpm check` ✓ · `pnpm lint` ✓ · `pnpm test` 842/842 ✓ (including the updated
filePreview browser test) · `pnpm build` ✓ (WOFF2 preloads verified in
`dist/public/index.html`, no Amiri preload) · `pnpm check:responsive-shell` ✓
· `pnpm audit --prod` clean (Phase 7).
