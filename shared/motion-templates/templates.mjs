// Distilled motion & visual grammar presets inspired by:
// hyperframes, bang-motion, cinetic, vox-explainer-skill, huashu-art-motion, p5.brush, claude-drawing-skill.

export const MOTION_TEMPLATES = [
  {
    id: 'minimal-part-header',
    name: 'Minimal Part Header',
    category: 'PART N Badge',
    description: 'Clean obsidian pill with crisp slide-in easing and series progress bar above the frame.',
    accent: '#34d399',
    bg: '#090b0f',
    fg: '#f4f6f8',
    font: 'Segoe UI, Inter, Arial, sans-serif',
    easing: 'power3.out',
    source: 'motionmaxxing',
  },
  {
    id: 'editorial-vox',
    name: 'Editorial Vox Explainer',
    category: 'Explainer Card',
    description: 'Warm archival paper grain feel, bold serif/sans headline sweep, yellow highlighter accent bar.',
    accent: '#facc15',
    bg: '#141310',
    fg: '#f7f4ec',
    font: 'Georgia, Times New Roman, serif',
    easing: 'power4.out',
    source: 'vox-explainer-skill',
  },
  {
    id: 'cinetic-dark',
    name: 'Cinetic Dark Opener',
    category: 'Title / Opener',
    description: 'High-contrast launch-film aesthetic with tight tracking, amber pulse line, and beat-locked reveal.',
    accent: '#f59e0b',
    bg: '#06070a',
    fg: '#ffffff',
    font: 'Segoe UI, Inter, Arial, sans-serif',
    easing: 'expo.out',
    source: 'cinetic',
  },
  {
    id: 'bang-kinetic',
    name: 'Bang Kinetic Typography',
    category: 'Kinetic Captions',
    description: 'Punchy energetic word-by-word pop-ins with skewed highlight cards and continuous camera drift.',
    accent: '#38bdf8',
    bg: '#0b1020',
    fg: '#f8fafc',
    font: 'Impact, Arial Black, sans-serif',
    easing: 'back.out(1.6)',
    source: 'bang-motion',
  },
  {
    id: 'watercolor-brush',
    name: 'Watercolor Brush Canvas',
    category: 'Artistic Backdrop',
    description: 'Organic hand-painted wash and subtle hatch accents inspired by p5.brush and huashu-art-motion.',
    accent: '#fb7185',
    bg: '#171216',
    fg: '#fef2f2',
    font: 'Georgia, serif',
    easing: 'sine.inOut',
    source: 'p5.brush + huashu-art-motion',
  },
  {
    id: 'bauhaus-grid',
    name: 'Bauhaus Geometric Grid',
    category: 'Artistic Backdrop',
    description: 'Bold architectural shapes, crisp primary accents, and asymmetric grid framing.',
    accent: '#ef4444',
    bg: '#0d0e12',
    fg: '#f3f4f6',
    font: 'Trebuchet MS, Arial, sans-serif',
    easing: 'power2.out',
    source: 'huashu-art-motion',
  },
  {
    id: 'ink-wash',
    name: 'Ink Wash Sketch',
    category: 'Artistic Backdrop',
    description: 'Subtle monochrome ink washes paired with delicate calligraphic divider lines.',
    accent: '#d4d4d8',
    bg: '#101012',
    fg: '#fafafa',
    font: 'Georgia, serif',
    easing: 'power2.inOut',
    source: 'claude-drawing-skill',
  },
];

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildMotionSceneHtml({
  templateId = 'minimal-part-header',
  width = 1080,
  height = 1920,
  title = 'PART 1',
  subtitle = 'Series Title',
  body = '',
  footer = 'Next: Part 2',
  duration = 4,
  transparent = false,
  progressRatio = 0.25,
} = {}) {
  const tpl = MOTION_TEMPLATES.find((t) => t.id === templateId) || MOTION_TEMPLATES[0];
  const pct = Math.max(0, Math.min(100, Math.round(progressRatio * 100)));
  const bgCss = transparent ? 'transparent' : `radial-gradient(circle at 20% 20%, ${tpl.accent}22 0%, ${tpl.bg} 55%, #050608 100%)`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${width}px; height: ${height}px; overflow: hidden;
    background: ${bgCss};
    color: ${tpl.fg};
    font-family: ${tpl.font};
  }
  .stage {
    position: relative; width: 100%; height: 100%;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: ${Math.round(height * 0.08)}px ${Math.round(width * 0.08)}px;
    text-align: center;
  }
  .accent-bar {
    width: ${Math.round(width * 0.22)}px; height: ${Math.max(6, Math.round(height * 0.005))}px;
    border-radius: 999px; background: ${tpl.accent}; margin-bottom: ${Math.round(height * 0.025)}px;
    transform-origin: center;
  }
  .pill {
    display: inline-flex; align-items: center; gap: 12px;
    padding: ${Math.round(height * 0.012)}px ${Math.round(width * 0.04)}px;
    border-radius: 999px; border: 2px solid ${tpl.accent}aa;
    background: ${tpl.bg}dd; color: ${tpl.fg};
    font-size: ${Math.max(26, Math.round(height * 0.032))}px;
    font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase;
  }
  .headline {
    margin-top: ${Math.round(height * 0.024)}px;
    font-size: ${Math.max(24, Math.round(height * 0.038))}px;
    font-weight: 700; line-height: 1.2; max-width: 92%;
    text-shadow: 0 6px 28px rgba(0,0,0,0.45);
  }
  .body {
    margin-top: ${Math.round(height * 0.018)}px;
    font-size: ${Math.max(18, Math.round(height * 0.022))}px;
    line-height: 1.5; max-width: 86%; color: ${tpl.fg}cc;
  }
  .footer {
    position: absolute; bottom: ${Math.round(height * 0.09)}px; left: 50%; transform: translateX(-50%);
    font-size: ${Math.max(16, Math.round(height * 0.019))}px;
    color: ${tpl.fg}bb; letter-spacing: 0.04em;
    padding: 8px 20px; border-radius: 999px; background: rgba(0,0,0,0.45);
  }
  .progress {
    position: absolute; top: ${Math.round(height * 0.04)}px; left: 10%; right: 10%;
    height: 6px; border-radius: 999px; background: rgba(255,255,255,0.14); overflow: hidden;
  }
  .progress-fill { height: 100%; width: ${pct}%; background: ${tpl.accent}; border-radius: 999px; }
  .decor {
    position: absolute; inset: 6%; border: 1px solid ${tpl.accent}33; border-radius: 28px; pointer-events: none;
  }
</style>
</head>
<body>
  <div class="stage" data-template="${escapeHtml(tpl.id)}" data-duration="${Number(duration)}">
    ${transparent ? '' : '<div class="decor"></div>'}
    <div class="progress"><div class="progress-fill" id="pfill"></div></div>
    <div class="accent-bar" id="bar"></div>
    <div class="pill" id="pill">${escapeHtml(title)}</div>
    ${subtitle ? `<div class="headline" id="headline">${escapeHtml(subtitle)}</div>` : ''}
    ${body ? `<div class="body" id="body">${escapeHtml(body)}</div>` : ''}
    ${footer ? `<div class="footer" id="footer">${escapeHtml(footer)}</div>` : ''}
  </div>
  <script>
    window.__clipperDuration = ${Number(duration)};
    window.__clipperSeek = function(t) {
      const p = Math.max(0, Math.min(1, t / Math.max(0.1, window.__clipperDuration)));
      const easeOut = (x) => 1 - Math.pow(1 - x, 3);
      const enter = easeOut(Math.min(1, t / 0.55));
      const exit = t > window.__clipperDuration - 0.35 ? Math.max(0, (window.__clipperDuration - t) / 0.35) : 1;
      const alpha = Math.min(enter, exit);
      const pill = document.getElementById('pill');
      const bar = document.getElementById('bar');
      const head = document.getElementById('headline');
      const body = document.getElementById('body');
      const foot = document.getElementById('footer');
      if (pill) { pill.style.opacity = alpha; pill.style.transform = 'translateY(' + ((1 - enter) * 32) + 'px) scale(' + (0.94 + enter * 0.06) + ')'; }
      if (bar) { bar.style.opacity = alpha; bar.style.transform = 'scaleX(' + (0.1 + enter * 0.9) + ')'; }
      if (head) { head.style.opacity = Math.min(exit, easeOut(Math.max(0, (t - 0.12) / 0.55))); head.style.transform = 'translateY(' + ((1 - easeOut(Math.max(0, (t - 0.12) / 0.55))) * 24) + 'px)'; }
      if (body) { body.style.opacity = Math.min(exit, easeOut(Math.max(0, (t - 0.25) / 0.6))); }
      if (foot) { foot.style.opacity = Math.min(exit, easeOut(Math.max(0, (t - 0.3) / 0.5))); }
      const pf = document.getElementById('pfill');
      if (pf) pf.style.width = Math.min(100, ${pct} + p * 8) + '%';
    };
    window.__clipperSeek(0.8);
  </script>
</body>
</html>`;
}
