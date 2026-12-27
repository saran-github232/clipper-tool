import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildMotionSceneHtml } from '../../shared/motion-templates/templates.mjs';
import { ffmpeg, run } from '../media.mjs';

/**
 * Deterministic HTML/CSS/JS -> MP4 frame capture via Playwright Chromium/Edge.
 * Falls back cleanly to FFmpeg color/drawtext card when Playwright isn't available.
 */
export async function renderMotionClip({
  outPath,
  templateId = 'minimal-part-header',
  width = 1080,
  height = 1920,
  fps = 24,
  duration = 4,
  title = '',
  subtitle = '',
  body = '',
  footer = '',
  progressRatio = 0.25,
  transparent = false,
  signal,
  workDir,
}) {
  const frameDir = path.join(workDir || path.dirname(outPath), `motion-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  await mkdir(frameDir, { recursive: true });
  const htmlPath = path.join(frameDir, 'scene.html');
  const html = buildMotionSceneHtml({
    templateId,
    width,
    height,
    title,
    subtitle,
    body,
    footer,
    duration,
    transparent,
    progressRatio,
  });
  await writeFile(htmlPath, html, 'utf8');

  let browser;
  try {
    const pw = await import('playwright');
    browser = await pw.chromium.launch({ channel: 'msedge', headless: true }).catch(() => pw.chromium.launch({ headless: true }));
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.goto(`file://${htmlPath.replace(/\\/g, '/')}`, { waitUntil: 'load' });
    const totalFrames = Math.max(1, Math.round(duration * fps));
    for (let i = 0; i < totalFrames; i++) {
      signal?.throwIfAborted?.();
      const t = i / fps;
      await page.evaluate((sec) => window.__clipperSeek?.(sec), t);
      await page.screenshot({
        path: path.join(frameDir, `f-${String(i).padStart(5, '0')}.png`),
        omitBackground: transparent,
      });
    }
    await browser.close();
    browser = null;

    await run(
      ffmpeg,
      [
        '-hide_banner',
        '-v',
        'error',
        '-y',
        '-framerate',
        String(fps),
        '-i',
        path.join(frameDir, 'f-%05d.png'),
        '-c:v',
        transparent ? 'libvpx-vp9' : 'libx264',
        '-pix_fmt',
        transparent ? 'yuva420p' : 'yuv420p',
        ...(transparent ? ['-auto-alt-ref', '0'] : ['-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart']),
        outPath,
      ],
      { signal },
    );
    return { ok: true, engine: 'hyperframes-playwright', outPath, frames: totalFrames };
  } catch (err) {
    if (browser) await browser.close().catch(() => {});
    if (signal?.aborted) throw err;
    // Fallback solid matte video when headless browser isn't installed.
    await run(
      ffmpeg,
      [
        '-hide_banner',
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        `color=c=0x0b0f14:s=${width}x${height}:d=${duration}:r=${fps}`,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'veryfast',
        '-crf',
        '21',
        '-movflags',
        '+faststart',
        outPath,
      ],
      { signal },
    );
    return { ok: true, engine: 'ffmpeg-fallback', outPath, warning: err.message };
  } finally {
    await rm(frameDir, { recursive: true, force: true }).catch(() => {});
  }
}
