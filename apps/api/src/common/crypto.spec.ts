import { randomBytes } from 'node:crypto';
import { decrypt, encrypt, randomToken, sha256 } from './crypto.js';

describe('crypto', () => {
  const key = randomBytes(32);

  it('round-trips encrypted values', () => {
    const secret = 'EAAG-meta-page-token-123';
    const payload = encrypt(secret, key);
    expect(payload.startsWith('v1.')).toBe(true);
    expect(payload).not.toContain(secret);
    expect(decrypt(payload, key)).toBe(secret);
  });

  it('rejects tampered ciphertext', () => {
    const parts = encrypt('hello', key).split('.');
    parts[3] = Buffer.from('jello').toString('base64url');
    expect(() => decrypt(parts.join('.'), key)).toThrow();
  });

  it('makes unique tokens and stable hashes', () => {
    expect(randomToken()).not.toBe(randomToken());
    expect(sha256('a')).toBe(sha256('a'));
    expect(sha256('a')).toHaveLength(64);
  });
});
