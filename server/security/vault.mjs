import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { saveJson } from '../atomic-save.mjs';

const ALGO = 'aes-256-gcm';
const KEY_HEX = /^[a-f0-9]{64}$/i;

export function parseVaultKey(raw = process.env.CLIPPER_VAULT_KEY) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!KEY_HEX.test(trimmed)) return null;
  return Buffer.from(trimmed, 'hex');
}

export function encryptSecret(plaintext, key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new Error('Vault encryption key must be 32 bytes (64 hex characters).');
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, key, iv);
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    alg: ALGO,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: ciphertext.toString('base64'),
  };
}

export function decryptSecret(envelope, key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new Error('Vault decryption key must be 32 bytes (64 hex characters).');
  }
  if (!envelope || envelope.v !== 1 || envelope.alg !== ALGO) {
    throw new Error('Unsupported encrypted vault format.');
  }
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const data = Buffer.from(envelope.data, 'base64');
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('Corrupted encrypted vault envelope.');
  }
  const decipher = createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export function redactSecrets(input, secrets = []) {
  let text = String(input ?? '');
  for (const s of secrets) {
    if (typeof s === 'string' && s.length >= 6) {
      text = text.replaceAll(s, '[REDACTED]');
    }
  }
  // Redact common bearer/oauth/API key shapes defensively.
  return text
    .replace(/Bearer\s+[A-Za-z0-9._\-~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/OAuth\s+[A-Za-z0-9._\-~+/]+=*/gi, 'OAuth [REDACTED]')
    .replace(/access_token=[^&\s"']+/gi, 'access_token=[REDACTED]')
    .replace(/client_secret=[^&\s"']+/gi, 'client_secret=[REDACTED]')
    .replace(/EAA[A-Za-z0-9]{20,}/g, '[REDACTED_META_TOKEN]')
    .replace(/IG[A-Za-z0-9]{20,}/g, '[REDACTED_IG_TOKEN]')
    .replace(/AIza[0-9A-Za-z\-_]{35}/g, '[REDACTED_GOOGLE_KEY]')
    .replace(/nvapi-[0-9A-Za-z\-_]{20,}/g, '[REDACTED_NVIDIA_KEY]');
}

export function sha256Hex(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

export function createTokenVault({ dataDir, name = 'instagram-token.vault.json', rawKey = process.env.CLIPPER_VAULT_KEY }) {
  const key = parseVaultKey(rawKey);
  const filePath = path.join(dataDir, 'vault', name);
  const persistent = !!key;

  async function save(payload) {
    if (!key) return false;
    await mkdir(path.dirname(filePath), { recursive: true });
    const encrypted = encryptSecret(JSON.stringify(payload), key);
    await saveJson(filePath, { ...encrypted, updatedAt: Date.now() });
    return true;
  }

  async function load() {
    if (!key) return null;
    try {
      const raw = JSON.parse(await readFile(filePath, 'utf8'));
      return JSON.parse(decryptSecret(raw, key));
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }

  async function clear() {
    if (!key) return;
    await rm(filePath, { force: true });
  }

  return { persistent, filePath, save, load, clear };
}
