import React, { useEffect, useState } from 'react';
import { Clapperboard, Download, Play, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { api, json, notify } from './api';
import { FRAME_PRESETS } from '../shared/frame-presets.mjs';
import { PrecisionScrubber } from './components/precision-scrubber';

function S2VPreviewPlayer({ src, duration }: { src: string; duration: number }) {
  const ref = React.useRef<HTMLVideoElement>(null);
  const [t, setT] = useState(0);
  return (
    <>
      <video
        ref={ref}
        controls
        style={{ width: '100%', maxHeight: 420, borderRadius: 8, background: '#000' }}
        src={src}
        onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onSeeked={(e) => setT(e.currentTarget.currentTime)}
      />
      <PrecisionScrubber videoRef={ref} duration={duration} currentTime={t} onSeek={setT} enableGlobalKeys />
    </>
  );
}

export default function ScriptToVideoStudio() {
  const [templates, setTemplates] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [title, setTitle] = useState('');
  const [script, setScript] = useState('');
  const [styleLock, setStyleLock] = useState('Clean cinematic editorial lighting, rich contrast');
  const [frameId, setFrameId] = useState('9:16');
  const [templateId, setTemplateId] = useState('editorial-vox');
  const [useAiImages, setUseAiImages] = useState(true);
  const [busy, setBusy] = useState('');

  async function refresh() {
    const [t, p] = await Promise.all([api('/motion-templates'), api('/script-to-video/projects')]);
    setTemplates(t);
    setProjects(p);
    setSelectedId((prev) => prev || p[0]?.id || '');
  }

  useEffect(() => {
    void refresh().catch((e) => notify((e as Error).message));
    const timer = setInterval(() => void refresh().catch(() => {}), 2500);
    return () => clearInterval(timer);
  }, []);

  const active = projects.find((p) => p.id === selectedId) || null;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!script.trim()) return;
    setBusy('Planning scenes…');
    try {
      const created = await api(
        '/script-to-video/projects',
        json('POST', { title: title || 'Untitled Story', script, styleLock, frameId, templateId, useAiImages }),
      );
      await refresh();
      setSelectedId(created.id);
      notify(`Planned ${created.scenes.length} scene(s) via ${created.provider}.`);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function updateScene(sceneId: string, patch: Record<string, unknown>) {
    if (!active) return;
    try {
      await api(`/script-to-video/projects/${active.id}/scenes/${sceneId}`, json('PATCH', patch));
      await refresh();
    } catch (e) {
      notify((e as Error).message);
    }
  }

  async function regenScene(sceneId: string, forceMotion = false) {
    if (!active) return;
    setBusy('Generating scene…');
    try {
      await api(`/script-to-video/projects/${active.id}/scenes/${sceneId}/generate`, json('POST', { forceMotion }));
      await refresh();
      notify('Scene clip generated.');
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function assemble() {
    if (!active) return;
    try {
      await api(`/script-to-video/projects/${active.id}/render`, json('POST'));
      await refresh();
      notify('Assembling final video…');
    } catch (e) {
      notify((e as Error).message);
    }
  }

  async function remove() {
    if (!active) return;
    try {
      await api(`/script-to-video/projects/${active.id}`, json('DELETE'));
      setSelectedId('');
      await refresh();
    } catch (e) {
      notify((e as Error).message);
    }
  }

  return (
    <section className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">GOOGLE FLOW–STYLE STUDIO</p>
          <h1>Script to Video</h1>
          <p>
            Turn any script into an ordered storyboard using Gemini models (<code>gemini-2.5-flash</code> +{' '}
            <code>gemini-2.5-flash-image</code>), with instant local HyperFrames/GSAP motion-graphic fallbacks when offline.
          </p>
        </div>
      </div>

      <div className="studio-split">
        <form className="batch-form studio-form" onSubmit={(e) => void create(e)}>
          <h2>1. Write Script</h2>
          <label>
            Project title
            <input
              maxLength={120}
              placeholder="e.g., How Local AI Video Tools Work"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            Script / narration (each sentence or paragraph becomes a scene)
            <textarea
              aria-label="Script text"
              rows={8}
              required
              placeholder="Write or paste your video script here..."
              value={script}
              onChange={(e) => setScript(e.target.value)}
            />
          </label>
          <label>
            Visual style lock
            <input maxLength={240} value={styleLock} onChange={(e) => setStyleLock(e.target.value)} />
          </label>
          <div className="two-col">
            <label>
              Aspect ratio
              <select value={frameId} onChange={(e) => setFrameId(e.target.value)}>
                {FRAME_PRESETS.map((f) => (
                  <option key={f.id} value={f.id}>{f.id} · {f.title}</option>
                ))}
              </select>
            </label>
            <label>
              Motion template fallback
              <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="check-row">
            <input type="checkbox" checked={useAiImages} onChange={(e) => setUseAiImages(e.target.checked)} />
            <span>Try Gemini image generation first (auto-falls back to local HyperFrames/GSAP motion if no key/quota)</span>
          </label>
          <button className="primary wide" disabled={!!busy}>
            <Sparkles size={16} /> {busy || 'Plan Storyboard Scenes'}
          </button>
        </form>

        <div>
          <div className="section-heading">
            <h2>2. Storyboard &amp; Render <span>{projects.length}</span></h2>
            {projects.length > 0 && (
              <select aria-label="Select script project" value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.title} · {p.status}</option>
                ))}
              </select>
            )}
          </div>

          {!active ? (
            <div className="queue-empty">Paste a script on the left to build your storyboard scenes.</div>
          ) : (
            <div className="settings-card">
              <header className="pipeline-header">
                <div>
                  <h3>{active.title}</h3>
                  <p className="field-note">{active.message} · Provider: <strong>{active.provider}</strong></p>
                </div>
                <div className="range-actions">
                  <span className={`job-state ${active.status}`}>{active.status}</span>
                  <button
                    type="button"
                    className="primary"
                    disabled={['generating', 'assembling'].includes(active.status)}
                    onClick={() => void assemble()}
                  >
                    <Clapperboard size={15} /> Assemble Final Video
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={['generating', 'assembling'].includes(active.status)}
                    onClick={() => void remove()}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              </header>

              {active.output?.name && (
                <div style={{ margin: '14px 0', padding: 14, borderRadius: 12, background: '#07080b', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <S2VPreviewPlayer
                    src={`/api/script-to-video/projects/${active.id}/files/${active.output.name}?preview=1`}
                    duration={active.output.duration || 0}
                  />
                  <div className="range-actions" style={{ marginTop: 10 }}>
                    <a className="primary" href={`/api/script-to-video/projects/${active.id}/files/${active.output.name}`} download>
                      <Download size={14} /> Download MP4
                    </a>
                    <a className="secondary" href={`/api/script-to-video/projects/${active.id}/files/${active.output.subtitle}`} download>
                      SRT captions
                    </a>
                    {active.output.qa && (
                      <span className="pill-badge">QA {active.output.qa.score}</span>
                    )}
                  </div>
                </div>
              )}

              <div className="scene-grid">
                {active.scenes.map((scene: any) => (
                  <article className="scene-card" key={scene.id}>
                    <header>
                      <strong>#{scene.order} · {scene.title}</strong>
                      <span className={`job-state ${scene.status}`}>{scene.status}</span>
                    </header>
                    {scene.videoFile && (
                      <video
                        controls
                        preload="metadata"
                        src={`/api/script-to-video/projects/${active.id}/files/${scene.videoFile}?preview=1`}
                      />
                    )}
                    <label>
                      Narration
                      <textarea
                        rows={3}
                        defaultValue={scene.narration}
                        onBlur={(e) => void updateScene(scene.id, { narration: e.target.value })}
                      />
                    </label>
                    <label>
                      Visual prompt
                      <textarea
                        rows={2}
                        defaultValue={scene.visualPrompt}
                        onBlur={(e) => void updateScene(scene.id, { visualPrompt: e.target.value })}
                      />
                    </label>
                    <div className="two-col">
                      <label>
                        Duration (s)
                        <input
                          type="number"
                          min={3}
                          max={12}
                          defaultValue={scene.duration}
                          onBlur={(e) => void updateScene(scene.id, { duration: Number(e.target.value) })}
                        />
                      </label>
                      <label>
                        Camera
                        <select
                          value={scene.cameraMotion}
                          onChange={(e) => void updateScene(scene.id, { cameraMotion: e.target.value })}
                        >
                          <option value="zoom-in">Zoom in</option>
                          <option value="zoom-out">Zoom out</option>
                          <option value="pan-left">Pan left</option>
                          <option value="pan-right">Pan right</option>
                        </select>
                      </label>
                    </div>
                    <div className="range-actions">
                      <button type="button" className="secondary" disabled={!!busy} onClick={() => void regenScene(scene.id, false)}>
                        <RefreshCw size={13} /> Generate
                      </button>
                      <button type="button" className="secondary" disabled={!!busy} onClick={() => void regenScene(scene.id, true)}>
                        <Play size={13} /> Motion card
                      </button>
                    </div>
                    {scene.error && <p className="error-text">{scene.error}</p>}
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
