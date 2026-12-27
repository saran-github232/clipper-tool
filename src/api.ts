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

export async function upload(file: File) {
  return api('/media', {
    method: 'POST',
    headers: {
      'X-File-Name': encodeURIComponent(file.name),
      'Content-Type': 'application/octet-stream',
    },
    body: file,
  });
}
