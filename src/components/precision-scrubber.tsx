import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Pause, Play } from 'lucide-react';

const formatTime = (sec: number) => {
  const ms = Math.round(Math.max(0, sec || 0) * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor(ms / 60000) % 60).padStart(2, '0');
  const s = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
  return `${h}:${m}:${s}.${String(ms % 1000).padStart(3, '0')}`;
};

const formatShort = (sec: number) => {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
};

export function PrecisionScrubber({
  videoRef,
  duration,
  currentTime,
  onSeek,
  compact = false,
  enableGlobalKeys = false,
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  duration: number;
  currentTime: number;
  onSeek?: (time: number) => void;
  compact?: boolean;
  enableGlobalKeys?: boolean;
}) {
  const [fineWindow, setFineWindow] = useState<number>(120); // ±2 min default fine window
  const [anchor, setAnchor] = useState<number>(currentTime);
  const [draggingFine, setDraggingFine] = useState(false);
  const [hoverFull, setHoverFull] = useState<{ pct: number; time: number } | null>(null);
  const [hoverFine, setHoverFine] = useState<{ pct: number; time: number } | null>(null);
  const [paused, setPaused] = useState(true);
  const lastSeekAt = useRef(0);
  const pendingSeek = useRef<number | null>(null);
  const rafId = useRef<number | null>(null);

  const safeDur = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeCur = Math.max(0, Math.min(safeDur || 0, currentTime || 0));

  useEffect(() => {
    if (!draggingFine) {
      setAnchor(safeCur);
    }
  }, [safeCur, draggingFine]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const sync = () => setPaused(v.paused);
    sync();
    v.addEventListener('play', sync);
    v.addEventListener('pause', sync);
    v.addEventListener('ended', sync);
    return () => {
      v.removeEventListener('play', sync);
      v.removeEventListener('pause', sync);
      v.removeEventListener('ended', sync);
    };
  }, [videoRef.current]);

  // Smooth throttled seeking so slow dragging updates video frames responsively without stalling decoding.
  function seekTo(target: number, immediate = false) {
    const v = videoRef.current;
    if (!v || !safeDur) return;
    const clamped = Math.max(0, Math.min(safeDur, target));
    const apply = (val: number) => {
      lastSeekAt.current = performance.now();
      try {
        v.currentTime = val;
      } catch {
        // Video metadata not ready yet.
      }
      onSeek?.(val);
    };
    if (immediate) {
      if (rafId.current) cancelAnimationFrame(rafId.current);
      rafId.current = null;
      pendingSeek.current = null;
      apply(clamped);
      return;
    }
    pendingSeek.current = clamped;
    if (rafId.current) return;
    rafId.current = requestAnimationFrame(() => {
      rafId.current = null;
      const now = performance.now();
      if (pendingSeek.current !== null && now - lastSeekAt.current >= 45) {
        const val = pendingSeek.current;
        pendingSeek.current = null;
        apply(val);
      } else if (pendingSeek.current !== null) {
        const val = pendingSeek.current;
        setTimeout(() => {
          if (pendingSeek.current === val) {
            pendingSeek.current = null;
            apply(val);
          }
        }, 45);
      }
    });
  }

  function step(delta: number) {
    const v = videoRef.current;
    const base = v && Number.isFinite(v.currentTime) ? v.currentTime : safeCur;
    seekTo(base + delta, true);
  }

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  }

  function handleKey(e: React.KeyboardEvent | KeyboardEvent) {
    if (e.defaultPrevented) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag)) return;
    if ((e.target as HTMLElement | null)?.isContentEditable) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      step(e.ctrlKey || e.metaKey ? -60 : e.shiftKey ? -1 : -5);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      step(e.ctrlKey || e.metaKey ? 60 : e.shiftKey ? 1 : 5);
    } else if (e.key === ' ') {
      e.preventDefault();
      togglePlay();
    }
  }

  useEffect(() => {
    if (!enableGlobalKeys || !safeDur) return;
    const listener = (e: KeyboardEvent) => handleKey(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [enableGlobalKeys, safeDur, safeCur]);

  const showFineBar = !compact && safeDur > 45;
  const fineStart = Math.max(0, Math.min(Math.max(0, safeDur - fineWindow * 2), anchor - fineWindow));
  const fineEnd = Math.min(safeDur, fineStart + fineWindow * 2);
  const fineSpan = Math.max(1, fineEnd - fineStart);
  const fullPct = safeDur > 0 ? (safeCur / safeDur) * 100 : 0;
  const finePct = Math.max(0, Math.min(100, ((safeCur - fineStart) / fineSpan) * 100));

  function updateHoverFromBar(e: React.PointerEvent<HTMLInputElement>, min: number, max: number, setter: (v: { pct: number; time: number } | null) => void) {
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    setter({ pct: pct * 100, time: min + pct * (max - min) });
  }

  if (!safeDur) return null;

  return (
    <div
      className={`precision-scrubber ${compact ? 'compact' : ''}`}
      tabIndex={0}
      onKeyDown={(e) => { if (!enableGlobalKeys) handleKey(e); }}
      aria-label="Precision video scrubber"
    >
      {/* Full-video smooth drag bar */}
      <div className="scrub-row">
        <div className="scrub-label">
          <span>Full timeline</span>
          <span className="scrub-time">{formatTime(safeCur)} / {formatTime(safeDur)}</span>
        </div>
        <div className="scrub-track-wrap">
          {hoverFull && (
            <span className="scrub-tooltip" style={{ left: `${hoverFull.pct}%` }}>
              {formatShort(hoverFull.time)}
            </span>
          )}
          <input
            type="range"
            className="scrub-slider"
            aria-label="Full video scrub bar"
            min={0}
            max={safeDur}
            step={0.1}
            value={safeCur}
            style={{ background: `linear-gradient(to right, var(--accent) ${fullPct}%, rgba(255,255,255,0.14) ${fullPct}%)` }}
            onPointerMove={(e) => updateHoverFromBar(e, 0, safeDur, setHoverFull)}
            onPointerLeave={() => setHoverFull(null)}
            onChange={(e) => seekTo(Number(e.target.value), false)}
            onPointerUp={(e) => seekTo(Number((e.target as HTMLInputElement).value), true)}
          />
        </div>
      </div>

      {/* Zoomed fine-scrub bar for long videos (1-2 min window so dragging moves slowly!) */}
      {showFineBar && (
        <div className="scrub-row">
          <div className="scrub-label">
            <span>
              Fine scrub · <strong>{formatShort(fineStart)}</strong> to <strong>{formatShort(fineEnd)}</strong>
            </span>
            <div className="fine-window-pills" role="group" aria-label="Fine scrub zoom window">
              {[
                [30, '±30s'],
                [120, '±2m'],
                [300, '±5m'],
              ].map(([sec, label]) => (
                <button
                  key={sec}
                  type="button"
                  className={fineWindow === sec ? 'fine-pill active' : 'fine-pill'}
                  onClick={() => { setFineWindow(Number(sec)); setAnchor(safeCur); }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="scrub-track-wrap">
            {hoverFine && (
              <span className="scrub-tooltip" style={{ left: `${hoverFine.pct}%` }}>
                {formatTime(hoverFine.time)}
              </span>
            )}
            <input
              type="range"
              className="scrub-slider fine"
              aria-label="Fine precision scrub bar"
              min={fineStart}
              max={fineEnd}
              step={0.05}
              value={Math.max(fineStart, Math.min(fineEnd, safeCur))}
              style={{ background: `linear-gradient(to right, #38bdf8 ${finePct}%, rgba(255,255,255,0.14) ${finePct}%)` }}
              onPointerDown={() => setDraggingFine(true)}
              onPointerMove={(e) => updateHoverFromBar(e, fineStart, fineEnd, setHoverFine)}
              onPointerLeave={() => setHoverFine(null)}
              onChange={(e) => seekTo(Number(e.target.value), false)}
              onPointerUp={(e) => {
                const val = Number((e.target as HTMLInputElement).value);
                seekTo(val, true);
                setDraggingFine(false);
                setAnchor(val);
              }}
              onPointerCancel={() => setDraggingFine(false)}
            />
          </div>
        </div>
      )}

      {/* Arrow & step buttons */}
      <div className="scrub-controls">
        <div className="scrub-btn-group">
          {!compact && (
            <button type="button" className="scrub-btn" onClick={() => step(-60)} title="Back 1 minute (Ctrl+Left)" aria-label="Back 1 minute">
              <ChevronsLeft size={14} /> 1m
            </button>
          )}
          <button type="button" className="scrub-btn" onClick={() => step(-5)} title="Back 5 seconds (Left arrow)" aria-label="Back 5 seconds">
            <ChevronLeft size={14} /> 5s
          </button>
          {!compact && (
            <button type="button" className="scrub-btn" onClick={() => step(-1)} title="Back 1 second (Shift+Left)" aria-label="Back 1 second">
              -1s
            </button>
          )}
          <button type="button" className="scrub-btn play" onClick={togglePlay} aria-label={paused ? 'Play video' : 'Pause video'}>
            {paused ? <Play size={14} /> : <Pause size={14} />}
          </button>
          {!compact && (
            <button type="button" className="scrub-btn" onClick={() => step(1)} title="Forward 1 second (Shift+Right)" aria-label="Forward 1 second">
              +1s
            </button>
          )}
          <button type="button" className="scrub-btn" onClick={() => step(5)} title="Forward 5 seconds (Right arrow)" aria-label="Forward 5 seconds">
            5s <ChevronRight size={14} />
          </button>
          {!compact && (
            <button type="button" className="scrub-btn" onClick={() => step(60)} title="Forward 1 minute (Ctrl+Right)" aria-label="Forward 1 minute">
              1m <ChevronsRight size={14} />
            </button>
          )}
        </div>
        {!compact && (
          <span className="scrub-hint">← / → : 5s · Shift+←/→ : 1s · Ctrl+←/→ : 1m · Space : Play/Pause</span>
        )}
      </div>
    </div>
  );
}
