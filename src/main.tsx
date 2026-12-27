import { SettingsPage } from './settings';
import React, { Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Scissors,
  FolderOpen,
  Plus,
  Film,
  Layers,
  Image as ImageIcon,
  Settings,
  HardDrive,
  ArrowUpRight,
  Check,
  ChevronRight,
  Monitor,
  Clock,
  Search,
  Bot,
  Sparkles,
  AudioLines,
  Clapperboard,
  Activity,
} from 'lucide-react';
import { api, notify } from './api';
import { PhotoEditor } from './photo';
import { Batch } from './batch';
import { CommandPalette } from './components/command-palette';
import { JobQueueDrawer } from './components/job-drawer';
import './styles.css';
import './theme.css';

const EditorRoute = lazy(() => import('./editor-route'));
const AgentsWorkspace = lazy(() => import('./agents'));
const ScriptToVideoStudio = lazy(() => import('./script-to-video'));
const VoiceStudio = lazy(() => import('./voice-studio'));
const MotionLab = lazy(() => import('./motion-lab'));

const NAV_GROUPS = [
  {
    heading: 'CREATE',
    items: [
      { key: 'projects', icon: FolderOpen, label: 'Projects' },
      { key: 'script-to-video', icon: Clapperboard, label: 'Script to video' },
    ],
  },
  {
    heading: 'TRANSFORM',
    items: [
      { key: 'batch', icon: Scissors, label: 'Batch clips' },
      { key: 'voice-studio', icon: AudioLines, label: 'Voice studio' },
      { key: 'motion-lab', icon: Sparkles, label: 'Motion & frames' },
      { key: 'photo', icon: ImageIcon, label: 'Photo studio' },
    ],
  },
  {
    heading: 'AUTOMATE',
    items: [
      { key: 'agents', icon: Bot, label: 'Agents & QA' },
      { key: 'settings', icon: Settings, label: 'Settings' },
    ],
  },
];

const PAGE_TITLES: Record<string, string> = {
  projects: 'Projects',
  'script-to-video': 'Script to video',
  batch: 'Batch clips',
  'voice-studio': 'Voice studio',
  'motion-lab': 'Motion & frames',
  photo: 'Photo studio',
  agents: 'Agents & QA',
  settings: 'Settings',
};

function App() {
  const [message, setMessage] = useState('');
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const listener = (e: Event) => {
      setMessage((e as CustomEvent).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setMessage(''), 8000);
    };
    window.addEventListener('clipper-notice', listener);
    return () => {
      window.removeEventListener('clipper-notice', listener);
    };
  }, []);

  return (
    <>
      <Routes>
        <Route
          path="/edit/:id"
          element={
            <Suspense fallback={<div className="empty" style={{ minHeight: '100vh' }}><p>Loading editor…</p></div>}>
              <EditorRoute />
            </Suspense>
          }
        />
        <Route path="/*" element={<Dashboard />} />
      </Routes>
      {message && (
        <div className="notice" role="status" onClick={() => setMessage('')}>
          {message}
          <span>×</span>
        </div>
      )}
    </>
  );
}

function Dashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const slug = location.pathname.slice(1);
  const page = Object.keys(PAGE_TITLES).includes(slug) ? slug : 'projects';
  const setPage = (next: string) => navigate(next === 'projects' ? '/' : '/' + next);

  const [status, setStatus] = useState<any>(null);
  const [projects, setProjects] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);

  const refresh = () =>
    Promise.all([api('/status').then(setStatus), api('/projects').then(setProjects)]).catch((e) =>
      notify((e as Error).message),
    );

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function make(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const { createProject } = await import('./adapters');
      const p = await createProject(newName);
      navigate('/edit/' + p.id);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="studio">
      <aside className="sidebar">
        <Link className="brand" to="/">
          <div className="brand-mark">
            <Scissors size={20} />
          </div>
          <div>
            clipper<span>LOCAL CREATIVE STUDIO</span>
          </div>
        </Link>

        <nav aria-label="Workspace navigation">
          {NAV_GROUPS.map((group) => (
            <div className="nav-group" key={group.heading}>
              <p className="nav-heading">{group.heading}</p>
              {group.items.map(({ key, icon: Icon, label }) => (
                <button
                  key={key}
                  className={page === key ? 'selected' : ''}
                  onClick={() => setPage(key)}
                >
                  <Icon size={17} />
                  {label}
                  {page === key && <ChevronRight size={14} />}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="local-label">
            <span className="dot" /> Running on your PC
          </div>
          <p>Local-first editing. Manual export first. Optional AI &amp; Drive.</p>
          <div className="storage">
            <HardDrive size={15} />
            <span>{status ? `${(status.freeBytes / 1024 ** 3).toFixed(1)} GB free` : 'Checking storage…'}</span>
          </div>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <span>
            Workspace <ChevronRight size={14} />
            <strong>{PAGE_TITLES[page]}</strong>
          </span>
          <div className="topbar-actions">
            <button type="button" className="cmd-trigger" onClick={() => setCmdOpen(true)}>
              <Search size={13} /> Jump to… <kbd>Ctrl K</kbd>
            </button>
            <button type="button" className="queue-trigger" onClick={() => setQueueOpen(true)}>
              <Activity size={13} /> Queue
            </button>
            <span className="local-chip">
              <Monitor size={13} /> LOCAL · v2
            </span>
          </div>
        </header>

        {page === 'projects' && (
          <section className="page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">YOUR EDITING ROOM</p>
                <h1>Make the next cut.</h1>
                <p>Sequences, script-to-video, 1–50 batch voice changes, and frame-accurate clips in one local studio.</p>
              </div>
              <div className="keyhint">
                Private by default <HardDrive size={15} />
              </div>
            </div>

            <div className="start-grid">
              <form className="new-project" onSubmit={make}>
                <div className="tile-icon">
                  <Layers size={22} />
                </div>
                <h2>Start a sequence</h2>
                <p>Multitrack timeline editing with keyframes, effects, and Pro Tools.</p>
                <div className="create-row">
                  <input
                    aria-label="Project name"
                    placeholder="Name your project"
                    maxLength={160}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                  <button className="primary" disabled={creating}>
                    <Plus size={17} /> Create
                  </button>
                </div>
                <span className="subtle">Uses your saved editing defaults · Editable</span>
              </form>

              <button className="quick-card" onClick={() => setPage('script-to-video')}>
                <Clapperboard size={23} />
                <h2>Script to Video</h2>
                <p>Turn scripts into ordered storyboards, Gemini images, motion cards &amp; final MP4s.</p>
                <span>
                  Open Script studio <ArrowUpRight size={17} />
                </span>
              </button>
            </div>

            <div className="feature-grid">
              <button className="feature-tile" onClick={() => setPage('batch')}>
                <Scissors size={20} />
                <strong>Batch Clips</strong>
                <p>Trim, merge, or split up to 3-hour videos with burned SRT captions.</p>
              </button>
              <button className="feature-tile" onClick={() => setPage('voice-studio')}>
                <AudioLines size={20} />
                <strong>Voice Studio (1–50)</strong>
                <p>Change spoken voices across up to 50 videos with lossless <code>-c:v copy</code>.</p>
              </button>
              <button className="feature-tile" onClick={() => setPage('motion-lab')}>
                <Sparkles size={20} />
                <strong>Motion &amp; Frames Lab</strong>
                <p>7 motion grammars, hook scorer &amp; 5 trained SKILL.md sub-agents.</p>
              </button>
              <button className="feature-tile" onClick={() => setPage('agents')}>
                <Bot size={20} />
                <strong>Agents &amp; QA Gates</strong>
                <p>PART 1 / PART 2 above-frame Reels renderer with G0–G5 quality checks.</p>
              </button>
            </div>

            <div className="section-heading">
              <h2>
                Recent projects <span>{projects.length}</span>
              </h2>
              <label className="search">
                <Search size={16} />
                <input
                  placeholder="Find a project"
                  aria-label="Find a project"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
            </div>

            {projects.length === 0 ? (
              <div className="empty-projects">
                <Film size={32} />
                <h3>Your first frame starts here</h3>
                <p>Create a sequence above, or jump into Script to Video, Batch Clips, or Voice Studio.</p>
                <span>Timeline · Script to Video · Batch Voice · Motion Templates · G0–G5 QA</span>
              </div>
            ) : (
              <div className="project-grid">
                {projects
                  .filter((p) => p.name.toLowerCase().includes(query.toLowerCase()))
                  .map((p) => (
                    <button className="project-card" key={p.id} onClick={() => navigate('/edit/' + p.id)}>
                      <div className="project-cover">
                        <Film size={30} />
                        <span>SEQUENCE</span>
                      </div>
                      <h3>{p.name}</h3>
                      <p>
                        <Clock size={13} />
                        {new Date(p.updatedAt).toLocaleString()}
                      </p>
                    </button>
                  ))}
              </div>
            )}

            <div className="workspace-note">
              <Check size={16} />
              <span>Projects save to your PC automatically. Original media is kept separately from your edits.</span>
            </div>
          </section>
        )}

        {page === 'batch' && <Batch />}
        {page === 'script-to-video' && (
          <Suspense fallback={<div className="empty"><p>Loading Script to Video studio…</p></div>}>
            <ScriptToVideoStudio />
          </Suspense>
        )}
        {page === 'voice-studio' && (
          <Suspense fallback={<div className="empty"><p>Loading Voice Studio…</p></div>}>
            <VoiceStudio />
          </Suspense>
        )}
        {page === 'motion-lab' && (
          <Suspense fallback={<div className="empty"><p>Loading Motion &amp; Frames Lab…</p></div>}>
            <MotionLab />
          </Suspense>
        )}
        {page === 'agents' && (
          <Suspense fallback={<div className="empty"><p>Loading Agents workspace…</p></div>}>
            <AgentsWorkspace />
          </Suspense>
        )}
        {page === 'photo' && <PhotoEditor />}
        {page === 'settings' && <SettingsPage status={status} />}
      </main>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
      <JobQueueDrawer open={queueOpen} onClose={() => setQueueOpen(false)} />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
