import {saveJson} from './atomic-save.mjs';
import {frameSettings} from '../shared/frame-presets.mjs';
import express from 'express';
import {validateLayers,prepareEdit,renderEdit} from './clip-edit.mjs';
import {createServer as createHttpServer} from 'node:http';
import {createServer as createHttpsServer} from 'node:https';
import {readFileSync} from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, readdir, stat, rm, statfs } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { ffmpeg, probe, run, planClips, planRanges, planWindowedClips, dimensions, parseSrt, clipSrt, stamp } from './media.mjs';
import { resolveClipLabel } from '../shared/label-series.mjs';
import { resolveFontPath } from './agents/render-part.mjs';
import {speechRoutes} from './speech.mjs';
import {cloudSpeechRoutes} from './cloud-speech.mjs';
import {driveRoutes} from './drive.mjs';
import {createAuditLog} from './security/audit-log.mjs';
import {createInstagramService} from './instagram.mjs';
import {createPipelineOrchestrator} from './agents/orchestrator.mjs';
import {createScriptToVideoService} from './agents/script-to-video.mjs';
import {createVoiceStudioService} from './agents/voice-studio.mjs';
import {listAgentsWithSkills} from './agents/registry.mjs';
import {registerUrlImportRoutes} from './url-import.mjs';
import {scoreHook} from './agents/hook-scorer.mjs';
import {ZipArchive} from 'archiver';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const data=path.resolve(process.env.CLIPPER_DATA_DIR||path.join(root,'.clipper-data'));
const previews=path.resolve(process.env.CLIPPER_PREVIEW_DIR||path.join(os.tmpdir(),'clipper-previews'));
await mkdir(previews,{recursive:true});
const exportDir=j=>path.join(j.temporary?previews:path.join(data,'exports'),j.id);
const port=Number(process.env.PORT||4317);
const useTls=!!(process.env.CLIPPER_TLS_CERT&&process.env.CLIPPER_TLS_KEY);
const protocol=useTls?'https':'http';
const origin=`${protocol}://127.0.0.1:${port}`;
const allowedHosts=new Set([`127.0.0.1:${port}`,`localhost:${port}`]);
const allowedOrigins=new Set([`${protocol}://127.0.0.1:${port}`,`${protocol}://localhost:${port}`]);
const token=randomBytes(32).toString('hex'), app=express();
const directories=['projects','media','jobs','exports'];
for(const name of directories)await mkdir(path.join(data,name),{recursive:true});
const uuid=/^[a-f0-9-]{36}$/;
function id(value){if(!uuid.test(value||''))throw Object.assign(new Error('Invalid identifier'),{status:400});return value;}
const file=(kind,value)=>path.join(data,kind,`${id(value)}.json`);
async function read(kind,value){try{return JSON.parse(await readFile(file(kind,value),'utf8'));}catch(e){if(e.code==='ENOENT')throw Object.assign(new Error('Not found'),{status:404});throw e;}}
async function save(kind,value){await saveJson(file(kind,value.id),value);}
async function list(kind){const names=(await readdir(path.join(data,kind))).filter(n=>n.endsWith('.json'));return Promise.all(names.map(n=>read(kind,n.slice(0,-5))));}
app.disable('x-powered-by');
app.use((req,res,next)=>{
  if(!allowedHosts.has(req.headers.host))return res.status(403).json({error:'Use the local 127.0.0.1 address.'});
  if(req.headers.origin&&!allowedOrigins.has(req.headers.origin))return res.status(403).json({error:'Cross-origin access denied.'});
  if(['cross-site','same-site'].includes(req.headers['sec-fetch-site'])&&!(req.method==='GET'&&(req.path==='/oauth/drive/callback'||req.path==='/oauth/instagram/callback')))return res.status(403).json({error:'External website access denied.'});
  res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY'});
  if(req.method==='GET' && !req.path.startsWith('/api/') && (req.path==='/' || req.headers.accept?.includes('text/html')))res.cookie('clipper_session',token,{httpOnly:true,sameSite:'strict',path:'/'});
  if(req.path.startsWith('/api/')&&!req.headers.cookie?.split(';').some(c=>c.trim()===`clipper_session=${token}`))return res.status(401).json({error:'Open Clipper in this browser first.'});
  next();
});
app.get('/api/status',async(req,res)=>{const disk=await statfs(data);res.json({version:'2.0.0',storage:data,previews,freeBytes:disk.bavail*disk.bsize,activeJob:active?.id||null});});
app.post('/api/media',async(req,res)=>{
  const name=decodeURIComponent(String(req.headers['x-file-name']||'media')).slice(0,240);
  const ext=path.extname(name).toLowerCase();
  const types={'.mp4':['video','video/mp4'],'.mov':['video','video/quicktime'],'.mkv':['video','video/x-matroska'],'.webm':['video','video/webm'],'.mp3':['audio','audio/mpeg'],'.wav':['audio','audio/wav'],'.m4a':['audio','audio/mp4'],'.png':['image','image/png'],'.jpg':['image','image/jpeg'],'.jpeg':['image','image/jpeg'],'.webp':['image','image/webp']};
  if(!types[ext])return res.status(400).json({error:'Unsupported media extension.'});
  const disk=await statfs(data), declared=Number(req.headers['content-length']);
  const cap=Math.min(100*1024**3,disk.bavail*disk.bsize-512*1024**2);
  if(!Number.isFinite(declared)||declared<=0||declared>cap)return res.status(413).json({error:'Not enough free storage or file is too large.'});
  const mediaId=randomUUID(),target=path.join(data,'media',mediaId+ext),temp=target+'.upload';let bytes=0;
  try{
    await pipeline(req,new Transform({transform(chunk,enc,cb){bytes+=chunk.length;cb(bytes>cap?new Error('Upload exceeds available storage'):null,chunk);}}),createWriteStream(temp,{flags:'wx'}));
    const meta=await probe(temp);
    if(types[ext][0]==='video'&&(!meta.width||!meta.duration))throw new Error('No readable video track.');
    if(meta.duration>10800)throw new Error('Maximum video duration is 3 hours.');
    await rename(temp,target);
    const media={id:mediaId,name,ext,kind:types[ext][0],mime:types[ext][1],size:bytes,...meta};
    await save('media',media);res.status(201).json(media);
  }catch(e){await rm(temp,{force:true});await rm(target,{force:true});throw e;}
});
app.use(express.json({limit:'12mb'}));
speechRoutes(app,{root,data,read});
const cloudSpeech=cloudSpeechRoutes(app,{root,data,previews,read});
driveRoutes(app,{origin,read,exportDir});
let instagram;
const auditLog=createAuditLog({dataDir:data,getSecrets:()=>[...(instagram?.getSecrets()||[]),cloudSpeech.getConfig().geminiKey].filter(Boolean)});
instagram=createInstagramService({dataDir:data,auditLog,origin});
await instagram.ensureLoaded();
instagram.registerRoutes(app);
const orchestrator=createPipelineOrchestrator({dataDir:data,previewsDir:previews,readMedia:v=>read('media',v),instagram,auditLog,getGeminiConfig:cloudSpeech.getConfig});
await orchestrator.recoverOnStartup();
orchestrator.registerRoutes(app);
const scriptToVideo=createScriptToVideoService({dataDir:data,previewsDir:previews,getGeminiConfig:cloudSpeech.getConfig,auditLog});
scriptToVideo.registerRoutes(app);
const voiceStudio=createVoiceStudioService({dataDir:data,previewsDir:previews,readMedia:v=>read('media',v),auditLog});
voiceStudio.registerRoutes(app);
registerUrlImportRoutes(app,{dataDir:data,saveMedia:m=>save('media',m),auditLog});
app.get('/api/agents/registry',async(req,res)=>res.json(await listAgentsWithSkills()));
app.post('/api/agents/score-hook',(req,res)=>res.json(scoreHook(req.body?.text||'')));
app.get('/api/media',async(req,res)=>res.json(await list('media')));
app.get('/api/media/:id',async(req,res)=>res.json(await read('media',req.params.id)));
app.get('/api/media/:id/content',async(req,res)=>{const m=await read('media',req.params.id);res.type(m.mime);res.sendFile(path.join(data,'media',m.id+m.ext),{dotfiles:'allow'});});
const proxyTasks=new Map();
app.post('/api/media/:id/preview',async(req,res)=>{
  const m=await read('media',req.params.id);
  if(m.kind!=='video')return res.status(400).json({error:'Choose a video.'});
  let task=proxyTasks.get(m.id);
  if(!task){
    task={status:'preparing'};proxyTasks.set(m.id,task);
    const target=path.join(previews,m.id+'.mp4');
    void run(ffmpeg,['-v','error','-y','-i',path.join(data,'media',m.id+m.ext),'-map','0:v:0','-map','0:a:0?','-vf',"scale='min(1280,iw)':-2",'-c:v','libx264','-preset','veryfast','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',target])
      .then(()=>Object.assign(task,{status:'ready',url:`/api/media/${m.id}/preview`}))
      .catch(()=>Object.assign(task,{status:'failed',error:'Unable to create playback preview. Check source and free disk space.'}));
  }
  res.json(task);
});
app.get('/api/media/:id/preview',async(req,res)=>{
  const m=await read('media',req.params.id);
  if(proxyTasks.get(m.id)?.status!=='ready')return res.status(404).end();
  const target=path.join(previews,m.id+'.mp4');
  try{await stat(target);}catch(e){if(e.code==='ENOENT'){proxyTasks.delete(m.id);return res.status(404).end();}throw e;}
  res.type('mp4').sendFile(target,{dotfiles:'allow'});
});
app.get('/api/projects',async(req,res)=>res.json((await list('projects')).map(({id,name,updatedAt})=>({id,name,updatedAt})).sort((a,b)=>b.updatedAt-a.updatedAt)));
app.get('/api/projects/:id',async(req,res)=>res.json(await read('projects',req.params.id)));
app.put('/api/projects/:id',async(req,res)=>{const p=req.body;if(p.id!==id(req.params.id)||typeof p.name!=='string'||p.name.length>200||!Number.isFinite(p.updatedAt))return res.status(400).json({error:'Invalid project'});await save('projects',p);res.json({ok:true});});
app.delete('/api/projects/:id',async(req,res)=>{await rm(file('projects',req.params.id),{force:true});res.json({ok:true});});

let active=null;
// Restarted jobs retain finished clips but require an explicit user resume.
for(const j of await list('jobs'))if(['running','queued'].includes(j.status)){j.status='paused';j.message='Server restarted. Resume to continue.';await save('jobs',j);}
app.get('/api/jobs',async(req,res)=>res.json((await list('jobs')).sort((a,b)=>b.createdAt-a.createdAt)));
app.post('/api/jobs',async(req,res)=>{
  const b=req.body,m=await read('media',b.mediaId);
  if(m.kind!=='video')return res.status(400).json({error:'Choose a video.'});
  const merge=b.merge===true;
  const hasWindow=!b.ranges&&(b.from!==undefined||b.to!==undefined);
  const splitFrom=hasWindow?Number(b.from??0):0;
  const splitTo=hasWindow?Number(b.to??m.duration):m.duration;
  const clips=b.ranges?planRanges(m.duration,b.ranges,merge):hasWindow?planWindowedClips(m.duration,{from:splitFrom,to:splitTo,clipLength:Number(b.interval)}):planClips(m.duration,Number(b.interval));
  if(merge&&!b.ranges)return res.status(400).json({error:'Select time ranges to merge.'});
  if(!['original','720','1080','2160'].includes(b.resolution)||!['exact','copy'].includes(b.mode))return res.status(400).json({error:'Invalid export settings.'});
  if(merge&&b.mode==='copy')return res.status(400).json({error:'Use exact cuts for a frame-accurate merged sequence.'});
  if(b.mode==='exact'&&['smpte2084','arib-std-b67'].includes(m.colorTransfer))return res.status(400).json({error:'HDR footage: choose Original copy to preserve its color. SDR caption rendering is not suitable for this source.'});
  const caption=String(b.caption||'').slice(0,1000),label=String(b.label||'').slice(0,100),srt=String(b.srt||'');parseSrt(srt);
  const labelMode=['series','fixed','custom'].includes(b.labelMode)?b.labelMode:'series';
  const labelPosition=['above','top','bottom'].includes(b.labelPosition)?b.labelPosition:'top';
  const labelStart=b.labelStart!==undefined&&b.labelStart!==null&&b.labelStart!==''?Math.max(0,Math.floor(Number(b.labelStart)||0)):null;
  const clipLabels=Array.isArray(b.clipLabels)?b.clipLabels.slice(0,200).map(v=>String(v||'').trim().slice(0,100)):[];
  const hasAnyLabel=labelMode==='custom'?clipLabels.some(Boolean):!!label.trim();
  const frame=frameSettings(b.frameId||'original',b.frameFit||'contain');
  const platformKey=String(b.platformKey||'original').slice(0,40);
  const platformLabel=String(b.platformLabel||'').trim().slice(0,60);
  if(b.mode==='copy'&&(caption||hasAnyLabel||srt||b.resolution!=='original'||frame.id!=='original'))return res.status(400).json({error:'Original copy requires no overlays, resizing, or platform frame change.'});
  if(b.mode==='copy'&&!['h264','hevc','mpeg4','av1'].includes(m.codec))return res.status(400).json({error:'This codec cannot be copied to MP4. Choose exact export.'});
  const job={id:randomUUID(),mediaId:m.id,name:m.name,createdAt:Date.now(),temporary:true,merge,custom:!!b.ranges,status:'queued',interval:Number(b.interval)||60,splitFrom,splitTo:Math.min(m.duration,splitTo),resolution:b.resolution,frameId:frame.id,frameFit:frame.fit,platformKey,platformLabel,mode:b.mode,caption,label,labelMode,labelPosition,labelStart,clipLabels,srt,position:b.position==='top'?'top':'bottom',clips,outputs:[],progress:0};
  await save('jobs',job);res.status(201).json(job);void pump();
});
app.post('/api/jobs/:id/edit',async(req,res)=>{
  const parent=await read('jobs',req.params.id),output=parent.outputs.find(o=>o.name===req.body.name);
  if(parent.status!=='completed'||!output)return res.status(409).json({error:'Choose a completed preview.'});
  const source=path.join(exportDir(parent),output.name);
  const meta=await probe(source);
  if(['smpte2084','arib-std-b67'].includes(meta.colorTransfer))return res.status(400).json({error:'Text editing currently supports SDR video only.'});
  const frame=frameSettings(req.body.frame?.id,req.body.frame?.fit);
  const layers=validateLayers(req.body.layers,meta.duration,frame.id!=='original');
  const job={id:randomUUID(),mediaId:parent.mediaId,name:'Edited '+output.name,createdAt:Date.now(),temporary:true,edited:true,status:'queued',mode:'exact',outputs:[],progress:0,subtitle:!!output.subtitle};
  const dir=exportDir(job);await mkdir(dir,{recursive:true});
  try{await prepareEdit(dir,source,layers,output.subtitle?path.join(exportDir(parent),output.subtitle):undefined,frame);await save('jobs',job);}
  catch(e){await rm(dir,{recursive:true,force:true});throw e;}
  res.status(201).json(job);void pump();
});
app.post('/api/jobs/:id/pause',async(req,res)=>{const j=await read('jobs',req.params.id);if(active?.id===j.id)active.controller.abort();else if(j.status==='queued'){j.status='paused';await save('jobs',j);}res.json({ok:true});});
app.post('/api/jobs/:id/resume',async(req,res)=>{const j=await read('jobs',req.params.id);if(!['paused','failed'].includes(j.status))return res.status(409).json({error:'Job cannot be resumed now.'});j.status='queued';j.message='';await save('jobs',j);res.json(j);void pump();});
app.get('/api/jobs/:id/files/:name',async(req,res)=>{const j=await read('jobs',req.params.id),name=req.params.name;if(!j.outputs.some(o=>o.name===name||o.subtitle===name))return res.status(404).end();const target=path.join(exportDir(j),name);if(req.query.preview==='1'){res.type(name.endsWith('.mp4')?'mp4':'text/plain').sendFile(target,{dotfiles:'allow'});}else res.download(target,name,{dotfiles:'allow'});});
app.get('/api/jobs/:id/bundle/:name',async(req,res)=>{
  const j=await read('jobs',req.params.id),output=j.outputs.find(o=>o.name===req.params.name);
  if(!output)return res.status(404).end();
  const files=[output.name,output.subtitle].filter(Boolean);
  for(const name of files)await stat(path.join(exportDir(j),name));
  res.attachment(output.name.replace(/\.mp4$/,'.zip'));
  const archive=new ZipArchive({store:true,forceZip64:true});
  archive.on('error',()=>res.destroy());archive.on('warning',()=>res.destroy());res.on('close',()=>archive.abort());archive.pipe(res);
  for(const name of files)archive.file(path.join(exportDir(j),name),{name});
  await archive.finalize();
});
app.delete('/api/jobs/:id',async(req,res)=>{const j=await read('jobs',req.params.id);if(active?.id===j.id||j.status==='queued')return res.status(409).json({error:'Pause this job before discarding it.'});await rm(exportDir(j),{recursive:true,force:true});await rm(file('jobs',j.id),{force:true});res.json({ok:true});});
async function pump(){
  if(active)return;const job=(await list('jobs')).filter(j=>j.status==='queued').sort((a,b)=>a.createdAt-b.createdAt)[0];if(!job||active)return;
  active={id:job.id,controller:new AbortController()};job.status='running';await save('jobs',job);
  const dir=exportDir(job);await mkdir(dir,{recursive:true});
  try{
    if(job.edited){
      const meta=await renderEdit(dir,active.controller.signal);
      job.outputs=[{name:'Final.mp4',duration:meta.duration,width:meta.width,height:meta.height,subtitle:job.subtitle?'Final.srt':undefined}];
      job.status='completed';job.progress=1;job.message='Edited clip ready for review.';return;
    }
    const m=await read('media',job.mediaId),source=path.join(data,'media',m.id+m.ext),signal=active.controller.signal;
    const minFree=512*1024**2;
    const [dataDisk,previewDisk]=await Promise.all([statfs(data),statfs(previews)]);
    if(dataDisk.bavail*dataDisk.bsize<minFree)throw new Error('At least 512 MB of free disk space is required on the data drive.');
    if(previewDisk.bavail*previewDisk.bsize<minFree)throw new Error('At least 512 MB of free disk space is required on the preview storage drive.');
    if(job.mode==='copy'&&!job.custom){
      // One continuous demux pass: each compressed packet belongs to exactly one output.
      job.outputs=[];
      const winStart=Number(job.splitFrom)||0;
      const winEnd=Number.isFinite(job.splitTo)?Math.min(m.duration,job.splitTo):m.duration;
      const trimArgs=(winStart>0||winEnd<m.duration-0.05)?['-ss',String(winStart),'-t',String(Math.max(0.1,winEnd-winStart))]:[];
      await run(ffmpeg,['-hide_banner','-v','error','-y',...trimArgs,'-i',source,'-map','0:v:0','-map','0:a:0?','-c','copy','-f','segment','-segment_time',String(job.interval),'-segment_start_number','1','-reset_timestamps','1','-segment_format','mp4','Part-%04d.mp4'],{signal,cwd:dir});
      for(const name of (await readdir(dir)).filter(n=>/^Part-\d+\.mp4$/.test(n)).sort()){const meta=await probe(path.join(dir,name));job.outputs.push({name,duration:meta.duration,width:meta.width,height:meta.height});}
    }else{
      const cues=parseSrt(job.srt);
      const targetFrame=frameSettings(job.frameId||'original',job.frameFit||'contain');
      const useFramePreset=targetFrame.id!=='original';
      const size=useFramePreset?{width:targetFrame.width,height:targetFrame.height}:dimensions(m.width,m.height,job.resolution);
      const fontPath=resolveFontPath();
      const fontArg=fontPath?`fontfile='${fontPath.replace(/\\/g,'/').replace(/:/g,'\\:').replace(/'/g,"\\'")}':`:'';
      const labelPos=job.labelPosition||'top';
      const labelMode=job.labelMode||'series';
      const hasAnyLabel=labelMode==='custom'?(job.clipLabels||[]).some(Boolean):!!String(job.label||'').trim();
      // Compute if Fit mode inside a taller frame (e.g., 16:9 movie inside 9:16 Reels) already has clean black space above the picture.
      const scaledDrawH=(useFramePreset&&targetFrame.fit==='contain'&&m.width&&m.height)
        ?Math.round(m.height*Math.min(size.width/m.width,size.height/m.height))
        :size.height;
      const builtInTopSpace=useFramePreset&&targetFrame.fit==='contain'?Math.floor((size.height-scaledDrawH)/2):0;
      const hasBuiltInAboveSpace=builtInTopSpace>=Math.max(48,Math.round(size.height*0.09));
      const padH=(job.mode!=='copy'&&hasAnyLabel&&labelPos==='above'&&!hasBuiltInAboveSpace)?Math.max(48,Math.round(size.height*0.11/2)*2):0;
      const expectedH=size.height+padH;
      for(let clipIdx=0;clipIdx<job.clips.length;clipIdx++){
        const clip=job.clips[clipIdx];
        if(signal.aborted)throw new Error('Paused');
        const name=`Part-${String(clip.part).padStart(4,'0')}.mp4`;
        if(job.outputs.some(o=>o.name===name))continue;
        let subtitle=clipSrt(cues,clip.start,clip.duration);
        const clipLabel=resolveClipLabel({
          text:job.label||'',
          mode:labelMode,
          index:clipIdx,
          startNumber:job.labelStart,
          customLabel:(job.clipLabels||[])[clipIdx]||'',
        });
        const title=String(job.caption||'').replace(/[{}<>]/g,'');
        const partCues=[...(title?[{start:clip.start,end:clip.start+clip.duration,text:title}]:[]),...cues];
        const burn=clipSrt(partCues,clip.start,clip.duration);
        await writeFile(path.join(dir,'overlay.srt'),burn);
        const filter=[];
        if(useFramePreset){
          if(targetFrame.fit==='cover')filter.push(`scale=${size.width}:${size.height}:force_original_aspect_ratio=increase,crop=${size.width}:${size.height},setsar=1`);
          else filter.push(`scale=${size.width}:${size.height}:force_original_aspect_ratio=decrease,pad=${size.width}:${size.height}:(ow-iw)/2:(oh-ih)/2:black,setsar=1`);
        }else{
          filter.push(`scale=${size.width}:${size.height}`);
        }
        if(padH>0)filter.push(`pad=${size.width}:${expectedH}:0:${padH}:black`);
        if(clipLabel&&job.mode!=='copy'){
          await writeFile(path.join(dir,'label.txt'),clipLabel,'utf8');
          const fontSize=Math.max(22,Math.round((useFramePreset?Math.min(size.width,size.height)*0.068:size.height*0.048)));
          const yExpr=labelPos==='above'
            ?(hasBuiltInAboveSpace
              ?`${Math.max(Math.round(size.height*0.08),builtInTopSpace-Math.round(Math.min(builtInTopSpace*0.35,size.height*0.1)))}-text_h/2`
              :`(${padH}-text_h)/2`)
            :labelPos==='top'
              ?`${Math.round(size.height*0.06)}`
              :`h-text_h-${Math.round(size.height*0.09)}`;
          filter.push(`drawtext=${fontArg}textfile='label.txt':reload=0:fontsize=${fontSize}:fontcolor=white:box=1:boxcolor=black@0.72:boxborderw=${Math.max(8,Math.round(fontSize*0.28))}:x=(w-text_w)/2:y=${yExpr}`);
        }
        if(burn)filter.push(`subtitles=overlay.srt:force_style='FontName=Arial,FontSize=22,Alignment=${job.position==='top'?8:2},MarginV=24,Outline=1'`);
        const partial=name+'.partial.mp4';
        try{
          const encoding=job.mode==='copy'?['-c','copy','-avoid_negative_ts','make_zero']:['-vf',filter.join(','),'-c:v','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-c:a','aac','-b:a','320k'];
          await run(ffmpeg,['-hide_banner','-v','error','-y','-ss',String(clip.start),'-i',source,'-t',String(clip.duration),'-map','0:v:0','-map','0:a:0?',...encoding,'-movflags','+faststart',partial],{signal,cwd:dir});
          const meta=await probe(path.join(dir,partial));
          if(job.mode!=='copy'&&(meta.width!==size.width||meta.height!==expectedH))throw new Error('Output dimensions did not match the requested size.');
          await rename(path.join(dir,partial),path.join(dir,name));
          const srtName=name.replace('.mp4','.srt');if(subtitle)await writeFile(path.join(dir,srtName),subtitle);
          job.outputs.push({name,duration:meta.duration,width:meta.width,height:meta.height,label:clipLabel||undefined,subtitle:subtitle?srtName:undefined});job.progress=job.outputs.length/job.clips.length;await save('jobs',job);
        }finally{await rm(path.join(dir,partial),{force:true});await rm(path.join(dir,'label.txt'),{force:true});}
      }
    }
    if(job.merge){
      const parts=job.outputs.filter(o=>o.name.startsWith('Part-'));
      const inputs=parts.flatMap(o=>['-i',o.name]);
      const filters=parts.flatMap((o,i)=>[`[${i}:v]trim=duration=${job.clips[i].duration},setpts=PTS-STARTPTS[v${i}]`,...(m.hasAudio?[`[${i}:a]atrim=duration=${job.clips[i].duration},asetpts=PTS-STARTPTS,apad=whole_dur=${job.clips[i].duration}[a${i}]`]:[])]);
      filters.push(parts.map((o,i)=>`[v${i}]${m.hasAudio?`[a${i}]`:''}`).join('')+`concat=n=${parts.length}:v=1:a=${m.hasAudio?1:0}[v]${m.hasAudio?'[a]':''}`);
      await run(ffmpeg,['-v','error','-y',...inputs,'-filter_complex',filters.join(';'),'-map','[v]',...(m.hasAudio?['-map','[a]']:[]),'-c:v','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-c:a','aac','-b:a','320k','-movflags','+faststart','Merged.partial.mp4'],{signal,cwd:dir});
      await rename(path.join(dir,'Merged.partial.mp4'),path.join(dir,'Merged.mp4'));
      let offset=0;const mergedCues=[];
      for(let i=0;i<job.clips.length;i++){const c=job.clips[i];for(const cue of parseSrt(clipSrt(parseSrt(job.srt),c.start,c.duration)))mergedCues.push({...cue,start:cue.start+offset,end:cue.end+offset});offset+=c.duration;}
      const subtitle=mergedCues.length?'Merged.srt':undefined;
      if(subtitle)await writeFile(path.join(dir,subtitle),clipSrt(mergedCues,0,offset));
      const meta=await probe(path.join(dir,'Merged.mp4'));
      job.outputs=[{name:'Merged.mp4',duration:meta.duration,width:meta.width,height:meta.height,subtitle}];
      for(const o of parts){await rm(path.join(dir,o.name),{force:true});if(o.subtitle)await rm(path.join(dir,o.subtitle),{force:true});}
    }
    job.status='completed';job.progress=1;job.message='Export complete.';
  }catch(e){job.status=active.controller.signal.aborted?'paused':'failed';job.message=job.status==='paused'?'Paused. Finished clips are safe.':String(e.message).slice(-3000);}
  finally{await rm(path.join(dir,'overlay.srt'),{force:true});await save('jobs',job);active=null;void pump();}
}
const server=useTls?createHttpsServer({cert:readFileSync(process.env.CLIPPER_TLS_CERT),key:readFileSync(process.env.CLIPPER_TLS_KEY)},app):createHttpServer(app);
if(process.argv.includes('--dev')){const {createServer}=await import('vite');const vite=await createServer({root,server:{middlewareMode:true,hmr:{server}},appType:'spa'});app.use(vite.middlewares);}
else {app.use(express.static(path.join(root,'dist')));app.get('/{*path}',(req,res)=>res.sendFile(path.join(root,'dist','index.html')));}
app.use((err,req,res,next)=>{console.error(err.message);if(!res.headersSent)res.status(err.status||400).json({error:err.status===404?'Not found':err.message});});
server.listen(port,'127.0.0.1',()=>console.log(`Clipper Studio: ${origin}\nLocal media and projects: ${data}\nTemporary previews: ${previews}`));
server.requestTimeout=0;
server.on('error',error=>{console.error(error.code==='EADDRINUSE'?`Port ${port} is already in use. Open ${origin} if Clipper is running, or set PORT to another number.`:error.message);process.exit(1);});
async function expirePreviews(){
  const cutoff=Date.now()-86400000;
  for(const j of await list('jobs'))if(j.temporary&&j.createdAt<cutoff&&!['running','queued','expired'].includes(j.status)&&active?.id!==j.id){
    await rm(exportDir(j),{recursive:true,force:true});j.status='expired';j.outputs=[];j.message='Temporary preview expired. Edit settings and render again.';await save('jobs',j);
  }
  for(const entry of await readdir(previews,{withFileTypes:true})){
    if(!entry.isFile()||!entry.name.endsWith('.mp4'))continue;
    const mediaId=entry.name.slice(0,-4);
    if(proxyTasks.get(mediaId)?.status==='preparing')continue;
    const target=path.join(previews,entry.name);
    const info=await stat(target).catch(()=>null);
    if(info&&info.mtimeMs<cutoff){await rm(target,{force:true});proxyTasks.delete(mediaId);}
  }
}
void expirePreviews().catch(console.error);
setInterval(()=>void expirePreviews().catch(console.error),600000).unref();
