import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { encryptSecret, decryptSecret, maskSecret, sanitizeForLog } from '../src/utils/crypto.js';

const TEST_KEY = crypto.randomBytes(32).toString('hex');
const OTHER_KEY = crypto.randomBytes(32).toString('hex');

describe('AES-256-GCM Crypto Utility', () => {
  it('encrypts and decrypts secrets accurately', () => {
    const plain = 'sbp_super_secret_pat_example_1234567890';
    const cipher = encryptSecret(plain, TEST_KEY);
    expect(cipher).not.toContain(plain);
    expect(cipher.split(':')).toHaveLength(3);
    expect(decryptSecret(cipher, TEST_KEY)).toBe(plain);
  });

  it('fails to decrypt with wrong key', () => {
    const cipher = encryptSecret('secret-value', TEST_KEY);
    expect(() => decryptSecret(cipher, OTHER_KEY)).toThrow();
  });

  it('fails to decrypt tampered ciphertext', () => {
    const cipher = encryptSecret('secret-value', TEST_KEY);
    const parts = cipher.split(':');
    parts[2] = parts[2].slice(0, -2) + (parts[2].endsWith('00') ? 'ff' : '00');
    expect(() => decryptSecret(parts.join(':'), TEST_KEY)).toThrow();
  });

  it('masks secrets safely without exposing full value', () => {
    expect(maskSecret('sbp_1234567890abcdef')).toBe('sbp_****cdef');
    expect(maskSecret('short')).toBe('********');
  });

  it('redacts sensitive fields from logs', () => {
    const clean = sanitizeForLog({
      event: 'sync',
      api_key: 'abc',
      pat: 'sbp_123',
      nested: { password: 'pw', ok: true },
    });
    expect(clean.api_key).toBe('[REDACTED]');
    expect(clean.pat).toBe('[REDACTED]');
    expect(clean.nested.password).toBe('[REDACTED]');
    expect(clean.nested.ok).toBe(true);
  });
});
