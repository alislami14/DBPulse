import { describe, it, expect } from 'vitest';
import {
  isValidSqlIdentifier,
  maskSensitiveRowData,
  resolveCredentialSource,
} from '../src/services/tableExplorerService.js';
import { env } from '../src/config/env.js';

describe('Table Explorer Safety Helpers', () => {
  it('accepts safe SQL identifiers and blocks SQL injection strings', () => {
    expect(isValidSqlIdentifier('projects')).toBe(true);
    expect(isValidSqlIdentifier('monitoring_logs')).toBe(true);
    expect(isValidSqlIdentifier('_internal_2')).toBe(true);

    expect(isValidSqlIdentifier('users; DROP TABLE users;--')).toBe(false);
    expect(isValidSqlIdentifier('public.users')).toBe(false);
    expect(isValidSqlIdentifier('1starts_with_digit')).toBe(false);
    expect(isValidSqlIdentifier('')).toBe(false);
  });

  it('masks sensitive columns while preserving safe preview data', () => {
    const rows = maskSensitiveRowData([
      {
        id: 'u-1',
        email: 'admin@example.com',
        password: 'plain',
        encrypted_api_key: 'abc:def:ghi',
        access_token: 'tok_123',
        role: 'admin',
        empty_secret: null,
      },
    ]);
    expect(rows[0]).toEqual({
      id: 'u-1',
      email: 'admin@example.com',
      password: '[REDACTED]',
      encrypted_api_key: '[REDACTED]',
      access_token: '[REDACTED]',
      role: 'admin',
      empty_secret: null,
    });
  });

  it('prevents non-admin users from resolving self_db credential source', () => {
    const selfProject = { project_url: env.supabaseUrl || 'https://example.supabase.co' };
    if (env.supabaseUrl) {
      expect(resolveCredentialSource(selfProject, null, 'admin')).toBe('self_db');
      expect(resolveCredentialSource(selfProject, null, 'user')).toBe('none');
      expect(resolveCredentialSource(selfProject, { encrypted_explorer_key: 'enc' }, 'user')).toBe('explorer_key');
    } else {
      expect(resolveCredentialSource(selfProject, null, 'user')).toBe('none');
    }
  });
});
