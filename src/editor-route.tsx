import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronRight, Scissors } from 'lucide-react';
import { VideoEditor } from '../vendor/artcraft-video-editor/src/lib/VideoEditor';
import { adapters, editor, notify } from './adapters';
import { ProTools } from './pro-tools';

export default function EditorRoute() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState('Loading sequence…');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let alive = true;
    editor.project
      .openProject({ id: id! })
      .then((p) => {
        if (alive) setState(p ? '' : 'Project not found.');
      })
      .catch((e) => {
        if (alive) setState(e.message);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    const timer = setInterval(() => setDirty(editor.save.getIsDirty()), 250);
    const unload = (e: BeforeUnloadEvent) => {
      if (editor.save.getIsDirty()) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', unload);
    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeunload', unload);
    };
  }, []);

  async function save(destination?: string) {
    setSaving(true);
    try {
      await editor.save.flush();
      setDirty(false);
      if (destination) navigate(destination);
      else notify('All changes saved.');
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="editor-shell">
      <div className="editor-brand">
        <Link
          to="/"
          onClick={(e) => {
            e.preventDefault();
            void save('/');
          }}
        >
          <Scissors size={17} /> CLIPPER <span>STUDIO</span>
        </Link>
        <span role="status">
          {saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'All changes saved'}
        </span>
      </div>
      {state ? (
        <div className="empty">
          <p>{state}</p>
          <Link to="/">Back to projects</Link>
        </div>
      ) : (
        <VideoEditor
          adapters={adapters}
          exitTo="/"
          headerEndSlot={
            <>
              <ProTools />
              <button className="host-button" disabled={saving} onClick={() => void save()}>
                Save project
              </button>
              <Link
                className="host-button"
                to="/batch"
                onClick={(e) => {
                  e.preventDefault();
                  void save('/batch');
                }}
              >
                Batch clips <ChevronRight size={14} />
              </Link>
            </>
          }
        />
      )}
    </div>
  );
}
