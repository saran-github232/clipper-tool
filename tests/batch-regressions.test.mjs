import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ffmpeg, run } from '../server/media.mjs';

async function sampleRgb(file, sec, cropFilter) {
  const raw = await run(ffmpeg, [
    '-hide_banner', '-v', 'error',
    '-ss', String(sec),
    '-i', file,
    '-frames:v', '1',
    '-vf', `${cropFilter},format=rgb24`,
    '-f', 'rawvideo', '-',
  ]);
  const buf = Buffer.from(raw, 'latin1');
  let r = 0, g = 0, b = 0;
  const n = Math.max(1, Math.floor(buf.length / 3));
  for (let i = 0; i + 2 < buf.length; i += 3) {
    r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
  }
  return { r: r / n, g: g / n, b: b / n, raw: buf };
}

function diffRatio(a, b) {
  const len = Math.min(a.length, b.length);
  if (!len) return 0;
  let diff = 0;
  for (let i = 0; i < len; i++) if (Math.abs(a[i] - b[i]) > 25) diff++;
  return diff / len;
}

test('Auto Split, Trim Ranges, and Merge Clips respect exact From/To start times and increment Part 1 -> Part 2 above frame', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'clipper-reg-'));
  const port = 4391;
  const origin = `http://127.0.0.1:${port}`;
  const dataDir = path.join(dir, 'data');
  const previewsDir = path.join(dir, 'previews');
  const fixture = path.join(dir, 'colors.mp4');

  // 0-10s RED, 10-20s GREEN, 20-30s BLUE (320x180, 24fps)
  await run(ffmpeg, [
    '-hide_banner', '-v', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=red:s=320x180:d=10:r=24',
    '-f', 'lavfi', '-i', 'color=c=green:s=320x180:d=10:r=24',
    '-f', 'lavfi', '-i', 'color=c=blue:s=320x180:d=10:r=24',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=30',
    '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]',
    '-map', '[v]', '-map', '3:a',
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

    const { readFile } = await import('node:fs/promises');
    const up = await fetch(origin + '/api/media', {
      method: 'POST',
      headers: { Cookie: cookie, 'X-File-Name': 'colors.mp4', 'Content-Type': 'application/octet-stream' },
      body: await readFile(fixture),
    });
    assert.equal(up.status, 201);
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

    // 1. AUTO SPLIT: skip 0-10s RED intro, split 10-30s into two 10s clips (wait: interval min is 15s, so 10-30 -> 15s + 5s!)
    const splitRes = await req('/api/jobs', 'POST', {
      mediaId: media.id,
      from: 10,
      to: 30,
      interval: 15,
      resolution: 'original',
      mode: 'exact',
      label: 'Part 1',
      labelMode: 'series',
      labelPosition: 'above',
    });
    assert.equal(splitRes.status, 201, await splitRes.clone().text());
    const splitJob = await waitJob((await splitRes.json()).id);
    assert.equal(splitJob.outputs.length, 2);
    assert.equal(splitJob.outputs[0].label, 'Part 1');
    assert.equal(splitJob.outputs[1].label, 'Part 2');
    assert.equal(splitJob.outputs[0].height, 228); // 180 + 48 top bar

    const p1Path = path.join(previewsDir, splitJob.id, 'Part-0001.mp4');
    const p2Path = path.join(previewsDir, splitJob.id, 'Part-0002.mp4');
    const p1Video = await sampleRgb(p1Path, 1, 'crop=80:40:120:120');
    const p2Video = await sampleRgb(p2Path, 1, 'crop=80:40:120:120');
    assert.ok(p1Video.g > p1Video.r + 60, `Part 1 should start in GREEN (skipped RED intro), got ${JSON.stringify(p1Video)}`);
    assert.ok(p2Video.b > p2Video.r + 60, `Part 2 should be BLUE, got ${JSON.stringify(p2Video)}`);

    const p1Header = await sampleRgb(p1Path, 1, 'crop=180:48:70:0');
    const p2Header = await sampleRgb(p2Path, 1, 'crop=180:48:70:0');
    assert.ok(diffRatio(p1Header.raw, p2Header.raw) > 0.005, 'Expected Part 1 and Part 2 header pixels to differ');

    // 2. TRIM RANGES: [10-15] GREEN + [20-25] BLUE with continuous Part 1 -> Part 2
    const trimRes = await req('/api/jobs', 'POST', {
      mediaId: media.id,
      ranges: [{ start: 10, end: 15 }, { start: 20, end: 25 }],
      merge: false,
      resolution: 'original',
      mode: 'exact',
      label: 'Part 1',
      labelMode: 'series',
      labelPosition: 'above',
    });
    assert.equal(trimRes.status, 201);
    const trimJob = await waitJob((await trimRes.json()).id);
    assert.deepEqual(trimJob.outputs.map((o) => o.label), ['Part 1', 'Part 2']);
    const t1Header = await sampleRgb(path.join(previewsDir, trimJob.id, 'Part-0001.mp4'), 1, 'crop=180:48:70:0');
    const t2Header = await sampleRgb(path.join(previewsDir, trimJob.id, 'Part-0002.mp4'), 1, 'crop=180:48:70:0');
    assert.ok(diffRatio(t1Header.raw, t2Header.raw) > 0.005, 'Expected Trim Part 1 and Part 2 header pixels to differ');

    // 3. MERGE CLIPS: [10-15] GREEN (Part 1) + [20-25] BLUE (Part 2) -> Merged.mp4
    const mergeRes = await req('/api/jobs', 'POST', {
      mediaId: media.id,
      ranges: [{ start: 10, end: 15 }, { start: 20, end: 25 }],
      merge: true,
      resolution: 'original',
      mode: 'exact',
      label: 'Part 1',
      labelMode: 'series',
      labelPosition: 'above',
    });
    assert.equal(mergeRes.status, 201);
    const mergeJob = await waitJob((await mergeRes.json()).id);
    const mPath = path.join(previewsDir, mergeJob.id, 'Merged.mp4');
    const mFirst = await sampleRgb(mPath, 2, 'crop=80:40:120:120');
    const mSecond = await sampleRgb(mPath, 7, 'crop=80:40:120:120');
    assert.ok(mFirst.g > mFirst.r + 60, 'Merged first half should be GREEN');
    assert.ok(mSecond.b > mSecond.r + 60, 'Merged second half should be BLUE');
    const mHead1 = await sampleRgb(mPath, 2, 'crop=180:48:70:0');
    const mHead2 = await sampleRgb(mPath, 7, 'crop=180:48:70:0');
    assert.ok(diffRatio(mHead1.raw, mHead2.raw) > 0.005, 'Expected Merged Part 1 and Part 2 header pixels to differ');
  } finally {
    server.kill();
    await rm(dir, { recursive: true, force: true });
  }
});
