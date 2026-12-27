import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createTokenVault, redactSecrets } from './security/vault.mjs';

const ALLOWED_META_HOSTS = new Set(['graph.facebook.com', 'rupload.facebook.com', 'graph.instagram.com']);
const VERSION_PATTERN = /^v\d{1,2}\.\d$/;

export function assertAllowedMetaUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid Meta API URL.');
  }
  if (parsed.protocol !== 'https:' || !ALLOWED_META_HOSTS.has(parsed.hostname)) {
    throw new Error(`Blocked outbound Meta URL host: ${parsed.hostname || 'unknown'}`);
  }
  return parsed;
}

export function normalizeGraphVersion(raw = process.env.META_GRAPH_VERSION || 'v22.0') {
  const v = String(raw).trim();
  return VERSION_PATTERN.test(v) ? v : 'v22.0';
}

export function createInstagramService({
  dataDir,
  auditLog,
  origin,
  fetchImpl = fetch,
  appId = process.env.META_APP_ID || '',
  appSecret = process.env.META_APP_SECRET || '',
  graphVersion = normalizeGraphVersion(),
  redirectUri = process.env.INSTAGRAM_REDIRECT_URI || `${origin.replace(/^http:/, 'https:').replace('127.0.0.1', 'localhost')}/oauth/instagram/callback`,
  vaultKey = process.env.CLIPPER_VAULT_KEY,
  allowMockHosts = false,
}) {
  const vault = createTokenVault({ dataDir, rawKey: vaultKey });
  const pendingStates = new Map();
  let credentials = null; // { accessToken, expiresAt, igUserId, username, name, accountType, profilePictureUrl, pageId, pageName }
  let initialized = false;
  let activeUploads = 0;

  const pruneStates = () => {
    const now = Date.now();
    for (const [k, exp] of pendingStates) if (now > exp) pendingStates.delete(k);
  };

  const getSecrets = () => [appSecret, credentials?.accessToken].filter(Boolean);

  function checkUrl(rawUrl) {
    if (allowMockHosts) return new URL(rawUrl);
    return assertAllowedMetaUrl(rawUrl);
  }

  async function ensureLoaded() {
    if (initialized) return;
    initialized = true;
    try {
      const saved = await vault.load();
      if (saved && saved.accessToken && saved.igUserId) {
        credentials = saved;
      }
    } catch (e) {
      auditLog?.record('ig_vault_load_failed', { error: redactSecrets(e.message, getSecrets()) }, 'error');
    }
  }

  async function safeFetch(url, options = {}) {
    const target = checkUrl(url);
    return fetchImpl(target.toString(), {
      ...options,
      signal: options.signal || AbortSignal.timeout(30000),
    });
  }

  function isConfigured() {
    return !!(appId && appSecret);
  }

  function getStatus() {
    return {
      configured: isConfigured(),
      connected: !!credentials?.accessToken,
      persistentVault: vault.persistent,
      graphVersion,
      redirectUri,
      activeUploads,
      profile: credentials
        ? {
            igUserId: credentials.igUserId,
            username: credentials.username,
            name: credentials.name,
            accountType: credentials.accountType,
            profilePictureUrl: credentials.profilePictureUrl,
            pageName: credentials.pageName,
            expiresAt: credentials.expiresAt,
          }
        : null,
    };
  }

  function createAuthUrl() {
    if (!isConfigured()) {
      throw new Error('Set META_APP_ID and META_APP_SECRET in .env, then restart Clipper.');
    }
    pruneStates();
    const state = randomBytes(32).toString('hex');
    pendingStates.set(state, Date.now() + 600000);
    const params = new URLSearchParams({
      client_id: appId,
      redirect_uri: redirectUri,
      state,
      scope: 'instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement',
      response_type: 'code',
    });
    return `https://www.facebook.com/${graphVersion}/dialog/oauth?${params}`;
  }

  async function exchangeCodeForLongLived(code) {
    // 1. Short-lived user token
    const shortUrl = `https://graph.facebook.com/${graphVersion}/oauth/access_token?` +
      new URLSearchParams({ client_id: appId, redirect_uri: redirectUri, client_secret: appSecret, code });
    const shortRes = await safeFetch(shortUrl);
    const shortJson = await shortRes.json();
    if (!shortRes.ok || !shortJson.access_token) {
      throw new Error(redactSecrets(shortJson.error?.message || 'Failed to exchange OAuth code.', getSecrets()));
    }
    // 2. Exchange for 60-day long-lived token
    const longUrl = `https://graph.facebook.com/${graphVersion}/oauth/access_token?` +
      new URLSearchParams({
        grant_type: 'fb_exchange_token',
        client_id: appId,
        client_secret: appSecret,
        fb_exchange_token: shortJson.access_token,
      });
    const longRes = await safeFetch(longUrl);
    const longJson = await longRes.json();
    if (!longRes.ok || !longJson.access_token) {
      throw new Error(redactSecrets(longJson.error?.message || 'Failed to obtain long-lived Meta token.', getSecrets()));
    }
    const expiresInSec = Number(longJson.expires_in) || 60 * 86400;
    const token = longJson.access_token;

    // 3. Discover connected Facebook Page & linked Instagram Professional account
    const pagesUrl = `https://graph.facebook.com/${graphVersion}/me/accounts?fields=id,name,instagram_business_account{id,username,name,profile_picture_url}&access_token=${encodeURIComponent(token)}`;
    const pagesRes = await safeFetch(pagesUrl);
    const pagesJson = await pagesRes.json();
    if (!pagesRes.ok) {
      throw new Error(redactSecrets(pagesJson.error?.message || 'Failed to read linked Facebook Pages.', getSecrets()));
    }
    const match = (pagesJson.data || []).find((p) => p.instagram_business_account?.id);
    if (!match) {
      throw new Error('No Instagram Professional (Business/Creator) account linked to a Facebook Page was found.');
    }
    const ig = match.instagram_business_account;
    credentials = {
      accessToken: token,
      expiresAt: Date.now() + expiresInSec * 1000 - 60000,
      igUserId: ig.id,
      username: ig.username || '',
      name: ig.name || match.name || '',
      accountType: 'PROFESSIONAL',
      profilePictureUrl: ig.profile_picture_url || '',
      pageId: match.id,
      pageName: match.name || '',
    };
    await vault.save(credentials);
    auditLog?.record('ig_connected', {
      igUserId: credentials.igUserId,
      username: credentials.username,
      persistentVault: vault.persistent,
      expiresAt: new Date(credentials.expiresAt).toISOString(),
    });
    return getStatus();
  }

  async function handleOAuthCallback(state, code) {
    pruneStates();
    if (!pendingStates.has(state)) {
      throw new Error('Authorization expired or invalid state. Reconnect Instagram.');
    }
    pendingStates.delete(state);
    if (!code) throw new Error('Instagram authorization was cancelled.');
    return exchangeCodeForLongLived(code);
  }

  async function refreshTokenIfNeeded({ force = false } = {}) {
    await ensureLoaded();
    if (!credentials?.accessToken) throw new Error('Connect Instagram first.');
    const remainingMs = credentials.expiresAt - Date.now();
    // Refresh if force-requested or less than 7 days remaining.
    if (!force && remainingMs > 7 * 86400 * 1000) return false;
    if (!isConfigured()) return false;
    const url = `https://graph.facebook.com/${graphVersion}/oauth/access_token?` +
      new URLSearchParams({
        grant_type: 'fb_exchange_token',
        client_id: appId,
        client_secret: appSecret,
        fb_exchange_token: credentials.accessToken,
      });
    const res = await safeFetch(url);
    const json = await res.json();
    if (!res.ok || !json.access_token) {
      auditLog?.record('ig_token_refresh_failed', { error: redactSecrets(json.error?.message || res.status, getSecrets()) }, 'error');
      throw new Error('Instagram token refresh failed. Please reconnect your account.');
    }
    credentials = {
      ...credentials,
      accessToken: json.access_token,
      expiresAt: Date.now() + (Number(json.expires_in) || 60 * 86400) * 1000 - 60000,
    };
    await vault.save(credentials);
    auditLog?.record('ig_token_refreshed', {
      igUserId: credentials.igUserId,
      expiresAt: new Date(credentials.expiresAt).toISOString(),
    });
    return true;
  }

  async function disconnect({ revokeRemote = false } = {}) {
    if (activeUploads > 0) throw new Error('Cannot disconnect while an Instagram upload is active.');
    await ensureLoaded();
    const prev = credentials;
    if (revokeRemote && prev?.accessToken) {
      try {
        await safeFetch(
          `https://graph.facebook.com/${graphVersion}/me/permissions?access_token=${encodeURIComponent(prev.accessToken)}`,
          { method: 'DELETE' },
        );
      } catch {
        // Proceed with local removal even if remote revoke fails.
      }
    }
    credentials = null;
    await vault.clear();
    if (prev) {
      auditLog?.record('ig_disconnected', { igUserId: prev.igUserId, username: prev.username, revokedRemote: revokeRemote });
    }
    return { ok: true };
  }

  async function getQuota({ baseUrl = `https://graph.facebook.com/${graphVersion}` } = {}) {
    await ensureLoaded();
    if (!credentials?.accessToken) throw new Error('Connect Instagram first.');
    const url = `${baseUrl}/${encodeURIComponent(credentials.igUserId)}/content_publishing_limit?fields=quota_usage,config&access_token=${encodeURIComponent(credentials.accessToken)}`;
    const res = await safeFetch(url);
    const json = await res.json();
    if (!res.ok) {
      throw new Error(redactSecrets(json.error?.message || `Quota check failed (${res.status})`, getSecrets()));
    }
    const row = Array.isArray(json.data) ? json.data[0] || {} : json;
    return {
      quotaUsage: Number(row.quota_usage || 0),
      quotaTotal: Number(row.config?.quota_total || 50),
      quotaDurationSec: Number(row.config?.quota_duration || 86400),
    };
  }

  async function publishReel({
    filePath,
    caption,
    shareToFeed = true,
    signal,
    onStage = () => {},
    baseUrl = `https://graph.facebook.com/${graphVersion}`,
  }) {
    await ensureLoaded();
    if (!credentials?.accessToken) {
      throw Object.assign(new Error('Connect Instagram first.'), { status: 401 });
    }
    await refreshTokenIfNeeded().catch(() => {});
    const info = await stat(filePath);
    if (info.size > 300 * 1024 * 1024) {
      throw Object.assign(new Error('File exceeds the 300 MB Instagram Reels limit.'), { status: 400 });
    }

    activeUploads += 1;
    try {
      // 1. Initialize resumable container
      onStage('initializing');
      const initParams = new URLSearchParams({
        upload_type: 'resumable',
        media_type: 'REELS',
        caption: String(caption || '').slice(0, 2200),
        share_to_feed: shareToFeed ? 'true' : 'false',
        access_token: credentials.accessToken,
      });
      const initRes = await safeFetch(`${baseUrl}/${encodeURIComponent(credentials.igUserId)}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: initParams,
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60000)]) : AbortSignal.timeout(60000),
      });
      const initJson = await initRes.json();
      if (!initRes.ok || !initJson.id || !initJson.uri) {
        const msg = redactSecrets(initJson.error?.message || `Container init failed (${initRes.status})`, getSecrets());
        const err = Object.assign(new Error(msg), {
          status: initRes.status,
          metaCode: initJson.error?.code,
          metaSubcode: initJson.error?.error_subcode,
        });
        throw err;
      }
      const containerId = initJson.id;
      const uploadUri = initJson.uri;
      // Validate host allowlist strictly before sending binary or OAuth header.
      checkUrl(uploadUri);

      // 2. Stream local MP4 directly to Meta's resumable upload endpoint
      onStage('uploading');
      const uploadRes = await safeFetch(uploadUri, {
        method: 'POST',
        headers: {
          Authorization: `OAuth ${credentials.accessToken}`,
          offset: '0',
          file_size: String(info.size),
          'Content-Type': 'application/octet-stream',
        },
        body: createReadStream(filePath),
        duplex: 'half',
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(3600000)]) : AbortSignal.timeout(3600000),
      });
      if (!uploadRes.ok) {
        const bodyText = await uploadRes.text().catch(() => '');
        throw Object.assign(
          new Error(redactSecrets(`Binary upload failed (${uploadRes.status}): ${bodyText.slice(0, 300)}`, getSecrets())),
          { status: uploadRes.status },
        );
      }

      // 3. Poll container status until FINISHED
      onStage('processing');
      let finished = false;
      for (let attempt = 0; attempt < 90; attempt++) {
        signal?.throwIfAborted?.();
        const statusRes = await safeFetch(
          `${baseUrl}/${encodeURIComponent(containerId)}?fields=status_code,status&access_token=${encodeURIComponent(credentials.accessToken)}`,
          { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000) },
        );
        const statusJson = await statusRes.json();
        const code = String(statusJson.status_code || '').toUpperCase();
        if (code === 'FINISHED') {
          finished = true;
          break;
        }
        if (code === 'ERROR' || code === 'EXPIRED') {
          throw new Error(redactSecrets(statusJson.status || `Instagram processing failed (${code}).`, getSecrets()));
        }
        const waitMs = Math.min(10000, 1500 + attempt * 500);
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
      if (!finished) {
        throw new Error('Timed out waiting for Instagram to finish processing the Reel.');
      }

      // 4. Publish container
      onStage('publishing');
      const pubParams = new URLSearchParams({
        creation_id: containerId,
        access_token: credentials.accessToken,
      });
      const pubRes = await safeFetch(`${baseUrl}/${encodeURIComponent(credentials.igUserId)}/media_publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: pubParams,
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60000)]) : AbortSignal.timeout(60000),
      });
      const pubJson = await pubRes.json();
      if (!pubRes.ok || !pubJson.id) {
        throw Object.assign(
          new Error(redactSecrets(pubJson.error?.message || `Publish failed (${pubRes.status})`, getSecrets())),
          { status: pubRes.status, metaCode: pubJson.error?.code, metaSubcode: pubJson.error?.error_subcode },
        );
      }
      const igMediaId = pubJson.id;

      // 5. Fetch live permalink (best effort)
      let permalink = '';
      try {
        const permRes = await safeFetch(
          `${baseUrl}/${encodeURIComponent(igMediaId)}?fields=permalink&access_token=${encodeURIComponent(credentials.accessToken)}`,
        );
        if (permRes.ok) {
          const permJson = await permRes.json();
          permalink = String(permJson.permalink || '');
        }
      } catch {
        // Non-fatal.
      }

      return { containerId, igMediaId, permalink, igUserId: credentials.igUserId, username: credentials.username };
    } finally {
      activeUploads -= 1;
    }
  }

  function registerRoutes(app) {
    app.get('/api/instagram', async (req, res) => {
      await ensureLoaded();
      res.json(getStatus());
    });

    app.get('/api/instagram/quota', async (req, res) => {
      res.json(await getQuota());
    });

    app.post('/api/instagram/connect', (req, res) => {
      res.json({ url: createAuthUrl(), redirectUri });
    });

    app.get('/oauth/instagram/callback', async (req, res) => {
      try {
        await handleOAuthCallback(String(req.query.state || ''), String(req.query.code || ''));
        res.type('html').send('<h1>Instagram connected</h1><p>You can close this tab and return to Clipper Studio.</p>');
      } catch (e) {
        auditLog?.record('ig_connect_failed', { error: redactSecrets(e.message, getSecrets()) }, 'error');
        res.status(400).type('html').send(`<h1>Connection failed</h1><p>${redactSecrets(e.message, getSecrets()).replace(/[<>]/g, '')}</p>`);
      }
    });

    app.post('/api/instagram/refresh', async (req, res) => {
      const refreshed = await refreshTokenIfNeeded({ force: true });
      res.json({ refreshed, status: getStatus() });
    });

    app.post('/api/instagram/disconnect', async (req, res) => {
      res.json(await disconnect({ revokeRemote: req.body?.revokeRemote === true }));
    });
  }

  // Test-only helper for seeding mocked credentials without exposing an HTTP route.
  function _setCredentialsForTest(creds) {
    credentials = creds;
    initialized = true;
  }

  return {
    getSecrets,
    getStatus,
    createAuthUrl,
    handleOAuthCallback,
    refreshTokenIfNeeded,
    disconnect,
    getQuota,
    publishReel,
    registerRoutes,
    ensureLoaded,
    _setCredentialsForTest,
  };
}
