# Clipper Studio v2

**Local-First AI Creative Video Studio** — multitrack timeline editing, exact `From → To` windowed auto-splitting, two-agent video analysis & `PART N` Reels rendering, Google Flow–style **Script to Video**, **1–50 video batch voice changing** (lossless `-c:v copy`), **7 distilled motion & frame grammars**, **5 trained `SKILL.md` sub-agents**, and automated **`G0–G5` quality gates** — running privately on your own PC.

[![License: MIT](https://img.shields.io/badge/License-MIT-34d399.svg)](LICENSE)
![Version](https://img.shields.io/badge/Version-2.0.0-111827.svg)
![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933.svg)
![Frontend](https://img.shields.io/badge/Frontend-React%2018%20%2B%20Vite%207-646cff.svg)
![Media Engine](https://img.shields.io/badge/Media-FFmpeg%20%2B%20MediaBunny-007808.svg)

> **Owner & Copyright:** **GenZ Labs** · Support & Privacy: `genzlabs2599@gmail.com`  
> **Repository:** <https://github.com/saran-github232/clipper-tool>  
> **License:** [MIT License](LICENSE) for original Clipper Studio code (third-party components retain their own licenses — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).

---

## Table of Contents

1. [What Clipper Studio Is](#1-what-clipper-studio-is)
2. [Quick Start & Execution Guide](#2-quick-start--execution-guide)
3. [System Architecture](#3-system-architecture)
4. [Frameworks, Libraries & Tech Stack](#4-frameworks-libraries--tech-stack)
5. [Core Concept & Feature Breakdown](#5-core-concept--feature-breakdown)
6. [Sub-Agents, Skills & Motion Frameworks](#6-sub-agents-skills--motion-frameworks)
7. [API Reference](#7-api-reference)
8. [Environment Variables (`.env`)](#8-environment-variables-env)
9. [Project Directory Structure](#9-project-directory-structure)
10. [Storage, Retention & Security Model](#10-storage-retention--security-model)
11. [Testing & Verified Results](#11-testing--verified-results)
12. [Troubleshooting & Hardware Notes](#12-troubleshooting--hardware-notes)
13. [Documentation Index](#13-documentation-index)
14. [Copyright, License & Ownership](#14-copyright-license--ownership)

---

## 1. What Clipper Studio Is

Clipper Studio is a **web-based, local-first video editing and automation studio** built specifically to run on `http://127.0.0.1:4317` on your own computer. Unlike cloud-only video editors, your raw footage (up to **3 hours** per source file, up to **100 GB** disk-capped), projects, and exports stay on your local hard drive by default. Optional cloud APIs (Gemini, NVIDIA Parakeet, Google Drive, and deferred Meta Instagram Graph API) are called **only** when you configure credentials and trigger an action.

**Primary design principles:**
- **Local & private by default:** Bound strictly to loopback (`127.0.0.1`) with an `HttpOnly; SameSite=Strict` session cookie and strict `Host` / `Origin` / `Sec-Fetch-Site` enforcement.
- **Stream-safe for long videos:** Handles 2–3 hour source files without loading entire videos into RAM — uses bounded FFmpeg passes, 30-second audio chunks, and lossless stream copying (`-c:v copy`) whenever re-encoding is unnecessary.
- **Review-first exports:** Nothing downloads or publishes automatically. Every render stays inspectable before manual download or ZIP export.
- **Modular & lazy-loaded:** Heavy workspaces (`Editor`, `Script to Video`, `Voice Studio`, `Motion Lab`, `Agents & QA`) are code-split so the main shell loads fast.

---

## 2. Quick Start & Execution Guide

### Prerequisites
- **Node.js `22.12+`** (tested on Node `v26.8.1`)
- **npm** (included with Node.js)
- **Desktop Chrome or Microsoft Edge** (for timeline WebCodecs/MediaBunny rendering and Playwright E2E)
- **Python 3** *(optional)* — only needed for offline Vosk speech recognition, NVIDIA Riva client, `librosa`, `yt-dlp`, CPU procedural art, or WhisperX.

### Clone & Install

```powershell
git clone https://github.com/saran-github232/clipper-tool.git
cd clipper-tool
npm install
```

*(If PowerShell blocks `npm.ps1`, use `npm.cmd` instead.)*

### Run in Development Mode

```powershell
npm run dev
```

Open **http://127.0.0.1:4317/** and keep the terminal running. In dev mode, Vite runs as Express middleware sharing the same HTTP server and WebSocket port (no port conflicts).

### Production Build & Start

```powershell
npm run build
npm start
```

### Use a Custom Port

```powershell
$env:PORT = '4320'
npm run dev
```

Always open the exact `127.0.0.1` address printed in the terminal, and reload the page after restarting the server to renew the local session cookie.

### Optional Setup Scripts

| Command | Purpose |
| :--- | :--- |
| `npm run setup:speech` | Creates `.venv` and installs `vosk` (offline English/Hindi ASR) + `nvidia-riva-client` (hosted Parakeet). |
| `npm run setup:media-ai` | Creates an isolated **`.venv-media`** (recommended: Python **3.11 or 3.12**) and installs `librosa`, `numpy`, `pillow`, and `yt-dlp`. Pass `-IncludeWhisperX` inside PowerShell to add `whisperx` + `openai-whisper`. |
| `npm run typecheck` | Runs TypeScript checks (`tsc -p tsconfig.app.json --noEmit`). |
| `npm test` | Runs all 40 Node unit/API/media/security tests. |
| `npm run test:e2e` | Runs the Playwright Microsoft Edge browser E2E suite on isolated port `4322`. |

If FFmpeg binaries are missing after `npm install` (e.g., blocked postinstall script), run:

```powershell
node node_modules/ffmpeg-static/install.js
```

---

## 3. System Architecture

Clipper Studio combines a **lightweight React/Vite SPA**, an **Express 5 loopback API server**, **FFmpeg native media workers**, **browser-side WebAssembly/MediaBunny editing**, and **optional Python AI sidecars**.

```mermaid
flowchart TB
    subgraph UI["Frontend — React 18 + Vite 7 + Dark Editorial Theme"]
        Home["Projects Home<br/>(Ctrl+K Palette + Job Drawer)"]
        Editor["Multitrack Timeline Editor<br/>(Vendored Artcraft + Pro Tools)"]
        Batch["Batch Clips<br/>(Trim / Merge / Auto Split From→To)"]
        S2V["Script to Video<br/>(Storyboard + Scene Regen)"]
        Voice["Voice Studio<br/>(1-50 Videos Batch)"]
        Motion["Motion & Frames Lab<br/>(7 Templates + Hook Scorer)"]
        Agents["Agents & QA<br/>(PART N + G0-G5 Gates)"]
        Settings["Settings & Legal<br/>(Prefs, Cloud, Drive, IG)"]
    end

    subgraph API["Local Loopback Server — Node.js / Express 5 (127.0.0.1:4317)"]
        Guard["Security Middleware<br/>(Host, Origin, Sec-Fetch-Site,<br/>HttpOnly Session Cookie)"]
        CoreAPI["Media / Projects / Jobs API<br/>(server/index.mjs)"]
        A1["Agent 1: Video Analyst<br/>(analyst.mjs + hook-scorer.mjs)"]
        A2["Agent 2: Render & Publish<br/>(render-part.mjs + publisher.mjs)"]
        QA["G0-G5 QA Gatekeeper<br/>(qa-gates.mjs)"]
        S2VS["Script-to-Video Service<br/>(script-to-video.mjs)"]
        VS["Voice Studio Service<br/>(voice-studio.mjs)"]
        MC["Motion Capture & Compositor<br/>(motion-capture.mjs + compositor.mjs)"]
        Sec["Security Layer<br/>(AES-256-GCM Vault +<br/>Append-Only Audit Log)"]
    end

    subgraph Engine["Media & AI Engines"]
        FF["FFmpeg / FFprobe<br/>(Native Encoding, -c:v copy, loudnorm)"]
        PW["Playwright Chromium/Edge<br/>(Deterministic HTML/CSS Frame Capture)"]
        PY["Optional Python Sidecars<br/>(Vosk, Riva, librosa, Pillow, yt-dlp)"]
        Cloud["Optional Cloud APIs<br/>(Gemini, NVIDIA Parakeet, Google Drive,<br/>Deferred Meta Graph API)"]
    end

    subgraph Store["Local Disk Storage"]
        Data[".clipper-data/<br/>media, projects, jobs, pipelines,<br/>audit/events.jsonl, vault"]
        Tmp["OS Temp: clipper-previews/<br/>24h auto-expiring renders & proxies"]
    end

    UI -->|"/api/* (cookie auth)"| Guard --> CoreAPI
    CoreAPI --> A1 & A2 & QA & S2VS & VS & MC & Sec
    A1 & A2 & S2VS & VS & MC --> FF
    MC --> PW
    A1 & CoreAPI --> PY
    A1 & S2VS & A2 --> Cloud
    CoreAPI & Sec --> Data
    FF --> Tmp
```

### Request & Render Flow
1. **Browser → Local Server:** Every `/api/*` request must originate from `127.0.0.1` (or `localhost` for HTTPS OAuth), match `Origin`, pass `Sec-Fetch-Site`, and present the server-issued `clipper_session` cookie.
2. **Atomic Persistence:** All JSON state (`projects`, `media`, `jobs`, `pipelines`, `script-projects`, `voice-batches`) is written via [server/atomic-save.mjs](file:///c:/AndroidPro/clipper/server/atomic-save.mjs), which writes to a temp file and retries Windows `EPERM`/`EACCES`/`EBUSY` locks with exponential backoff so a crash or antivirus scan never corrupts saved state.
3. **Bounded Disk Execution:** Heavy renders write to OS temporary storage (`clipper-previews/`), check for **≥ 512 MB free space** on both the data and preview drives, and auto-expire native job previews and playback proxies after **24 hours**.

---

## 4. Frameworks, Libraries & Tech Stack

### Frontend
| Package / Tech | Purpose |
| :--- | :--- |
| **React 18** + **TypeScript** | Component UI with lazy-loaded studio routes and `npm run typecheck`. |
| **Vite 7** + `vite-plugin-wasm` | Dev middleware, ESNext production bundling, WASM loading, and manual Rollup chunk splitting (`react-vendor`, `app-shared`, `editor-vendor`, lazy route chunks). |
| **React Router DOM 7** | Client-side navigation (`/`, `/batch`, `/agents`, `/script-to-video`, `/voice-studio`, `/motion-lab`, `/photo`, `/settings`, `/edit/:id`). |
| **Tailwind CSS 4** + Custom Design Tokens (`src/theme.css`) | Dark Editorial Creative Studio theme (obsidian/graphite surfaces, electric-emerald accents, tabular numerals, `prefers-reduced-motion` support). |
| **GSAP (`gsap`)** & **Framer Motion** | Smooth UI choreography and deterministic, seekable animation timelines for motion templates. |
| **Lucide React** & **Hugeicons** | Clean vector iconography. |
| **Zustand**, **Radix UI**, **react-resizable-panels**, **react-window** | State management and UI primitives powering the vendored Artcraft timeline editor. |

### Backend & Media
| Package / Tech | Purpose |
| :--- | :--- |
| **Node.js 22+** (ESM `.mjs`) & **Express 5** | Local HTTP/HTTPS API server, streaming uploads, byte-range media playback, and Vite dev integration. |
| **FFmpeg / FFprobe** (`ffmpeg-static`, `ffprobe-static`) | Demux/probe, H.264/AAC precise cuts, lossless `-c:v copy` packet/voice muxing, burned SRT subtitles, `drawtext` `PART N` badges, blurred backdrops, `loudnorm` (`-14 LUFS`), Ken Burns `zoompan`, and alpha compositing. |
| **MediaBunny** (`MPL-2.0`) & **OpenCut WASM** (`MIT`) | Browser-side timeline rendering and precise media-time math inside the vendored Artcraft editor. |
| **Archiver 8** | Streaming ZIP creation (MP4 + SRT bundles and 1–50 video Voice Studio batch downloads). |
| **Playwright** | Headless Microsoft Edge / Chromium for both deterministic HTML→MP4 motion frame capture and E2E testing. |
| **SoundTouchJS** | Pitch-preserving playback speed changes (`0.25×`–`4×`) in the timeline editor. |

### Optional Python & Cloud Integrations
| Tool / API | Role |
| :--- | :--- |
| **NVIDIA Parakeet RNNT Multilingual** (`nvidia-riva-client` gRPC) | Hosted speech-to-text with real word timestamps (30 s audio chunks). |
| **Google Gemini API** (`gemini-2.5-flash`, `gemini-2.5-flash-image`, `gemini-omni-1.2-flash`) | Audio transcription fallback, Agent 1 video analysis/classification, Script-to-Video storyboard planning, and scene image generation. |
| **Vosk** (`vosk==0.3.45`) | Fully offline English (`en`) and Hindi (`hi`) speech recognition (~40 MB models). |
| **WhisperX / OpenAI Whisper** *(optional `.venv-media`)* | Word-level phoneme alignment and speaker diarization on Python 3.11/3.12. |
| **`librosa`** *(optional `.venv-media`)* | Beat/BPM tracking, energy peaks, and silence detection (`server/audio-intel.py`). |
| **`yt-dlp`** *(optional)* | SSRF-guarded, rights-gated HTTPS URL media import (`server/url-import.mjs`). |
| **`Pillow` + `NumPy`** *(optional `.venv-media`)* | Zero-GPU CPU procedural illustration generator (`server/procedural-art.py`). |
| **`VoiceStudio` / `ACE-Music-V1-Flash`** *(optional external)* | Local neural voice cloning/dubbing endpoint (`VOICESTUDIO_URL`) and local text-to-music bed generation (`ACE_MUSIC_URL`). |

---

## 5. Core Concept & Feature Breakdown

### 5.1 Projects & Multitrack Timeline Editor (`/`, `/edit/:id`)
- Powered by the vendored **Artcraft** video editor (`vendor/artcraft-video-editor`, MIT/Apache-2.0) wired to Clipper's local disk adapters and range-backed media streaming.
- **Pro Tools panel** ([src/pro-tools.tsx](file:///c:/AndroidPro/clipper/src/pro-tools.tsx)): one-click keyframed motion presets (video fade in/out, slow zoom, slide-up entrance, audio fade in/out), fit/fill framing, `0.25×–4×` speed with pitch preservation, gain/mute, and editable title cards / lower thirds.
- Explicit **Save project** flushing with unsaved-changes warnings.

### 5.2 Batch Clips — Trim, Merge & Exact `From → To` Auto Split (`/batch`)

#### Trim Ranges vs. Merge Clips vs. Auto Split

```text
Source video (e.g., 2h 57m movie):
[ Intro / Titles ][============ Main Movie Content ============][ End Credits ]
00:00:00          00:02:15                              02:52:40       02:57:02

1) Trim ranges  → Pick exact moments; each becomes its own MP4
   [00:10:00–00:12:00]  ──►  Part-0001.mp4  (Part 1)
   [00:45:00–00:47:30]  ──►  Part-0002.mp4  (Part 2)

2) Merge clips  → Pick 2+ ranges (≤ 3 min each); joined into 1 video in order
   [Range 1 (Part 1)] + [Range 2 (Part 2)] + [Range 3 (Part 3)]  ──►  Merged.mp4

3) Auto split   → Skip intros & credits with From → To; splits automatically
   From: 00:02:15  ──►  To: 02:52:40  (Clip length: 1, 1.5, 2, 2.5, or 3 min)
   ──►  Part-0001.mp4 (Part 1) · Part-0002.mp4 (Part 2) · Part-0003.mp4 (Part 3) ...
```

| Workflow | Output | Best For |
| :--- | :--- | :--- |
| **Trim ranges** | Separate MP4 per range | Picking specific highlights across a long video |
| **Merge clips** | 1 combined MP4 (`Merged.mp4`) | Combining multiple short highlights (each range ≤ 3 min) into one story |
| **Auto split** | Ordered numbered clips inside `From → To` | Splitting a full movie/podcast into 1, 1.5, 2, 2.5, or 3-min parts while skipping opening/end credits |

- **Live footage upload progress:** Uses `XMLHttpRequest` (`src/api.ts`) + [UploadProgressCard](file:///c:/AndroidPro/clipper/src/components/upload-progress.tsx) across **Batch clips**, **Agents & QA**, and **Voice Studio** (showing `File X of N`). Displays filename, percentage bar, **MB/GB uploaded of total**, live **upload speed (MB/s)**, **ETA**, FFprobe verification state, and a **Cancel** button.
- **Precision video scrubber everywhere:** [PrecisionScrubber](file:///c:/AndroidPro/clipper/src/components/precision-scrubber.tsx) solves jumpy scrubbing on 2–3 hour videos:

```text
Full timeline   [========●─────────────────────────────]  00:26:30.683 / 02:57:02.549
Fine scrub ±2m  [───────────────●──────────────────────]  24:30  to  28:30  (±30s | ±2m | ±5m)
Controls        [« 1m] [‹ 5s] [-1s] [ ▶ ] [+1s] [5s ›] [1m »]
```

  - **Smooth dragging** via throttled `requestAnimationFrame` seeking + hover timecode tooltip.
  - **Keyboard shortcuts:** `←` / `→` = **5 seconds**, `Shift + ←/→` = **1 second**, `Ctrl + ←/→` = **1 minute**, `Space` = **Play / Pause**.
  - Wired across **Batch Clips**, **Review**, **Clip Editor**, **Agents & QA**, and **Script to Video**.
- Supports source videos up to **3 hours** (up to 100 GB or free disk minus 512 MB).
- Optional **H.264/AAC compatibility playback proxy** for browser-unfriendly containers (like MKV); native exports always read the original source.

#### Add Text Toggle — Continuous `Part 1`, `Part 2`, `Part 3`… Above the Frame
Turn on **Add text** in **Trim ranges**, **Merge clips**, or **Auto split** to burn a persistent label continuously from start to end of every clip ([shared/label-series.mjs](file:///c:/AndroidPro/clipper/shared/label-series.mjs) + FFmpeg `drawtext` via `textfile=` for Unicode/punctuation safety):

| Numbering Mode | What You Type | Generated Sequence |
| :--- | :--- | :--- |
| **Continuous numbering** | `Part 1` | `Part 1`, `Part 2`, `Part 3`, … |
| **Continuous (custom start)** | `Part 5` (or Start number `5`) | `Part 5`, `Part 6`, `Part 7`, … |
| **Continuous (zero-padded)** | `Part 01` | `Part 01`, `Part 02`, `Part 03`, … |
| **Continuous (no number / token)** | `Episode` or `Clip {n}` | `Episode 1`, `Episode 2`, … / `Clip 1`, `Clip 2`, … |
| **Same text on every clip** | `Highlights` | `Highlights`, `Highlights`, `Highlights` |
| **Custom text per range** *(Trim/Merge)* | Per-row input | Exact text you type for each range |

- **Text positions:** **Above frame** *(UI default — never covers footage)*, **Top inside frame**, or **Bottom inside frame**.
- In **Merge clips**, each merged segment keeps its own continuous `Part N` label above the frame across the joined video.

#### Picture Fit: `Fit entire video` vs. `Fill frame`
Both options output the **exact same platform dimensions** (for example, `1080 × 1920` for **Instagram Reels** / **YouTube Shorts**). The difference is how your source video fits when its shape doesn't match the target platform:

```text
  Fit entire video (contain)           Fill frame (cover)
  ┌──────────────────────────┐         ┌──────────────────────────┐
  │       [  Part 1  ]       │         │ ╔══════════════════════╗ │
  │   (clean black space)    │         │ ║                      ║ │
  │ ╔══════════════════════╗ │         │ ║   CENTER OF VIDEO    ║ │
  │ ║  FULL MOVIE VISIBLE  ║ │         │ ║  (left & right edges ║ │
  │ ╚══════════════════════╝ │         │ ║   are cropped off!)  ║ │
  │   (clean black space)    │         │ ║                      ║ │
  │                          │         │ ╚══════════════════════╝ │
  └──────────────────────────┘         └──────────────────────────┘
        Exact 1080 × 1920                    Exact 1080 × 1920
```

| | **Fit entire video** (`contain`) | **Fill frame** (`cover`) |
| :--- | :--- | :--- |
| **Shows the full scene?** | **Yes — 100%** of the picture, nothing cut off | **No** — zooms in and crops left/right (or top/bottom) edges |
| **Black bars?** | **Yes** — clean black bars fill empty space | **No** — video fills the screen edge-to-edge |
| **Where `Part 1`, `Part 2`… sits** | **Cleanly above the video** in the top black bar | On top of the video near the top edge (dark box) |
| **Captions / faces near edges** | **Always safe & visible** | Can get **cut off** near the edges |
| **Best for** | **Movies, wide podcasts, tutorials, 2+ speakers, subtitles** | **Single centered speaker or already-vertical footage** |

- **Platform & dimensions selector right in Batch clips:** Choose exact target specs directly before rendering (`PLATFORM_TARGETS` in [shared/frame-presets.mjs](file:///c:/AndroidPro/clipper/shared/frame-presets.mjs)): **Instagram Reels** (`9:16`, `1080×1920`), **Instagram Stories** (`9:16`), **Instagram Portrait Feed** (`4:5`, `1080×1350`), **Instagram Square Post** (`1:1`, `1080×1080`), **Instagram Landscape Feed** (`1.91:1`, `1910×1000`), **YouTube Landscape** (`16:9`, `1920×1080`), **YouTube Shorts** (`9:16`, `1080×1920`), **YouTube Ultrawide** (`21:9`, `2520×1080`), plus `4:3`, `3:4`, `3:2`, and `2:3`, with live duration-check warnings.
- **Quality modes:**
  - **Precise cuts:** H.264 CRF 16, AAC up to 320 kbps, supports burned SRT subtitles, `Add text`, platform frame scaling, and rebased SRT sidecars.
  - **Original copy:** Stream-copies compressed packets (`-c copy`) with keyframe cuts — ultra-fast and preserves original quality (no overlays/resizing).
- **Review & Download:** Inspect every clip in a modal, switch parts, jump to last 10 seconds, edit finished clips, rebuild missing legacy previews, or explicitly download **MP4**, **SRT**, or **MP4 + SRT (`.zip`)**.

### 5.3 Finished-Clip Overlay & Aspect Ratio Editor
From **Batch clips → Review → Edit this clip**:
- Add up to **20 timed text/emoji layers** with 8 local fonts, bold/italic, color swatches, custom color picker, dark readability box, and a lazy-loaded offline **Unicode Emoji 16.0** catalog (**3,781** entries, [src/data/emojis.json](file:///c:/AndroidPro/clipper/src/data/emojis.json)).
- Re-frame to **10 aspect-ratio presets** ([shared/frame-presets.mjs](file:///c:/AndroidPro/clipper/shared/frame-presets.mjs)) using **Fit** (letterbox/pillarbox) or **Fill** (center crop):

| Ratio | Pixels | Typical Starting Use |
| :--- | :--- | :--- |
| `16:9` | `1920 × 1080` | YouTube landscape, tutorials |
| `9:16` | `1080 × 1920` | Instagram Reels, YouTube Shorts, Stories |
| `1:1` (`9:9`) | `1080 × 1080` | Square social feed posts |
| `4:5` | `1080 × 1350` | Portrait feed posts |
| `3:4` | `1080 × 1440` | Tall portrait compositions |
| `4:3` | `1440 × 1080` | Classic footage & presentations |
| `3:2` | `1620 × 1080` | Landscape photo layouts |
| `2:3` | `1080 × 1620` | Portrait photo layouts |
| `21:9` | `2520 × 1080` | Ultrawide compositions |
| `1.91:1` | `1910 × 1000` | Wide social layouts |

### 5.4 Two-Agent Automation & `G0–G5` QA (`/agents`)
- **Agent 1 — Video Analyst & Series Planner** ([server/agents/analyst.mjs](file:///c:/AndroidPro/clipper/server/agents/analyst.mjs)): Samples bounded low-res keyframes and transcript excerpts from up to 3-hour videos, detects video type (`movie`, `podcast`, `broadcast`, `tutorial`, `interview`, `vlog`, `sports`, `gaming`, `documentary`, `event`, `other`), summarizes context, and writes grounded sequential captions + hashtags (falls back to local heuristic analysis if no Gemini key is set).
- **Windowed `PART N` Above-Frame Renderer** ([server/agents/render-part.mjs](file:///c:/AndroidPro/clipper/server/agents/render-part.mjs)): Select any `From → To` window and clip duration (`1:00`, `1:30`, `2:00`, `2:30`, `3:00`, or custom `15–900 s`), optional ±5 s sentence-boundary snap, remainder handling (`keep`, `merge_prev`, `drop`), `9:16` Fit/Fill, solid black or blurred backdrop, **`PART 1` / `PART 2` / `PART 3`…** badge positioned cleanly **above the video frame**, optional series title & `Next: Part N+1` footer, burned SRT captions, and `-14 LUFS` loudness normalization.
- **Agent 2 — Render & Publisher** ([server/agents/publisher.mjs](file:///c:/AndroidPro/clipper/server/agents/publisher.mjs)): Validates Reels specs (`H.264`, `yuv420p`, `AAC 48 kHz`, closed GOP, `+faststart`, `≤ 300 MB`), enforces SHA-256 idempotency, defaults to **Dry-Run** / **Review-First**, and logs every step to the append-only audit log.
- **`G0–G5` Automated QA Gatekeeper** ([server/agents/qa-gates.mjs](file:///c:/AndroidPro/clipper/server/agents/qa-gates.mjs)):
  - **G0 (Integrity):** Non-zero file, decodable streams, duration match.
  - **G1 (Spec):** Resolution, codec, pixel format, FPS, size limit.
  - **G2 (Audio):** Audio stream present and valid codec.
  - **G3 (Safe Zone):** Header clears video frame / UI chrome.
  - **G4 (Pacing):** Duration within valid bounds.
  - **G5 (Captions):** SRT valid, no overlaps, no cues past video end.

### 5.5 Script to Video Studio — Google Flow–Style (`/script-to-video`)

```text
Script / Topic ──► gemini-2.5-flash (Storyboard JSON) ──► Scene 1..N Cards
                                                              │
              ┌───────────────────────────────────────────────┤
              ▼                                               ▼
  gemini-2.5-flash-image                          Local Fallback (Offline)
  (AI Scene Still + Ken Burns)                    (HyperFrames / GSAP Motion Card)
              └──────────────────────┬────────────────────────┘
                                     ▼
                    FFmpeg Concat + SRT + G0–G5 QA ──► Final.mp4 + Final.srt
```

- Paste any script or topic prompt.
- Uses `gemini-2.5-flash` to plan ordered storyboard scenes (title, narration, visual prompt, duration, camera motion), `gemini-2.5-flash-image` for scene stills, and **automatically falls back to local HyperFrames/GSAP motion-graphic scenes** whenever offline or without an API key.
- Edit any scene inline, **regenerate a single scene**, choose Ken Burns camera motion (`zoom-in`, `zoom-out`, `pan-left`, `pan-right`), assemble **Final MP4 + SRT**, and view its `G0–G5` QA score.

### 5.6 Voice Studio — Batch Voice Changer for 1–50 Videos (`/voice-studio`)

```text
1–50 Videos ──► Original Video Stream ────────── (-c:v copy, ZERO re-encode!) ──┐
            └──► Original Audio Stream ──► Formant/Pitch Preset OR VoiceStudio ─┼─► Voiced MP4s + Batch ZIP
                                           (loudnorm -14 LUFS + ai_voice tag)   ┘
```

- Upload or select **1 to 50 videos** at once.
- Keeps every video frame **100% identical** using **lossless `-c:v copy`** (ultra-fast batch processing with zero visual quality loss!).
- Includes 6 built-in FFmpeg formant/pitch presets (`Deep Narrator`, `Warm Radio Host`, `Crisp Studio Host`, `Bright Creator`, `Soft Documentary`, `Sci-Fi Synthetic`) + custom pitch multiplier (`0.65–1.50`), plus a pluggable local HTTP hook for **`debpalash/VoiceStudio`** (`VOICESTUDIO_URL`).
- Mandatory **voice ownership/consent checkbox**, embedded `comment=ai_voice_replaced:true` metadata, audit log tracking, per-video audio preview, retry failed items, and **Download All as ZIP**.

### 5.7 Motion & Frames Lab (`/motion-lab`)
- Preview **7 distilled motion & visual grammars** (`minimal-part-header`, `editorial-vox`, `cinetic-dark`, `bang-kinetic`, `watercolor-brush`, `bauhaus-grid`, `ink-wash`) implemented in [shared/motion-templates/templates.mjs](file:///c:/AndroidPro/clipper/shared/motion-templates/templates.mjs).
- **Opening Hook Scorer** ([server/agents/hook-scorer.mjs](file:///c:/AndroidPro/clipper/server/agents/hook-scorer.mjs)): scores your first 3-second line (`0–100`) with concrete rewrite tips.
- **Trained Sub-Agent Registry** ([server/agents/registry.mjs](file:///c:/AndroidPro/clipper/server/agents/registry.mjs)): inspect all 5 sub-agents and their `SKILL.md` rules right in the browser.

### 5.8 Photo Studio, Cloud Captions, Drive & Deferred Instagram
- **Photo Studio (`/photo`):** Client-side canvas adjustments (brightness, contrast, saturation, rotate, flip, text overlay) with original-resolution PNG export.
- **Captions:** NVIDIA Parakeet (word timestamps), Gemini structured cues (automatic fallback on 429/5xx), offline Vosk (`en`/`hi`), or manual SRT import.
- **Google Drive:** OAuth 2.0 resumable streaming upload of MP4 + SRT to any folder link you have edit access to.
- **Instagram Publishing:** Implemented behind an **Optional · Connect later** badge in Settings using the official Meta Graph API (Facebook Login for Business + resumable `rupload.facebook.com` upload, AES-256-GCM vault). Deferred by default while manual export remains primary.

### 5.9 Global UX Utilities
- **`Ctrl+K` Command Palette** ([src/components/command-palette.tsx](file:///c:/AndroidPro/clipper/src/components/command-palette.tsx)): jump instantaneously to any studio.
- **Global Job Queue Drawer** ([src/components/job-drawer.tsx](file:///c:/AndroidPro/clipper/src/components/job-drawer.tsx)): live unified activity feed across Batch Clips, Agent Pipelines, Script to Video, and Voice Studio batches.

---

## 6. Sub-Agents, Skills & Motion Frameworks

Each sub-agent loads its rules from an inspectable `SKILL.md` manifest (`server/agents/skills/<agent-id>/SKILL.md`, following the `anthropics/skills` format):

| Sub-Agent | Manifest | Distilled From |
| :--- | :--- | :--- |
| **Video Analyst & Hook Agent** | `server/agents/skills/video-analyst-hook/SKILL.md` | `youtube-agent-skill`, `analyzer-skill`, `librosa` |
| **Motion & Frame Director Agent** | `server/agents/skills/motion-frame-director/SKILL.md` | `gsap-skills`, `hyperframes`, `bang-motion`, `cinetic`, `huashu-art-motion`, `p5.brush`, `claude-drawing-skill`, `reanimate` |
| **Script-to-Video Producer Agent** | `server/agents/skills/script-to-video-producer/SKILL.md` | `OpenMontage`, `vox-explainer-skill`, `ACE-Music-V1-Flash` |
| **Batch Voice Engineer Agent** | `server/agents/skills/batch-voice-engineer/SKILL.md` | `VoiceStudio`, `whisperX`, `OpenWhisper`, `openai/whisper` |
| **QA Gatekeeper Agent (G0–G5)** | `server/agents/skills/qa-gatekeeper/SKILL.md` | `motionmaxxing` |

*How frames & motion attach during rendering:* HTML/CSS/JS templates (`shared/motion-templates/templates.mjs`) expose a deterministic `__clipperSeek(t)` hook. `server/render/motion-capture.mjs` seeks frame-by-frame inside headless Playwright/Chromium (zero jitter even on slower laptops), encodes transparent WebM/MP4, and `server/render/compositor.mjs` overlays it onto the source video with FFmpeg + ducked music + `-14 LUFS` normalization.

*Out-of-scope repos intentionally excluded:* `ethanplusai/sellbird` (B2B cold-email outreach) and `Jakeschincariol/day-trader-skill` (stock day trading). `public-apis/public-apis` is kept as a reference catalog only.

---

## 7. API Reference

All `/api/*` routes require loopback `Host`, matching `Origin`, and the `clipper_session` cookie.

| Area | Endpoints |
| :--- | :--- |
| **System** | `GET /api/status`, `GET /api/audit` (`?format=csv` supported) |
| **Media** | `GET /api/media`, `POST /api/media`, `GET /api/media/:id`, `GET /api/media/:id/content`, `POST /api/media/:id/preview`, `GET /api/media/:id/preview`, `POST /api/media/import-url` |
| **Projects** | `GET /api/projects`, `GET /api/projects/:id`, `PUT /api/projects/:id`, `DELETE /api/projects/:id` |
| **Batch Jobs** | `GET /api/jobs`, `POST /api/jobs` (supports `from`/`to`, `label`/`labelMode`/`labelPosition`/`labelStart`/`clipLabels`, `frameId`/`frameFit`/`platformKey`/`platformLabel`), `POST /api/jobs/:id/edit`, `POST /api/jobs/:id/pause`, `POST /api/jobs/:id/resume`, `GET /api/jobs/:id/files/:name`, `GET /api/jobs/:id/bundle/:name`, `DELETE /api/jobs/:id` |
| **Speech** | `GET /api/speech`, `POST /api/speech/install`, `POST /api/speech/transcribe`, `POST /api/speech/cancel`, `GET /api/speech/:id/transcript` |
| **Cloud Captions** | `GET /api/cloud-speech`, `POST /api/cloud-speech/settings`, `POST /api/cloud-speech/transcribe`, `POST /api/cloud-speech/cancel` |
| **Two-Agent Pipelines** | `GET /api/agents/pipelines`, `POST /api/agents/pipelines`, `GET /api/agents/pipelines/:id`, `PATCH /api/agents/pipelines/:id/analysis`, `PATCH /api/agents/pipelines/:id/parts/:part`, `POST /api/agents/pipelines/:id/approve`, `POST /api/agents/pipelines/:id/pause`, `POST /api/agents/pipelines/:id/resume`, `GET /api/agents/pipelines/:id/files/:name`, `DELETE /api/agents/pipelines/:id` |
| **Registry & Hooks** | `GET /api/agents/registry`, `POST /api/agents/score-hook`, `GET /api/motion-templates` |
| **Script to Video** | `GET /api/script-to-video/projects`, `POST /api/script-to-video/projects`, `GET /api/script-to-video/projects/:id`, `PATCH /api/script-to-video/projects/:id/scenes/:sceneId`, `POST /api/script-to-video/projects/:id/scenes/:sceneId/generate`, `POST /api/script-to-video/projects/:id/render`, `GET /api/script-to-video/projects/:id/files/:name`, `DELETE /api/script-to-video/projects/:id` |
| **Voice Studio** | `GET /api/voice-studio/presets`, `GET /api/voice-studio/batches`, `POST /api/voice-studio/batches`, `GET /api/voice-studio/batches/:id`, `POST /api/voice-studio/batches/:id/pause`, `POST /api/voice-studio/batches/:id/resume`, `GET /api/voice-studio/batches/:id/files/:name`, `GET /api/voice-studio/batches/:id/bundle`, `DELETE /api/voice-studio/batches/:id` |
| **Google Drive** | `GET /api/drive`, `POST /api/drive/connect`, `GET /oauth/drive/callback`, `POST /api/drive/disconnect`, `POST /api/jobs/:id/drive` |
| **Instagram (Deferred)** | `GET /api/instagram`, `GET /api/instagram/quota`, `POST /api/instagram/connect`, `GET /oauth/instagram/callback`, `POST /api/instagram/refresh`, `POST /api/instagram/disconnect` |

---

## 8. Environment Variables (`.env`)

Copy `.env.example` to `.env` and fill in only the services you use. **Never prefix secrets with `VITE_`.** Restart after editing `.env`.

| Variable | Required? | Description |
| :--- | :--- | :--- |
| `PORT` | No (`4317`) | HTTP/HTTPS loopback port. |
| `CLIPPER_DATA_DIR` | No (`.clipper-data`) | Where imported media, projects, jobs, pipelines, and audit logs live. |
| `CLIPPER_PREVIEW_DIR` | No (OS temp) | Temporary folder for 24h auto-expiring renders & playback proxies. |
| `CLIPPER_FFMPEG` / `CLIPPER_FFPROBE` | No | Custom FFmpeg/FFprobe binary paths (defaults to bundled static packages). |
| `CLIPPER_PYTHON` | No (`.venv`) | Python executable for Vosk / NVIDIA Riva. |
| `CLIPPER_MEDIA_PYTHON` | No | Optional Python 3.11/3.12 `.venv-media` executable. |
| `CLIPPER_YTDLP` | No (`yt-dlp`) | Path to `yt-dlp` binary for URL import. |
| `GEMINI_API_KEY` | Optional | Enables Gemini captions, Agent 1 analysis, and Script-to-Video AI generation. |
| `GEMINI_MODEL` | No (`gemini-2.5-flash`) | Storyboard/analysis/ASR text model (validated via strict allowlist). |
| `GEMINI_IMAGE_MODEL` | No (`gemini-2.5-flash-image`) | Scene still generation model for Script to Video. |
| `GEMINI_VIDEO_MODEL` | No (`gemini-omni-1.2-flash`) | Optional AI short video model ID. |
| `NVIDIA_API_KEY` / `NVIDIA_FUNCTION_ID` | Optional | Enables hosted NVIDIA Parakeet RNNT Multilingual ASR. |
| `VOICESTUDIO_URL` / `VOICESTUDIO_API_KEY` | Optional | Connects to a local `debpalash/VoiceStudio` instance for neural voice cloning. |
| `ACE_MUSIC_URL` | Optional | Optional local music generation endpoint. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional | Enables Google Drive OAuth uploads (`http://127.0.0.1:4317/oauth/drive/callback`). |
| `META_APP_ID` / `META_APP_SECRET` / `META_GRAPH_VERSION` / `INSTAGRAM_REDIRECT_URI` | Optional (Deferred) | Enables future Meta Graph API Instagram Reels publishing (requires HTTPS redirect URI). |
| `CLIPPER_VAULT_KEY` | Optional | 64-char hex (32-byte) key enabling AES-256-GCM encrypted token persistence on disk. |
| `CLIPPER_TLS_CERT` / `CLIPPER_TLS_KEY` | Optional | Local HTTPS certificate/key paths (e.g., `mkcert`) for OAuth callbacks. |

---

## 9. Project Directory Structure

```text
clipper-tool/
├── index.html                    # SPA entry
├── package.json                  # Scripts, dependencies, MIT license metadata
├── vite.config.ts                # Vite + WASM + manual Rollup chunk splitting
├── playwright.config.ts          # Edge E2E config (isolated port 4322)
├── tsconfig.app.json             # App typecheck config
├── .env.example                  # Environment variable template
├── LICENSE                       # MIT License — Copyright (c) 2026 GenZ Labs
├── THIRD_PARTY_NOTICES.md        # Upstream & dependency license inventory
├── AUDIT.md                      # Codebase audit & remediation log
├── SECURITY_AUDIT.md             # Security controls & npm audit record
├── VALIDATION.md                 # Historical verification log
├── scripts/
│   ├── setup-speech.ps1          # Installs .venv (Vosk + NVIDIA Riva)
│   └── setup-media-ai.ps1        # Installs .venv-media (librosa, Pillow, yt-dlp, optional WhisperX)
├── shared/
│   ├── frame-presets.mjs         # 10 aspect-ratio presets + Instagram/YouTube PLATFORM_TARGETS
│   ├── label-series.mjs          # Continuous Part 1/2/3, fixed & custom series label helper
│   └── motion-templates/
│       └── templates.mjs         # 7 distilled HTML/CSS/JS motion grammars
├── server/
│   ├── start.mjs                 # Loads .env and starts server
│   ├── index.mjs                 # Express 5 API, security middleware, batch pump, expiry
│   ├── media.mjs                 # FFmpeg/FFprobe helpers, planWindowedClips, SRT, Reels spec checks
│   ├── clip-edit.mjs             # Finished-clip overlay & re-framing renderer
│   ├── atomic-save.mjs           # Crash-safe JSON writer with Windows lock retries
│   ├── speech.mjs / speech.py    # Offline Vosk ASR worker
│   ├── cloud-speech.mjs          # NVIDIA Parakeet + Gemini chunked ASR with fallback
│   ├── nvidia-speech.py          # Riva gRPC client with word timestamps
│   ├── drive.mjs                 # Google Drive OAuth + resumable upload
│   ├── instagram.mjs             # Deferred Meta Graph API OAuth + resumable Reels upload
│   ├── url-import.mjs            # SSRF-guarded, rights-gated yt-dlp URL import
│   ├── audio-intel.py            # Optional librosa BPM/beat/energy/silence worker
│   ├── procedural-art.py         # Optional CPU Pillow/NumPy scene generator
│   ├── render/
│   │   ├── motion-capture.mjs    # Deterministic Playwright frame capture -> MP4/WebM
│   │   └── compositor.mjs        # FFmpeg alpha overlay compositor + music ducking + Ken Burns
│   ├── security/
│   │   ├── vault.mjs             # AES-256-GCM encrypted token vault + redactSecrets()
│   │   └── audit-log.mjs         # Append-only secret-redacted JSONL audit log + CSV export
│   └── agents/
│       ├── analyst.mjs           # Agent 1: Video Analyst & Series Planner
│       ├── render-part.mjs       # PART N above-frame Reels encoder
│       ├── publisher.mjs         # Agent 2: Reels spec, quota, idempotency & publish
│       ├── orchestrator.mjs      # Persistent pipeline state machine
│       ├── qa-gates.mjs          # Automated G0-G5 quality gates
│       ├── hook-scorer.mjs       # 3-second opening hook scorer
│       ├── script-to-video.mjs   # Storyboard planner + Gemini/motion generator + assembler
│       ├── voice-studio.mjs      # 1-50 batch voice changer (-c:v copy + ZIP)
│       ├── registry.mjs          # Sub-agent registry reading SKILL.md manifests
│       └── skills/*/SKILL.md     # 5 distilled agent skill manifests
├── src/
│   ├── main.tsx                  # Shell, grouped sidebar, Ctrl+K, queue drawer, lazy routes
│   ├── api.ts                    # Fetch, JSON, upload & toast helpers
│   ├── theme.css                 # Dark Editorial Creative Studio design system
│   ├── styles.css                # Component & layout styles
│   ├── components/               # command-palette.tsx, job-drawer.tsx, upload-progress.tsx, precision-scrubber.tsx
│   ├── batch.tsx                 # Trim, merge, exact From/To auto-split, review & download
│   ├── clip-editor.tsx           # Finished-clip text/emoji/ratio editor
│   ├── text-style-controls.tsx   # Fonts, colors & offline Unicode Emoji 16.0 picker
│   ├── frame-picker.tsx          # Aspect-ratio selector & platform guide
│   ├── script-to-video.tsx       # Google Flow-style Script-to-Video UI
│   ├── voice-studio.tsx          # 1-50 batch Voice Studio UI
│   ├── motion-lab.tsx            # Motion templates, hook scorer & sub-agent viewer
│   ├── agents.tsx                # Two-Agent pipelines, PART N previews, G0-G5 QA & audit log
│   ├── instagram.tsx             # Deferred Instagram connection card
│   ├── photo.tsx                 # Client-side Photo Studio
│   ├── cloud.tsx / speech.tsx    # Cloud & offline caption controls + Drive upload UI
│   ├── settings.tsx / legal.tsx  # Preferences, cloud session keys, legal & notices
│   ├── pro-tools.tsx / pro-presets.ts # Timeline Pro Tools presets
│   ├── adapters.ts / editor-route.tsx # Vendored Artcraft editor integration
│   └── data/                     # Offline Unicode Emoji 16.0 catalog (3,781 entries)
├── vendor/
│   └── artcraft-video-editor/    # Vendored Artcraft timeline editor (MIT/Apache-2.0)
└── tests/
    ├── *.test.mjs                # 40 Node unit/API/media/security tests
    └── e2e/*.spec.ts             # Playwright Microsoft Edge E2E suites
```

---

## 10. Storage, Retention & Security Model

- **Data folder (`.clipper-data/`):** Imported originals, saved projects, jobs, pipelines, script projects, voice batches, encrypted vault, and append-only audit log (`audit/events.jsonl`). Excluded from Git.
- **Temporary preview folder (OS temp `clipper-previews/`):** Rendered preview clips and H.264 compatibility proxies. Auto-deleted after **24 hours** while the server runs.
- **Security controls summary** (full report in [SECURITY_AUDIT.md](SECURITY_AUDIT.md)):
  - Strict loopback binding (`127.0.0.1`), `Host` / `Origin` / `Sec-Fetch-Site` enforcement, `HttpOnly; SameSite=Strict` session cookie, `nosniff`, `DENY`, `no-referrer`.
  - Optional **AES-256-GCM** encrypted token vault (`CLIPPER_VAULT_KEY`) and automatic secret redaction across logs/errors/audit entries.
  - **SSRF allowlists** for Meta outbound hosts (`graph.facebook.com`, `rupload.facebook.com`, `graph.instagram.com`) and `yt-dlp` imports (`https://` only, private/loopback IPs blocked).
  - **HTML escaping** in motion templates rendered via Playwright.
  - **Mandatory consent/rights gates** before URL downloads, voice changes (`ai_voice_replaced: true`), or external auto-publishing.
  - **SHA-256 idempotency** preventing duplicate Reels posts on retries/restarts.
  - **`npm audit --omit=dev`:** **0 high / 0 critical** advisories remain (3 moderate transitive advisories remain in `archiver@8`'s upstream `readdir-glob`/`minimatch` chain).

---

## 11. Testing & Verified Results

Latest verified checks (27 December 2026):
- **`npm run typecheck`:** Passed (**0 errors**).
- **`npm test`:** **44 / 44 passed** — covers windowed clipping, exact `From/To`, Instagram & YouTube platform presets (`tests/batch-platforms.test.mjs`), pixel-verified `Auto Split` / `Trim Ranges` / `Merge Clips` (`tests/batch-regressions.test.mjs`), series label numbering (`tests/label-series.test.mjs`), SRT rebasing, packet-exact copy exports, `PART 1` above-frame pixel rendering, `G0–G5` QA gates, lossless `-c:v copy` voice transformation, AES-256-GCM vault tamper rejection, SSRF guards, secret redaction, CSRF protection, and mocked resumable Reels upload + idempotency.
- **`npm run build`:** Passed — lightweight lazy chunks (`motion-lab`: `3.81 KB`, `voice-studio`: `7.20 KB`, `script-to-video`: `7.46 KB`, `editor-route`: `11.44 KB`, `agents`: `16.21 KB`).
- **Playwright Edge E2E:**
  - `tests/e2e/agents.spec.ts`: **2 / 2 passed**
  - `tests/e2e/v2.spec.ts`: **4 / 4 passed** (Home, `Ctrl+K`, Queue drawer, Motion Lab, Script to Video, 2-video Voice Studio batch + ZIP)
  - `tests/e2e/autosplit.spec.ts`: **1 / 1 passed** (180 s video with `00:00:20.000 → 00:02:40.000` at `1.5 min` → 2 exact Review clips)
  - `tests/e2e/add-text.spec.ts`: **1 / 1 passed** (`Part 1` / `Part 2` continuous above-frame bar)
  - `tests/e2e/upload-progress.spec.ts`: **1 / 1 passed** (live upload progress card: `%`, size, speed, ETA, Cancel)
  - `tests/e2e/scrubber.spec.ts`: **1 / 1 passed** (full bar, `±30s`/`±2m`/`±5m` fine-scrub bar, `←`/`→` exact 5s seeking)

---

## 12. Troubleshooting & Hardware Notes

- **6 GB VRAM / 15.7 GB RAM laptops (e.g., RTX 4050):** Clipper serializes heavy renders and voice-batch items one at a time and streams files from disk so RAM stays flat. Avoid running multiple local LLM/TTS servers alongside 4K encodes.
- **Python 3.14 vs. 3.11/3.12:** Heavy ML packages (`whisperX`, `openai-whisper`, PyTorch) frequently lag behind Python 3.14 wheel releases. Use `scripts/setup-media-ai.ps1` with Python `3.11` or `3.12` to keep an isolated `.venv-media`.
- **MKV / unsupported codec won't play in browser:** Click **Create compatible playback preview** in Batch Clips. This creates an H.264/AAC preview proxy while keeping your original untouched for exports.
- **Port already in use:** Another Clipper instance is running — either open that tab or start with `$env:PORT = '4320'; npm run dev`.
- **Session expired after restart:** Simply refresh the browser tab to receive a new `clipper_session` cookie.
- **UI updated but backend behavior looks old (e.g., Auto Split starts at `00:00:00` or `Part 1` doesn't increment):** Vite HMR only reloads frontend React files (`src/`). After pulling or editing any `server/*.mjs` file, **stop (`Ctrl+C`) and restart `npm run dev`**, then refresh the browser tab.

---

## 13. Documentation Index

- [LICENSE](LICENSE) — MIT License (`Copyright (c) 2026 GenZ Labs`)
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) — Dependency, vendored code, font, emoji, and skill-repo notices
- [SECURITY_AUDIT.md](SECURITY_AUDIT.md) — Security controls, `npm audit` record, and external OAuth requirements
- [AUDIT.md](AUDIT.md) — Initial codebase remediation log (A-01 through A-13)
- [VALIDATION.md](VALIDATION.md) — Chronological build & test validation log

---

## 14. Copyright, License & Ownership

Original **Clipper Studio** code is copyrighted and owned by **GenZ Labs** and distributed under the **[MIT License](LICENSE)** (`Copyright (c) 2026 GenZ Labs`).

- **What MIT gives you:** GitHub displays **MIT License** on the repository, your copyright notice (`Copyright (c) 2026 GenZ Labs`) must be preserved in copies, and the software is provided "AS IS" without warranty.
- **What MIT allows others to do:** Because MIT is a permissive open-source license, others may copy, modify, redistribute, or use it commercially as long as they retain the copyright and license notice. *(If you ever want to prohibit commercial reuse or redistribution, replace `LICENSE` with a proprietary "All Rights Reserved" license or a copyleft/source-available license before public release.)*
- **Third-party scope:** The MIT license in `LICENSE` applies **only** to original Clipper Studio code. Vendored code (`Artcraft`), `MediaBunny` (`MPL-2.0`), `OpenCut WASM` (`MIT`), `FFmpeg`/`FFprobe`, `GSAP`, Unicode emoji data, and optional Python runtimes/models remain under their respective licenses listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
