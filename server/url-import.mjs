import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdir, rename, rm, stat } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { saveJson } from './atomic-save.mjs';
import { probe } from './media.mjs';

const PRIVATE_IP_RE = /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.|::1$|fc|fd)/i;

export function validateImportUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('Enter a valid https:// video URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Only https:// URLs are allowed for import.');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Local or internal hostnames are blocked.');
  }
  if (net.isIP(host) && PRIVATE_IP_RE.test(host)) {
    throw new Error('Private IP addresses are blocked.');
  }
  return parsed.toString();
}

export function registerUrlImportRoutes(app, { dataDir, saveMedia, auditLog }) {
  const ytdlp = process.env.CLIPPER_YTDLP || 'yt-dlp';

  app.post('/api/media/import-url', async (req, res) => {
    const { url, rightsConfirmed } = req.body || {};
    if (rightsConfirmed !== true) {
      return res.status(400).json({ error: 'Confirm you own or have permission to download and edit this media.' });
    }
    const safeUrl = validateImportUrl(url);
    const mediaId = randomUUID();
    const outTemplate = path.join(dataDir, 'media', `${mediaId}.%(ext)s`);

    await new Promise((resolve, reject) => {
      const proc = spawn(
        ytdlp,
        [
          '--no-playlist',
          '--max-filesize', '2G',
          '--match-filter', 'duration <= 10800',
          '-f', 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b',
          '--merge-output-format', 'mp4',
          '-o', outTemplate,
          safeUrl,
        ],
        { windowsHide: true, shell: false },
      );
      let err = '';
      proc.stderr.on('data', (c) => { err = (err + c).slice(-1200); });
      proc.on('error', () => reject(new Error('yt-dlp is not installed. Run scripts/setup-media-ai.ps1 or set CLIPPER_YTDLP.')));
      proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.trim() || `yt-dlp failed (${code}).`))));
    });

    const files = (await readdir(path.join(dataDir, 'media'))).filter((n) => n.startsWith(mediaId + '.'));
    if (!files.length) throw new Error('No downloadable video matched (check URL or 3-hour/2 GB limits).');
    const filename = files[0];
    const target = path.join(dataDir, 'media', filename);
    const ext = path.extname(filename).toLowerCase() || '.mp4';
    const normalizedPath = path.join(dataDir, 'media', mediaId + ext);
    if (target !== normalizedPath) await rename(target, normalizedPath);
    const meta = await probe(normalizedPath);
    const info = await stat(normalizedPath);
    const media = {
      id: mediaId,
      name: `Imported-${mediaId.slice(0, 8)}${ext}`,
      ext,
      kind: 'video',
      mime: 'video/mp4',
      size: info.size,
      sourceUrl: safeUrl,
      ...meta,
    };
    await saveMedia(media);
    auditLog?.record('url_imported', { mediaId, host: new URL(safeUrl).hostname, sizeBytes: info.size });
    res.status(201).json(media);
  });
}
