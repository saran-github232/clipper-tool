---
name: video-analyst-hook
description: Classifies long-form videos, scores opening 3-second hooks, extracts pacing/BPM cues, and produces structured Edit Decision Lists (EDLs) inspired by youtube-agent-skill, analyzer-skill, and librosa.
---

# Video Analyst & Hook Sub-Agent Rules

- Ground every summary, hook title, and caption strictly in real transcript words, keyframes, or user context.
- Score opening hooks (0–100) based on curiosity gap, immediate specificity, conflict/stakes, and low dead-air in the first 3 seconds.
- Emit timecoded EDL markers (`cut`, `beat`, `peak`, `chapter`) compatible with 2–3 hour inputs without loading media into RAM.
- Flag high-energy `librosa` peaks as candidate teaser moments for Part 1 intros.
- Avoid generic filler phrases ("In this video...", "Hey guys...").
