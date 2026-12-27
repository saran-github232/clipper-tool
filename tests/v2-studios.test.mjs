import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ffmpeg, probe, run } from '../server/media.mjs';
import { MOTION_TEMPLATES, buildMotionSceneHtml } from '../shared/motion-templates/templates.mjs';
import { listAgentsWithSkills } from '../server/agents/registry.mjs';
import { scoreHook } from '../server/agents/hook-scorer.mjs';
import { runQualityGates } from '../server/agents/qa-gates.mjs';
import { validateImportUrl } from '../server/url-import.mjs';
import { splitScriptLocally } from '../server/agents/script-to-video.mjs';
import { VOICE_PRESETS, buildPitchFilter } from '../server/agents/voice-studio.mjs';

test('motion templates cover 7 grammars and escape HTML safely', () => {
  assert.equal(MOTION_TEMPLATES.length, 7);
  const html = buildMotionSceneHtml({
    templateId: 'editorial-vox',
    title: '<script>alert(1)</script>',
    subtitle: 'Safe Title',
  });
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('__clipperSeek'));
});

test('sub-agent registry loads all 5 SKILL.md manifests', async () => {
  const agents = await listAgentsWithSkills();
  assert.equal(agents.length, 5);
  for (const a of agents) {
    assert.ok(a.skillPreview.length > 40, `Expected SKILL.md content for ${a.id}`);
  }
});

test('scoreHook rewards curiosity/numbers and penalizes generic intros', () => {
  const strong = scoreHook('Why 90% of creators make this 1 editing mistake?');
  const weak = scoreHook('Hey guys welcome back to my channel today we will chat.');
  assert.ok(strong.score > weak.score + 20);
  assert.equal(strong.label, 'Strong');
});

test('validateImportUrl enforces HTTPS and blocks loopback/private SSRF targets', () => {
  assert.ok(validateImportUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'));
  for (const bad of [
    'http://www.youtube.com/watch?v=123',
    'https://localhost/video.mp4',
    'https://127.0.0.1:4317/api/status',
    'https://169.254.169.254/latest/meta-data',
    'https://192.168.1.5/file.mp4',
  ]) {
    assert.throws(() => validateImportUrl(bad));
  }
});

test('splitScriptLocally creates ordered scenes with camera motions', () => {
  const scenes = splitScriptLocally('Local editing is fast. It keeps footage private! Try motion cards today.');
  assert.equal(scenes.length, 3);
  assert.equal(scenes[0].order, 1);
  assert.equal(scenes[0].title, 'Opening Hook');
  assert.equal(scenes[2].title, 'Closing');
});

test('G0-G5 quality gates pass valid Reels MP4 and catch overlapping SRT cues', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'clipper-qa-'));
  try {
    const file = path.join(dir, 'reel.mp4');
    await run(ffmpeg, [
      '-hide_banner', '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=0x112233:s=1080x1920:d=4:r=30',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-movflags', '+faststart',
      file,
    ]);
    const cleanSrt = '1\n00:00:00,200 --> 00:00:02,000\nLine one\n\n2\n00:00:02,200 --> 00:00:03,800\nLine two\n';
    const good = await runQualityGates({ filePath: file, expectedDuration: 4, srt: cleanSrt, aboveFrame: true, target: 'reels' });
    assert.equal(good.ok, true);
    assert.equal(good.score, '6/6');

    const badSrt = '1\n00:00:00,000 --> 00:00:03,000\nOne\n\n2\n00:00:02,000 --> 00:00:06,000\nTwo\n';
    const bad = await runQualityGates({ filePath: file, expectedDuration: 4, srt: badSrt, aboveFrame: true, target: 'reels' });
    assert.equal(bad.gates.G5.pass, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('Voice Studio pitch filter transforms audio with lossless -c:v copy', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'clipper-voice-'));
  try {
    const src = path.join(dir, 'src.mp4');
    const out = path.join(dir, 'out.mp4');
    await run(ffmpeg, [
      '-hide_banner', '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=0x224466:s=320x180:d=3:r=30',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000',
      src,
    ]);
    const preset = VOICE_PRESETS[0];
    const af = buildPitchFilter(preset.pitchRatio, 48000, preset.eq);
    await run(ffmpeg, [
      '-hide_banner', '-v', 'error', '-y',
      '-i', src, '-map', '0:v:0', '-map', '0:a:0',
      '-c:v', 'copy', '-af', af,
      '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2',
      '-movflags', '+faststart', out,
    ]);
    const srcMeta = await probe(src);
    const outMeta = await probe(out);
    assert.equal(outMeta.width, srcMeta.width);
    assert.equal(outMeta.height, srcMeta.height);
    assert.equal(outMeta.codec, srcMeta.codec);
    assert.equal(outMeta.hasAudio, true);
    assert.ok(Math.abs(outMeta.duration - srcMeta.duration) < 0.25);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
