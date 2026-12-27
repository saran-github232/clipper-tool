import React, { useEffect, useState } from 'react';
import { api, json } from './api';

type IgStatus = {
  configured: boolean;
  connected: boolean;
  persistentVault: boolean;
  graphVersion: string;
  redirectUri: string;
  activeUploads: number;
  profile: null | {
    igUserId: string;
    username: string;
    name: string;
    accountType: string;
    profilePictureUrl: string;
    pageName: string;
    expiresAt: number;
  };
};

type IgQuota = {
  quotaUsage: number;
  quotaTotal: number;
  quotaDurationSec: number;
};

export function InstagramCard() {
  const [status, setStatus] = useState<IgStatus | null>(null);
  const [quota, setQuota] = useState<IgQuota | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function refresh() {
    const s = (await api('/instagram')) as IgStatus;
    setStatus(s);
    if (s.connected) {
      const q = await api('/instagram/quota').catch(() => null);
      setQuota(q);
    } else {
      setQuota(null);
    }
  }

  useEffect(() => {
    void refresh().catch((e) => setError((e as Error).message));
  }, []);

  async function runAction(fn: () => Promise<void>, success: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
      setMessage(success);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function connect() {
    const popup = window.open('about:blank', 'clipper-instagram', 'popup,width=680,height=780');
    if (!popup) {
      setError('Allow popups for Clipper to connect Instagram.');
      return;
    }
    void runAction(async () => {
      try {
        const res = await api('/instagram/connect', json('POST'));
        popup.location.href = res.url;
      } catch (e) {
        popup.close();
        throw e;
      }
    }, 'Finish Instagram login in the popup, then press Refresh connection.');
  }

  const expiryText = status?.profile?.expiresAt
    ? new Date(status.profile.expiresAt).toLocaleDateString()
    : '';

  return (
    <section className="settings-card" aria-label="Instagram publishing connection">
      <h2>Instagram publishing <span className="ig-badge">Optional · Connect later</span></h2>
      <p>
        Deferred by default — manual preview and MP4/ZIP export work without any social account. When you are ready,
        connect via the official <strong>Meta Graph API</strong> (Facebook Login for Business + direct resumable Reels
        upload from your PC). No password is ever requested or stored.
      </p>

      {!status ? (
        <p>Checking Instagram status…</p>
      ) : status.connected && status.profile ? (
        <div className="ig-profile-box">
          <div>
            <strong>@{status.profile.username || status.profile.name}</strong>{' '}
            <span className="ig-badge">{status.profile.accountType}</span>
            <p className="field-note">
              Linked Page: {status.profile.pageName || '—'} · Token expires: {expiryText} · Storage:{' '}
              {status.persistentVault ? 'AES-256-GCM encrypted vault' : 'Server memory only'}
            </p>
            {quota && (
              <p className="field-note">
                Daily Reels quota: <strong>{quota.quotaUsage} / {quota.quotaTotal}</strong> used in rolling{' '}
                {Math.round(quota.quotaDurationSec / 3600)}h window.
              </p>
            )}
          </div>
        </div>
      ) : (
        <p>
          {status.configured
            ? 'Configured, not connected yet. Sign in with a Facebook account linked to your Instagram Professional (Business/Creator) profile.'
            : 'OAuth setup required: set META_APP_ID, META_APP_SECRET, and HTTPS INSTAGRAM_REDIRECT_URI in .env, then restart.'}
        </p>
      )}

      {status?.redirectUri && (
        <p className="field-note">
          OAuth redirect URI: <code>{status.redirectUri}</code>
          {!status.persistentVault && (
            <>
              {' '}· Optional: set <code>CLIPPER_VAULT_KEY</code> (64-hex chars) to persist encrypted tokens across
              restarts.
            </>
          )}
        </p>
      )}

      <div className="settings-actions">
        <button className="secondary" type="button" disabled={busy || !status?.configured} onClick={connect}>
          {status?.connected ? 'Reconnect Instagram' : 'Connect Instagram'}
        </button>
        <button
          className="secondary"
          type="button"
          disabled={busy}
          onClick={() => void runAction(refresh, 'Instagram status refreshed.')}
        >
          Refresh connection
        </button>
        {status?.connected && (
          <>
            <button
              className="secondary"
              type="button"
              disabled={busy || !status.configured}
              onClick={() =>
                void runAction(async () => {
                  await api('/instagram/refresh', json('POST'));
                  await refresh();
                }, 'Long-lived token refreshed.')
              }
            >
              Refresh token
            </button>
            <button
              className="secondary"
              type="button"
              disabled={busy || status.activeUploads > 0}
              onClick={() =>
                void runAction(async () => {
                  await api('/instagram/disconnect', json('POST', { revokeRemote: false }));
                  await refresh();
                }, 'Instagram disconnected from Clipper.')
              }
            >
              Disconnect
            </button>
            <button
              className="secondary"
              type="button"
              disabled={busy || status.activeUploads > 0}
              onClick={() =>
                void runAction(async () => {
                  await api('/instagram/disconnect', json('POST', { revokeRemote: true }));
                  await refresh();
                }, 'Instagram disconnected and Meta permission revoked.')
              }
            >
              Disconnect &amp; revoke
            </button>
          </>
        )}
      </div>

      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
