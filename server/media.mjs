import { spawn } from 'node:child_process';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
export const ffmpeg = process.env.CLIPPER_FFMPEG || ffmpegStatic;
export const ffprobe = process.env.CLIPPER_FFPROBE || ffprobeStatic.path;
export function run(executable, args, {signal, cwd, progress}={}) {
  return new Promise((resolve,reject)=>{
    const child=spawn(executable,args,{windowsHide:true,shell:false,signal,cwd});
    let out='',err='';
    child.stdout.on('data',chunk=>{out=(out+chunk).slice(-2_000_000);progress?.(chunk.toString());});
    child.stderr.on('data',chunk=>{err=(err+chunk).slice(-6000);});
    child.on('error',reject);
    child.on('close',code=>code===0?resolve(out):reject(new Error(err || `Media process exited (${code})`)));
  });
}
export async function probe(file) {
  const data=JSON.parse(await run(ffprobe,['-v','error','-show_format','-show_streams','-of','json',file]));
  const v=data.streams.find(s=>s.codec_type==='video');
  const a=data.streams.find(s=>s.codec_type==='audio');
  const rate=v?.avg_frame_rate?.split('/').map(Number);
  return {duration:Number(data.format.duration)||0,width:v?.width,height:v?.height,pixelFormat:v?.pix_fmt,colorTransfer:v?.color_transfer,fps:rate?.[1]?rate[0]/rate[1]:30,hasAudio:!!a,codec:v?.codec_name,audioCodec:a?.codec_name};
}
export function planClips(duration, interval) {
  if(!Number.isFinite(duration)||duration<=0||duration>10800) throw new Error('Source duration must be between zero and 3 hours.');
  if(![60,90,120,150,180].includes(interval)) throw new Error('Choose a supported clip length.');
  return Array.from({length:Math.ceil(duration/interval)},(_,i)=>({part:i+1,start:i*interval,duration:Math.min(interval,duration-i*interval)}));
}
export function planRanges(duration, ranges, merge=false) {
  if(!Number.isFinite(duration)||duration<=0||duration>10800)throw new Error('Videos must be at most 3 hours.');
  if(!Array.isArray(ranges)||!ranges.length||ranges.length>100)throw new Error('Add between 1 and 100 time ranges.');
  if(merge&&ranges.length<2)throw new Error('Choose at least two ranges to merge.');
  return ranges.map((r,i)=>{
    const start=r.start,end=r.end;
    if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>duration||end<=start)throw new Error(`Range ${i+1}: start and end must be inside the video, with end after start.`);
    if(merge&&end-start>180.001)throw new Error(`Range ${i+1}: each merged clip must be at most 3 minutes.`);
    return {part:i+1,start,duration:end-start};
  });
}
export function dimensions(width,height,resolution) {
  const ratio=resolution==='original'?1:Math.min(1,Number(resolution)/Math.min(width,height));
  return {width:Math.max(2,Math.floor(width*ratio/2)*2),height:Math.max(2,Math.floor(height*ratio/2)*2)};
}
export function stamp(seconds) {
  const ms=Math.round(seconds*1000),h=Math.floor(ms/3600000),m=Math.floor(ms/60000)%60,s=Math.floor(ms/1000)%60;
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')},${String(ms%1000).padStart(3,'0')}`;
}
export function parseSrt(text) {
  if(typeof text!=='string'||text.length>2_000_000) throw new Error('Subtitle file is too large.');
  if(!text.trim()) return [];
  return text.trim().replace(/\r/g,'').split(/\n\s*\n/).map(block=>{
    const lines=block.split('\n');if(/^\d+$/.test(lines[0]))lines.shift();
    const match=lines.shift()?.match(/^(\d{2,}):(\d{2}):(\d{2})[,.](\d{3})\s+-->\s+(\d{2,}):(\d{2}):(\d{2})[,.](\d{3})$/);
    if(!match||!lines.length)throw new Error('Invalid SRT. Each cue needs a timestamp and text.');
    const n=match.slice(1).map(Number),time=i=>n[i]*3600+n[i+1]*60+n[i+2]+n[i+3]/1000;
    const start=time(0),end=time(4);if(end<=start)throw new Error('Subtitle end must follow its start.');
    return {start,end,text:lines.join('\n').replace(/<[^>]*>/g,'').replace(/[{}]/g,'')};
  });
}
export function clipSrt(cues,start,duration){return cues.filter(c=>c.end>start&&c.start<start+duration).map((c,i)=>`${i+1}\n${stamp(Math.max(0,c.start-start))} --> ${stamp(Math.min(duration,c.end-start))}\n${c.text}\n`).join('\n');}

export function planWindowedClips(duration, { from = 0, to, clipLength = 120, snapPoints = [], snapTolerance = 5, remainderMode = 'keep' } = {}) {
  if (!Number.isFinite(duration) || duration <= 0 || duration > 10800) {
    throw new Error('Source duration must be between zero and 3 hours.');
  }
  const winStart = Number(from);
  const winEnd = to === undefined || to === null || to === '' ? duration : Number(to);
  if (!Number.isFinite(winStart) || !Number.isFinite(winEnd) || winStart < 0 || winEnd > duration + 0.001 || winEnd <= winStart) {
    throw new Error('Selected timeframe (from / to) must be inside the video with end after start.');
  }
  const clampedEnd = Math.min(duration, winEnd);
  const length = Number(clipLength);
  if (!Number.isFinite(length) || length < 15 || length > 900) {
    throw new Error('Clip length must be between 15 seconds and 15 minutes (900 seconds).');
  }
  if (!['keep', 'merge_prev', 'drop'].includes(remainderMode)) {
    throw new Error('Invalid remainder handling mode.');
  }
  const tol = Math.max(0, Math.min(15, Number(snapTolerance) || 0));
  const sortedSnaps = Array.isArray(snapPoints)
    ? snapPoints.map(Number).filter((t) => Number.isFinite(t) && t > winStart && t < clampedEnd).sort((a, b) => a - b)
    : [];

  const boundaries = [winStart];
  let cursor = winStart;
  while (cursor + length < clampedEnd - 0.001) {
    let next = cursor + length;
    if (sortedSnaps.length && tol > 0) {
      let best = null;
      let bestDist = Infinity;
      for (const s of sortedSnaps) {
        const dist = Math.abs(s - next);
        if (dist <= tol && s - cursor >= 15 && s - cursor <= 900 && clampedEnd - s >= 1) {
          if (dist < bestDist) {
            best = s;
            bestDist = dist;
          }
        }
      }
      if (best !== null) next = best;
    }
    if (next <= cursor) break;
    boundaries.push(next);
    cursor = next;
  }
  boundaries.push(clampedEnd);

  const segments = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const start = Number(boundaries[i].toFixed(3));
    const end = Number(boundaries[i + 1].toFixed(3));
    if (end - start > 0.05) segments.push({ start, end, duration: Number((end - start).toFixed(3)) });
  }

  if (segments.length > 1) {
    const last = segments[segments.length - 1];
    const prev = segments[segments.length - 2];
    if (last.duration < 15) {
      if (remainderMode === 'drop') {
        segments.pop();
      } else if (remainderMode === 'merge_prev' && prev.duration + last.duration <= 900) {
        prev.end = last.end;
        prev.duration = Number((prev.end - prev.start).toFixed(3));
        segments.pop();
      }
    }
  }

  return segments.map((s, i) => ({
    part: i + 1,
    start: s.start,
    end: s.end,
    duration: s.duration,
    headerLabel: `Part ${i + 1}`,
  }));
}

export function sanitizeCaption(text, maxHashtags = 30) {
  let cleaned = String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
  let tagCount = 0;
  cleaned = cleaned.replace(/#[\p{L}\p{N}_]+/gu, (tag) => {
    tagCount += 1;
    return tagCount <= maxHashtags ? tag : '';
  });
  cleaned = cleaned.replace(/[ \t]{2,}/g, ' ').trim();
  if (cleaned.length > 2200) cleaned = cleaned.slice(0, 2197).trimEnd() + '...';
  return cleaned;
}

export function validateReelsSpec(meta, fileSizeBytes) {
  const errors = [];
  const warnings = [];
  if (!meta || !meta.width || !meta.height) errors.push('Missing video dimensions.');
  if (!Number.isFinite(meta?.duration) || meta.duration < 3) errors.push('Reel must be at least 3 seconds long.');
  if (meta?.duration > 900.5) errors.push('Reel exceeds the 15-minute Instagram Graph API duration limit.');
  if (meta?.duration > 90 && meta.duration <= 900.5) {
    warnings.push('Longer than 90 seconds: accepted by Graph API (up to 15 min), but check Reels tab eligibility.');
  }
  if (meta?.width > 1920) errors.push('Video width exceeds Instagram maximum of 1920 px.');
  if (meta?.codec && !['h264', 'hevc'].includes(meta.codec)) errors.push(`Unsupported video codec: ${meta.codec} (use H.264 or HEVC).`);
  if (meta?.pixelFormat && meta.pixelFormat !== 'yuv420p') warnings.push(`Pixel format ${meta.pixelFormat}; yuv420p is recommended.`);
  if (meta?.hasAudio && meta?.audioCodec && meta.audioCodec !== 'aac') errors.push(`Unsupported audio codec: ${meta.audioCodec} (use AAC).`);
  if (meta?.fps && (meta.fps < 22.9 || meta.fps > 60.1)) errors.push(`Frame rate ${meta.fps.toFixed(1)} fps is outside Instagram's 23-60 fps range.`);
  if (Number.isFinite(fileSizeBytes) && fileSizeBytes > 300 * 1024 * 1024) {
    errors.push('File exceeds the 300 MB Instagram Reels upload limit.');
  }
  if (meta?.width && meta?.height) {
    const ratio = meta.width / meta.height;
    if (Math.abs(ratio - 9 / 16) > 0.03) {
      warnings.push(`Aspect ratio is ${meta.width}x${meta.height} (not 9:16). 9:16 is recommended for Reels.`);
    }
  }
  return { ok: errors.length === 0, errors, warnings };
}
