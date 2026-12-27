import path from 'node:path';
import { ffmpeg, probe, run } from '../media.mjs';

/**
 * Composites an optional alpha overlay video (e.g., animated PART N / kinetic captions)
 * and optional ducked music bed onto a base clip.
 */
export async function compositeClip({
  basePath,
  overlayPath,
  musicPath,
  outPath,
  width,
  height,
  overlayStart = 0,
  overlayEnd,
  musicVolume = 0.16,
  normalizeAudio = true,
  signal,
}) {
  const baseMeta = await probe(basePath);
  const w = width || baseMeta.width || 1080;
  const h = height || baseMeta.height || 1920;
  const end = Number.isFinite(overlayEnd) ? overlayEnd : baseMeta.duration;

  const args = ['-hide_banner', '-v', 'error', '-y', '-i', basePath];
  const filters = [`[0:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[v0]`];
  let vOut = 'v0';
  let idx = 1;

  if (overlayPath) {
    args.push('-i', overlayPath);
    filters.push(`[${idx}:v]scale=${w}:${h}[ov${idx}]`);
    filters.push(`[${vOut}][ov${idx}]overlay=0:0:enable='between(t,${overlayStart},${end})'[v${idx}]`);
    vOut = `v${idx}`;
    idx += 1;
  }

  let audioMap = null;
  if (musicPath && baseMeta.hasAudio) {
    args.push('-stream_loop', '-1', '-i', musicPath);
    const vol = Math.max(0.02, Math.min(1, Number(musicVolume) || 0.16));
    filters.push(
      `[0:a]aformat=sample_rates=48000:channel_layouts=stereo[voice]`,
      `[${idx}:a]atrim=duration=${baseMeta.duration},volume=${vol},aformat=sample_rates=48000:channel_layouts=stereo[bgm]`,
      `[voice][bgm]amix=inputs=2:duration=first:dropout_transition=2${normalizeAudio ? ',loudnorm=I=-14:TP=-1.5:LRA=11' : ''}[aout]`,
    );
    audioMap = '[aout]';
  } else if (baseMeta.hasAudio) {
    if (normalizeAudio) {
      filters.push(`[0:a]loudnorm=I=-14:TP=-1.5:LRA=11[aout]`);
      audioMap = '[aout]';
    } else {
      audioMap = '0:a:0?';
    }
  } else if (musicPath) {
    args.push('-stream_loop', '-1', '-i', musicPath);
    const vol = Math.max(0.02, Math.min(1, Number(musicVolume) || 0.25));
    filters.push(`[${idx}:a]atrim=duration=${baseMeta.duration},volume=${vol}[aout]`);
    audioMap = '[aout]';
  }

  args.push('-filter_complex', filters.join(';'), '-map', `[${vOut}]`);
  if (audioMap) {
    args.push('-map', audioMap, '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2');
  }
  args.push(
    '-c:v', 'libx264', '-profile:v', 'high', '-level:v', '4.1',
    '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', '-t', String(baseMeta.duration),
    path.basename(outPath),
  );
  await run(ffmpeg, args, { cwd: path.dirname(outPath), signal });
  return probe(outPath);
}

/**
 * Generates a short motion clip from a still image using smooth Ken Burns pan/zoom.
 */
export async function imageToVideoClip({
  imagePath,
  outPath,
  width = 1080,
  height = 1920,
  duration = 5,
  fps = 30,
  motion = 'zoom-in',
  signal,
}) {
  const frames = Math.max(15, Math.round(duration * fps));
  const zoomExpr = motion === 'zoom-out'
    ? `if(eq(on,1),1.16,max(1.0,zoom-0.16/${frames}))`
    : motion === 'pan-left' || motion === 'pan-right'
      ? '1.12'
      : `min(1.16,1+0.16*on/${frames})`;
  const xExpr = motion === 'pan-left'
    ? `(iw-iw/zoom)*(1-on/${frames})`
    : motion === 'pan-right'
      ? `(iw-iw/zoom)*(on/${frames})`
      : 'iw/2-(iw/zoom/2)';
  const yExpr = 'ih/2-(ih/zoom/2)';

  await run(
    ffmpeg,
    [
      '-hide_banner', '-v', 'error', '-y',
      '-loop', '1', '-i', imagePath,
      '-vf', `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase,crop=${width * 2}:${height * 2},zoompan=z='${zoomExpr}':x='${xExpr}':y='${yExpr}':d=${frames}:s=${width}x${height}:fps=${fps},format=yuv420p`,
      '-t', String(duration),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart',
      outPath,
    ],
    { signal },
  );
  return probe(outPath);
}
