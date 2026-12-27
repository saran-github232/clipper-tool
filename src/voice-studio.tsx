import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, Download, Pause, Play, Trash2, Upload } from 'lucide-react';
import { api, json, notify, upload, type UploadProgressInfo } from './api';
import { UploadProgressCard } from './components/upload-progress';

export default function VoiceStudio() {
  const [presets, setPresets] = useState<any[]>([]);
  const [vsConfigured, setVsConfigured] = useState(false);
  const [media, setMedia] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [presetId, setPresetId] = useState('deep-narrator');
  const [backend, setBackend] = useState('local-ffmpeg');
  const [customPitch, setCustomPitch] = useState('');
  const [consent, setConsent] = useState(false);
  const [activeId, setActiveId] = useState('');
  const [busy, setBusy] = useState('');
  const [uploadState, setUploadState] = useState<UploadProgressInfo | null>(null);
  const [uploadBatchLabel, setUploadBatchLabel] = useState('');
  const uploadAbort = useRef<AbortController | null>(null);

  async function refresh() {
    const [pr, m, b] = await Promise.all([
      api('/voice-studio/presets'),
      api('/media'),
      api('/voice-studio/batches'),
    ]);
    setPresets(pr.presets || []);
    setVsConfigured(!!pr.voiceStudioConfigured);
    setMedia(m.filter((x: any) => x.kind === 'video'));
    setBatches(b);
    setActiveId((prev) => prev || b[0]?.id || '');
  }

  useEffect(() => {
    void refresh().catch((e) => notify((e as Error).message));
    const timer = setInterval(() => void refresh().catch(() => {}), 2500);
    return () => clearInterval(timer);
  }, []);

  const active = batches.find((b) => b.id === activeId) || null;

  async function handleMultiUpload(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, 50);
    const ctrl = new AbortController();
    uploadAbort.current = ctrl;
    setBusy(`Uploading ${list.length} video(s)…`);
    const uploadedIds: string[] = [];
    try {
      for (let i = 0; i < list.length; i++) {
        setUploadBatchLabel(`File ${i + 1} of ${list.length}`);
        const m = await upload(list[i], { signal: ctrl.signal, onProgress: setUploadState });
        uploadedIds.push(m.id);
      }
      await refresh();
      setSelectedIds((prev) => [...new Set([...prev, ...uploadedIds])].slice(0, 50));
      notify(`Uploaded ${uploadedIds.length} video(s).`);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify((e as Error).message);
      else notify(`Upload cancelled (${uploadedIds.length} uploaded).`);
      if (uploadedIds.length) {
        await refresh();
        setSelectedIds((prev) => [...new Set([...prev, ...uploadedIds])].slice(0, 50));
      }
    } finally {
      uploadAbort.current = null;
      setUploadState(null);
      setUploadBatchLabel('');
      setBusy('');
    }
  }

  function toggleId(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 50 ? [...prev, id] : prev,
    );
  }

  async function startBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedIds.length) {
      notify('Select 1 to 50 videos first.');
      return;
    }
    if (!consent) {
      notify('Confirm voice ownership/permission before processing.');
      return;
    }
    setBusy('Starting batch…');
    try {
      const created = await api(
        '/voice-studio/batches',
        json('POST', {
          mediaIds: selectedIds,
          presetId,
          backend,
          customPitchRatio: customPitch ? Number(customPitch) : undefined,
          consentConfirmed: true,
        }),
      );
      await refresh();
      setActiveId(created.id);
      notify(`Queued ${created.items.length} video(s) for voice change.`);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function action(verb: 'pause' | 'resume' | 'delete') {
    if (!active) return;
    try {
      if (verb === 'delete') {
        await api(`/voice-studio/batches/${active.id}`, json('DELETE'));
        setActiveId('');
      } else {
        await api(`/voice-studio/batches/${active.id}/${verb}`, json('POST'));
      }
      await refresh();
    } catch (e) {
      notify((e as Error).message);
    }
  }

  return (
    <section className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">1 TO 50 VIDEOS · LOSSLESS VIDEO COPY</p>
          <h1>Voice Studio</h1>
          <p>
            Keep every video frame <strong>100% identical</strong> (<code>-c:v copy</code>) while transforming the spoken voice
            across 1 to 50 videos. Supports instant local FFmpeg voice characters and optional{' '}
            <strong>VoiceStudio</strong> neural cloning.
          </p>
        </div>
        <label className="secondary upload-trigger">
          <Upload size={16} /> {busy || 'Upload 1–50 videos'}
          <input
            type="file"
            multiple
            accept="video/*,.mkv"
            hidden
            disabled={!!busy}
            onChange={(e) => void handleMultiUpload(e.target.files)}
          />
        </label>
      </div>

      {uploadState && (
        <UploadProgressCard
          progress={uploadState}
          batchLabel={uploadBatchLabel}
          onCancel={() => uploadAbort.current?.abort()}
        />
      )}

      <div className="studio-split">
        <form className="batch-form studio-form" onSubmit={(e) => void startBatch(e)}>
          <h2>1. Batch Setup ({selectedIds.length}/50)</h2>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <button type="button" className="secondary" onClick={() => setSelectedIds(media.slice(0, 50).map((m) => m.id))}>
              Select up to 50
            </button>
            <button type="button" className="secondary" onClick={() => setSelectedIds([])}>
              Clear
            </button>
          </div>
          <div style={{ maxHeight: 210, overflow: 'auto', display: 'grid', gap: 6, marginBottom: 14 }}>
            {media.length === 0 ? (
              <p className="field-note">Upload videos above to get started.</p>
            ) : (
              media.map((m) => (
                <label key={m.id} className="check-row" style={{ padding: '6px 8px', borderRadius: 6, background: 'rgba(255,255,255,0.025)' }}>
                  <input type="checkbox" checked={selectedIds.includes(m.id)} onChange={() => toggleId(m.id)} />
                  <span>{m.name}</span>
                </label>
              ))
            )}
          </div>

          <label>
            Target voice preset
            <select aria-label="Voice preset" value={presetId} onChange={(e) => setPresetId(e.target.value)}>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>{p.label} — {p.description}</option>
              ))}
            </select>
          </label>
          <label>
            Engine backend
            <select value={backend} onChange={(e) => setBackend(e.target.value)}>
              <option value="local-ffmpeg">Local FFmpeg formant/pitch (instant, no GPU)</option>
              <option value="voicestudio" disabled={!vsConfigured}>
                VoiceStudio local API {vsConfigured ? '(configured)' : '(set VOICESTUDIO_URL in .env)'}
              </option>
            </select>
          </label>
          <label>
            Optional custom pitch multiplier (0.65–1.50)
            <input
              type="number"
              step="0.02"
              min="0.65"
              max="1.5"
              placeholder="Leave blank for preset default"
              value={customPitch}
              onChange={(e) => setCustomPitch(e.target.value)}
            />
          </label>
          <label className="check-row" style={{ margin: '10px 0 14px', padding: 10, borderRadius: 8, border: '1px solid rgba(255,255,255,0.08)' }}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I own or have explicit permission to modify/replace the voice in all selected videos.</span>
          </label>
          <button className="primary wide" disabled={!!busy || !selectedIds.length || !consent}>
            <AudioLines size={16} /> Change Voice ({selectedIds.length} video{selectedIds.length === 1 ? '' : 's'})
          </button>
        </form>

        <div>
          <div className="section-heading">
            <h2>2. Voice Batches <span>{batches.length}</span></h2>
            {batches.length > 0 && (
              <select aria-label="Select voice batch" value={activeId} onChange={(e) => setActiveId(e.target.value)}>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.items?.length || 0} video(s) · {b.presetId} · {b.status}
                  </option>
                ))}
              </select>
            )}
          </div>

          {!active ? (
            <div className="queue-empty">Select 1–50 videos and start a batch to preview and download voiced clips.</div>
          ) : (
            <div className="settings-card">
              <header className="pipeline-header">
                <div>
                  <h3>{active.presetId} · {active.items.length} video(s)</h3>
                  <p className="field-note">{active.message}</p>
                </div>
                <div className="range-actions">
                  <span className={`job-state ${active.status}`}>{active.status}</span>
                  {active.status === 'running' ? (
                    <button type="button" className="secondary" onClick={() => void action('pause')}>
                      <Pause size={14} /> Pause
                    </button>
                  ) : (
                    <>
                      <button type="button" className="secondary" onClick={() => void action('resume')}>
                        <Play size={14} /> Retry / Resume
                      </button>
                      <a className="primary" href={`/api/voice-studio/batches/${active.id}/bundle`} download>
                        <Download size={14} /> Download ZIP
                      </a>
                      <button type="button" className="secondary" onClick={() => void action('delete')}>
                        <Trash2 size={14} /> Delete
                      </button>
                    </>
                  )}
                </div>
              </header>

              <div className="voice-list">
                {active.items.map((item: any) => (
                  <div className="voice-row" key={item.mediaId}>
                    <div>
                      <strong>#{item.index} · {item.name}</strong>
                      <p className="field-note" style={{ margin: 0 }}>
                        {item.duration?.toFixed(1)}s · {item.engine || 'queued'}
                        {item.error ? ` · ${item.error}` : ''}
                      </p>
                    </div>
                    <div className="range-actions">
                      <span className={`job-state ${item.status}`}>{item.status}</span>
                      {item.outName && (
                        <>
                          <audio controls preload="none" style={{ height: 32 }} src={`/api/voice-studio/batches/${active.id}/files/${encodeURIComponent(item.outName)}?preview=1`} />
                          <a className="secondary" href={`/api/voice-studio/batches/${active.id}/files/${encodeURIComponent(item.outName)}`} download>
                            <Download size={13} /> MP4
                          </a>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
