/**
 * Lightweight deterministic Hook & Pacing Scorer inspired by
 * Jakeschincariol/youtube-agent-skill and corbinsylk/analyzer-skill.
 */
export function scoreHook(text = '') {
  const clean = String(text || '').trim();
  if (!clean) return { score: 25, label: 'Missing', tips: ['Add an opening line or transcript to score the hook.'] };

  const first = clean.split(/[.!?\n]/)[0].trim();
  const words = first.split(/\s+/).filter(Boolean);
  let score = 50;
  const tips = [];

  if (words.length >= 5 && words.length <= 18) score += 12;
  else if (words.length > 26) { score -= 10; tips.push('Shorten the opening sentence for faster punch.'); }

  if (/\b(why|how|secret|mistake|truth|stop|never|always|actually|nobody|wait|what if|here's)\b/i.test(first)) {
    score += 14;
  } else {
    tips.push('Open with a curiosity trigger (why, how, mistake, truth, what if).');
  }

  if (/\d+/.test(first)) score += 8;
  if (/[?!]/.test(first)) score += 6;
  if (/^(hey guys|welcome back|hello everyone|in this video|today we)/i.test(first)) {
    score -= 18;
    tips.push('Cut generic intro greetings ("Hey guys", "In this video") — start at the hook.');
  }

  score = Math.max(0, Math.min(100, score));
  const label = score >= 80 ? 'Strong' : score >= 60 ? 'Good' : score >= 40 ? 'Average' : 'Weak';
  return { score, label, openingLine: first.slice(0, 120), tips };
}
