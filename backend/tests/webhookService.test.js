import { describe, it, expect } from 'vitest';
import {
  sanitizeWebhookRecord,
  parseWebhookPayload,
  verifySecretTimingSafe,
} from '../src/services/webhookService.js';

describe('Webhook Security & Parser', () => {
  it('verifies matching secrets in constant time and rejects mismatches', () => {
    expect(verifySecretTimingSafe('whsec_abc123', 'whsec_abc123')).toBe(true);
    expect(verifySecretTimingSafe('whsec_abc124', 'whsec_abc123')).toBe(false);
    expect(verifySecretTimingSafe('short', 'whsec_abc123')).toBe(false);
    expect(verifySecretTimingSafe('', 'whsec_abc123')).toBe(false);
  });

  it('redacts sensitive keys and truncates long values', () => {
    const cleaned = sanitizeWebhookRecord({
      id: 'row-1',
      username: 'alislami',
      password_hash: 'secret_hash_val',
      api_key: 'sb_secret_xyz',
      note: 'a'.repeat(200),
    });
    expect(cleaned.id).toBe('row-1');
    expect(cleaned.username).toBe('alislami');
    expect(cleaned.password_hash).toBe('[REDACTED]');
    expect(cleaned.api_key).toBe('[REDACTED]');
    expect(cleaned.note.length).toBe(123);
  });

  it('parses standard Supabase Database Webhook INSERT payload', () => {
    const parsed = parseWebhookPayload({
      type: 'INSERT',
      schema: 'public',
      table: 'transactions',
      record: { id: 'tx-42', amount: 50000, token: 'hidden' },
    });
    expect(parsed.eventType).toBe('INSERT');
    expect(parsed.tableName).toBe('transactions');
    expect(parsed.recordId).toBe('tx-42');
    expect(parsed.summary).toEqual({ id: 'tx-42', amount: 50000, token: '[REDACTED]' });
  });

  it('uses old_record on DELETE events and falls back to CUSTOM for unknown types', () => {
    const del = parseWebhookPayload({
      type: 'DELETE',
      table: 'wallets',
      old_record: { id: 'w-7', name: 'Tunai' },
    });
    expect(del.eventType).toBe('DELETE');
    expect(del.recordId).toBe('w-7');

    const custom = parseWebhookPayload({
      event: 'PING',
      table: 'health',
      data: { ok: true },
    });
    expect(custom.eventType).toBe('CUSTOM');
    expect(custom.summary).toEqual({ ok: true });
  });
});
