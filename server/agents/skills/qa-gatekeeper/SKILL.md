---
name: qa-gatekeeper
description: Runs automated G0–G5 render quality gates inspired by motionmaxxing to catch corruption, codec errors, loudness issues, contrast failures, dead air, and caption truncation.
---

# QA Gatekeeper Sub-Agent Rules (G0–G5)

- **G0 (Integrity):** File exists, non-zero size, decodable streams, valid duration match (±0.5 s).
- **G1 (Spec):** Dimensions, aspect ratio, FPS (23–60), codec (`h264`/`hevc`), `yuv420p`, audio codec (`aac`).
- **G2 (Audio):** Loudness check near `-14 LUFS`, peak headroom check, silence/dead-track detection.
- **G3 (Safe Zone & Contrast):** Header/title placement clear of UI chrome; minimum luminance contrast ratio.
- **G4 (Motion & Dead Air):** Detects prolonged black frames or completely frozen scenes.
- **G5 (Captions):** Validates SRT ordering, no overlapping cues, no truncation past video end.
