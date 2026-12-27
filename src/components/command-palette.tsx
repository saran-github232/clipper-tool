import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

const COMMANDS = [
  { label: 'Projects Home', hint: '/', path: '/' },
  { label: 'Script to Video (Google Flow-style)', hint: '/script-to-video', path: '/script-to-video' },
  { label: 'Batch Clips (Trim / Merge / Split)', hint: '/batch', path: '/batch' },
  { label: 'Voice Studio (1–50 Batch Voice Changer)', hint: '/voice-studio', path: '/voice-studio' },
  { label: 'Motion & Frames Lab + Sub-Agents', hint: '/motion-lab', path: '/motion-lab' },
  { label: 'Agents & QA Pipelines', hint: '/agents', path: '/agents' },
  { label: 'Photo Studio', hint: '/photo', path: '/photo' },
  { label: 'Settings & Integrations', hint: '/settings', path: '/settings' },
];

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  if (!open) return null;
  const filtered = COMMANDS.filter((c) => `${c.label} ${c.hint}`.toLowerCase().includes(query.toLowerCase().trim()));

  return (
    <div className="cmd-backdrop" role="dialog" aria-modal="true" aria-label="Command palette" onClick={onClose}>
      <div className="cmd-modal" onClick={(e) => e.stopPropagation()}>
        <input
          autoFocus
          placeholder="Jump to workspace, tool, or studio…"
          aria-label="Search commands"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'Enter' && filtered[0]) {
              navigate(filtered[0].path);
              onClose();
            }
          }}
        />
        <div className="cmd-list">
          {filtered.map((cmd) => (
            <button
              key={cmd.path}
              type="button"
              className="cmd-item"
              onClick={() => {
                navigate(cmd.path);
                onClose();
              }}
            >
              <span>{cmd.label}</span>
              <small style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                {cmd.hint} <ArrowRight size={12} />
              </small>
            </button>
          ))}
          {filtered.length === 0 && <p className="field-note" style={{ padding: 12 }}>No matching workspace.</p>}
        </div>
      </div>
    </div>
  );
}
