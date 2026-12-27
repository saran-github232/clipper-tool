import { mkdir, readdir, readFile, rm, statfs } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { saveJson } from '../atomic-save.mjs';
import { sanitizeCaption } from '../media.mjs';
import { redactSecrets } from '../security/vault.mjs';
import { runAnalystAgent, VIDEO_TYPES } from './analyst.mjs';
import { normalizeLabelStyle, renderPart } from './render-part.mjs';
import { publishPipelinePart } from './publisher.mjs';
import { runQualityGates } from './qa-gates.mjs';

const UUID_RE = /^[a-f0-9-]{36}$/;

export function createPipelineOrchestrator({
  dataDir,
  previewsDir,
  readMedia,
  instagram,
  auditLog,
  getGeminiConfig = () => ({}),
  analystFetchImpl,
  igBaseUrl,
}) {
  const pipelinesDir = path.join(dataDir, 'pipelines');
  const activeRuns = new Map(); // id -> AbortController
  const publishedKeys = new Set();

  const fileFor = (id) => {
    if (!UUID_RE.test(id || '')) throw Object.assign(new Error('Invalid pipeline identifier.'), { status: 400 });
    return path.join(pipelinesDir, `${id}.json`);
  };
  const renderDirFor = (id) => path.join(previewsDir, 'pipelines', id);

  async function save(p) {
    await mkdir(pipelinesDir, { recursive: true });
    p.updatedAt = Date.now();
    await saveJson(fileFor(p.id), p);
    return p;
  }

  async function load(id) {
    try {
      return JSON.parse(await readFile(fileFor(id), 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') throw Object.assign(new Error('Pipeline not found.'), { status: 404 });
      throw e;
    }
  }

  async function list() {
    await mkdir(pipelinesDir, { recursive: true });
    const names = (await readdir(pipelinesDir)).filter((n) => n.endsWith('.json'));
    const items = await Promise.all(names.map((n) => load(n.slice(0, -5)).catch(() => null)));
    return items.filter(Boolean).sort((a, b) => b.createdAt - a.createdAt);
  }

  async function recoverOnStartup() {
    const items = await list();
    for (const p of items) {
      for (const part of p.parts || []) {
        if (part.idempotencyKey && part.status === 'published' && !part.dryRun) {
          publishedKeys.add(part.idempotencyKey);
        }
      }
      if (['analyzing', 'rendering', 'publishing'].includes(p.status)) {
        p.status = 'paused';
        p.message = 'Server restarted. Resume to continue from saved progress.';
        await save(p);
      }
    }
  }

  function assertDiskSpace() {
    return Promise.all([statfs(dataDir), statfs(previewsDir)]).then(([d, pr]) => {
      const minFree = 512 * 1024 ** 2;
      if (d.bavail * d.bsize < minFree) throw new Error('At least 512 MB free space required on the data drive.');
      if (pr.bavail * pr.bsize < minFree) throw new Error('At least 512 MB free space required on the preview drive.');
    });
  }

  async function runAnalyzeAndRender(id, { skipAnalysis = false } = {}) {
    if (activeRuns.has(id)) return;
    const controller = new AbortController();
    activeRuns.set(id, controller);
    const signal = controller.signal;
    let p = await load(id);
    try {
      const media = await readMedia(p.mediaId);
      const sourcePath = path.join(dataDir, 'media', media.id + media.ext);

      if (!skipAnalysis || !p.analysis) {
        p.status = 'analyzing';
        p.message = 'Agent 1 is analyzing your video…';
        await save(p);
        auditLog?.record('analysis_started', {
          pipelineId: p.id,
          mediaId: media.id,
          from: p.config.from,
          to: p.config.to,
          clipLength: p.config.clipLength,
        });

        const analysis = await runAnalystAgent({
          sourcePath,
          media,
          from: p.config.from,
          to: p.config.to,
          clipLength: p.config.clipLength,
          smartSnap: p.config.smartSnap,
          remainderMode: p.config.remainderMode,
          srt: p.srt || '',
          userContext: p.config.userContext,
          geminiConfig: getGeminiConfig(),
          previewsDir,
          signal,
          fetchImpl: analystFetchImpl,
          onProgress: ({ message }) => {
            p.message = message;
          },
        });

        p.analysis = {
          provider: analysis.provider,
          videoType: analysis.videoType,
          confidence: analysis.confidence,
          language: analysis.language,
          tone: analysis.tone,
          seriesTitle: analysis.seriesTitle,
          summary: analysis.summary,
          chapters: analysis.chapters,
          warning: analysis.warning,
        };
        if (!p.labelStyle.seriesTitle) p.labelStyle.seriesTitle = analysis.seriesTitle;
        p.parts = analysis.parts.map((pt) => ({
          ...pt,
          status: 'pending',
          approved: true,
          output: null,
          publishStage: '',
          error: '',
        }));
        await save(p);
        auditLog?.record('analysis_completed', {
          pipelineId: p.id,
          provider: analysis.provider,
          videoType: analysis.videoType,
          partCount: p.parts.length,
        });
      }

      // Render all unrendered parts sequentially.
      await assertDiskSpace();
      p.status = 'rendering';
      const outDir = renderDirFor(p.id);
      await mkdir(outDir, { recursive: true });
      const activeParts = p.parts.filter((pt) => pt.status !== 'skipped');
      for (const pt of activeParts) {
        signal.throwIfAborted();
        if (pt.output?.name) continue;
        p.message = `Rendering ${pt.headerLabel} (${activeParts.indexOf(pt) + 1}/${activeParts.length})…`;
        pt.status = 'rendering';
        await save(p);
        const rendered = await renderPart({
          sourcePath,
          sourceMeta: media,
          outDir,
          part: pt,
          totalParts: p.parts.length,
          srt: p.srt || '',
          labelStyle: p.labelStyle,
          signal,
        });
        const qa = await runQualityGates({
          filePath: rendered.filePath,
          expectedDuration: rendered.duration,
          srt: rendered.subtitle ? await readFile(path.join(outDir, rendered.subtitle), 'utf8').catch(() => '') : '',
          aboveFrame: rendered.aboveFrame,
          target: 'reels',
        });
        pt.output = {
          name: rendered.name,
          subtitle: rendered.subtitle,
          duration: rendered.duration,
          width: rendered.width,
          height: rendered.height,
          sizeBytes: rendered.sizeBytes,
          aboveFrame: rendered.aboveFrame,
          reelsSpec: rendered.reelsSpec,
          qa,
        };
        pt.status = 'rendered';
        pt.error = '';
        await save(p);
        auditLog?.record('part_rendered', {
          pipelineId: p.id,
          part: pt.part,
          file: rendered.name,
          sizeBytes: rendered.sizeBytes,
          aboveFrame: rendered.aboveFrame,
          reelsOk: rendered.reelsSpec.ok,
        });
      }

      p.status = 'ready_for_review';
      p.message = `All ${activeParts.length} parts are rendered and ready for review.`;
      if (!(p.config.autoPublish && p.config.rightsConfirmed)) {
        activeRuns.delete(id);
      }
      await save(p);

      // If user explicitly armed full auto-publish with rights confirmed, continue directly to Agent 2.
      if (p.config.autoPublish && p.config.rightsConfirmed) {
        activeRuns.delete(id);
        void runPublish(id);
        return;
      }
    } catch (err) {
      p.status = signal.aborted ? 'paused' : 'failed';
      p.message = signal.aborted
        ? 'Paused. Saved progress is intact.'
        : redactSecrets(err.message, [...instagram.getSecrets(), getGeminiConfig().geminiKey]);
      await save(p);
    } finally {
      activeRuns.delete(id);
    }
  }

  async function runPublish(id) {
    if (activeRuns.has(id)) return;
    const controller = new AbortController();
    activeRuns.set(id, controller);
    const signal = controller.signal;
    const p = await load(id);
    try {
      const outDir = renderDirFor(p.id);
      const targets = p.parts.filter((pt) => pt.approved && pt.status === 'rendered' && pt.output?.name);
      if (!targets.length) {
        p.status = 'ready_for_review';
        p.message = 'No approved rendered parts to publish.';
        await save(p);
        return;
      }
      p.status = 'publishing';
      await save(p);

      const spacingMs = Math.max(0, Math.min(24 * 3600, Number(p.config.intervalMinutes || 0) * 60)) * 1000;
      for (let i = 0; i < targets.length; i++) {
        signal.throwIfAborted();
        const pt = targets[i];
        if (i > 0 && spacingMs > 0 && !p.config.dryRun) {
          p.message = `Waiting ${p.config.intervalMinutes} min before publishing ${pt.headerLabel}…`;
          await save(p);
          await sleepAbortable(spacingMs, signal);
        }
        p.message = `${p.config.dryRun ? '[Dry run] Validating' : 'Publishing'} ${pt.headerLabel} (${i + 1}/${targets.length})…`;
        pt.status = 'publishing';
        pt.error = '';
        await save(p);

        try {
          const result = await publishPipelinePart({
            pipeline: p,
            part: pt,
            filePath: path.join(outDir, pt.output.name),
            instagram,
            auditLog,
            dryRun: !!p.config.dryRun,
            shareToFeed: p.config.shareToFeed !== false,
            signal,
            publishedKeys,
            igBaseUrl,
            onUpdate: (patch) => {
              Object.assign(pt, patch);
            },
          });
          pt.status = result.dryRun ? 'dry_run_ok' : 'published';
          pt.dryRun = result.dryRun;
          pt.idempotencyKey = result.idempotencyKey;
          pt.igMediaId = result.igMediaId;
          pt.permalink = result.permalink;
          pt.publishedAt = result.publishedAt;
          pt.publishStage = 'done';
          await save(p);
        } catch (err) {
          if (signal.aborted) throw err;
          pt.status = 'failed';
          pt.error = redactSecrets(err.message, instagram.getSecrets());
          await save(p);
          if (err.fatalAuthOrQuota) {
            p.status = 'paused';
            p.message = `Paused on ${pt.headerLabel}: ${pt.error}`;
            await save(p);
            return;
          }
        }
      }

      const anyFailed = p.parts.some((pt) => pt.status === 'failed');
      p.status = anyFailed ? 'failed' : 'completed';
      p.message = anyFailed
        ? 'Completed with one or more failed parts. Check status and retry.'
        : p.config.dryRun
          ? 'Dry run passed for all approved parts. No posts were sent to Instagram.'
          : 'All approved parts published to Instagram.';
      await save(p);
    } catch (err) {
      p.status = signal.aborted ? 'paused' : 'failed';
      p.message = signal.aborted ? 'Publishing paused.' : redactSecrets(err.message, instagram.getSecrets());
      await save(p);
    } finally {
      activeRuns.delete(id);
    }
  }

  function registerRoutes(app) {
    app.get('/api/agents/pipelines', async (req, res) => {
      res.json(await list());
    });

    app.get('/api/agents/pipelines/:id', async (req, res) => {
      res.json(await load(req.params.id));
    });

    app.post('/api/agents/pipelines', async (req, res) => {
      const b = req.body || {};
      const media = await readMedia(b.mediaId);
      if (media.kind !== 'video') return res.status(400).json({ error: 'Choose a video file.' });
      if (b.autoPublish && !b.dryRun && !b.rightsConfirmed) {
        return res.status(400).json({ error: 'Confirm content ownership/rights before enabling auto-publish.' });
      }
      const clipLength = Number(b.clipLength || 120);
      if (!Number.isFinite(clipLength) || clipLength < 15 || clipLength > 900) {
        return res.status(400).json({ error: 'Clip length must be between 15 and 900 seconds.' });
      }
      const from = Number(b.from || 0);
      const to = b.to === undefined || b.to === null || b.to === '' ? media.duration : Number(b.to);
      if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to > media.duration + 0.01 || to <= from) {
        return res.status(400).json({ error: 'Choose a valid from/to timeframe inside this video.' });
      }

      const pipeline = {
        id: randomUUID(),
        mediaId: media.id,
        mediaName: media.name,
        mediaDuration: media.duration,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        status: 'analyzing',
        message: 'Queued for Agent 1 analysis…',
        srt: String(b.srt || '').slice(0, 2_000_000),
        config: {
          from,
          to: Math.min(media.duration, to),
          clipLength,
          smartSnap: b.smartSnap !== false,
          remainderMode: ['keep', 'merge_prev', 'drop'].includes(b.remainderMode) ? b.remainderMode : 'keep',
          userContext: String(b.userContext || '').slice(0, 2000),
          autoPublish: b.autoPublish === true,
          dryRun: b.dryRun !== false,
          shareToFeed: b.shareToFeed !== false,
          intervalMinutes: Math.max(0, Math.min(1440, Number(b.intervalMinutes || 0))),
          rightsConfirmed: b.rightsConfirmed === true,
        },
        labelStyle: normalizeLabelStyle(b.labelStyle),
        analysis: null,
        parts: [],
      };
      await save(pipeline);
      res.status(201).json(pipeline);
      void runAnalyzeAndRender(pipeline.id);
    });

    app.patch('/api/agents/pipelines/:id/analysis', async (req, res) => {
      const p = await load(req.params.id);
      if (activeRuns.has(p.id)) return res.status(409).json({ error: 'Pause the active run before editing.' });
      if (!p.analysis) return res.status(409).json({ error: 'Analysis not available yet.' });
      if (typeof req.body?.videoType === 'string' && VIDEO_TYPES.includes(req.body.videoType)) {
        p.analysis.videoType = req.body.videoType;
      }
      if (typeof req.body?.seriesTitle === 'string') {
        p.analysis.seriesTitle = req.body.seriesTitle.trim().slice(0, 80);
        p.labelStyle.seriesTitle = p.analysis.seriesTitle;
      }
      if (typeof req.body?.summary === 'string') p.analysis.summary = req.body.summary.trim().slice(0, 800);
      await save(p);
      res.json(p);
    });

    app.patch('/api/agents/pipelines/:id/parts/:part', async (req, res) => {
      const p = await load(req.params.id);
      if (activeRuns.has(p.id)) return res.status(409).json({ error: 'Pause the active run before editing.' });
      const partNum = Number(req.params.part);
      const pt = p.parts.find((x) => x.part === partNum);
      if (!pt) return res.status(404).json({ error: 'Part not found.' });
      if (typeof req.body?.caption === 'string') pt.caption = sanitizeCaption(req.body.caption);
      if (typeof req.body?.headerLabel === 'string' && req.body.headerLabel.trim()) {
        pt.headerLabel = req.body.headerLabel.trim().slice(0, 40).toUpperCase();
      }
      if (typeof req.body?.approved === 'boolean') pt.approved = req.body.approved;
      if (req.body?.status === 'skipped' && pt.status !== 'published') pt.status = 'skipped';
      if (req.body?.status === 'rendered' && pt.status === 'skipped' && pt.output?.name) pt.status = 'rendered';
      await save(p);
      res.json(p);
    });

    app.post('/api/agents/pipelines/:id/approve', async (req, res) => {
      const p = await load(req.params.id);
      if (activeRuns.has(p.id)) return res.status(409).json({ error: 'Pipeline is already running.' });
      const dryRun = typeof req.body?.dryRun === 'boolean' ? req.body.dryRun : p.config.dryRun;
      if (!dryRun && !req.body?.rightsConfirmed && !p.config.rightsConfirmed) {
        return res.status(400).json({ error: 'Confirm content ownership/rights before publishing to Instagram.' });
      }
      p.config.dryRun = dryRun;
      if (req.body?.rightsConfirmed === true) p.config.rightsConfirmed = true;
      if (typeof req.body?.intervalMinutes === 'number') {
        p.config.intervalMinutes = Math.max(0, Math.min(1440, req.body.intervalMinutes));
      }
      if (Array.isArray(req.body?.approvedParts)) {
        const allow = new Set(req.body.approvedParts.map(Number));
        for (const pt of p.parts) pt.approved = allow.has(pt.part);
      }
      await save(p);
      auditLog?.record('part_approved', {
        pipelineId: p.id,
        dryRun,
        approvedCount: p.parts.filter((pt) => pt.approved && pt.status === 'rendered').length,
      });
      res.status(202).json(p);
      void runPublish(p.id);
    });

    app.post('/api/agents/pipelines/:id/pause', async (req, res) => {
      const p = await load(req.params.id);
      const ctrl = activeRuns.get(p.id);
      if (ctrl) ctrl.abort();
      else if (['analyzing', 'rendering', 'publishing'].includes(p.status)) {
        p.status = 'paused';
        p.message = 'Paused.';
        await save(p);
      }
      res.json({ ok: true });
    });

    app.post('/api/agents/pipelines/:id/resume', async (req, res) => {
      const p = await load(req.params.id);
      if (activeRuns.has(p.id)) return res.status(409).json({ error: 'Pipeline is already running.' });
      const hasUnrendered = p.parts.some((pt) => pt.status !== 'skipped' && !pt.output?.name);
      if (!p.analysis || hasUnrendered) {
        res.status(202).json({ ok: true });
        void runAnalyzeAndRender(p.id, { skipAnalysis: !!p.analysis });
      } else {
        // Re-queue failed parts for retry.
        for (const pt of p.parts) {
          if (pt.status === 'failed' && pt.output?.name) pt.status = 'rendered';
        }
        await save(p);
        res.status(202).json({ ok: true });
        void runPublish(p.id);
      }
    });

    app.get('/api/agents/pipelines/:id/files/:name', async (req, res) => {
      const p = await load(req.params.id);
      const name = String(req.params.name || '');
      const valid = p.parts.some((pt) => pt.output?.name === name || pt.output?.subtitle === name);
      if (!valid) return res.status(404).end();
      const target = path.join(renderDirFor(p.id), name);
      if (req.query.preview === '1') {
        res.type(name.endsWith('.mp4') ? 'mp4' : 'text/plain').sendFile(target, { dotfiles: 'allow' });
      } else {
        res.download(target, name, { dotfiles: 'allow' });
      }
    });

    app.delete('/api/agents/pipelines/:id', async (req, res) => {
      const p = await load(req.params.id);
      if (activeRuns.has(p.id)) return res.status(409).json({ error: 'Pause the pipeline before deleting it.' });
      await rm(renderDirFor(p.id), { recursive: true, force: true });
      await rm(fileFor(p.id), { force: true });
      res.json({ ok: true });
    });

    app.get('/api/audit', async (req, res) => {
      const format = req.query.format;
      const filters = {
        limit: req.query.limit,
        event: req.query.event || undefined,
        level: req.query.level || undefined,
        pipelineId: req.query.pipelineId || undefined,
      };
      if (format === 'csv') {
        res.type('text/csv').attachment('clipper-audit-log.csv').send(await auditLog.toCsv(filters));
      } else {
        res.json(await auditLog.list(filters));
      }
    });
  }

  return { list, load, recoverOnStartup, registerRoutes, runAnalyzeAndRender, runPublish, renderDirFor };
}

function sleepAbortable(ms, signal) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new Error('Aborted'));
    };
    if (signal?.aborted) {
      clearTimeout(t);
      reject(new Error('Aborted'));
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
