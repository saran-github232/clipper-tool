import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createTokenVault, decryptSecret, encryptSecret, redactSecrets } from '../server/security/vault.mjs';
import { createAuditLog } from '../server/security/audit-log.mjs';
import { assertAllowedMetaUrl, createInstagramService } from '../server/instagram.mjs';
import { publishPipelinePart } from '../server/agents/publisher.mjs';
import { ffmpeg, run } from '../server/media.mjs';

test('AES-256-GCM vault round-trips secrets, randomizes IVs, and rejects tampering', async () => {
  const key = randomBytes(32);
  const a = encryptSecret('super-secret-token-value', key);
  const b = encryptSecret('super-secret-token-value', key);
  assert.notEqual(a.iv, b.iv);
  assert.equal(decryptSecret(a, key), 'super-secret-token-value');

  // Tamper with ciphertext
  const raw = Buffer.from(a.data, 'base64');
  raw[0] ^= 0xff;
  assert.throws(() => decryptSecret({ ...a, data: raw.toString('base64') }, key));

  const dir = await mkdtemp(path.join(os.tmpdir(), 'clipper-vault-'));
  try {
    const vault = createTokenVault({ dataDir: dir, rawKey: key.toString('hex') });
    assert.equal(vault.persistent, true);
    await vault.save({ accessToken: 'EAAtesttoken12345678901234567890', igUserId: '12345' });
    const loaded = await vault.load();
    assert.equal(loaded.igUserId, '12345');
    await vault.clear();
    assert.equal(await vault.load(), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('redactSecrets and audit log never persist tokens or secrets', async () => {
  const masked = redactSecrets(
    'Failed: Bearer abcdef123456 OAuth xyz987654 access_token=MYTOK123 EAAABCDEFGHIJKLMNOPQRSTUV nvapi-1234567890123456789012345',
    ['custom-secret-999'],
  );
  assert.ok(!masked.includes('MYTOK123'));
  assert.ok(!masked.includes('EAAABCDEFGHIJKLMNOPQRSTUV'));
  assert.ok(!masked.includes('nvapi-1234567890123456789012345'));

  const dir = await mkdtemp(path.join(os.tmpdir(), 'clipper-audit-'));
  try {
    const audit = createAuditLog({ dataDir: dir, getSecrets: () => ['my-live-token-secret'] });
    audit.record('test_event', {
      pipelineId: 'p1',
      accessToken: 'SHOULD_NOT_APPEAR',
      note: 'leaked my-live-token-secret here',
    });
    const rows = await audit.list({ pipelineId: 'p1' });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].details.accessToken, '[REDACTED]');
    assert.ok(!rows[0].details.note.includes('my-live-token-secret'));
    const csv = await audit.toCsv();
    assert.match(csv, /test_event/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('assertAllowedMetaUrl allows only official Meta HTTPS hosts', () => {
  assert.ok(assertAllowedMetaUrl('https://graph.facebook.com/v22.0/123/media'));
  assert.ok(assertAllowedMetaUrl('https://rupload.facebook.com/ig-api-upload/v22.0/999'));
  assert.ok(assertAllowedMetaUrl('https://graph.instagram.com/v22.0/me'));
  for (const bad of [
    'http://graph.facebook.com/v22.0/123',
    'https://evil.example/steal',
    'https://169.254.169.254/latest/meta-data',
    'https://127.0.0.1:4317/api/status',
  ]) {
    assert.throws(() => assertAllowedMetaUrl(bad));
  }
});

test('Instagram OAuth state CSRF protection and mocked resumable Reels publish + idempotency', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'clipper-ig-mock-'));
  const calls = [];
  let statusPolls = 0;

  const mockServer = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    calls.push({ method: req.method, path: url.pathname, bytes: Buffer.concat(chunks).length });
    res.setHeader('Content-Type', 'application/json');

    if (url.pathname.endsWith('/content_publishing_limit')) {
      res.end(JSON.stringify({ data: [{ quota_usage: 2, config: { quota_total: 50, quota_duration: 86400 } }] }));
    } else if (req.method === 'POST' && url.pathname.endsWith('/media')) {
      res.end(JSON.stringify({ id: 'cont_1', uri: `http://127.0.0.1:${mockServer.address().port}/rupload/cont_1` }));
    } else if (req.method === 'POST' && url.pathname === '/rupload/cont_1') {
      res.end(JSON.stringify({ success: true }));
    } else if (req.method === 'GET' && url.pathname.endsWith('/cont_1')) {
      statusPolls += 1;
      res.end(JSON.stringify({ status_code: statusPolls >= 1 ? 'FINISHED' : 'IN_PROGRESS' }));
    } else if (req.method === 'POST' && url.pathname.endsWith('/media_publish')) {
      res.end(JSON.stringify({ id: 'ig_media_777' }));
    } else if (req.method === 'GET' && url.pathname.endsWith('/ig_media_777')) {
      res.end(JSON.stringify({ permalink: 'https://www.instagram.com/reel/MOCK777/' }));
    } else {
      res.statusCode = 404;
      res.end(JSON.stringify({ error: { message: 'Not mocked' } }));
    }
  });

  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const mockBase = `http://127.0.0.1:${mockServer.address().port}/v22.0`;

  try {
    const audit = createAuditLog({ dataDir: dir });
    const ig = createInstagramService({
      dataDir: dir,
      auditLog: audit,
      origin: 'https://localhost:4317',
      appId: 'test_app_id',
      appSecret: 'test_app_secret',
      allowMockHosts: true,
    });

    // Reject forged CSRF state
    await assert.rejects(() => ig.handleOAuthCallback('invalid-state', 'code'), /invalid state|expired/i);

    // Seed mock credentials and create valid tiny 9:16 Reels clip
    ig._setCredentialsForTest({
      accessToken: 'EAAmocktoken12345678901234567890',
      expiresAt: Date.now() + 30 * 86400 * 1000,
      igUserId: '17841400000000',
      username: 'clipper_test',
      name: 'Clipper Test',
      accountType: 'PROFESSIONAL',
    });

    const videoPath = path.join(dir, 'reel.mp4');
    await run(ffmpeg, [
      '-hide_banner', '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=black:s=1080x1920:d=4:r=30',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-movflags', '+faststart',
      videoPath,
    ]);

    // Dry-run does not call Meta endpoints
    const dryRes = await publishPipelinePart({
      pipeline: { id: 'p-1', mediaId: 'm-1' },
      part: { part: 1, start: 0, end: 4, headerLabel: 'PART 1', caption: 'Test #reel' },
      filePath: videoPath,
      instagram: ig,
      auditLog: audit,
      dryRun: true,
    });
    assert.equal(dryRes.dryRun, true);
    assert.equal(calls.length, 0);

    // Real mocked publish runs full resumable flow
    const publishedKeys = new Set();
    const realRes = await publishPipelinePart({
      pipeline: { id: 'p-1', mediaId: 'm-1' },
      part: { part: 1, start: 0, end: 4, headerLabel: 'PART 1', caption: 'Part 1 #reel' },
      filePath: videoPath,
      instagram: ig,
      auditLog: audit,
      dryRun: false,
      publishedKeys,
      igBaseUrl: mockBase,
    });
    assert.equal(realRes.igMediaId, 'ig_media_777');
    assert.equal(realRes.permalink, 'https://www.instagram.com/reel/MOCK777/');
    assert.ok(calls.some((c) => c.path === '/rupload/cont_1' && c.bytes > 1000));

    // Retry with same idempotency key skips duplicate post
    const dupRes = await publishPipelinePart({
      pipeline: { id: 'p-1', mediaId: 'm-1' },
      part: { part: 1, start: 0, end: 4, headerLabel: 'PART 1', caption: 'Part 1 #reel' },
      filePath: videoPath,
      instagram: ig,
      auditLog: audit,
      dryRun: false,
      publishedKeys,
      igBaseUrl: mockBase,
    });
    assert.equal(dupRes.skippedDuplicate, true);
  } finally {
    await new Promise((resolve) => mockServer.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
