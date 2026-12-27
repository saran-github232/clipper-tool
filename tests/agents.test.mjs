import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  ffmpeg,
  planWindowedClips,
  probe,
  run,
  sanitizeCaption,
  validateReelsSpec,
} from '../server/media.mjs';
import { computeHeaderLayout, renderPart } from '../server/agents/render-part.mjs';
import { buildFallbackAnalysis, normalizeAnalysisPayload } from '../server/agents/analyst.mjs';

test('planWindowedClips handles 3-hour from/to windows, 2:00 and 2:30 lengths, snapping and remainders', () => {
  // 2 min (120s) inside a 10-minute window of a 3-hour video
  const twoMin = planWindowedClips(10800, { from: 600, to: 1200, clipLength: 120 });
  assert.equal(twoMin.length, 5);
  assert.deepEqual(
    twoMin.map((p) => [p.part, p.start, p.end, p.headerLabel]),
    [
      [1, 600, 720, 'Part 1'],
      [2, 720, 840, 'Part 2'],
      [3, 840, 960, 'Part 3'],
      [4, 960, 1080, 'Part 4'],
      [5, 1080, 1200, 'Part 5'],
    ],
  );

  // 2.5 min (150s) with short trailing 10s clip
  const twoHalf = planWindowedClips(310, { from: 0, to: 310, clipLength: 150, remainderMode: 'keep' });
  assert.equal(twoHalf.length, 3);
  assert.equal(twoHalf[2].duration, 10);

  const merged = planWindowedClips(310, { from: 0, to: 310, clipLength: 150, remainderMode: 'merge_prev' });
  assert.equal(merged.length, 2);
  assert.equal(merged[1].duration, 160);

  const dropped = planWindowedClips(310, { from: 0, to: 310, clipLength: 150, remainderMode: 'drop' });
  assert.equal(dropped.length, 2);

  // Smart snap within +-5s
  const snapped = planWindowedClips(300, { from: 0, to: 300, clipLength: 120, snapPoints: [117.5, 242.0], snapTolerance: 5 });
  assert.equal(snapped[0].end, 117.5);
  assert.equal(snapped[1].start, 117.5);
  assert.equal(snapped[1].end, 242);

  assert.throws(() => planWindowedClips(300, { from: 200, to: 100, clipLength: 120 }));
  assert.throws(() => planWindowedClips(300, { from: 0, to: 300, clipLength: 10 }));
});

test('sanitizeCaption strips control chars, caps hashtags at 30 and length at 2200', () => {
  const tags = Array.from({ length: 40 }, (_, i) => `#tag${i}`).join(' ');
  const cleaned = sanitizeCaption(`Hello\x00World\n\n\n\n\nNext ${tags}`);
  assert.ok(!cleaned.includes('\x00'));
  assert.equal((cleaned.match(/#tag\d+/g) || []).length, 30);

  const huge = 'a'.repeat(2500);
  const trimmed = sanitizeCaption(huge);
  assert.ok(trimmed.length <= 2200);
});

test('validateReelsSpec enforces Instagram Reels codec, size, width and duration limits', () => {
  const ok = validateReelsSpec(
    { width: 1080, height: 1920, duration: 120, codec: 'h264', pixelFormat: 'yuv420p', hasAudio: true, audioCodec: 'aac', fps: 30 },
    25 * 1024 * 1024,
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.warnings.length, 1); // >90s advisory

  const bad = validateReelsSpec(
    { width: 2560, height: 1440, duration: 1000, codec: 'vp9', hasAudio: true, audioCodec: 'opus', fps: 15 },
    350 * 1024 * 1024,
  );
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 5);
});

test('normalizeAnalysisPayload enforces allowed videoType and Part N grounding', () => {
  const parts = planWindowedClips(240, { from: 0, to: 240, clipLength: 120 });
  const srt = '1\n00:00:01,000 --> 00:00:04,000\nWelcome to our podcast.\n';
  const normalized = normalizeAnalysisPayload(
    {
      videoType: 'PODCAST',
      confidence: 1.5,
      seriesTitle: 'Founder Chats',
      summary: 'Discussion about building local tools.',
      parts: [
        { part: 1, hookTitle: 'Local-first tools', caption: 'Why local apps win!', hashtags: ['AI', '#Video'] },
        { part: 2, hookTitle: 'Next steps', caption: 'Part 2 continues the story.', hashtags: ['Creators'] },
      ],
    },
    { parts, srt, mediaName: 'ep1.mp4' },
  );
  assert.equal(normalized.videoType, 'podcast');
  assert.equal(normalized.confidence, 1);
  assert.match(normalized.parts[0].caption, /Part 1/i);
  assert.deepEqual(normalized.parts[0].hashtags, ['#AI', '#Video']);
  assert.match(normalized.parts[0].transcriptExcerpt, /Welcome to our podcast/);

  const fb = buildFallbackAnalysis({ media: { name: 'demo_video.mp4' }, parts, srt, userContext: 'My talk' });
  assert.equal(fb.provider, 'heuristic');
  assert.equal(fb.parts.length, 2);
});

test('renderPart produces 9:16 Reels MP4 with PART 1 rendered above the video frame', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'clipper-render-part-'));
  try {
    const src = path.join(dir, 'src.mp4');
    await run(ffmpeg, [
      '-hide_banner', '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=0x114488:s=640x360:d=4:r=30',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      src,
    ]);
    const meta = await probe(src);
    const layout = computeHeaderLayout({ srcWidth: 640, srcHeight: 360, outWidth: 1080, outHeight: 1920, fit: 'contain' });
    assert.equal(layout.aboveFrame, true);
    assert.ok(layout.labelY < layout.videoTop);

    const outDir = path.join(dir, 'out');
    const rendered = await renderPart({
      sourcePath: src,
      sourceMeta: meta,
      outDir,
      part: { part: 1, start: 0, end: 4, duration: 4, headerLabel: 'PART 1' },
      totalParts: 3,
      srt: '1\n00:00:00,500 --> 00:00:03,500\nTesting captions\n',
      labelStyle: { frameId: '9:16', fit: 'contain', backdrop: 'black', seriesTitle: 'Demo Series', showNextTeaser: true },
    });
    assert.equal(rendered.width, 1080);
    assert.equal(rendered.height, 1920);
    assert.equal(rendered.aboveFrame, true);
    assert.equal(rendered.reelsSpec.ok, true);
    assert.equal(rendered.subtitle, 'Part-0001.srt');

    // Confirm bright pixels (white PART 1 badge text) exist strictly above the video frame (y < videoTop).
    const raw = await run(ffmpeg, [
      '-hide_banner', '-v', 'error',
      '-i', rendered.filePath,
      '-ss', '1',
      '-frames:v', '1',
      '-vf', `crop=1080:${layout.videoTop}:0:0,format=gray`,
      '-f', 'rawvideo', '-',
    ]);
    const bytes = Buffer.from(raw, 'latin1');
    let brightCount = 0;
    for (let i = 0; i < bytes.length; i++) if (bytes[i] > 180) brightCount++;
    assert.ok(brightCount > 50, `Expected visible PART 1 text above video frame, found ${brightCount} bright pixels`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
