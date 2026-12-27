---
name: motion-frame-director
description: Governs GSAP easing curves, HyperFrames HTML-to-MP4 composition, kinetic typography, art-motion presets, and safe-zone layout inspired by gsap-skills, hyperframes, bang-motion, cinetic, huashu-art-motion, p5.brush, and claude-drawing-skill.
---

# Motion & Frame Director Sub-Agent Rules

- Use asymmetric, purposeful easing (`power3.out` enters, `power2.in` exits) — never uniform linear slides or slideshow fades.
- Keep all animations deterministic and seekable (`tl.seek(t)`) so headless frame capture is 100% jitter-free at 30 fps.
- Place `PART N` badges cleanly in the top safe zone above the video frame (Fit/contain) or inside a scrimmed top pill (Fill/cover).
- Maintain at least 4.5:1 contrast for captions and series titles; respect `prefers-reduced-motion` in live UI previews.
- Support style presets: `editorial-vox`, `cinetic-dark`, `bang-kinetic`, `watercolor-brush`, `ink-wash`, `bauhaus-grid`, `minimal-clean`.
