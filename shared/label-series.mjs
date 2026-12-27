/**
 * Computes sequential or fixed text labels for Trim Ranges, Merge Clips, and Auto Split.
 *
 * Examples with mode = 'series':
 *   "Part 1"  -> ["Part 1", "Part 2", "Part 3", ...]
 *   "Part 5"  -> ["Part 5", "Part 6", "Part 7", ...]
 *   "Episode" -> ["Episode 1", "Episode 2", "Episode 3", ...]
 *   "Ep {n}"  -> ["Ep 1", "Ep 2", "Ep 3", ...]
 */
export function parseSeriesTemplate(rawText = '', explicitStart) {
  const text = String(rawText || '').trim().slice(0, 100);
  if (!text) return null;

  // Explicit {part} or {n} placeholder
  if (/\{(part|n)\}/i.test(text)) {
    const start = Number.isFinite(Number(explicitStart)) && Number(explicitStart) >= 0 ? Math.floor(Number(explicitStart)) : 1;
    return { kind: 'placeholder', template: text, start };
  }

  // Trailing/last integer inside the text (e.g. "Part 1", "Clip 03", "Day 12 - Intro")
  const match = text.match(/^(.*?)(\d+)([^\d]*)$/);
  if (match) {
    const [, prefix, digits, suffix] = match;
    const detected = Number(digits);
    const start = Number.isFinite(Number(explicitStart)) && explicitStart !== '' && explicitStart !== null && explicitStart !== undefined
      ? Math.max(0, Math.floor(Number(explicitStart)))
      : detected;
    const padWidth = digits.length > 1 && digits.startsWith('0') ? digits.length : 0;
    return { kind: 'number', prefix, suffix, start, padWidth };
  }

  // No number found — append " 1", " 2", " 3"...
  const start = Number.isFinite(Number(explicitStart)) && explicitStart !== '' && explicitStart !== null && explicitStart !== undefined
    ? Math.max(0, Math.floor(Number(explicitStart)))
    : 1;
  return { kind: 'append', base: text, start };
}

export function resolveClipLabel({
  text = '',
  mode = 'series',
  index = 0, // 0-based clip index
  startNumber,
  customLabel = '',
} = {}) {
  const cleanText = String(text || '').trim().slice(0, 100);
  if (mode === 'custom') {
    return String(customLabel || '').trim().slice(0, 100);
  }
  if (!cleanText) return '';
  if (mode === 'fixed') return cleanText;

  const parsed = parseSeriesTemplate(cleanText, startNumber);
  if (!parsed) return '';
  const num = parsed.start + Math.max(0, index);
  const formatted = parsed.padWidth ? String(num).padStart(parsed.padWidth, '0') : String(num);
  if (parsed.kind === 'placeholder') return parsed.template.replace(/\{(part|n)\}/gi, formatted);
  if (parsed.kind === 'number') return `${parsed.prefix}${formatted}${parsed.suffix}`;
  return `${parsed.base} ${formatted}`;
}

export function buildLabelPreview({ text = '', mode = 'series', count = 3, startNumber, customLabels = [] } = {}) {
  const total = Math.max(0, Math.min(200, Number(count) || 0));
  return Array.from({ length: total }, (_, i) =>
    resolveClipLabel({
      text,
      mode,
      index: i,
      startNumber,
      customLabel: customLabels[i] || '',
    }),
  );
}
