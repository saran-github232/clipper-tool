import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { redactSecrets } from './vault.mjs';

function sanitizeValue(value, secrets, depth = 0) {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactSecrets(value, secrets).slice(0, 1000);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => sanitizeValue(v, secrets, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (/token|secret|password|authorization|cookie|api.?key/i.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeValue(v, secrets, depth + 1);
      }
    }
    return out;
  }
  return redactSecrets(String(value), secrets).slice(0, 500);
}

export function createAuditLog({ dataDir, getSecrets = () => [] }) {
  const dir = path.join(dataDir, 'audit');
  const filePath = path.join(dir, 'events.jsonl');
  let queue = Promise.resolve();

  function record(event, details = {}, level = 'info') {
    const entry = {
      id: randomUUID(),
      ts: new Date().toISOString(),
      level: ['info', 'warn', 'error'].includes(level) ? level : 'info',
      event: String(event || 'event').slice(0, 80),
      details: sanitizeValue(details, getSecrets()),
    };
    const line = JSON.stringify(entry) + '\n';
    queue = queue
      .then(async () => {
        await mkdir(dir, { recursive: true });
        await appendFile(filePath, line, { encoding: 'utf8', mode: 0o600 });
      })
      .catch(() => {});
    return entry;
  }

  async function flush() {
    await queue;
  }

  async function list({ limit = 200, event, level, pipelineId } = {}) {
    await flush();
    let text = '';
    try {
      text = await readFile(filePath, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
    const max = Math.max(1, Math.min(1000, Number(limit) || 200));
    const entries = [];
    const lines = text.split('\n');
    for (let i = lines.length - 1; i >= 0 && entries.length < max; i--) {
      const line = lines[i].trim();
      if (!line) continue;
      try {
        const parsed = JSON.parse(line);
        if (event && parsed.event !== event) continue;
        if (level && parsed.level !== level) continue;
        if (pipelineId && parsed.details?.pipelineId !== pipelineId) continue;
        entries.push(parsed);
      } catch {
        // Ignore any truncated trailing line.
      }
    }
    return entries;
  }

  async function toCsv(filters = {}) {
    const rows = await list({ ...filters, limit: 1000 });
    const esc = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
    const header = ['timestamp', 'level', 'event', 'details'].join(',');
    const body = rows.map((r) => [r.ts, r.level, r.event, JSON.stringify(r.details)].map(esc).join(','));
    return [header, ...body].join('\n');
  }

  return { filePath, record, flush, list, toCsv };
}
