import crypto from 'node:crypto';
import { env } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function resolveKey(hexKey = env.encryptionKey) {
  if (!hexKey || !/^[0-9a-f]{64}$/i.test(hexKey)) {
    const err = new Error(
      'ENCRYPTION_KEY belum valid. Wajib 64 karakter hex (32 byte) untuk enkripsi AES-256-GCM.'
    );
    err.statusCode = 503;
    throw err;
  }
  return Buffer.from(hexKey, 'hex');
}

export function encryptSecret(plaintext, hexKey = env.encryptionKey) {
  if (typeof plaintext !== 'string' || plaintext.length === 0) {
    throw new Error('Secret tidak boleh kosong.');
  }
  const key = resolveKey(hexKey);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload, hexKey = env.encryptionKey) {
  if (typeof payload !== 'string') {
    throw new Error('Format ciphertext tidak valid.');
  }
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Format ciphertext AES-256-GCM tidak valid.');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const key = resolveKey(hexKey);
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const encrypted = Buffer.from(dataHex, 'hex');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

export function maskSecret(value) {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (trimmed.length <= 8) return '********';
  return `${trimmed.slice(0, 4)}****${trimmed.slice(-4)}`;
}

const SENSITIVE_KEY_PATTERN = /(password|secret|token|pat|api_key|apikey|db_url|encrypted|authorization)/i;

export function sanitizeForLog(input) {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) return input.map(sanitizeForLog);
  if (typeof input !== 'object') return input;

  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object') {
      out[k] = sanitizeForLog(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}
