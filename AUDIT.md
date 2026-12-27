# Clipper Studio Web — Audit & Remediation Log

**Date:** 27 December 2026  
**Scope:** `web/` (`src/`, `server/`, `shared/`, `tests/`, `vite.config.ts`, `tsconfig.app.json`, `package.json`)  
**Parent repo:** `https://github.com/saran-github232/editor.git` (Android/Kotlin source unchanged)

---

## Summary of Fixes Applied

| ID | Severity | Area | Finding | Resolution |
| --- | --- | --- | --- | --- |
| A-01 | Bug | `src/batch.tsx` | Invalid raw Windows-1252 byte `0x85` at offset 15,940 (`Rebuilding preview…`) broke strict UTF-8 parsing. | Replaced with valid UTF-8 ellipsis (`…`, `E2 80 A6`). Verified file decodes cleanly under strict UTF-8. |
| A-02 | Bug / Race | `src/batch.tsx` | `edit(j)` used `setTimeout(() => setSrt(j.srt || ''), 0)` to race past the `[selected]` effect clearing `srt`. | Replaced with a deterministic `pendingSrt` ref consumed inside the `[selected]` effect (or applied immediately when `mediaId` is unchanged). |
| A-03 | Bug / Visual | `src/clip-editor.tsx` | Text background `fillRect` used unclamped `ctx.measureText(line).width`, while `fillText` clamped lines to `canvas.width * 0.95`. | Measure each line once and clamp the background box width to `Math.min(width, maxWidth)`. |
| A-04 | Quality / Quality of Output | `src/clip-editor.tsx` | Overlay rasterization cap of `1920px` forced upscaling for `21:9` (`2520 × 1080`) exports. | Raised cap to `2560px` (still safely inside the server's `4096 × 4096` PNG limit). |
| A-05 | Reliability | `server/index.mjs` | `pump()` checked free space only on `data`, not `previews` (which defaults to OS temp and may be on a different drive). | Check 512 MB minimum free space on both `data` and `previews` before rendering. |
| A-06 | Storage Hygiene | `server/index.mjs` | Compatibility proxy MP4s in `previews/` never expired, and evicted files left stale entries in `proxyTasks`. | Extended `expirePreviews()` to remove `.mp4` proxies older than 24 hours (skipping active `preparing` tasks) and prune stale `proxyTasks` entries on `ENOENT` or expiry. |
| A-07 | Cleanup | `server/index.mjs` | Dead `concat.txt` file was written and deleted during merges even though merging uses `-filter_complex concat`. | Removed the unused `concat.txt` write and delete. |
| A-08 | API Consistency | `server/index.mjs` | Server accepted unused resolution `'420'` not exposed by UI or preferences. | Restricted `POST /api/jobs` resolution allowlist to `['original', '720', '1080', '2160']` to match UI and preferences. |
| A-09 | Security / Diagnostics | `server/cloud-speech.mjs` | `geminiModel` had no character allowlist; `nvidia-speech.py` `stderr` was discarded on parse failures. | Added `GEMINI_MODEL_PATTERN` (`/^[a-zA-Z0-9._-]+$/`, 120-char max, HTTP 400 on mismatch) and captured a bounded `stderr` tail with `NVIDIA_API_KEY` redacted. |
| A-10 | Reliability | `server/drive.mjs` | Single `pending` OAuth state variable caused concurrent Connect popups to overwrite each other. | Replaced with `pendingStates` `Map<string, number>` with 10-minute expiry pruning. |
| A-11 | UX / React Warnings | `src/clip-editor.tsx`, `src/pro-tools.tsx` | Clearing numeric inputs assigned `NaN` directly to controlled `<input type="number" value={...}>`. | Render `''` when non-finite while preserving explicit `Number.isFinite(...)` validation on submit/apply. |
| A-12 | Performance / Bundle | `src/api.ts`, `src/editor-route.tsx`, `src/main.tsx`, `vite.config.ts` | Main entry chunk shipped ~1.95 MB JS (entire Artcraft editor + MediaBunny) even on `/`, `/batch`, `/photo`, and `/settings`. | Extracted pure fetch/notify helpers (`src/api.ts`), lazy-loaded `/edit/:id` (`src/editor-route.tsx`), dynamically imported `createProject` on project creation, and configured Rollup `manualChunks` (`react-vendor`, `app-shared`, `editor-vendor`, excluding `?raw` legal imports). Initial JS dropped to **262.67 KB raw / 86.55 KB gzip** (no preload of `editor-vendor`). |
| A-13 | Tooling | `package.json`, `tsconfig.app.json`, `src/env.d.ts` | No `typecheck` script existed for the web app. | Added `npm run typecheck` (`tsc -p tsconfig.app.json --noEmit`) with ambient Vite/vendor declarations; passes with 0 errors. |

---

## Verification Snapshot (27 December 2026)

- **`npm run typecheck`**: passed (0 errors).
- **`npm run build`**: passed in **14.45 s** with zero circular chunk warnings.
  - Initial landing/batch/photo/settings JS: `index` (`69.38 KB`) + `react-vendor` (`188.25 KB`) + `app-shared` (`5.04 KB`) = **`262.67 KB` (`86.55 KB` gzip)**, down from `1,951.1 KB`.
  - Lazy chunks: `editor-route` (`11.44 KB`), `editor-vendor` (`1,722.11 KB`), `opencut_wasm_bg.wasm` (`3,037.90 KB`), `emojis` (`312.66 KB`).
- **`npm test`**: **24 passed, 0 failed** (21.3 s), including 2 new regression tests (`GEMINI_MODEL_PATTERN` allowlist and API rejection of invalid model / `'420'` resolution).
- **`npm run test:e2e`**: 9/10 passed on the full run (`1.4 m`); test 2 timed out waiting for the lazy-loaded editor after reload under default 5 s timeout (`Loading editor…` still loading in Vite dev mode). After raising the post-reload assertion timeout to `20 s` and centering the loading fallback, the targeted rerun passed (`17.3 s`).

---

## Remaining Known Items / External Checks

- **30-second cloud ASR chunk boundaries** (`server/cloud-speech.mjs`): non-overlapping 30 s chunks can clip words at boundaries. Left deterministic until paired with real-provider evaluation audio.
- **Formatting / strict typing**: several authored files remain densely formatted and use `any`; migrating to Prettier/ESLint + strict TypeScript types is recommended incrementally.
- **Missing test areas**: offline Vosk worker (`server/speech.mjs`, `server/speech.py`), `src/photo.tsx`, 3-hour/4K/HDR stress tests.
- **Live external services**: live NVIDIA Parakeet, Gemini ASR, and Google Drive OAuth still require real credentials and manual verification.
- **Redistribution audit**: review `THIRD_PARTY_NOTICES.md` (FFmpeg static binary LGPL/GPL build flags, MediaBunny MPL-2.0 obligations) before any public/commercial release.
