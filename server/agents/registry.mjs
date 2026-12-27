import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const skillsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'skills');

export const AGENT_DEFINITIONS = [
  {
    id: 'video-analyst-hook',
    name: 'Video Analyst & Hook Agent',
    role: 'Long-form classification, hook scoring (0–100), BPM/energy cues, chapters & EDLs',
    skillSources: ['youtube-agent-skill', 'analyzer-skill', 'librosa'],
    status: 'active',
  },
  {
    id: 'motion-frame-director',
    name: 'Motion & Frame Director Agent',
    role: 'GSAP/HyperFrames HTML-to-MP4 templates, kinetic captions, PART N headers, procedural art',
    skillSources: ['gsap-skills', 'hyperframes', 'bang-motion', 'cinetic', 'huashu-art-motion', 'p5.brush', 'claude-drawing-skill', 'reanimate'],
    status: 'active',
  },
  {
    id: 'script-to-video-producer',
    name: 'Script-to-Video Producer Agent',
    role: 'Storyboard breakdown, Gemini image/video generation, procedural fallback & assembly',
    skillSources: ['OpenMontage', 'vox-explainer-skill', 'ACE-Music-V1-Flash'],
    status: 'active',
  },
  {
    id: 'batch-voice-engineer',
    name: 'Batch Voice Engineer Agent',
    role: '1–50 video voice replacement, timing alignment, lossless -c:v copy muxing & ZIP export',
    skillSources: ['VoiceStudio', 'whisperX', 'OpenWhisper', 'openai/whisper'],
    status: 'active',
  },
  {
    id: 'qa-gatekeeper',
    name: 'QA Gatekeeper Agent (G0–G5)',
    role: 'Automated integrity, spec, loudness, safe-zone, dead-air & caption audits',
    skillSources: ['motionmaxxing'],
    status: 'active',
  },
];

export async function listAgentsWithSkills() {
  return Promise.all(
    AGENT_DEFINITIONS.map(async (agent) => {
      let skillPreview = '';
      try {
        const md = await readFile(path.join(skillsDir, agent.id, 'SKILL.md'), 'utf8');
        skillPreview = md.replace(/^---[\s\S]*?---\s*/, '').trim().slice(0, 500);
      } catch {
        skillPreview = '';
      }
      return { ...agent, skillPreview };
    }),
  );
}
