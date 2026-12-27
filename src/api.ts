export type UploadProgressInfo = {
  fileName: string;
  loaded: number;
  total: number;
  percent: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  stage: 'uploading' | 'processing';
};

export async function api(url: string, options: RequestInit = {}) {
  const response = await fetch('/api' + url, options);
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(`Server returned an unexpected response (${response.status}). Restart Clipper and reopen this page.`);
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

export const json = (method: string, body?: unknown) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export function notify(message: string, options?: { description?: string }) {
  window.dispatchEvent(
    new CustomEvent('clipper-notice', {
      detail: [message, options?.description].filter(Boolean).join(': '),
    }),
  );
}

export function upload(
  file: File,
  options?: {
    onProgress?: (info: UploadProgressInfo) => void;
    signal?: AbortSignal;
  },
): Promise<any> {
  if (!options?.onProgress && !options?.signal) {
    return api('/media', {
      method: 'POST',
      headers: {
        'X-File-Name': encodeURIComponent(file.name),
        'Content-Type': 'application/octet-stream',
      },
      body: file,
    });
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const startTime = performance.now();
    let lastTime = startTime;
    let lastLoaded = 0;
    let smoothedSpeed = 0;

    const emit = (loaded: number, total: number, stage: 'uploading' | 'processing') => {
      const now = performance.now();
      const dt = (now - lastTime) / 1000;
      if (dt >= 0.15 || loaded === total || stage === 'processing') {
        const instantSpeed = dt > 0 ? Math.max(0, (loaded - lastLoaded) / dt) : smoothedSpeed;
        smoothedSpeed = smoothedSpeed > 0 ? smoothedSpeed * 0.65 + instantSpeed * 0.35 : instantSpeed;
        lastTime = now;
        lastLoaded = loaded;
      }
      const overallElapsed = (now - startTime) / 1000;
      const effectiveSpeed = smoothedSpeed > 0 ? smoothedSpeed : overallElapsed > 0 ? loaded / overallElapsed : 0;
      const percent = total > 0 ? Math.min(100, (loaded / total) * 100) : 0;
      const remaining = Math.max(0, total - loaded);
      const etaSeconds = stage === 'uploading' && effectiveSpeed > 0 ? remaining / effectiveSpeed : null;
      options?.onProgress?.({
        fileName: file.name,
        loaded,
        total,
        percent,
        speedBytesPerSec: effectiveSpeed,
        etaSeconds,
        stage,
      });
    };

    const onAbort = () => xhr.abort();
    options?.signal?.addEventListener('abort', onAbort, { once: true });

    xhr.open('POST', '/api/media');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');

    xhr.upload.onprogress = (e) => {
      const total = e.lengthComputable && e.total > 0 ? e.total : file.size;
      emit(Math.min(e.loaded, total), total, 'uploading');
    };
    xhr.upload.onload = () => {
      emit(file.size, file.size, 'processing');
    };

    xhr.onload = () => {
      options?.signal?.removeEventListener('abort', onAbort);
      const contentType = xhr.getResponseHeader('content-type') || '';
      if (!contentType.includes('application/json')) {
        reject(new Error(`Server returned an unexpected response (${xhr.status}). Restart Clipper and reopen this page.`));
        return;
      }
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(new Error(data.error || 'Upload failed.'));
      } catch {
        reject(new Error('Could not parse server upload response.'));
      }
    };

    xhr.onerror = () => {
      options?.signal?.removeEventListener('abort', onAbort);
      reject(new Error('Network error while uploading footage. Check that Clipper is running.'));
    };

    xhr.onabort = () => {
      options?.signal?.removeEventListener('abort', onAbort);
      reject(Object.assign(new Error('Upload cancelled.'), { name: 'AbortError' }));
    };

    emit(0, file.size, 'uploading');
    xhr.send(file);
  });
}
