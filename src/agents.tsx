import React, { useEffect, useRef, useState } from 'react';
import { Bot, CheckCircle2, Download, ExternalLink, Pause, Play, RefreshCw, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { api, json, notify, upload, type UploadProgressInfo } from './api';
import { UploadProgressCard } from './components/upload-progress';
import { PrecisionScrubber } from './components/precision-scrubber';

function PartVideoPreview({ src, duration, showSafeZone }: { src: string; duration: number; showSafeZone: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [t, setT] = useState(0);
  return (
    <>
      <div className="reel-preview-wrap">
        <video
          ref={ref}
          controls
          preload="metadata"
          src={src}
          onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
          onSeeked={(e) => setT(e.currentTarget.currentTime)}
        />
        {showSafeZone && <div className="ig-safe-overlay" aria-hidden="true" />}
      </div>
      <PrecisionScrubber videoRef={ref} duration={duration} currentTime={t} onSeek={setT} compact />
    </>
  );
}
import { FRAME_PRESETS } from '../shared/frame-presets.mjs';

const VIDEO_TYPE_OPTIONS = [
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

const formatTimecode = (sec: number) => {
  const ms = Math.round(Math.max(0, sec || 0) * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor(ms / 60000) % 60).padStart(2, '0');
  const s = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
};

function parseTimecode(value: string) {
  const clean = value.trim();
  if (!/^\d{1,3}:[0-5]\d:[0-5]\d(?:\.\d{1,3})?$/.test(clean)) {
    throw new Error('Use HH:MM:SS format (e.g. 00:05:00 or 02:15:30).');
  }
  const [h, m, s] = clean.split(':').map(Number);
  return h * 3600 + m * 60 + s;
}

const formatBytes = (b?: number) => (!b ? '0 MB' : `${(b / 1024 ** 2).toFixed(1)} MB`);

export default function AgentsWorkspace() {
  const [media, setMedia] = useState<any[]>([]);
  const [pipelines, setPipelines] = useState<any[]>([]);
  const [igStatus, setIgStatus] = useState<any>(null);
  const [audit, setAudit] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [mediaId, setMediaId] = useState('');
  const [fromStr, setFromStr] = useState('00:00:00');
  const [toStr, setToStr] = useState('00:05:00');
  const [clipLength, setClipLength] = useState(120);
  const [smartSnap, setSmartSnap] = useState(true);
  const [remainderMode, setRemainderMode] = useState('keep');
  const [userContext, setUserContext] = useState('');
  const [srt, setSrt] = useState('');
  const [frameId, setFrameId] = useState('9:16');
  const [fit, setFit] = useState('contain');
  const [backdrop, setBackdrop] = useState('black');
  const [seriesTitle, setSeriesTitle] = useState('');
  const [showNextTeaser, setShowNextTeaser] = useState(true);
  const [burnCaptions, setBurnCaptions] = useState(true);
  const [normalizeAudio, setNormalizeAudio] = useState(true);
  const [dryRun, setDryRun] = useState(true);
  const [autoPublish, setAutoPublish] = useState(false);
  const [intervalMinutes, setIntervalMinutes] = useState(15);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [showSafeZone, setShowSafeZone] = useState(true);
  const [busy, setBusy] = useState('');
  const [uploadState, setUploadState] = useState<UploadProgressInfo | null>(null);
  const uploadAbort = useRef<AbortController | null>(null);
  const [tab, setTab] = useState<'pipeline' | 'audit'>('pipeline');
  const [auditFilter, setAuditFilter] = useState('');

  async function refresh() {
    const [m, p, ig, a] = await Promise.all([
      api('/media'),
      api('/agents/pipelines'),
      api('/instagram'),
      api('/audit?limit=150'),
    ]);
    setMedia(m.filter((x: any) => x.kind === 'video'));
    setPipelines(p);
    setIgStatus(ig);
    setAudit(a);
    setSelectedId((prev) => prev || p[0]?.id || '');
  }

  useEffect(() => {
    void refresh().catch((e) => notify((e as Error).message));
    const t = setInterval(() => {
      void refresh().catch(() => {});
    }, 2500);
    return () => clearInterval(t);
  }, []);

  const selectedMedia = media.find((m) => m.id === mediaId);
  const activePipeline = pipelines.find((p) => p.id === selectedId) || null;

  useEffect(() => {
    if (selectedMedia) {
      setFromStr('00:00:00');
      setToStr(formatTimecode(selectedMedia.duration));
    }
  }, [mediaId]);

  async function handleImport(file?: File) {
    if (!file) return;
    const ctrl = new AbortController();
    uploadAbort.current = ctrl;
    setBusy('Importing video…');
    try {
      const m = await upload(file, { signal: ctrl.signal, onProgress: setUploadState });
      await refresh();
      setMediaId(m.id);
      notify(`Imported ${m.name}`);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify((e as Error).message);
      else notify('Upload cancelled.');
    } finally {
      uploadAbort.current = null;
      setUploadState(null);
      setBusy('');
    }
  }

  async function startPipeline(e: React.FormEvent) {
    e.preventDefault();
    if (!mediaId) return;
    setBusy('Starting Agent 1…');
    try {
      const from = parseTimecode(fromStr);
      const to = parseTimecode(toStr);
      const created = await api(
        '/agents/pipelines',
        json('POST', {
          mediaId,
          from,
          to,
          clipLength,
          smartSnap,
          remainderMode,
          userContext,
          srt,
          dryRun,
          autoPublish: autoPublish && !dryRun,
          intervalMinutes,
          rightsConfirmed,
          labelStyle: {
            frameId,
            fit,
            backdrop,
            seriesTitle,
            showSeriesTitle: true,
            showNextTeaser,
            burnCaptions,
            normalizeAudio,
          },
        }),
      );
      await refresh();
      setSelectedId(created.id);
      setTab('pipeline');
      notify('Pipeline started. Agent 1 is analyzing your video.');
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function updateAnalysis(patch: Record<string, unknown>) {
    if (!activePipeline) return;
    try {
      await api(`/agents/pipelines/${activePipeline.id}/analysis`, json('PATCH', patch));
      await refresh();
      notify('Analysis updated.');
    } catch (e) {
      notify((e as Error).message);
    }
  }

  async function updatePart(partNum: number, patch: Record<string, unknown>) {
    if (!activePipeline) return;
    try {
      await api(`/agents/pipelines/${activePipeline.id}/parts/${partNum}`, json('PATCH', patch));
      await refresh();
    } catch (e) {
      notify((e as Error).message);
    }
  }

  async function approvePublish(isDryRun: boolean) {
    if (!activePipeline) return;
    if (!isDryRun && !rightsConfirmed && !activePipeline.config.rightsConfirmed) {
      notify('Check the rights confirmation box before publishing live to Instagram.');
      return;
    }
    try {
      await api(
        `/agents/pipelines/${activePipeline.id}/approve`,
        json('POST', {
          dryRun: isDryRun,
          rightsConfirmed: isDryRun ? false : true,
          intervalMinutes,
          approvedParts: activePipeline.parts.filter((pt: any) => pt.approved && pt.status === 'rendered').map((pt: any) => pt.part),
        }),
      );
      await refresh();
      notify(isDryRun ? 'Agent 2 dry run started.' : 'Agent 2 live Instagram publishing started.');
    } catch (e) {
      notify((e as Error).message);
    }
  }

  async function pipelineAction(verb: 'pause' | 'resume' | 'delete') {
    if (!activePipeline) return;
    try {
      if (verb === 'delete') {
        await api(`/agents/pipelines/${activePipeline.id}`, json('DELETE'));
        setSelectedId('');
      } else {
        await api(`/agents/pipelines/${activePipeline.id}/${verb}`, json('POST'));
      }
      await refresh();
    } catch (e) {
      notify((e as Error).message);
    }
  }

  const filteredAudit = audit.filter(
    (a) =>
      !auditFilter.trim() ||
      `${a.event} ${a.level} ${JSON.stringify(a.details)}`.toLowerCase().includes(auditFilter.toLowerCase()),
  );

  return (
    <section className="page agents-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">TWO-AGENT AUTOMATION</p>
          <h1>Agents &amp; Instagram Publish</h1>
          <p>
            Agent 1 analyzes your full 2–3 hour video and plans ordered parts. Agent 2 renders 9:16 Reels with{' '}
            <strong>PART 1, PART 2, …</strong> above the frame and publishes safely via the official Meta Graph API.
          </p>
        </div>
        <label className="secondary upload-trigger">
          <Upload size={16} /> {busy || 'Import video'}
          <input
            type="file"
            accept="video/*,.mkv"
            hidden
            disabled={!!busy}
            onChange={(e) => void handleImport(e.target.files?.[0])}
          />
        </label>
      </div>

      {uploadState && <UploadProgressCard progress={uploadState} onCancel={() => uploadAbort.current?.abort()} />}

      <div className="ig-status-strip" role="status">
        <ShieldCheck size={16} />
        <span>
          Instagram:{' '}
          {igStatus?.connected ? (
            <>
              <strong>Connected (@{igStatus.profile?.username})</strong> ·{' '}
              {igStatus.persistentVault ? 'Encrypted vault' : 'Session memory'}
            </>
          ) : (
            'Not connected — Dry-run mode works without login. Configure in Settings → Instagram publishing.'
          )}
        </span>
      </div>

      <div className="mode-tabs" role="tablist" aria-label="Agents workspace tabs">
        <button type="button" role="tab" aria-selected={tab === 'pipeline'} className={tab === 'pipeline' ? 'active' : ''} onClick={() => setTab('pipeline')}>
          <Bot size={15} /> Pipelines
        </button>
        <button type="button" role="tab" aria-selected={tab === 'audit'} className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}>
          <ShieldCheck size={15} /> Audit log ({audit.length})
        </button>
      </div>

      {tab === 'audit' ? (
        <div className="settings-card">
          <div className="section-heading">
            <h2>Append-only security &amp; publishing audit log</h2>
            <div className="range-actions">
              <input
                aria-label="Filter audit log"
                placeholder="Filter event or message"
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
              />
              <a className="secondary" href="/api/audit?format=csv" download="clipper-audit-log.csv">
                <Download size={15} /> Export CSV
              </a>
            </div>
          </div>
          {filteredAudit.length === 0 ? (
            <p className="field-note">No audit events recorded yet.</p>
          ) : (
            <div className="audit-table-wrap">
              <table className="audit-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Level</th>
                    <th>Event</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAudit.map((row) => (
                    <tr key={row.id}>
                      <td>{new Date(row.ts).toLocaleString()}</td>
                      <td><span className={`job-state ${row.level}`}>{row.level}</span></td>
                      <td><code>{row.event}</code></td>
                      <td><code>{JSON.stringify(row.details)}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="agents-layout">
          <form className="batch-form agents-form" onSubmit={(e) => void startPipeline(e)}>
            <h2>1. New Two-Agent Run</h2>
            <label>
              Source video (up to 3 hours)
              <select aria-label="Agent source video" required value={mediaId} onChange={(e) => setMediaId(e.target.value)}>
                <option value="">Select imported video</option>
                {media.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({formatTimecode(m.duration)})
                  </option>
                ))}
              </select>
            </label>

            <label>
              Context / what you are speaking about
              <textarea
                aria-label="Video context prompt"
                rows={3}
                maxLength={2000}
                placeholder="e.g., Full movie breakdown / podcast episode about AI tools — keep captions punchy and sequential."
                value={userContext}
                onChange={(e) => setUserContext(e.target.value)}
              />
            </label>

            <div className="two-col">
              <label>
                From (HH:MM:SS)
                <input aria-label="Timeframe start" value={fromStr} onChange={(e) => setFromStr(e.target.value)} />
              </label>
              <label>
                To (HH:MM:SS)
                <input aria-label="Timeframe end" value={toStr} onChange={(e) => setToStr(e.target.value)} />
              </label>
            </div>

            <label>
              Clip duration per part
              <div className="preset-pills" role="group" aria-label="Clip duration presets">
                {[
                  [60, '1:00'],
                  [90, '1:30'],
                  [120, '2:00'],
                  [150, '2:30'],
                  [180, '3:00'],
                ].map(([sec, label]) => (
                  <button
                    key={sec}
                    type="button"
                    className={clipLength === sec ? 'secondary active-pill' : 'secondary'}
                    onClick={() => setClipLength(Number(sec))}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <input
                aria-label="Custom clip length seconds"
                type="number"
                min={15}
                max={900}
                value={Number.isFinite(clipLength) ? clipLength : ''}
                onChange={(e) => setClipLength(e.target.value === '' ? NaN : e.target.valueAsNumber)}
              />
            </label>

            <div className="two-col">
              <label>
                Frame ratio
                <select value={frameId} onChange={(e) => setFrameId(e.target.value)}>
                  {FRAME_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>{p.id} · {p.title}</option>
                  ))}
                </select>
              </label>
              <label>
                Placement
                <select value={fit} onChange={(e) => setFit(e.target.value)}>
                  <option value="contain">Fit (space above frame for PART N)</option>
                  <option value="cover">Fill frame (center crop)</option>
                </select>
              </label>
            </div>

            <div className="two-col">
              <label>
                Backdrop
                <select value={backdrop} onChange={(e) => setBackdrop(e.target.value)}>
                  <option value="black">Solid black</option>
                  <option value="blur">Blurred frame</option>
                </select>
              </label>
              <label>
                Short final clip
                <select value={remainderMode} onChange={(e) => setRemainderMode(e.target.value)}>
                  <option value="keep">Keep final part</option>
                  <option value="merge_prev">Merge into previous (&lt;15s)</option>
                  <option value="drop">Drop (&lt;15s)</option>
                </select>
              </label>
            </div>

            <label>
              Optional series title (below PART N)
              <input maxLength={80} placeholder="Auto-filled by Agent 1 if blank" value={seriesTitle} onChange={(e) => setSeriesTitle(e.target.value)} />
            </label>

            <label>
              Optional SRT transcript (improves captions &amp; smart cuts)
              <input
                type="file"
                accept=".srt"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && f.size <= 2_000_000) void f.text().then(setSrt);
                }}
              />
            </label>

            <div className="agents-checks">
              <label><input type="checkbox" checked={smartSnap} onChange={(e) => setSmartSnap(e.target.checked)} /> Smart snap (±5 s to sentence end)</label>
              <label><input type="checkbox" checked={showNextTeaser} onChange={(e) => setShowNextTeaser(e.target.checked)} /> Show “Next: Part N+1” below frame</label>
              <label><input type="checkbox" checked={burnCaptions} onChange={(e) => setBurnCaptions(e.target.checked)} /> Burn SRT captions</label>
              <label><input type="checkbox" checked={normalizeAudio} onChange={(e) => setNormalizeAudio(e.target.checked)} /> Normalize audio (-14 LUFS)</label>
              <label><input type="checkbox" checked={dryRun} onChange={(e) => { setDryRun(e.target.checked); if (e.target.checked) setAutoPublish(false); }} /> Dry run mode (safe simulation, no Instagram post)</label>
              {!dryRun && (
                <label><input type="checkbox" checked={autoPublish} onChange={(e) => setAutoPublish(e.target.checked)} /> Auto-publish immediately after render (skip review gate)</label>
              )}
            </div>

            <label>
              Cooldown between sequential Instagram posts (minutes)
              <input type="number" min={0} max={1440} value={Number.isFinite(intervalMinutes) ? intervalMinutes : 0} onChange={(e) => setIntervalMinutes(Math.max(0, e.target.valueAsNumber || 0))} />
            </label>

            <label className="rights-check">
              <input type="checkbox" checked={rightsConfirmed} onChange={(e) => setRightsConfirmed(e.target.checked)} />
              <span>I confirm I own or have permission to clip and publish this footage to Instagram.</span>
            </label>

            <button className="primary wide" disabled={!mediaId || !!busy}>
              <Bot size={16} /> Start Agent 1 + Render Parts
            </button>
          </form>

          <div className="agents-main">
            <div className="section-heading">
              <h2>2. Pipeline Runs <span>{pipelines.length}</span></h2>
              {pipelines.length > 0 && (
                <select aria-label="Select pipeline run" value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
                  {pipelines.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.mediaName} · {p.status} ({p.parts?.length || 0} parts)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {!activePipeline ? (
              <div className="queue-empty">Start a run on the left to analyze a video and render sequential parts.</div>
            ) : (
              <div className="settings-card pipeline-detail">
                <header className="pipeline-header">
                  <div>
                    <h3>{activePipeline.mediaName}</h3>
                    <p className="field-note">{activePipeline.message}</p>
                  </div>
                  <div className="range-actions">
                    <span className={`job-state ${activePipeline.status}`}>{activePipeline.status}</span>
                    {['analyzing', 'rendering', 'publishing'].includes(activePipeline.status) ? (
                      <button type="button" className="secondary" onClick={() => void pipelineAction('pause')}>
                        <Pause size={14} /> Pause
                      </button>
                    ) : (
                      <>
                        {['paused', 'failed'].includes(activePipeline.status) && (
                          <button type="button" className="secondary" onClick={() => void pipelineAction('resume')}>
                            <Play size={14} /> Resume
                          </button>
                        )}
                        <button type="button" className="secondary" onClick={() => void pipelineAction('delete')}>
                          <Trash2 size={14} /> Delete
                        </button>
                      </>
                    )}
                  </div>
                </header>

                {activePipeline.analysis && (
                  <div className="analysis-card">
                    <h4>Agent 1 Analysis ({activePipeline.analysis.provider})</h4>
                    <div className="two-col">
                      <label>
                        Detected video type
                        <select
                          aria-label="Detected video type"
                          value={activePipeline.analysis.videoType}
                          onChange={(e) => void updateAnalysis({ videoType: e.target.value })}
                        >
                          {VIDEO_TYPE_OPTIONS.map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Series title
                        <input
                          defaultValue={activePipeline.analysis.seriesTitle}
                          onBlur={(e) => void updateAnalysis({ seriesTitle: e.target.value })}
                        />
                      </label>
                    </div>
                    <p className="field-note">
                      <strong>Summary:</strong> {activePipeline.analysis.summary} · Confidence:{' '}
                      {Math.round((activePipeline.analysis.confidence || 0) * 100)}%
                    </p>
                    {activePipeline.analysis.warning && (
                      <p className="error-text">{activePipeline.analysis.warning}</p>
                    )}
                  </div>
                )}

                {activePipeline.parts?.length > 0 && (
                  <>
                    <div className="section-heading">
                      <h3>3. Parts Preview &amp; Publish ({activePipeline.parts.length})</h3>
                      <div className="range-actions">
                        <label className="inline-check">
                          <input type="checkbox" checked={showSafeZone} onChange={(e) => setShowSafeZone(e.target.checked)} />
                          IG safe-zone guide
                        </label>
                        <button
                          type="button"
                          className="secondary"
                          disabled={['analyzing', 'rendering', 'publishing'].includes(activePipeline.status)}
                          onClick={() => void approvePublish(true)}
                        >
                          <CheckCircle2 size={15} /> Run Dry-Run Check
                        </button>
                        <button
                          type="button"
                          className="primary"
                          disabled={!igStatus?.connected || ['analyzing', 'rendering', 'publishing'].includes(activePipeline.status)}
                          onClick={() => void approvePublish(false)}
                        >
                          <RefreshCw size={15} /> Approve &amp; Publish to Instagram
                        </button>
                      </div>
                    </div>

                    <div className="parts-grid">
                      {activePipeline.parts.map((pt: any) => (
                        <article className="part-card" key={pt.part}>
                          <header>
                            <strong>{pt.headerLabel}</strong>
                            <span className={`job-state ${pt.status}`}>{pt.status}</span>
                          </header>
                          <p className="field-note">
                            {formatTimecode(pt.start)} → {formatTimecode(pt.end)} ({pt.duration.toFixed(1)}s)
                          </p>
                          {pt.output?.name && (
                            <PartVideoPreview
                              src={`/api/agents/pipelines/${activePipeline.id}/files/${encodeURIComponent(pt.output.name)}?preview=1`}
                              duration={pt.output.duration || pt.duration}
                              showSafeZone={showSafeZone}
                            />
                          )}
                          {pt.output && (
                            <>
                              <p className="field-note">
                                {pt.output.width}×{pt.output.height} · {formatBytes(pt.output.sizeBytes)} ·{' '}
                                {pt.output.aboveFrame ? 'PART N above frame' : 'Top overlay'} ·{' '}
                                {pt.output.reelsSpec?.ok ? 'Reels spec OK' : 'Spec warning'}
                              </p>
                              {pt.output.qa && (
                                <div className="qa-grid" aria-label="Quality gates">
                                  <span className={`pill-badge ${pt.output.qa.ok ? '' : 'amber'}`}>
                                    QA {pt.output.qa.score}
                                  </span>
                                  {Object.entries(pt.output.qa.gates || {}).map(([code, g]: [string, any]) => (
                                    <span
                                      key={code}
                                      title={g.detail}
                                      className={`pill-badge ${g.pass ? 'muted' : 'amber'}`}
                                    >
                                      {code} {g.pass ? '✓' : '!'}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                          <label>
                            Instagram caption
                            <textarea
                              rows={4}
                              defaultValue={pt.caption}
                              onBlur={(e) => void updatePart(pt.part, { caption: e.target.value })}
                            />
                          </label>
                          <div className="range-actions">
                            <label className="inline-check">
                              <input
                                type="checkbox"
                                checked={!!pt.approved}
                                onChange={(e) => void updatePart(pt.part, { approved: e.target.checked })}
                              />
                              Include
                            </label>
                            {pt.output?.name && (
                              <a
                                className="text-link"
                                href={`/api/agents/pipelines/${activePipeline.id}/files/${encodeURIComponent(pt.output.name)}`}
                                download
                              >
                                <Download size={13} /> MP4
                              </a>
                            )}
                            {pt.permalink && (
                              <a className="text-link" href={pt.permalink} target="_blank" rel="noreferrer">
                                <ExternalLink size={13} /> View on IG
                              </a>
                            )}
                          </div>
                          {pt.error && <p className="error-text">{pt.error}</p>}
                        </article>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
