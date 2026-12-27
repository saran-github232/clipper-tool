import React from 'react';
import { Upload, X } from 'lucide-react';
import type { UploadProgressInfo } from '../api';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${Math.round(bytes)} B`;
}

export function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds < 1) return '<1s';
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.ceil(seconds % 60);
  if (m < 60) return `${m}m ${String(s).padStart(2, '0')}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${String(m % 60).padStart(2, '0')}m`;
}

export function UploadProgressCard({
  progress,
  onCancel,
  batchLabel,
}: {
  progress: UploadProgressInfo;
  onCancel?: () => void;
  batchLabel?: string;
}) {
  const isProcessing = progress.stage === 'processing';
  return (
    <div className="upload-progress-card" role="status" aria-live="polite" aria-label="Footage upload progress">
      <div className="upload-progress-head">
        <div className="upload-progress-title">
          <Upload size={16} />
          <div>
            <strong>{progress.fileName}</strong>
            <span>
              {batchLabel ? `${batchLabel} · ` : ''}
              {isProcessing ? 'Verifying video metadata (FFprobe)…' : 'Uploading to local studio…'}
            </span>
          </div>
        </div>
        <div className="upload-progress-right">
          <span className="upload-percent">{isProcessing ? '100%' : `${progress.percent.toFixed(1)}%`}</span>
          {onCancel && !isProcessing && (
            <button type="button" className="upload-cancel-btn" onClick={onCancel} aria-label="Cancel upload">
              <X size={14} /> Cancel
            </button>
          )}
        </div>
      </div>

      <div className="upload-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.percent)}>
        <div
          className={`upload-fill ${isProcessing ? 'processing' : ''}`}
          style={{ width: `${isProcessing ? 100 : Math.max(1.5, progress.percent)}%` }}
        />
      </div>

      <div className="upload-metrics">
        <span>
          <strong>{formatBytes(progress.loaded)}</strong> / {formatBytes(progress.total)}
        </span>
        <span>
          Speed: <strong>{progress.speedBytesPerSec > 0 ? `${formatBytes(progress.speedBytesPerSec)}/s` : 'Calculating…'}</strong>
        </span>
        <span>
          {isProcessing ? 'Almost ready' : <>ETA: <strong>{formatEta(progress.etaSeconds)}</strong></>}
        </span>
      </div>
    </div>
  );
}
