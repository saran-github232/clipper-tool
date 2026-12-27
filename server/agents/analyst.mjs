import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { clipSrt, ffmpeg, parseSrt, planWindowedClips, run, sanitizeCaption } from '../media.mjs';
import { redactSecrets } from '../security/vault.mjs';

export const VIDEO_TYPES = [
  'movie',
  'podcast',
  'broadcast',
  'tutorial',
  'interview',
  'vlog',
  'sports',
  'gaming',
  'documentary',
  'event',
  'other',
];

export function extractSnapPointsFromSrt(srt = '') {
  if (!srt) return [];
  try {
    return parseSrt(srt)
      .filter((c) => /[.?!…]["')\]]?$/.test(c.text.trim()) || c.end - c.start >= 1.5)
      .map((c) => c.end);
  } catch {
    return [];
  }
}

export async function extractSampleKeyframes(sourcePath, { from, to, maxFrames = 12, outDir, signal }) {
  const span = Math.max(1, to - from);
  const count = Math.max(1, Math.min(24, maxFrames));
  const step = span / count;
  const frames = [];
  for (let i = 0; i < count; i++) {
    signal?.throwIfAborted?.();
    const t = from + Math.min(span - 0.1, i * step + step * 0.5);
    const target = path.join(outDir, `frame-${String(i + 1).padStart(3, '0')}.jpg`);
    try {
      await run(
        ffmpeg,
        [
          '-hide_banner',
          '-v',
          'error',
          '-y',
          '-ss',
          t.toFixed(2),
          '-i',
          sourcePath,
          '-frames:v',
          '1',
          '-vf',
          "scale='min(384,iw)':-2",
          '-q:v',
          '6',
          target,
        ],
        { signal },
      );
      const bytes = await readFile(target);
      frames.push({ time: Number(t.toFixed(1)), mime: 'image/jpeg', data: bytes.toString('base64') });
    } catch {
      // Skip individual unreadable frames so long videos still analyze reliably.
    }
  }
  return frames;
}

export function buildFallbackAnalysis({ media, parts, srt = '', userContext = '' }) {
  const cues = (() => {
    try { return parseSrt(srt); } catch { return []; }
  })();
  const contextLine = String(userContext || '').trim();
  const baseTitle = media.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  const seriesTitle = (contextLine ? contextLine.split(/[.!?\n]/)[0] : baseTitle).slice(0, 60) || 'Clip Series';

  return {
    provider: 'heuristic',
    videoType: 'other',
    confidence: 0.4,
    language: 'auto',
    tone: 'informative',
    seriesTitle,
    summary: contextLine || `Automated split of "${baseTitle}" into ${parts.length} ordered parts.`,
    chapters: parts.map((p) => ({ start: p.start, end: p.end, title: `Part ${p.part}` })),
    parts: parts.map((p) => {
      const partCues = cues.filter((c) => c.end > p.start && c.start < p.end);
      const excerpt = partCues.map((c) => c.text).join(' ').replace(/\s+/g, ' ').trim().slice(0, 220);
      const nextLine = p.part < parts.length ? `\n\nNext: Part ${p.part + 1} coming up.` : '\n\nFinal part of this series.';
      const captionBody = [
        `Part ${p.part}/${parts.length} — ${seriesTitle}`,
        excerpt || contextLine,
        `#Part${p.part} #Reels #Clips #VideoSeries`,
      ]
        .filter(Boolean)
        .join('\n\n');
      return {
        ...p,
        headerLabel: `PART ${p.part}`,
        hookTitle: excerpt ? excerpt.slice(0, 70) : `${seriesTitle} (Part ${p.part})`,
        caption: sanitizeCaption(captionBody + nextLine),
        hashtags: [`#Part${p.part}`, '#Reels', '#Clips', '#VideoSeries'],
        transcriptExcerpt: excerpt,
      };
    }),
  };
}

export function normalizeAnalysisPayload(raw, { parts, srt = '', userContext = '', mediaName = '' }) {
  const fallback = buildFallbackAnalysis({ media: { name: mediaName }, parts, srt, userContext });
  if (!raw || typeof raw !== 'object') return fallback;

  const videoType = VIDEO_TYPES.includes(String(raw.videoType || '').toLowerCase())
    ? String(raw.videoType).toLowerCase()
    : 'other';
  const confidence = Number.isFinite(Number(raw.confidence))
    ? Math.max(0, Math.min(1, Number(raw.confidence)))
    : 0.7;
  const seriesTitle = String(raw.seriesTitle || fallback.seriesTitle).trim().slice(0, 80) || fallback.seriesTitle;
  const summary = String(raw.summary || fallback.summary).trim().slice(0, 800);
  const language = String(raw.language || 'auto').trim().slice(0, 32);
  const tone = String(raw.tone || 'neutral').trim().slice(0, 64);

  const chapters = Array.isArray(raw.chapters)
    ? raw.chapters
        .map((c) => ({
          start: Number(c?.start),
          end: Number(c?.end),
          title: String(c?.title || '').trim().slice(0, 100),
        }))
        .filter((c) => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start && c.title)
        .slice(0, 40)
    : fallback.chapters;

  const rawParts = Array.isArray(raw.parts) ? raw.parts : [];
  const mergedParts = parts.map((p, idx) => {
    const match = rawParts.find((r) => Number(r?.part) === p.part) || rawParts[idx] || {};
    const fb = fallback.parts[idx];
    const hashtags = Array.isArray(match.hashtags)
      ? match.hashtags
          .map((h) => String(h || '').trim())
          .filter(Boolean)
          .map((h) => (h.startsWith('#') ? h : '#' + h.replace(/\s+/g, '')))
          .slice(0, 15)
      : fb.hashtags;
    const rawCaption = String(match.caption || fb.caption).trim();
    const hasPartMention = new RegExp(`part\\s*${p.part}\\b`, 'i').test(rawCaption);
    const captionWithPart = hasPartMention ? rawCaption : `Part ${p.part}/${parts.length} — ${rawCaption}`;
    return {
      ...p,
      headerLabel: `PART ${p.part}`,
      hookTitle: String(match.hookTitle || fb.hookTitle).trim().slice(0, 90),
      caption: sanitizeCaption(captionWithPart),
      hashtags,
      transcriptExcerpt: fb.transcriptExcerpt,
    };
  });

  return {
    provider: 'gemini',
    videoType,
    confidence,
    language,
    tone,
    seriesTitle,
    summary,
    chapters,
    parts: mergedParts,
  };
}

export async function runAnalystAgent({
  sourcePath,
  media,
  from = 0,
  to,
  clipLength = 120,
  smartSnap = true,
  remainderMode = 'keep',
  srt = '',
  userContext = '',
  geminiConfig = {},
  previewsDir = os.tmpdir(),
  signal,
  onProgress = () => {},
  fetchImpl = fetch,
}) {
  onProgress({ stage: 'planning', message: 'Planning clip windows…' });
  const winStart = Number(from) || 0;
  const winEnd = to === undefined || to === null || to === '' ? media.duration : Number(to);
  const snapPoints = smartSnap ? extractSnapPointsFromSrt(srt) : [];
  const parts = planWindowedClips(media.duration, {
    from: winStart,
    to: winEnd,
    clipLength,
    snapPoints,
    snapTolerance: 5,
    remainderMode,
  });

  const apiKey = String(geminiConfig.geminiKey || '').trim();
  const model = String(geminiConfig.geminiModel || 'gemini-2.5-flash').trim();
  if (!apiKey) {
    onProgress({ stage: 'fallback', message: 'No Gemini API key configured — using local heuristic analysis.' });
    return buildFallbackAnalysis({ media, parts, srt, userContext });
  }

  let frameDir;
  try {
    onProgress({ stage: 'keyframes', message: 'Sampling visual keyframes from the full timeframe…' });
    frameDir = await mkdtemp(path.join(previewsDir, 'clipper-analyst-'));
    const frames = await extractSampleKeyframes(sourcePath, {
      from: winStart,
      to: Math.min(media.duration, winEnd),
      maxFrames: Math.min(12, Math.max(4, parts.length)),
      outDir: frameDir,
      signal,
    });

    onProgress({ stage: 'analyzing', message: `Analyzing video type and ${parts.length} parts with Gemini…` });
    const cues = (() => {
      try { return parseSrt(srt); } catch { return []; }
    })();

    const partSummaries = parts.map((p) => ({
      part: p.part,
      start: p.start,
      end: p.end,
      duration: p.duration,
      transcript: clipSrt(cues, p.start, p.duration)
        .replace(/^\d+\n\d{2}:\d{2}:\d{2},\d{3} --> \d{2}:\d{2}:\d{2},\d{3}\n/gm, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 600),
    }));

    const prompt = [
      'You are Agent 1 (Video Analyst & Series Planner) for Clipper Studio.',
      'Analyze the provided keyframes, metadata, user context, and per-part transcript excerpts.',
      'Never invent quotes or facts not supported by the transcript, keyframes, or user context.',
      `Allowed videoType values: ${VIDEO_TYPES.join(', ')}.`,
      `File name: ${media.name}`,
      `Source duration: ${media.duration.toFixed(1)}s, selected window: ${winStart.toFixed(1)}s to ${Math.min(media.duration, winEnd).toFixed(1)}s.`,
      `User context: ${String(userContext || 'None provided').slice(0, 1200)}`,
      `Planned parts (${parts.length}): ${JSON.stringify(partSummaries).slice(0, 28000)}`,
      'Return JSON matching the schema with a concise seriesTitle, accurate videoType, summary, chapters, and one entry per part with an engaging Instagram caption grounded in what is actually spoken in that part (mention "Part N" and encourage viewers to watch the next part when not final) plus up to 10 relevant hashtags.',
    ].join('\n');

    const contentParts = [{ text: prompt }];
    for (const f of frames) {
      contentParts.push({ inline_data: { mime_type: f.mime, data: f.data } });
    }

    const response = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120000)]) : AbortSignal.timeout(120000),
        headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: contentParts }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
            responseSchema: {
              type: 'OBJECT',
              properties: {
                videoType: { type: 'STRING' },
                confidence: { type: 'NUMBER' },
                language: { type: 'STRING' },
                tone: { type: 'STRING' },
                seriesTitle: { type: 'STRING' },
                summary: { type: 'STRING' },
                chapters: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      start: { type: 'NUMBER' },
                      end: { type: 'NUMBER' },
                      title: { type: 'STRING' },
                    },
                    required: ['start', 'end', 'title'],
                  },
                },
                parts: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      part: { type: 'NUMBER' },
                      hookTitle: { type: 'STRING' },
                      caption: { type: 'STRING' },
                      hashtags: { type: 'ARRAY', items: { type: 'STRING' } },
                    },
                    required: ['part', 'hookTitle', 'caption', 'hashtags'],
                  },
                },
              },
              required: ['videoType', 'confidence', 'seriesTitle', 'summary', 'parts'],
            },
          },
        }),
      },
    );

    if (!response.ok) {
      throw new Error(`Gemini analysis failed (${response.status}). Check your key, model access, and quota.`);
    }
    const result = await response.json();
    const jsonText = result.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    const parsed = JSON.parse(jsonText);
    return normalizeAnalysisPayload(parsed, { parts, srt, userContext, mediaName: media.name });
  } catch (err) {
    if (signal?.aborted) throw err;
    const safeMsg = redactSecrets(err.message, [apiKey]);
    onProgress({ stage: 'fallback', message: `Gemini unavailable (${safeMsg}); using local heuristic plan.` });
    const fb = buildFallbackAnalysis({ media, parts, srt, userContext });
    fb.warning = safeMsg;
    return fb;
  } finally {
    if (frameDir) await rm(frameDir, { recursive: true, force: true }).catch(() => {});
  }
}
