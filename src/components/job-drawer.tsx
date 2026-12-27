import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../api';

type QueueItem = { id: string; kind: string; title: string; status: string; message?: string };

export function JobQueueDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [items, setItems] = useState<QueueItem[]>([]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const load = async () => {
      const [jobs, pipelines, scripts, voices] = await Promise.all([
        api('/jobs').catch(() => []),
        api('/agents/pipelines').catch(() => []),
        api('/script-to-video/projects').catch(() => []),
        api('/voice-studio/batches').catch(() => []),
      ]);
      if (!alive) return;
      const merged: QueueItem[] = [
        ...jobs.slice(0, 6).map((j: any) => ({ id: 'j-' + j.id, kind: 'Batch Clip', title: j.name, status: j.status, message: j.message })),
        ...pipelines.slice(0, 6).map((p: any) => ({ id: 'p-' + p.id, kind: 'Agent Pipeline', title: p.mediaName, status: p.status, message: p.message })),
        ...scripts.slice(0, 6).map((s: any) => ({ id: 's-' + s.id, kind: 'Script to Video', title: s.title, status: s.status, message: s.message })),
        ...voices.slice(0, 6).map((v: any) => ({ id: 'v-' + v.id, kind: 'Voice Batch', title: `${v.items?.length || 0} video(s) · ${v.presetId}`, status: v.status, message: v.message })),
      ];
      setItems(merged);
    };
    void load();
    const t = setInterval(() => void load(), 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-label="Global job queue" onClick={onClose}>
      <aside className="job-drawer" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Activity &amp; Queue</h2>
          <button type="button" className="secondary" onClick={onClose} aria-label="Close queue drawer">
            <X size={16} />
          </button>
        </header>
        {items.length === 0 ? (
          <p className="field-note">No jobs yet. Renders, Script-to-Video projects, and Voice batches appear here.</p>
        ) : (
          items.map((item) => (
            <div className="drawer-item" key={item.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="pill-badge muted">{item.kind}</span>
                <span className={`job-state ${item.status}`}>{item.status}</span>
              </div>
              <strong style={{ fontSize: 13 }}>{item.title}</strong>
              {item.message && <small>{item.message}</small>}
            </div>
          ))
        )}
      </aside>
    </div>
  );
}
