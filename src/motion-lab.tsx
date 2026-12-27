import React, { useEffect, useState } from 'react';
import { Bot, Sparkles, Wand2 } from 'lucide-react';
import { api, json, notify } from './api';

export default function MotionLab() {
  const [templates, setTemplates] = useState<any[]>([]);
  const [agents, setAgents] = useState<any[]>([]);
  const [hookText, setHookText] = useState('Why 90% of local creators waste 4 hours cutting a single podcast?');
  const [hookResult, setHookResult] = useState<any>(null);

  useEffect(() => {
    Promise.all([api('/motion-templates'), api('/agents/registry')])
      .then(([t, a]) => {
        setTemplates(t);
        setAgents(a);
      })
      .catch((e) => notify((e as Error).message));
  }, []);

  async function evaluateHook(e: React.FormEvent) {
    e.preventDefault();
    try {
      setHookResult(await api('/agents/score-hook', json('POST', { text: hookText })));
    } catch (err) {
      notify((err as Error).message);
    }
  }

  return (
    <section className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">FRAME ATTACHMENTS &amp; SKILLED SUB-AGENTS</p>
          <h1>Motion &amp; Frames Lab</h1>
          <p>
            Distilled motion templates from HyperFrames, GSAP, Cinetic, Bang Motion, Vox Explainer, Huashu Art Motion,
            p5.brush &amp; Claude Drawing Skill — plus your 5 trained Clipper sub-agents.
          </p>
        </div>
      </div>

      <div className="settings-card" style={{ marginBottom: 22 }}>
        <div className="section-heading">
          <h2><Sparkles size={17} /> Motion Templates ({templates.length})</h2>
        </div>
        <div className="template-grid">
          {templates.map((t) => (
            <article className="template-card" key={t.id}>
              <div
                className="template-preview-box"
                style={{ background: `radial-gradient(circle at 20% 20%, ${t.accent}2e 0%, ${t.bg} 70%)`, color: t.fg, fontFamily: t.font }}
              >
                <span className="template-preview-pill" style={{ border: `1px solid ${t.accent}`, background: `${t.bg}cc` }}>
                  PART 1
                </span>
                <small style={{ opacity: 0.8 }}>{t.easing} · {t.category}</small>
              </div>
              <header>
                <strong>{t.name}</strong>
                <span className="pill-badge muted">{t.category}</span>
              </header>
              <p className="field-note" style={{ margin: 0 }}>{t.description}</p>
              <small style={{ color: 'var(--text-muted)', fontSize: 11 }}>Inspired by: {t.source}</small>
            </article>
          ))}
        </div>
      </div>

      <div className="settings-card" style={{ marginBottom: 22 }}>
        <h2><Wand2 size={17} /> Opening Hook Scorer</h2>
        <p className="field-note">Inspired by <code>youtube-agent-skill</code> and <code>analyzer-skill</code>. Test your first 3-second line before rendering.</p>
        <form onSubmit={(e) => void evaluateHook(e)} className="studio-form" style={{ marginTop: 12 }}>
          <textarea rows={2} value={hookText} onChange={(e) => setHookText(e.target.value)} />
          <div className="range-actions" style={{ marginTop: 8 }}>
            <button className="primary">Score Hook</button>
            {hookResult && (
              <span className={`pill-badge ${hookResult.score >= 70 ? '' : 'amber'}`}>
                {hookResult.score}/100 · {hookResult.label}
              </span>
            )}
          </div>
          {hookResult?.tips?.length > 0 && (
            <ul className="field-note" style={{ marginTop: 8, paddingLeft: 18 }}>
              {hookResult.tips.map((tip: string) => <li key={tip}>{tip}</li>)}
            </ul>
          )}
        </form>
      </div>

      <div className="settings-card">
        <h2><Bot size={17} /> Trained Sub-Agent Registry ({agents.length})</h2>
        <div className="agent-card-grid">
          {agents.map((a) => (
            <article className="agent-card" key={a.id}>
              <header>
                <strong>{a.name}</strong>
                <span className="pill-badge">{a.status}</span>
              </header>
              <p className="field-note" style={{ margin: 0 }}>{a.role}</p>
              <div className="tag-row">
                {a.skillSources.map((s: string) => (
                  <span key={s} className="pill-badge muted">{s}</span>
                ))}
              </div>
              {a.skillPreview && (
                <details>
                  <summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--accent)' }}>View SKILL.md rules</summary>
                  <pre style={{ whiteSpace: 'pre-wrap', fontSize: 11, color: 'var(--text-secondary)', marginTop: 8 }}>{a.skillPreview}</pre>
                </details>
              )}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
