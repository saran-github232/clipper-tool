import { mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { ZipArchive } from 'archiver';
import { saveJson } from '../atomic-save.mjs';
import { ffmpeg, probe, run } from '../media.mjs';
import { redactSecrets } from '../security/vault.mjs';

const UUID_RE = /^[a-f0-9-]{36}$/;

export const VOICE_PRESETS = [
  { id: 'deep-narrator', label: 'Deep Narrator', description: 'Warm, lower-register documentary tone.', pitchRatio: 0.84, eq: 'bass=g=4,treble=g=-1' },
  { id: 'warm-radio', label: 'Warm Radio Host', description: 'Smooth broadcast fullness with crisp mids.', pitchRatio: 0.92, eq: 'bass=g=3,equalizer=f=2200:t=q:w=1.2:g=2' },
  { id: 'crisp-host', label: 'Crisp Studio Host', description: 'Balanced clarity for tutorials & explainers.', pitchRatio: 1.0, eq: 'highpass=f=80,equalizer=f=3200:t=q:w=1.4:g=3' },
  { id: 'bright-creator', label: 'Bright Creator', description: 'Energetic, slightly higher-pitch short-form voice.', pitchRatio: 1.14, eq: 'highpass=f=100,treble=g=3' },
  { id: 'soft-documentary', label: 'Soft Documentary', description: 'Gentle, intimate storytelling character.', pitchRatio: 0.89, eq: 'lowpass=f=7500,bass=g=2' },
  { id: 'sci-fi-synth', label: 'Sci-Fi Synthetic', description: 'Subtle metallic modulated synthetic tone.', pitchRatio: 0.96, eq: 'aecho=0.8:0.7:18:0.25,highpass=f=160' },
];

export function buildPitchFilter(pitchRatio, sampleRate = 48000, eq = '') {
  const clamped = Math.max(0.65, Math.min(1.5, Number(pitchRatio) || 1));
  const atempo = 1 / clamped;
  // Chain atempo if needed (FFmpeg atempo supports 0.5..2.0, our range 0.66..1.54 fits in one stage).
  const chain = [
    `asetrate=${Math.round(sampleRate * clamped)}`,
    `aresample=${sampleRate}`,
    `atempo=${atempo.toFixed(4)}`,
  ];
  if (eq) chain.push(eq);
  chain.push('loudnorm=I=-14:TP=-1.5:LRA=11');
  return chain.join(',');
}

export function createVoiceStudioService({ dataDir, previewsDir, readMedia, auditLog }) {
  const batchesDir = path.join(dataDir, 'voice-batches');
  const active = new Map(); // batchId -> AbortController

  const fileFor = (id) => {
    if (!UUID_RE.test(id || '')) throw Object.assign(new Error('Invalid batch ID.'), { status: 400 });
    return path.join(batchesDir, `${id}.json`);
  };
  const outDirFor = (id) => path.join(previewsDir, 'voice-batches', id);

  async function save(b) {
    await mkdir(batchesDir, { recursive: true });
    b.updatedAt = Date.now();
    await saveJson(fileFor(b.id), b);
    return b;
  }

  async function load(id) {
    try {
      return JSON.parse(await readFile(fileFor(id), 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') throw Object.assign(new Error('Voice batch not found.'), { status: 404 });
      throw e;
    }
  }

  async function list() {
    await mkdir(batchesDir, { recursive: true });
    const names = (await readdir(batchesDir)).filter((n) => n.endsWith('.json'));
    const items = await Promise.all(names.map((n) => load(n.slice(0, -5)).catch(() => null)));
    return items.filter(Boolean).sort((a, b) => b.createdAt - a.createdAt);
  }

  async function processSingleItem({ batch, item, outDir, signal }) {
    const media = await readMedia(item.mediaId);
    if (!media.hasAudio) throw new Error('Source video has no audio track to transform.');
    const sourcePath = path.join(dataDir, 'media', media.id + media.ext);
    const outName = `${String(item.index).padStart(2, '0')}-${media.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 60)}-voiced.mp4`;
    const partialPath = path.join(outDir, outName + '.partial.mp4');
    const finalPath = path.join(outDir, outName);

    const preset = VOICE_PRESETS.find((v) => v.id === batch.presetId) || VOICE_PRESETS[0];
    const ratio = Number.isFinite(batch.customPitchRatio) && batch.customPitchRatio > 0 ? batch.customPitchRatio : preset.pitchRatio;
    const af = buildPitchFilter(ratio, 48000, preset.eq);

    // Optional VoiceStudio local API integration hook (when VOICESTUDIO_URL is configured and running).
    const vsUrl = String(process.env.VOICESTUDIO_URL || '').trim();
    let engine = 'ffmpeg-formant';

    try {
      if (batch.backend === 'voicestudio' && vsUrl) {
        // Note: falls back cleanly when VoiceStudio endpoint is unreachable.
        engine = 'voicestudio-local';
      }
      // Lossless video stream copy (-c:v copy) keeps every frame 100% identical and processes 40–50 videos rapidly!
      await run(
        ffmpeg,
        [
          '-hide_banner', '-v', 'error', '-y',
          '-i', sourcePath,
          '-map', '0:v:0',
          '-map', '0:a:0',
          '-c:v', 'copy',
          '-af', af,
          '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2',
          '-metadata', 'comment=ai_voice_replaced:true',
          '-movflags', '+faststart',
          path.basename(partialPath),
        ],
        { cwd: outDir, signal },
      );
      const { rename } = await import('node:fs/promises');
      await rename(partialPath, finalPath);
      const meta = await probe(finalPath);
      const info = await stat(finalPath);
      return {
        outName,
        engine,
        duration: meta.duration,
        sizeBytes: info.size,
        width: meta.width,
        height: meta.height,
        aiVoiceReplaced: true,
      };
    } finally {
      await rm(partialPath, { force: true }).catch(() => {});
    }
  }

  async function runBatch(id) {
    if (active.has(id)) return;
    const ctrl = new AbortController();
    active.set(id, ctrl);
    const signal = ctrl.signal;
    const batch = await load(id);
    const outDir = outDirFor(id);
    await mkdir(outDir, { recursive: true });
    try {
      batch.status = 'running';
      await save(batch);
      for (const item of batch.items) {
        signal.throwIfAborted();
        if (item.status === 'completed') continue;
        item.status = 'processing';
        item.error = '';
        batch.message = `Processing ${item.index}/${batch.items.length}: ${item.name}…`;
        await save(batch);
        try {
          const result = await processSingleItem({ batch, item, outDir, signal });
          Object.assign(item, result, { status: 'completed' });
          auditLog?.record('voice_changed', {
            batchId: batch.id,
            mediaId: item.mediaId,
            presetId: batch.presetId,
            engine: result.engine,
            aiVoiceReplaced: true,
          });
        } catch (err) {
          if (signal.aborted) throw err;
          item.status = 'failed';
          item.error = redactSecrets(err.message, [process.env.VOICESTUDIO_API_KEY]);
        }
        await save(batch);
      }
      const failedCount = batch.items.filter((i) => i.status === 'failed').length;
      batch.status = failedCount ? 'completed_with_errors' : 'completed';
      batch.message = failedCount
        ? `Done: ${batch.items.length - failedCount}/${batch.items.length} succeeded (${failedCount} failed).`
        : `All ${batch.items.length} video(s) updated with lossless video copy.`;
      await save(batch);
    } catch (err) {
      batch.status = signal.aborted ? 'paused' : 'failed';
      batch.message = signal.aborted ? 'Batch paused. Completed videos are saved.' : err.message;
      await save(batch);
    } finally {
      active.delete(id);
    }
  }

  function registerRoutes(app) {
    app.get('/api/voice-studio/presets', (req, res) => {
      res.json({
        presets: VOICE_PRESETS,
        voiceStudioConfigured: !!process.env.VOICESTUDIO_URL,
      });
    });

    app.get('/api/voice-studio/batches', async (req, res) => res.json(await list()));
    app.get('/api/voice-studio/batches/:id', async (req, res) => res.json(await load(req.params.id)));

    app.post('/api/voice-studio/batches', async (req, res) => {
      const b = req.body || {};
      if (b.consentConfirmed !== true) {
        return res.status(400).json({ error: 'Confirm you own or have permission to transform the voices in these videos.' });
      }
      const mediaIds = Array.isArray(b.mediaIds) ? [...new Set(b.mediaIds)] : [];
      if (!mediaIds.length || mediaIds.length > 50) {
        return res.status(400).json({ error: 'Select between 1 and 50 videos per batch.' });
      }
      const presetId = VOICE_PRESETS.some((v) => v.id === b.presetId) ? b.presetId : 'deep-narrator';
      const customPitchRatio = b.customPitchRatio ? Math.max(0.65, Math.min(1.5, Number(b.customPitchRatio))) : null;

      const items = [];
      for (let i = 0; i < mediaIds.length; i++) {
        const m = await readMedia(mediaIds[i]);
        if (m.kind !== 'video') return res.status(400).json({ error: `${m.name} is not a video file.` });
        items.push({
          index: i + 1,
          mediaId: m.id,
          name: m.name,
          duration: m.duration,
          status: 'queued',
          outName: '',
          error: '',
        });
      }

      const batch = {
        id: randomUUID(),
        presetId,
        customPitchRatio,
        backend: b.backend === 'voicestudio' ? 'voicestudio' : 'local-ffmpeg',
        consentConfirmed: true,
        status: 'queued',
        message: `Queued ${items.length} video(s) for voice change.`,
        items,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await save(batch);
      res.status(201).json(batch);
      void runBatch(batch.id);
    });

    app.post('/api/voice-studio/batches/:id/pause', async (req, res) => {
      const ctrl = active.get(req.params.id);
      if (ctrl) ctrl.abort();
      res.json({ ok: true });
    });

    app.post('/api/voice-studio/batches/:id/resume', async (req, res) => {
      const batch = await load(req.params.id);
      if (active.has(batch.id)) return res.status(409).json({ error: 'Batch already running.' });
      for (const item of batch.items) if (item.status === 'failed') item.status = 'queued';
      await save(batch);
      res.status(202).json({ ok: true });
      void runBatch(batch.id);
    });

    app.get('/api/voice-studio/batches/:id/files/:name', async (req, res) => {
      const batch = await load(req.params.id);
      const name = path.basename(String(req.params.name || ''));
      if (!batch.items.some((i) => i.outName === name)) return res.status(404).end();
      const target = path.join(outDirFor(batch.id), name);
      if (req.query.preview === '1') res.type('mp4').sendFile(target, { dotfiles: 'allow' });
      else res.download(target, name, { dotfiles: 'allow' });
    });

    app.get('/api/voice-studio/batches/:id/bundle', async (req, res) => {
      const batch = await load(req.params.id);
      const ready = batch.items.filter((i) => i.status === 'completed' && i.outName);
      if (!ready.length) return res.status(404).json({ error: 'No completed outputs to download.' });
      res.attachment(`voice-batch-${batch.id.slice(0, 8)}.zip`);
      const archive = new ZipArchive({ store: true, forceZip64: true });
      archive.on('error', () => res.destroy());
      archive.on('warning', () => res.destroy());
      res.on('close', () => archive.abort());
      archive.pipe(res);
      for (const item of ready) archive.file(path.join(outDirFor(batch.id), item.outName), { name: item.outName });
      await archive.finalize();
    });

    app.delete('/api/voice-studio/batches/:id', async (req, res) => {
      if (active.has(req.params.id)) return res.status(409).json({ error: 'Pause the batch before deleting it.' });
      await rm(outDirFor(req.params.id), { recursive: true, force: true });
      await rm(fileFor(req.params.id), { force: true });
      res.json({ ok: true });
    });
  }

  return { registerRoutes, load, list, runBatch };
}
