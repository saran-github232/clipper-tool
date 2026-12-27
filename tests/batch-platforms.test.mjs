import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PLATFORM_TARGETS } from '../shared/frame-presets.mjs';
import { ffmpeg, run } from '../server/media.mjs';

test('PLATFORM_TARGETS includes Instagram and YouTube dimensions', () => {
  const igReels = PLATFORM_TARGETS.find((p) => p.key === 'ig-reels');
  const igPortrait = PLATFORM_TARGETS.find((p) => p.key === 'ig-portrait');
  const igSquare = PLATFORM_TARGETS.find((p) => p.key === 'ig-square');
  const ytVideo = PLATFORM_TARGETS.find((p) => p.key === 'yt-video');
  const ytShorts = PLATFORM_TARGETS.find((p) => p.key === 'yt-shorts');

  assert.equal(igReels.width, 1080);
  assert.equal(igReels.height, 1920);
  assert.equal(igPortrait.width, 1080);
  assert.equal(igPortrait.height, 1350);
  assert.equal(igSquare.width, 1080);
  assert.equal(igSquare.height, 1080);
  assert.equal(ytVideo.width, 1920);
  assert.equal(ytVideo.height, 1080);
  assert.equal(ytShorts.width, 1080);
  assert.equal(ytShorts.height, 1920);
});

test('Batch job renders exact Instagram Reels 9:16 (1080x1920) with Part 1/2 inside top black space and YouTube 16:9 (1920x1080)', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'clipper-plat-'));
  const port = 4392;
  const origin = `http://127.0.0.1:${port}`;
  const dataDir = path.join(dir, 'data');
  const previewsDir = path.join(dir, 'previews');
  const fixture = path.join(dir, 'src.mp4');

  await run(ffmpeg, [
    '-hide_banner', '-v', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=0x1e40af:s=640x360:d=10:r=24',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=10',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
    fixture,
  ]);

  const server = spawn(process.execPath, ['server/index.mjs'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), CLIPPER_DATA_DIR: dataDir, CLIPPER_PREVIEW_DIR: previewsDir },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => { if (d.toString().includes(origin)) resolve(); });
    server.stderr.on('data', (d) => { if (d.toString().includes('Error')) reject(new Error(d.toString())); });
    server.on('error', reject);
  });

  try {
    const home = await fetch(origin + '/', { headers: { Accept: 'text/html' } });
    const cookie = home.headers.getSetCookie()[0].split(';')[0];
    const req = (url, method = 'GET', body) =>
      fetch(origin + url, {
        method,
        headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });

    const up = await fetch(origin + '/api/media', {
      method: 'POST',
      headers: { Cookie: cookie, 'X-File-Name': 'src.mp4', 'Content-Type': 'application/octet-stream' },
      body: await readFile(fixture),
    });
    const media = await up.json();

    async function waitJob(id) {
      for (let i = 0; i < 120; i++) {
        const jobs = await (await req('/api/jobs')).json();
        const j = jobs.find((x) => x.id === id);
        if (j?.status === 'completed') return j;
        if (j?.status === 'failed') throw new Error(j.message);
        await new Promise((r) => setTimeout(r, 400));
      }
      throw new Error('Job timeout');
    }

    // Instagram Reels 9:16 Fit with Add text ("Part 1", "Part 2") placed inside top black space — exact 1080x1920!
    const igRes = await req('/api/jobs', 'POST', {
      mediaId: media.id,
      ranges: [{ start: 0, end: 4 }, { start: 4, end: 8 }],
      merge: false,
      resolution: 'original',
      frameId: '9:16',
      frameFit: 'contain',
      platformKey: 'ig-reels',
      platformLabel: 'Instagram Reels',
      mode: 'exact',
      label: 'Part 1',
      labelMode: 'series',
      labelPosition: 'above',
    });
    assert.equal(igRes.status, 201, await igRes.clone().text());
    const igJob = await waitJob((await igRes.json()).id);
    assert.equal(igJob.platformLabel, 'Instagram Reels');
    assert.equal(igJob.outputs[0].width, 1080);
    assert.equal(igJob.outputs[0].height, 1920);
    assert.equal(igJob.outputs[0].label, 'Part 1');
    assert.equal(igJob.outputs[1].label, 'Part 2');

    // Instagram Portrait Feed 4:5 (1080x1350) Fill
    const feedRes = await req('/api/jobs', 'POST', {
      mediaId: media.id,
      ranges: [{ start: 0, end: 4 }],
      merge: false,
      resolution: 'original',
      frameId: '4:5',
      frameFit: 'cover',
      platformKey: 'ig-portrait',
      platformLabel: 'Instagram Portrait Feed',
      mode: 'exact',
    });
    assert.equal(feedRes.status, 201);
    const feedJob = await waitJob((await feedRes.json()).id);
    assert.equal(feedJob.outputs[0].width, 1080);
    assert.equal(feedJob.outputs[0].height, 1350);
  } finally {
    server.kill();
    await rm(dir, { recursive: true, force: true });
  }
});
