import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { FRAME_PRESETS } from '../../shared/frame-presets.mjs';
import { MOTION_TEMPLATES } from '../../shared/motion-templates/templates.mjs';
import { saveJson } from '../atomic-save.mjs';
import { ffmpeg, probe, run, stamp } from '../media.mjs';
import { imageToVideoClip } from '../render/compositor.mjs';
import { renderMotionClip } from '../render/motion-capture.mjs';
import { redactSecrets } from '../security/vault.mjs';
import { runQualityGates } from './qa-gates.mjs';

const UUID_RE = /^[a-f0-9-]{36}$/;

export function splitScriptLocally(scriptText, { templateId = 'editorial-vox', defaultDuration = 5 } = {}) {
  const raw = String(scriptText || '').trim();
  if (!raw) throw new Error('Enter a script or topic prompt first.');
  const sentences = raw
    .replace(/\r\n/g, '\n')
    .split(/(?<=[.!?])\s+|\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks = [];
  for (const s of sentences) {
    if (s.length <= 220) chunks.push(s);
    else {
      const words = s.split(/\s+/);
      for (let i = 0; i < words.length; i += 24) chunks.push(words.slice(i, i + 24).join(' '));
    }
  }
  const motions = ['zoom-in', 'pan-right', 'zoom-out', 'pan-left'];
  return chunks.slice(0, 24).map((line, i) => ({
    id: randomUUID(),
    order: i + 1,
    title: i === 0 ? 'Opening Hook' : i === chunks.length - 1 ? 'Closing' : `Scene ${i + 1}`,
    narration: line,
    visualPrompt: `${line.slice(0, 140)} — cinematic editorial lighting, clean composition`,
    duration: Math.max(3, Math.min(12, Math.round(line.split(/\s+/).length / 2.6) || defaultDuration)),
    cameraMotion: motions[i % motions.length],
    templateId,
    assetType: 'pending',
    imageFile: '',
    videoFile: '',
    status: 'pending',
    error: '',
  }));
}

export function createScriptToVideoService({
  dataDir,
  previewsDir,
  getGeminiConfig = () => ({}),
  auditLog,
  fetchImpl = fetch,
}) {
  const projectsDir = path.join(dataDir, 'script-projects');
  const active = new Map();

  const fileFor = (id) => {
    if (!UUID_RE.test(id || '')) throw Object.assign(new Error('Invalid project ID.'), { status: 400 });
    return path.join(projectsDir, `${id}.json`);
  };
  const workDirFor = (id) => path.join(previewsDir, 'script-to-video', id);

  async function save(p) {
    await mkdir(projectsDir, { recursive: true });
    p.updatedAt = Date.now();
    await saveJson(fileFor(p.id), p);
    return p;
  }

  async function load(id) {
    try {
      return JSON.parse(await readFile(fileFor(id), 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') throw Object.assign(new Error('Script project not found.'), { status: 404 });
      throw e;
    }
  }

  async function list() {
    await mkdir(projectsDir, { recursive: true });
    const names = (await readdir(projectsDir)).filter((n) => n.endsWith('.json'));
    const items = await Promise.all(names.map((n) => load(n.slice(0, -5)).catch(() => null)));
    return items.filter(Boolean).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async function planScenesWithGemini(script, { title, templateId, styleLock }) {
    const cfg = getGeminiConfig();
    if (!cfg.geminiKey) {
      return { provider: 'local-heuristic', scenes: splitScriptLocally(script, { templateId }) };
    }
    try {
      const prompt = [
        'You are the Script-to-Video Producer Agent (modeled on OpenMontage & Vox Explainer).',
        'Break the following script into 3 to 16 tight visual scenes (each 3-10 seconds).',
        `Project title: ${title || 'Untitled'}. Style lock: ${styleLock || 'Clean cinematic editorial'}.`,
        `Script:\n${String(script).slice(0, 12000)}`,
        'Return JSON array of objects with fields: title (short), narration (verbatim/refined voiceover line), visualPrompt (rich image/video description), duration (number 3-10), cameraMotion (one of: zoom-in, zoom-out, pan-left, pan-right).',
      ].join('\n\n');
      const res = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.geminiModel || 'gemini-2.5-flash')}:generateContent`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(90000),
          headers: { 'x-goog-api-key': cfg.geminiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.3,
              responseSchema: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    title: { type: 'STRING' },
                    narration: { type: 'STRING' },
                    visualPrompt: { type: 'STRING' },
                    duration: { type: 'NUMBER' },
                    cameraMotion: { type: 'STRING' },
                  },
                  required: ['title', 'narration', 'visualPrompt', 'duration'],
                },
              },
            },
          }),
        },
      );
      if (!res.ok) throw new Error(`Gemini storyboard failed (${res.status}).`);
      const json = await res.json();
      const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '[]';
      const arr = JSON.parse(text);
      if (!Array.isArray(arr) || !arr.length) throw new Error('Empty storyboard.');
      return {
        provider: 'gemini',
        scenes: arr.slice(0, 24).map((s, i) => ({
          id: randomUUID(),
          order: i + 1,
          title: String(s.title || `Scene ${i + 1}`).slice(0, 60),
          narration: String(s.narration || '').slice(0, 500),
          visualPrompt: String(s.visualPrompt || s.narration || '').slice(0, 600),
          duration: Math.max(3, Math.min(12, Number(s.duration) || 5)),
          cameraMotion: ['zoom-in', 'zoom-out', 'pan-left', 'pan-right'].includes(s.cameraMotion) ? s.cameraMotion : 'zoom-in',
          templateId,
          assetType: 'pending',
          imageFile: '',
          videoFile: '',
          status: 'pending',
          error: '',
        })),
      };
    } catch (e) {
      return {
        provider: 'local-heuristic',
        warning: redactSecrets(e.message, [cfg.geminiKey]),
        scenes: splitScriptLocally(script, { templateId }),
      };
    }
  }

  async function tryGenerateGeminiImage(prompt, outPath, aspectLabel) {
    const cfg = getGeminiConfig();
    if (!cfg.geminiKey) return false;
    const imageModel = process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image';
    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(imageModel)}:generateContent`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(90000),
        headers: { 'x-goog-api-key': cfg.geminiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${prompt}\nAspect ratio: ${aspectLabel}. No text overlays or watermarks.` }] }],
          generationConfig: { responseModalities: ['IMAGE'] },
        }),
      },
    );
    if (!res.ok) return false;
    const json = await res.json();
    const parts = json.candidates?.[0]?.content?.parts || [];
    const imgPart = parts.find((p) => p.inlineData?.data && /^image\//.test(p.inlineData.mimeType || ''));
    if (!imgPart) return false;
    await writeFile(outPath, Buffer.from(imgPart.inlineData.data, 'base64'));
    return true;
  }

  async function generateSceneAssets(p, scene, { forceMotion = false } = {}) {
    const workDir = workDirFor(p.id);
    await mkdir(workDir, { recursive: true });
    const preset = FRAME_PRESETS.find((f) => f.id === p.frameId) || FRAME_PRESETS.find((f) => f.id === '9:16');
    const outW = preset.width;
    const outH = preset.height;
    const imageFile = `${scene.id}.png`;
    const videoFile = `${scene.id}.mp4`;
    const imagePath = path.join(workDir, imageFile);
    const videoPath = path.join(workDir, videoFile);

    scene.status = 'generating';
    scene.error = '';
    await save(p);

    try {
      const fullPrompt = `${p.styleLock ? p.styleLock + '. ' : ''}${scene.visualPrompt}`;
      let generatedImage = false;
      if (!forceMotion && p.useAiImages) {
        generatedImage = await tryGenerateGeminiImage(fullPrompt, imagePath, p.frameId).catch(() => false);
      }

      if (generatedImage) {
        await imageToVideoClip({
          imagePath,
          outPath: videoPath,
          width: outW,
          height: outH,
          duration: scene.duration,
          fps: 24,
          motion: scene.cameraMotion,
        });
        scene.assetType = 'gemini-image';
        scene.imageFile = imageFile;
        scene.videoFile = videoFile;
      } else {
        // Guaranteed local procedural motion-graphic fallback (HyperFrames / GSAP / Vox / art grammar).
        await renderMotionClip({
          outPath: videoPath,
          templateId: scene.templateId || p.templateId,
          width: outW,
          height: outH,
          fps: 24,
          duration: scene.duration,
          title: `SCENE ${scene.order}`,
          subtitle: scene.title,
          body: scene.narration.slice(0, 180),
          footer: p.title,
          progressRatio: scene.order / Math.max(1, p.scenes.length),
          workDir,
        });
        scene.assetType = 'motion-template';
        scene.imageFile = '';
        scene.videoFile = videoFile;
      }
      scene.status = 'ready';
      await save(p);
      return scene;
    } catch (e) {
      scene.status = 'failed';
      scene.error = redactSecrets(e.message, [getGeminiConfig().geminiKey]);
      await save(p);
      throw e;
    }
  }

  async function assembleProject(id) {
    if (active.has(id)) return;
    active.set(id, true);
    const p = await load(id);
    try {
      p.status = 'generating';
      p.message = 'Generating scene visuals…';
      await save(p);

      for (const scene of p.scenes) {
        if (!scene.videoFile || scene.status !== 'ready') {
          p.message = `Generating Scene ${scene.order}/${p.scenes.length}: ${scene.title}…`;
          await save(p);
          await generateSceneAssets(p, scene);
        }
      }

      p.status = 'assembling';
      p.message = 'Assembling final video & captions…';
      await save(p);

      const workDir = workDirFor(p.id);
      const inputs = [];
      const filters = [];
      const preset = FRAME_PRESETS.find((f) => f.id === p.frameId) || FRAME_PRESETS.find((f) => f.id === '9:16');
      p.scenes.forEach((s, i) => {
        inputs.push('-i', path.join(workDir, s.videoFile));
        filters.push(`[${i}:v]scale=${preset.width}:${preset.height},setsar=1,setpts=PTS-STARTPTS[v${i}]`);
      });
      filters.push(`${p.scenes.map((_, i) => `[v${i}]`).join('')}concat=n=${p.scenes.length}:v=1:a=0[vout]`);

      const finalName = 'Final.mp4';
      const finalPath = path.join(workDir, finalName);
      // Include a silent stereo bed so players & Reels specs always see clean AAC audio.
      const totalDur = p.scenes.reduce((sum, s) => sum + Number(s.duration || 5), 0);
      await run(
        ffmpeg,
        [
          '-hide_banner', '-v', 'error', '-y',
          ...inputs,
          '-f', 'lavfi', '-t', String(totalDur), '-i', 'anullsrc=r=48000:cl=stereo',
          '-filter_complex', filters.join(';'),
          '-map', '[vout]',
          '-map', `${p.scenes.length}:a`,
          '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
          '-preset', 'veryfast', '-crf', '20',
          '-c:a', 'aac', '-b:a', '128k', '-ar', '48000',
          '-movflags', '+faststart',
          finalName,
        ],
        { cwd: workDir },
      );

      // Generate synchronized SRT from scene narrations
      let cursor = 0;
      const srtText = p.scenes
        .map((s, i) => {
          const start = cursor;
          const end = cursor + Number(s.duration || 5);
          cursor = end;
          return `${i + 1}\n${stamp(start)} --> ${stamp(end)}\n${s.narration}\n`;
        })
        .join('\n');
      await writeFile(path.join(workDir, 'Final.srt'), srtText, 'utf8');

      const qa = await runQualityGates({
        filePath: finalPath,
        expectedDuration: totalDur,
        srt: srtText,
        aboveFrame: true,
        target: 'general',
      });
      const meta = await probe(finalPath);
      p.output = { name: finalName, subtitle: 'Final.srt', duration: meta.duration, width: meta.width, height: meta.height, qa };
      p.status = 'completed';
      p.message = `Assembled ${p.scenes.length} scenes (${meta.duration.toFixed(1)}s) · QA ${qa.score}`;
      await save(p);
      auditLog?.record('script_video_assembled', { projectId: p.id, scenes: p.scenes.length, qa: qa.score });
    } catch (e) {
      p.status = 'failed';
      p.message = redactSecrets(e.message, [getGeminiConfig().geminiKey]);
      await save(p);
    } finally {
      active.delete(id);
    }
  }

  function registerRoutes(app) {
    app.get('/api/motion-templates', (req, res) => res.json(MOTION_TEMPLATES));

    app.get('/api/script-to-video/projects', async (req, res) => res.json(await list()));
    app.get('/api/script-to-video/projects/:id', async (req, res) => res.json(await load(req.params.id)));

    app.post('/api/script-to-video/projects', async (req, res) => {
      const b = req.body || {};
      const title = String(b.title || 'Untitled Story').trim().slice(0, 120);
      const script = String(b.script || '').trim();
      if (!script) return res.status(400).json({ error: 'Enter a script or topic prompt.' });
      const frameId = FRAME_PRESETS.some((f) => f.id === b.frameId) ? b.frameId : '9:16';
      const templateId = MOTION_TEMPLATES.some((t) => t.id === b.templateId) ? b.templateId : 'editorial-vox';
      const styleLock = String(b.styleLock || 'Clean cinematic editorial style').trim().slice(0, 240);

      const planned = await planScenesWithGemini(script, { title, templateId, styleLock });
      const project = {
        id: randomUUID(),
        title,
        script: script.slice(0, 20000),
        frameId,
        templateId,
        styleLock,
        useAiImages: b.useAiImages !== false,
        useAiVideo: b.useAiVideo === true,
        provider: planned.provider,
        warning: planned.warning || '',
        status: 'draft',
        message: `${planned.scenes.length} scenes planned via ${planned.provider}.`,
        scenes: planned.scenes,
        output: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await save(project);
      auditLog?.record('script_video_created', { projectId: project.id, provider: planned.provider, scenes: planned.scenes.length });
      res.status(201).json(project);
    });

    app.patch('/api/script-to-video/projects/:id/scenes/:sceneId', async (req, res) => {
      const p = await load(req.params.id);
      const s = p.scenes.find((x) => x.id === req.params.sceneId);
      if (!s) return res.status(404).json({ error: 'Scene not found.' });
      if (typeof req.body?.title === 'string') s.title = req.body.title.trim().slice(0, 80);
      if (typeof req.body?.narration === 'string') s.narration = req.body.narration.trim().slice(0, 500);
      if (typeof req.body?.visualPrompt === 'string') s.visualPrompt = req.body.visualPrompt.trim().slice(0, 600);
      if (Number.isFinite(Number(req.body?.duration))) s.duration = Math.max(3, Math.min(12, Number(req.body.duration)));
      if (['zoom-in', 'zoom-out', 'pan-left', 'pan-right'].includes(req.body?.cameraMotion)) s.cameraMotion = req.body.cameraMotion;
      if (MOTION_TEMPLATES.some((t) => t.id === req.body?.templateId)) s.templateId = req.body.templateId;
      s.status = 'pending';
      await save(p);
      res.json(p);
    });

    app.post('/api/script-to-video/projects/:id/scenes/:sceneId/generate', async (req, res) => {
      const p = await load(req.params.id);
      const s = p.scenes.find((x) => x.id === req.params.sceneId);
      if (!s) return res.status(404).json({ error: 'Scene not found.' });
      await generateSceneAssets(p, s, { forceMotion: req.body?.forceMotion === true });
      res.json(p);
    });

    app.post('/api/script-to-video/projects/:id/render', async (req, res) => {
      const p = await load(req.params.id);
      if (active.has(p.id)) return res.status(409).json({ error: 'Already assembling this project.' });
      res.status(202).json({ ok: true });
      void assembleProject(p.id);
    });

    app.get('/api/script-to-video/projects/:id/files/:name', async (req, res) => {
      const p = await load(req.params.id);
      const name = path.basename(String(req.params.name || ''));
      const allowed = name === 'Final.mp4' || name === 'Final.srt' || p.scenes.some((s) => s.videoFile === name || s.imageFile === name);
      if (!allowed) return res.status(404).end();
      const target = path.join(workDirFor(p.id), name);
      if (req.query.preview === '1') {
        res.type(name.endsWith('.mp4') ? 'mp4' : name.endsWith('.png') ? 'png' : 'text/plain').sendFile(target, { dotfiles: 'allow' });
      } else {
        res.download(target, name, { dotfiles: 'allow' });
      }
    });

    app.delete('/api/script-to-video/projects/:id', async (req, res) => {
      if (active.has(req.params.id)) return res.status(409).json({ error: 'Wait for rendering to finish.' });
      await rm(workDirFor(req.params.id), { recursive: true, force: true });
      await rm(fileFor(req.params.id), { force: true });
      res.json({ ok: true });
    });
  }

  return { registerRoutes, load, list, assembleProject };
}
