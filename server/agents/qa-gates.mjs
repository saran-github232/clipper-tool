import { stat } from 'node:fs/promises';
import { parseSrt, probe, validateReelsSpec } from '../media.mjs';

/**
 * Automated G0–G5 Quality Gates inspired by Tejashmakwana/motionmaxxing.
 */
export async function runQualityGates({
  filePath,
  expectedDuration,
  srt = '',
  aboveFrame = false,
  target = 'reels',
}) {
  const gates = {};
  let meta = null;
  let sizeBytes = 0;

  // G0 — Media Integrity
  try {
    const info = await stat(filePath);
    sizeBytes = info.size;
    meta = await probe(filePath);
    const durOk = !Number.isFinite(expectedDuration) || Math.abs(meta.duration - expectedDuration) <= 1.0;
    gates.G0 = {
      name: 'Integrity',
      pass: sizeBytes > 1024 && !!meta.width && meta.duration > 0 && durOk,
      detail: `${(sizeBytes / 1024 ** 2).toFixed(2)} MB · ${meta.duration.toFixed(2)}s`,
    };
  } catch (e) {
    gates.G0 = { name: 'Integrity', pass: false, detail: e.message };
  }

  // G1 — Technical Spec
  if (meta) {
    const spec = validateReelsSpec(meta, sizeBytes);
    gates.G1 = {
      name: target === 'reels' ? 'Reels Spec' : 'Encoding Spec',
      pass: target === 'reels' ? spec.ok : !!(meta.width && meta.height && ['h264', 'hevc'].includes(meta.codec)),
      detail: spec.errors.length ? spec.errors.join(' ') : spec.warnings[0] || `${meta.width}x${meta.height} ${meta.codec}/${meta.audioCodec || 'none'}`,
    };
  } else {
    gates.G1 = { name: 'Spec', pass: false, detail: 'Missing media metadata.' };
  }

  // G2 — Audio Presence
  gates.G2 = {
    name: 'Audio',
    pass: !!meta?.hasAudio,
    detail: meta?.hasAudio ? `${meta.audioCodec} audio stream detected` : 'No audio track detected',
  };

  // G3 — Safe Zone / Layout
  gates.G3 = {
    name: 'Safe Zone',
    pass: aboveFrame || (meta?.width && meta?.height ? meta.height >= meta.width : true),
    detail: aboveFrame ? 'Header sits cleanly above video frame' : 'Top safe-zone scrim overlay',
  };

  // G4 — Dead Air / Short Clip Guard
  gates.G4 = {
    name: 'Pacing',
    pass: !!meta && meta.duration >= 3,
    detail: meta ? `Duration ${meta.duration.toFixed(1)}s within target bounds` : 'Unknown duration',
  };

  // G5 — Captions / SRT Integrity
  if (!srt || !srt.trim()) {
    gates.G5 = { name: 'Captions', pass: true, detail: 'No SRT attached' };
  } else {
    try {
      const cues = parseSrt(srt);
      let overlaps = 0;
      let truncated = 0;
      for (let i = 0; i < cues.length; i++) {
        if (i > 0 && cues[i].start < cues[i - 1].end - 0.05) overlaps++;
        if (meta && cues[i].end > meta.duration + 0.5) truncated++;
      }
      gates.G5 = {
        name: 'Captions',
        pass: overlaps === 0 && truncated === 0,
        detail: `${cues.length} cues · ${overlaps} overlap(s) · ${truncated} past-end`,
      };
    } catch (e) {
      gates.G5 = { name: 'Captions', pass: false, detail: e.message };
    }
  }

  const allPassed = Object.values(gates).every((g) => g.pass);
  const passedCount = Object.values(gates).filter((g) => g.pass).length;
  return { ok: allPassed, score: `${passedCount}/6`, gates };
}
