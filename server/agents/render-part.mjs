import { existsSync } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { FRAME_PRESETS } from '../../shared/frame-presets.mjs';
import { clipSrt, ffmpeg, parseSrt, probe, run, validateReelsSpec } from '../media.mjs';

const FONT_CANDIDATES = process.platform === 'win32'
  ? [
      'C:\\Windows\\Fonts\\segoeuib.ttf',
      'C:\\Windows\\Fonts\\arialbd.ttf',
      'C:\\Windows\\Fonts\\calibrib.ttf',
    ]
  : process.platform === 'darwin'
    ? ['/System/Library/Fonts/Helvetica.ttc', '/Library/Fonts/Arial Bold.ttf']
    : ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'];

export function resolveFontPath() {
  return FONT_CANDIDATES.find((p) => existsSync(p)) || '';
}

function escapeFilterPath(filePath) {
  return filePath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

function normalizeHexColor(value, fallback) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim() : fallback;
}

export function normalizeLabelStyle(input = {}) {
  return {
    frameId: FRAME_PRESETS.some((p) => p.id === input.frameId) ? input.frameId : '9:16',
    fit: input.fit === 'cover' ? 'cover' : 'contain',
    backdrop: ['black', 'blur'].includes(input.backdrop) ? input.backdrop : 'black',
    showSeriesTitle: input.showSeriesTitle !== false,
    seriesTitle: String(input.seriesTitle || '').trim().slice(0, 80),
    showNextTeaser: input.showNextTeaser !== false,
    burnCaptions: input.burnCaptions !== false,
    normalizeAudio: input.normalizeAudio !== false,
    badgeTextColor: normalizeHexColor(input.badgeTextColor, '#ffffff'),
    badgeBgColor: normalizeHexColor(input.badgeBgColor, '#111827'),
  };
}

export function computeHeaderLayout({ srcWidth, srcHeight, outWidth, outHeight, fit }) {
  if (fit === 'cover' || !srcWidth || !srcHeight) {
    return {
      videoTop: 0,
      videoBottom: outHeight,
      labelY: Math.round(outHeight * 0.095),
      titleY: Math.round(outHeight * 0.145),
      footerY: Math.round(outHeight * 0.84),
      aboveFrame: false,
    };
  }
  const scale = Math.min(outWidth / srcWidth, outHeight / srcHeight);
  const drawH = Math.round(srcHeight * scale);
  const videoTop = Math.floor((outHeight - drawH) / 2);
  const videoBottom = videoTop + drawH;
  const aboveSpace = videoTop;
  const hasRoomAbove = aboveSpace >= Math.round(outHeight * 0.14);
  return {
    videoTop,
    videoBottom,
    labelY: hasRoomAbove
      ? Math.max(Math.round(outHeight * 0.09), videoTop - Math.round(Math.min(aboveSpace * 0.34, outHeight * 0.11)))
      : Math.round(outHeight * 0.09),
    titleY: hasRoomAbove
      ? Math.max(Math.round(outHeight * 0.14), videoTop - Math.round(Math.min(aboveSpace * 0.16, outHeight * 0.05)))
      : Math.round(outHeight * 0.145),
    footerY: videoBottom < outHeight - Math.round(outHeight * 0.12)
      ? Math.min(Math.round(outHeight * 0.84), videoBottom + Math.round(outHeight * 0.06))
      : Math.round(outHeight * 0.84),
    aboveFrame: hasRoomAbove,
  };
}

export async function renderPart({
  sourcePath,
  sourceMeta,
  outDir,
  part,
  totalParts,
  srt = '',
  labelStyle = {},
  signal,
}) {
  if (!sourceMeta?.width || !sourceMeta?.height) throw new Error('Source video has no readable dimensions.');
  if (['smpte2084', 'arib-std-b67'].includes(sourceMeta.colorTransfer)) {
    throw new Error('HDR source detected. SDR Reels encoding does not support HDR transfer curves safely.');
  }

  const style = normalizeLabelStyle(labelStyle);
  const preset = FRAME_PRESETS.find((p) => p.id === style.frameId) || FRAME_PRESETS.find((p) => p.id === '9:16');
  const outW = preset.width;
  const outH = preset.height;
  const font = resolveFontPath();
  const fontArg = font ? `fontfile='${escapeFilterPath(font)}':` : '';
  const layout = computeHeaderLayout({
    srcWidth: sourceMeta.width,
    srcHeight: sourceMeta.height,
    outWidth: outW,
    outHeight: outH,
    fit: style.fit,
  });

  await mkdir(outDir, { recursive: true });
  const baseName = `Part-${String(part.part).padStart(4, '0')}`;
  const partialPath = path.join(outDir, `${baseName}.partial.mp4`);
  const finalPath = path.join(outDir, `${baseName}.mp4`);
  const srtPath = path.join(outDir, `${baseName}.srt`);
  const tempFiles = [];

  try {
    const labelTextFile = path.join(outDir, `${baseName}.label.txt`);
    const labelText = String(part.headerLabel || `PART ${part.part}`).toUpperCase().slice(0, 40);
    await writeFile(labelTextFile, labelText, 'utf8');
    tempFiles.push(labelTextFile);

    let titleTextFile = '';
    if (style.showSeriesTitle && style.seriesTitle) {
      titleTextFile = path.join(outDir, `${baseName}.title.txt`);
      await writeFile(titleTextFile, style.seriesTitle, 'utf8');
      tempFiles.push(titleTextFile);
    }

    let footerTextFile = '';
    if (style.showNextTeaser && totalParts > 1) {
      footerTextFile = path.join(outDir, `${baseName}.footer.txt`);
      const footer = part.part < totalParts ? `Next: Part ${part.part + 1}` : 'Final Part';
      await writeFile(footerTextFile, footer, 'utf8');
      tempFiles.push(footerTextFile);
    }

    let partSrtContent = '';
    let burnSrtFile = '';
    if (srt) {
      const cues = parseSrt(srt);
      partSrtContent = clipSrt(cues, part.start, part.duration);
      if (partSrtContent && style.burnCaptions) {
        burnSrtFile = path.join(outDir, `${baseName}.burn.srt`);
        await writeFile(burnSrtFile, partSrtContent, 'utf8');
        tempFiles.push(burnSrtFile);
      }
    }

    const filterParts = [];
    if (style.fit === 'cover') {
      filterParts.push(`[0:v]scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH},setsar=1[base]`);
    } else if (style.backdrop === 'blur') {
      filterParts.push(
        `[0:v]split=2[bgsrc][fgsrc]`,
        `[bgsrc]scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH},boxblur=20:5,eq=brightness=-0.22:saturation=0.85,setsar=1[bg]`,
        `[fgsrc]scale=${outW}:${outH}:force_original_aspect_ratio=decrease,setsar=1[fg]`,
        `[bg][fg]overlay=(W-w)/2:(H-h)/2[base]`,
      );
    } else {
      filterParts.push(`[0:v]scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[base]`);
    }

    const overlays = [];
    const labelSize = Math.max(28, Math.round(outH * 0.036));
    const badgeHex = '0x' + style.badgeBgColor.slice(1);
    const textHex = '0x' + style.badgeTextColor.slice(1);
    overlays.push(
      `drawtext=${fontArg}textfile='${escapeFilterPath(path.basename(labelTextFile))}':reload=0:fontsize=${labelSize}:fontcolor=${textHex}:box=1:boxcolor=${badgeHex}@0.88:boxborderw=${Math.round(labelSize * 0.38)}:x=(w-text_w)/2:y=${layout.labelY}-text_h/2`,
    );

    if (titleTextFile) {
      const titleSize = Math.max(18, Math.round(outH * 0.02));
      overlays.push(
        `drawtext=${fontArg}textfile='${escapeFilterPath(path.basename(titleTextFile))}':reload=0:fontsize=${titleSize}:fontcolor=white@0.92:box=1:boxcolor=black@0.55:boxborderw=${Math.round(titleSize * 0.35)}:x=(w-text_w)/2:y=${layout.titleY}-text_h/2`,
      );
    }

    if (footerTextFile) {
      const footerSize = Math.max(18, Math.round(outH * 0.02));
      overlays.push(
        `drawtext=${fontArg}textfile='${escapeFilterPath(path.basename(footerTextFile))}':reload=0:fontsize=${footerSize}:fontcolor=white@0.88:box=1:boxcolor=black@0.55:boxborderw=${Math.round(footerSize * 0.32)}:x=(w-text_w)/2:y=${layout.footerY}-text_h/2`,
      );
    }

    if (burnSrtFile) {
      const marginV = Math.max(36, Math.round(outH * 0.14));
      overlays.push(
        `subtitles='${escapeFilterPath(path.basename(burnSrtFile))}':force_style='FontName=Arial,FontSize=18,Alignment=2,MarginV=${marginV},Outline=2,Shadow=1'`,
      );
    }

    filterParts.push(`[base]${overlays.join(',')}[vout]`);

    const fps = sourceMeta.fps && sourceMeta.fps >= 23 && sourceMeta.fps <= 60 ? Math.round(sourceMeta.fps) : 30;
    const gop = Math.max(24, fps * 2);

    const args = [
      '-hide_banner',
      '-v',
      'error',
      '-y',
      '-ss',
      String(part.start),
      '-i',
      sourcePath,
      '-t',
      String(part.duration),
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      '[vout]',
    ];

    if (sourceMeta.hasAudio) {
      args.push('-map', '0:a:0?');
      if (style.normalizeAudio) args.push('-af', 'loudnorm=I=-14:TP=-1.5:LRA=11');
      args.push('-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2');
    }

    args.push(
      '-c:v',
      'libx264',
      '-profile:v',
      'high',
      '-level:v',
      '4.1',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-maxrate',
      '12M',
      '-bufsize',
      '24M',
      '-g',
      String(gop),
      '-keyint_min',
      String(gop),
      '-sc_threshold',
      '0',
      '-r',
      String(fps),
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      path.basename(partialPath),
    );

    await run(ffmpeg, args, { cwd: outDir, signal });
    await rename(partialPath, finalPath);
    if (partSrtContent) await writeFile(srtPath, partSrtContent, 'utf8');

    const meta = await probe(finalPath);
    const info = await stat(finalPath);
    const specCheck = validateReelsSpec(meta, info.size);
    return {
      name: path.basename(finalPath),
      filePath: finalPath,
      subtitle: partSrtContent ? path.basename(srtPath) : undefined,
      duration: meta.duration,
      width: meta.width,
      height: meta.height,
      sizeBytes: info.size,
      aboveFrame: layout.aboveFrame,
      reelsSpec: specCheck,
    };
  } finally {
    await rm(partialPath, { force: true }).catch(() => {});
    for (const tf of tempFiles) {
      await rm(tf, { force: true }).catch(() => {});
    }
  }
}
